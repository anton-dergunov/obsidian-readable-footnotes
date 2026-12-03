import { Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { MarkdownView, Plugin } from "obsidian";
import { FnIndex, indexFootnotes } from "./footnotes";
import { livePreviewExtension, refreshEffect } from "./live-preview";
import { registerHandlers } from "./nav";
import { processRendered } from "./rendered";
import { DEFAULT_SETTINGS, LIST_STYLES, MARKER_STYLES, Settings, SettingTab } from "./settings";

const BODY_CLASSES = [
  "rf-on",
  ...Object.keys(MARKER_STYLES).map((k) => `rf-marker-${k}`),
  ...Object.keys(LIST_STYLES).map((k) => `rf-list-${k}`),
];

export default class ReadableFootnotes extends Plugin {
  settings: Settings = { ...DEFAULT_SETTINGS };
  private docIndex = new WeakMap<Text, FnIndex>();
  private textIndex: { text: string; index: FnIndex } | null = null;
  private docs = new Set<Document>();

  async onload() {
    this.settings = { ...DEFAULT_SETTINGS, ...((await this.loadData()) as Partial<Settings> | null) };
    if (!(this.settings.marker in MARKER_STYLES)) this.settings.marker = DEFAULT_SETTINGS.marker;
    if (!(this.settings.list in LIST_STYLES)) this.settings.list = DEFAULT_SETTINGS.list;

    this.addSettingTab(new SettingTab(this.app, this));
    this.registerEditorExtension(livePreviewExtension(this));
    this.registerMarkdownPostProcessor((el, ctx) => processRendered(this, el, ctx));

    this.addDocument(document);
    this.registerEvent(this.app.workspace.on("window-open", (_w, win) => this.addDocument(win.document)));
    this.registerEvent(this.app.workspace.on("window-close", (_w, win) => this.docs.delete(win.document)));

    // Notes already open in reading mode were rendered before the plugin loaded.
    this.app.workspace.onLayoutReady(() => this.rerenderPreviews());
  }

  onunload() {
    for (const d of this.docs) d.body.classList.remove(...BODY_CLASSES);
    this.rerenderPreviews();
  }

  private addDocument(doc: Document) {
    if (this.docs.has(doc)) return;
    this.docs.add(doc);
    this.applyBodyClasses(doc);
    registerHandlers(this, doc);
  }

  private applyBodyClasses(doc: Document) {
    doc.body.classList.remove(...BODY_CLASSES);
    doc.body.classList.add("rf-on", `rf-marker-${this.settings.marker}`, `rf-list-${this.settings.list}`);
  }

  async saveSettings() {
    await this.saveData(this.settings);
    for (const d of this.docs) this.applyBodyClasses(d);
    // Styles are pure CSS; a refresh only matters for open editors' cached widgets.
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view instanceof MarkdownView) {
        const cm = (leaf.view.editor as unknown as { cm?: EditorView }).cm;
        cm?.dispatch({ effects: refreshEffect.of(null) });
      }
    });
  }

  private rerenderPreviews() {
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view instanceof MarkdownView) leaf.view.previewMode.rerender(true);
    });
  }

  /** Footnote index of an editor document, cached per document version. */
  indexFor(doc: Text): FnIndex {
    let ix = this.docIndex.get(doc);
    if (!ix) {
      ix = indexFootnotes(doc.toString());
      this.docIndex.set(doc, ix);
    }
    return ix;
  }

  /** Footnote index of a note's text (reading mode), caching the last one. */
  indexForText(text: string): FnIndex {
    if (this.textIndex?.text !== text) this.textIndex = { text, index: indexFootnotes(text) };
    return this.textIndex.index;
  }
}
