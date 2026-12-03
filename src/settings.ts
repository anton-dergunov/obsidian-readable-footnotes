import { App, PluginSettingTab, Setting } from "obsidian";
import type ReadableFootnotes from "./main";

export const MARKER_STYLES = {
  pill: "Pill",
  sup: "Superscript",
  quiet: "Quiet superscript",
  bracket: "Bracketed",
} as const;

export const LIST_STYLES = {
  arrows: "Numbered with ↩ links",
  number: "Numbered, the number goes back",
} as const;

export type MarkerStyle = keyof typeof MARKER_STYLES;
export type ListStyle = keyof typeof LIST_STYLES;

export interface Settings {
  marker: MarkerStyle;
  list: ListStyle;
  hoverPreview: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  marker: "pill",
  list: "arrows",
  hoverPreview: true,
};

export class SettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private plugin: ReadableFootnotes,
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    const s = this.plugin.settings;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Marker in the text")
      .setDesc("How a reference like [^1] looks in paragraphs, lists and tables.")
      .addDropdown((d) =>
        d
          .addOptions(MARKER_STYLES)
          .setValue(s.marker)
          .onChange(async (v) => {
            s.marker = v as MarkerStyle;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("References list")
      .setDesc(
        "How footnote definitions look. In both styles the number takes you back to where the reference is used, with a choice when it is used more than once.",
      )
      .addDropdown((d) =>
        d
          .addOptions(LIST_STYLES)
          .setValue(s.list)
          .onChange(async (v) => {
            s.list = v as ListStyle;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Preview on hover")
      .setDesc("In the editor, hovering a marker shows the reference. Reading mode has its own preview.")
      .addToggle((t) =>
        t.setValue(s.hoverPreview).onChange(async (v) => {
          s.hoverPreview = v;
          await this.plugin.saveSettings();
        }),
      );
  }
}
