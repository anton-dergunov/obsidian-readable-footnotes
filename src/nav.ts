// Clicks, hover and jumps, for every place a marker or a reference number can be:
// Live Preview text, Live Preview tables and callouts (rendered Markdown inside
// the editor), and reading mode.

import { EditorView } from "@codemirror/view";
import { HoverPopover, MarkdownRenderer, MarkdownView, Menu, Notice } from "obsidian";
import { FnIndex, FnRef, useContext } from "./footnotes";
import { flashEffect } from "./live-preview";
import type ReadableFootnotes from "./main";

const FLASH_MS = 1600;

const LINK_SELECTOR = ".rf-link, .rf-num-link, .rf-back";

interface Where {
  md: MarkdownView | null;
  /** Set when the element is in a Live Preview / source editor. */
  view: EditorView | null;
}

function findMarkdownView(plugin: ReadableFootnotes, el: HTMLElement): MarkdownView | null {
  for (const leaf of plugin.app.workspace.getLeavesOfType("markdown")) {
    const v = leaf.view;
    if (v instanceof MarkdownView && v.containerEl.contains(el)) return v;
  }
  return null;
}

function locate(plugin: ReadableFootnotes, el: HTMLElement): Where {
  const md = findMarkdownView(plugin, el);
  const inEditor = !!el.closest(".markdown-source-view") && md?.getMode() === "source";
  // `editor.cm` is Obsidian's CodeMirror 6 view; it is not in the public types.
  const view = inEditor ? (((md!.editor as unknown as { cm?: EditorView }).cm ?? null) as EditorView | null) : null;
  return { md, view };
}

function flashEl(el: Element | null) {
  if (!el) return;
  el.classList.remove("rf-flash");
  void (el as HTMLElement).offsetWidth;
  el.classList.add("rf-flash");
  window.setTimeout(() => el.classList.remove("rf-flash"), FLASH_MS);
}

function clearFlashLater(view: EditorView) {
  window.setTimeout(() => {
    // The view may be gone by now.
    if (view.dom.isConnected) view.dispatch({ effects: flashEffect.of(null) });
  }, FLASH_MS);
}

// ---------- Editor (Live Preview) ----------

export function jumpToDef(plugin: ReadableFootnotes, view: EditorView, id: string) {
  const ix = plugin.indexFor(view.state.doc);
  const def = ix.defs.get(id);
  if (!def) {
    new Notice(`No definition for [^${id}] in this note.`);
    return;
  }
  view.dispatch({
    effects: [EditorView.scrollIntoView(def.lineFrom, { y: "center" }), flashEffect.of({ kind: "line", pos: def.lineFrom })],
  });
  clearFlashLater(view);
}

export function jumpToRef(view: EditorView, ix: FnIndex, ref: FnRef) {
  if (!ref.inTable) {
    view.dispatch({
      effects: [EditorView.scrollIntoView(ref.from, { y: "center" }), flashEffect.of({ kind: "ref", pos: ref.from })],
    });
    clearFlashLater(view);
    return;
  }
  // A table is one widget: scroll to it, then find the marker among its rendered cells.
  view.dispatch({ effects: EditorView.scrollIntoView(ref.from, { y: "center" }) });
  const sameIdBefore = (start: number) =>
    (ix.uses.get(ref.id) ?? []).filter((r) => r.inTable && r.from >= start && r.from < ref.from).length;
  const find = (tries: number) => {
    let best: { el: HTMLElement; pos: number } | null = null;
    view.dom.querySelectorAll<HTMLElement>(".cm-table-widget").forEach((el) => {
      let pos = -1;
      try {
        pos = view.posAtDOM(el);
      } catch {
        /* not in the document any more */
      }
      if (pos >= 0 && pos <= ref.from && (!best || pos > best.pos)) best = { el, pos };
    });
    const found = best as { el: HTMLElement; pos: number } | null;
    if (!found) {
      if (tries > 0) window.setTimeout(() => find(tries - 1), 60);
      return;
    }
    const markers = found.el.querySelectorAll(`.rf-ref[data-rf-id="${CSS.escape(ref.id)}"]`);
    flashEl(markers[sameIdBefore(found.pos)] ?? markers[0] ?? null);
  };
  window.requestAnimationFrame(() => find(5));
}

// ---------- The "used in" menu ----------

function usesMenu(
  anchor: HTMLElement,
  id: string,
  uses: FnRef[],
  text: string | null,
  ix: FnIndex | null,
  onPick: (k: number) => void,
) {
  const menu = new Menu();
  menu.addItem((i) => i.setTitle(`Reference ${id} is used in ${uses.length} places`).setIsLabel(true));
  // Plain text: on macOS Obsidian shows native menus, which flatten any markup.
  const contexts = uses.map((ref) => (text && ix ? useContext(text, ix, ref) : null));
  const oneSection = new Set(contexts.map((c) => c?.section ?? "")).size === 1;
  uses.forEach((_ref, k) => {
    const c = contexts[k];
    let title = c?.before || `Use ${k + 1}`;
    if (c?.section && !oneSection) title = `${c.section}: ${title}`;
    menu.addItem((i) =>
      i
        .setTitle(title)
        .setIcon("corner-down-right")
        .onClick(() => onPick(k)),
    );
  });
  // Open after the click that asked for it has finished, or that click closes the menu again.
  const r = anchor.getBoundingClientRect();
  window.setTimeout(() => menu.showAtPosition({ x: r.left, y: r.bottom + 4 }, anchor.ownerDocument), 0);
}

// ---------- Event handlers ----------

function idOf(el: HTMLElement): string | null {
  return el.closest<HTMLElement>("[data-rf-id]")?.dataset.rfId ?? null;
}

