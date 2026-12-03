// Tables in Live Preview. Obsidian draws a table as one widget and renders each
// cell's Markdown on its own, without the note's footnote definitions, so a
// reference comes out as a bare digit glued to the word before it
// ("explanations1"). For each cell whose source holds a reference, render the
// cell again with the references turned into markers.

import { EditorView } from "@codemirror/view";
import { editorLivePreviewField, MarkdownRenderer } from "obsidian";
import { normId } from "./footnotes";
import type ReadableFootnotes from "./main";
import { markerEl } from "./markup";

const REF_RE = /\[\^([^\]\s^]+)\]/g;
const TOKEN_RE = /([^]+)/;

/** Cells of a table row, split on unescaped pipes. */
export function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((c) => c.trim());
}

/** Rows of the table starting at the line holding `pos`, without the delimiter row. */
function tableRows(view: EditorView, pos: number): string[][] {
  const doc = view.state.doc;
  const rows: string[][] = [];
  for (let n = doc.lineAt(pos).number; n <= doc.lines; n++) {
    const text = doc.line(n).text;
    if (!/^\s*\|/.test(text)) break;
    rows.push(splitRow(text));
  }
  rows.splice(1, 1);
  return rows;
}

export class TableFootnotes {
  private observer: MutationObserver;
  private scheduled = false;
  private pending = new WeakMap<HTMLElement, string>();

  constructor(
    private plugin: ReadableFootnotes,
    private view: EditorView,
  ) {
    this.observer = new MutationObserver((records) => {
      if (records.some((r) => (r.target as HTMLElement).closest?.(".cm-table-widget") || r.addedNodes.length > 0))
        this.schedule();
    });
    this.observer.observe(view.contentDOM, { childList: true, subtree: true });
    this.schedule();
  }

  destroy() {
    this.observer.disconnect();
  }

  schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    window.requestAnimationFrame(() => {
      this.scheduled = false;
      this.scan();
    });
  }

  private scan() {
    const { view } = this;
    if (!view.dom.isConnected || view.state.field(editorLivePreviewField, false) !== true) return;
    const ix = this.plugin.indexFor(view.state.doc);
    if (!ix.refs.some((r) => r.inTable)) return;

    view.contentDOM.querySelectorAll<HTMLElement>(".cm-table-widget").forEach((widget) => {
      let pos: number;
      try {
        pos = view.posAtDOM(widget);
      } catch {
        return;
      }
      const rows = tableRows(view, pos);
      widget.querySelectorAll<HTMLElement>("table > thead > tr, table > tbody > tr").forEach((tr, r) => {
        Array.from(tr.children).forEach((cell, c) => {
          const src = rows[r]?.[c];
          if (!src || !REF_RE.test(src)) return;
          REF_RE.lastIndex = 0;
          // The first wrapper holds the rendered cell; a second one appears while the cell is edited.
          const wrapper = cell.querySelector<HTMLElement>(":scope > .table-cell-wrapper");
          if (!wrapper) return;
          if (wrapper.dataset.rfSrc === src && wrapper.querySelector(".rf-ref")) return;
          if (this.pending.get(wrapper) === src) return;
          this.pending.set(wrapper, src);
          void this.render(wrapper, src, (id) => !ix.defs.has(id));
        });
      });
    });
  }

  private async render(wrapper: HTMLElement, src: string, missing: (id: string) => boolean) {
    const tokenised = src.replace(REF_RE, (_m, id: string) => `${normId(id)}`);
    const tmp = createDiv();
    const path = this.plugin.app.workspace.getActiveFile()?.path ?? "";
    await MarkdownRenderer.render(this.plugin.app, tokenised, tmp, path, this.plugin);
    if (this.pending.get(wrapper) !== src) return; // the cell changed meanwhile
    this.pending.delete(wrapper);

    const root = tmp.querySelector("p") ?? tmp;
    const doc = wrapper.ownerDocument;
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (TOKEN_RE.test(n.nodeValue ?? "")) texts.push(n as Text);
    for (const t of texts) {
      const frag = doc.createDocumentFragment();
      let prevWasRef = false;
      (t.nodeValue ?? "").split(/([^]+)/).forEach((part) => {
        const m = TOKEN_RE.exec(part);
        if (m) {
          frag.append(markerEl(doc, m[1], { sep: prevWasRef, missing: missing(m[1]) }));
          prevWasRef = true;
        } else if (part) {
          frag.append(doc.createTextNode(part));
          prevWasRef = false;
        }
      });
      t.replaceWith(frag);
    }

    const swap = () => {
      wrapper.replaceChildren(...Array.from(root.childNodes));
      wrapper.dataset.rfSrc = src;
    };
    // Keep CodeMirror from reading our change as an edit, and our observer from reacting to it.
    const cmObserver = (this.view as unknown as { observer?: { ignore?: (f: () => void) => void } }).observer;
    if (cmObserver?.ignore) cmObserver.ignore(swap);
    else swap();
    this.observer.takeRecords();
  }
}
