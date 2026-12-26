// Rendered Markdown: reading mode, and the bits of Live Preview that Obsidian
// renders as HTML (table cells, callouts). Obsidian's own footnote elements are
// kept, so its links and lazy rendering keep working; they get our classes and
// text so they look like the Live Preview widgets.

import { MarkdownPostProcessorContext, MarkdownView } from "obsidian";
import { normId, renderedList } from "./footnotes";
import type ReadableFootnotes from "./main";
import { backLetter, markerEl, sepEl } from "./markup";

/** "[1]" or "[1-2]" (second use of 1) → "1" */
const stripOrdinal = (s: string) => s.replace(/^\[|\]$/g, "").replace(/-\d+$/, "");

/** Obsidian's id for an inline footnote (^[text]) is not a label; show its number instead. */
const isLabel = (id: string) => /^[\p{L}\p{N}_-]{1,24}$/u.test(id);

function sourceText(plugin: ReadableFootnotes, ctx: MarkdownPostProcessorContext): string | null {
  for (const leaf of plugin.app.workspace.getLeavesOfType("markdown")) {
    const v = leaf.view;
    if (v instanceof MarkdownView && v.file?.path === ctx.sourcePath) return v.getViewData();
  }
  return null;
}

export function processRendered(plugin: ReadableFootnotes, el: HTMLElement, ctx: MarkdownPostProcessorContext) {
  const doc = el.ownerDocument;

  // Markers.
  el.querySelectorAll<HTMLElement>("sup.footnote-ref").forEach((sup) => {
    if (sup.classList.contains("rf-ref")) return;
    const a = sup.querySelector<HTMLElement>("a.footnote-link");
    if (!a) return;
    const footref = a.dataset.footref ?? "";
    const id = isLabel(footref) ? normId(footref) : stripOrdinal(a.textContent ?? "");
    sup.classList.add("rf-ref");
    sup.dataset.rfId = id;
    a.classList.add("rf-link");
    a.textContent = id;
    a.setAttribute("aria-label", `Reference ${id}`);
    const prev = sup.previousSibling;
    if (prev instanceof HTMLElement && prev.matches("sup.footnote-ref")) sup.prepend(sepEl(doc));
  });

  // A reference Obsidian left as text, e.g. in a table cell rendered on its own.
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const hits: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (/\[\^[^\]\s^]+\]/.test(n.nodeValue ?? "") && !n.parentElement?.closest("code, pre")) hits.push(n as Text);
  }
  for (const t of hits) {
    const parts = (t.nodeValue ?? "").split(/(\[\^[^\]\s^]+\])/);
    const frag = doc.createDocumentFragment();
    let prevWasRef = false;
    for (const p of parts) {
      const m = /^\[\^([^\]\s^]+)\]$/.exec(p);
      if (m) {
        frag.append(markerEl(doc, normId(m[1]), { sep: prevWasRef }));
        prevWasRef = true;
      } else if (p) {
        frag.append(doc.createTextNode(p));
        prevWasRef = false;
      }
    }
    t.replaceWith(frag);
  }

  // The list of definitions (reading mode).
  el.querySelectorAll<HTMLElement>("section.footnotes").forEach((section) => {
    section.classList.add("rf-footnotes");
    const text = sourceText(plugin, ctx);
    const list = text !== null ? renderedList(plugin.indexForText(text)) : [];
    const items = Array.from(section.querySelectorAll<HTMLElement>(":scope > ol > li"));
    const listed = (li: HTMLElement) => Number(/^fn-(\d+)/.exec(li.dataset.footnoteId ?? "")?.[1] ?? "0");
    items.forEach((li) => {
      if (li.classList.contains("rf-def")) return;
      li.classList.add("rf-def");
      const n = listed(li);
      const id = list[n - 1]?.id ?? String(n);
      const backs = Array.from(li.querySelectorAll<HTMLElement>("a.footnote-backref"));
      const num = doc.createElement("span");
      num.className = "rf-num";
      num.dataset.rfId = id;
      const a = num.createEl("a", { cls: "rf-num-link", text: isLabel(id) ? id : String(n) });
      if (backs.length === 0) num.classList.add("rf-unused");
      else a.setAttribute("role", "button");
      li.prepend(num);
      backs.forEach((b, k) => {
        b.classList.add("rf-back");
        b.dataset.rfK = String(k);
        if (backs.length > 1) b.createEl("sup", { text: backLetter(k) });
      });
    });
    // Obsidian lists footnotes by first use; put them in the order they are written, as in the editor.
    // Its links find an item by id, so moving one is safe. The counts differ when the note also has
    // inline footnotes (^[text]), which have no written place in the list: keep Obsidian's order then.
    if (items.length === list.length) {
      const pos = (li: HTMLElement) => list[listed(li) - 1]?.pos ?? 0;
      items[0]?.parentElement?.append(...items.sort((a, b) => pos(a) - pos(b)));
    }
  });
}
