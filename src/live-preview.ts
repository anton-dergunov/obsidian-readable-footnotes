// Live Preview: replace [^1] with a marker widget and the "[^1]: " prefix of a
// definition with a number, unless the cursor is there (then the source shows,
// as with all Live Preview syntax).

import { EditorState, Prec, Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate, WidgetType } from "@codemirror/view";
import { editorLivePreviewField } from "obsidian";
import type ReadableFootnotes from "./main";
import { backsEl, markerEl, numberEl } from "./markup";
import { TableFootnotes } from "./tables";

export interface Flash {
  kind: "ref" | "line";
  pos: number;
}

/** Briefly highlight a reference (by its start) or a definition line (by the line start). */
export const flashEffect = StateEffect.define<Flash | null>();
/** Ask the decorations to be rebuilt (after a settings change). */
export const refreshEffect = StateEffect.define<null>();

export const flashField = StateField.define<Flash | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(flashEffect)) return e.value;
    if (value && tr.docChanged) return { ...value, pos: tr.changes.mapPos(value.pos) };
    return value;
  },
});

class MarkerWidget extends WidgetType {
  constructor(
    readonly id: string,
    readonly sep: boolean,
    readonly missing: boolean,
    readonly flash: boolean,
  ) {
    super();
  }
  eq(o: MarkerWidget) {
    return o.id === this.id && o.sep === this.sep && o.missing === this.missing && o.flash === this.flash;
  }
  toDOM(view: EditorView) {
    return markerEl(view.dom.ownerDocument, this.id, { sep: this.sep, missing: this.missing, flash: this.flash });
  }
  ignoreEvent() {
    return true;
  }
}

class NumberWidget extends WidgetType {
  constructor(
    readonly id: string,
    readonly uses: number,
  ) {
    super();
  }
  eq(o: NumberWidget) {
    return o.id === this.id && o.uses === this.uses;
  }
  toDOM(view: EditorView) {
    return numberEl(view.dom.ownerDocument, this.id, this.id, this.uses);
  }
  ignoreEvent() {
    return true;
  }
}

class BacksWidget extends WidgetType {
  constructor(
    readonly id: string,
    readonly uses: number,
  ) {
    super();
  }
  eq(o: BacksWidget) {
    return o.id === this.id && o.uses === this.uses;
  }
  toDOM(view: EditorView) {
    return backsEl(view.dom.ownerDocument, this.id, this.uses);
  }
  ignoreEvent() {
    return true;
  }
}

const isLivePreview = (state: EditorState) => state.field(editorLivePreviewField, false) === true;

/** Obsidian edits a table cell in a nested editor; leave its source alone. */
const isNested = (view: EditorView) => !!view.dom.parentElement?.closest(".cm-editor");

export function livePreviewExtension(plugin: ReadableFootnotes) {
  function build(view: EditorView): DecorationSet {
    if (!isLivePreview(view.state) || isNested(view)) return Decoration.none;
    const { state } = view;
    const ix = plugin.indexFor(state.doc);
    if (ix.refs.length === 0 && ix.defs.size === 0) return Decoration.none;

    const sel = state.selection.ranges;
    const touches = (from: number, to: number) => sel.some((r) => r.from <= to && r.to >= from);
    const visible = (from: number, to: number) => view.visibleRanges.some((r) => r.from <= to && r.to >= from);
    const flash = state.field(flashField, false) ?? null;
    const out: Range<Decoration>[] = [];

    let prevShownTo = -1;
    for (const ref of ix.refs) {
      // Table rows are drawn by Obsidian's table widget; see tables.ts.
      if (ref.inTable || !visible(ref.from, ref.to) || touches(ref.from, ref.to)) continue;
      const widget = new MarkerWidget(
        ref.id,
        prevShownTo === ref.from,
        !ix.defs.has(ref.id),
        flash?.kind === "ref" && flash.pos === ref.from,
      );
      out.push(Decoration.replace({ widget }).range(ref.from, ref.to));
      prevShownTo = ref.to;
    }

    for (const def of ix.defs.values()) {
      if (!visible(def.lineFrom, def.lineTo)) continue;
      const raw = touches(def.lineFrom, def.lineTo);
      const uses = ix.uses.get(def.id)?.length ?? 0;
      let cls = raw ? "rf-def rf-def-raw" : "rf-def";
      if (flash?.kind === "line" && flash.pos === def.lineFrom) cls += " rf-flash-line";
      out.push(Decoration.line({ class: cls }).range(def.lineFrom));
      if (!raw) {
        out.push(Decoration.replace({ widget: new NumberWidget(def.id, uses) }).range(def.lineFrom, def.prefixTo));
      }
      if (uses > 0) {
        out.push(Decoration.widget({ widget: new BacksWidget(def.id, uses), side: 1 }).range(def.lineTo));
      }
    }
    return Decoration.set(out, true);
  }

  const view = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      tables: TableFootnotes | null;
      constructor(v: EditorView) {
        this.decorations = build(v);
        this.tables = isNested(v) ? null : new TableFootnotes(plugin, v);
      }
      destroy() {
        this.tables?.destroy();
      }
      update(u: ViewUpdate) {
        if (u.docChanged || u.viewportChanged || isLivePreview(u.startState) !== isLivePreview(u.state))
          this.tables?.schedule();
        if (
          u.docChanged ||
          u.viewportChanged ||
          u.selectionSet ||
          isLivePreview(u.startState) !== isLivePreview(u.state) ||
          u.startState.field(flashField, false) !== u.state.field(flashField, false) ||
          u.transactions.some((tr) => tr.effects.some((e) => e.is(refreshEffect)))
        ) {
          this.decorations = build(u.view);
        }
      }
    },
    { decorations: (v) => v.decorations },
  );

  // Highest precedence: Obsidian also decorates "[^1]:" and the higher-precedence replacement wins.
  return [flashField, Prec.highest(view)];
}