function onEditorClick(plugin: ReadableFootnotes, el: HTMLElement, view: EditorView) {
  const id = idOf(el);
  if (!id) return;
  const ix = plugin.indexFor(view.state.doc);
  if (el.matches(".rf-link")) {
    jumpToDef(plugin, view, id);
    return;
  }
  const uses = ix.uses.get(id) ?? [];
  if (el.matches(".rf-back")) {
    const ref = uses[Number(el.dataset.rfK ?? 0)];
    if (ref) jumpToRef(view, ix, ref);
    return;
  }
  // The number.
  if (uses.length === 1) jumpToRef(view, ix, uses[0]);
  else if (uses.length > 1)
    usesMenu(el, id, uses, view.state.doc.toString(), ix, (k) => jumpToRef(view, ix, uses[k]));
}

/** Reading mode keeps Obsidian's own links (they cope with its lazy rendering); we only add the highlight and the menu. */
function onPreviewClick(plugin: ReadableFootnotes, evt: MouseEvent, el: HTMLElement, md: MarkdownView | null) {
  if (el.matches(".rf-link, .rf-back")) {
    const href = el.getAttribute("href");
    if (href?.startsWith("#")) {
      const doc = el.ownerDocument;
      window.setTimeout(() => {
        const target = doc.getElementById(href.slice(1));
        flashEl(target?.matches("li") ? target : (target?.closest(".rf-ref, sup") ?? target));
      }, 350);
    }
    return;
  }
  // The number: go back through Obsidian's own ↩ links.
  evt.preventDefault();
  evt.stopPropagation();
  const li = el.closest("li");
  const backs = li ? Array.from(li.querySelectorAll<HTMLElement>("a.footnote-backref")) : [];
  if (backs.length === 0) return;
  if (backs.length === 1) {
    backs[0].click();
    return;
  }
  const id = idOf(el) ?? "";
  const text = md?.getViewData() ?? null;
  const ix = text !== null ? plugin.indexForText(text) : null;
  let uses = ix?.uses.get(id) ?? [];
  if (uses.length !== backs.length) uses = backs.map((_, k) => ({ id, from: k, to: k, lineFrom: 0, inTable: false }));
  usesMenu(el, el.textContent ?? id, uses, uses === ix?.uses.get(id) ? text : null, ix, (k) => backs[k].click());
}

export function registerHandlers(plugin: ReadableFootnotes, doc: Document) {
  // Capture, so a click on a marker in a table cell does not also start editing the cell.
  const stopInEditor = (evt: Event) => {
    const el = (evt.target as HTMLElement | null)?.closest?.<HTMLElement>(LINK_SELECTOR);
    if (el && el.closest(".markdown-source-view")) {
      evt.preventDefault();
      evt.stopPropagation();
    }
  };
  plugin.registerDomEvent(doc, "mousedown", stopInEditor, { capture: true });
  plugin.registerDomEvent(doc, "pointerdown", stopInEditor, { capture: true });

  plugin.registerDomEvent(
    doc,
    "click",
    (evt) => {
      const el = (evt.target as HTMLElement | null)?.closest?.<HTMLElement>(LINK_SELECTOR);
      if (!el) return;
      const where = locate(plugin, el);
      if (where.view) {
        evt.preventDefault();
        evt.stopPropagation();
        onEditorClick(plugin, el, where.view);
      } else if (el.closest(".markdown-preview-view, .markdown-rendered")) {
        onPreviewClick(plugin, evt, el, where.md);
      }
    },
    { capture: true },
  );

  const editorMarker = (evt: Event) => {
    const el = (evt.target as HTMLElement | null)?.closest?.<HTMLElement>(".rf-link");
    return el && el.closest(".markdown-source-view") ? el : null;
  };

  // Our preview replaces Obsidian's in the editor's tables, so there is only one.
  // Taps also send mouseover; stopping it here keeps Obsidian's preview from opening on a tap too.
  plugin.registerDomEvent(
    doc,
    "mouseover",
    (evt) => {
      if (editorMarker(evt)) evt.stopPropagation();
    },
    { capture: true },
  );

  // Preview only for a real mouse or trackpad. On a touch screen a tap must navigate: iOS treats a tap
  // whose mouseover changes the page as a hover and drops the click, so the preview opened instead.
  plugin.registerDomEvent(
    doc,
    "pointerover",
    (evt) => {
      if (evt.pointerType !== "mouse" || !plugin.settings.hoverPreview) return;
      const el = editorMarker(evt);
      if (!el) return;
      const where = locate(plugin, el);
      if (where.view && where.md) showHover(plugin, el, where.view, where.md);
    },
    { capture: true },
  );
}

// ---------- Hover preview in the editor ----------

const hoverParents = new WeakMap<HTMLElement, { hoverPopover: HoverPopover | null }>();

function showHover(plugin: ReadableFootnotes, el: HTMLElement, view: EditorView, md: MarkdownView) {
  let parent = hoverParents.get(el);
  if (parent?.hoverPopover) return;
  if (!parent) hoverParents.set(el, (parent = { hoverPopover: null }));
  const id = idOf(el);
  if (!id) return;
  const def = plugin.indexFor(view.state.doc).defs.get(id);
  const popover = new HoverPopover(parent, el, 300);
  popover.hoverEl.addClass("rf-popover");
  const body = popover.hoverEl.createDiv({ cls: "markdown-rendered rf-popover-body" });
  if (!def) {
    body.createSpan({ cls: "rf-popover-missing", text: `No definition for [^${id}] in this note.` });
    return;
  }
  body.createSpan({ cls: "rf-popover-num", text: id });
  const content = view.state.doc.sliceString(def.prefixTo, def.lineTo);
  void MarkdownRenderer.render(plugin.app, content, body.createDiv(), md.file?.path ?? "", popover);
}
