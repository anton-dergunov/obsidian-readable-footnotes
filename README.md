# Readable footnotes

An Obsidian plugin that makes standard Markdown footnotes (`text[^1]` and `[^1]: Source`) easy to read and to follow, on desktop and mobile. The Markdown itself is unchanged, so any other editor still shows plain footnotes.

- **Markers** in paragraphs, lists, tables and callouts become small clickable labels. Clicking one jumps to its reference and highlights it. With a mouse or trackpad, hovering shows the reference; on a touch screen a tap always jumps.
- **The references list** keeps the order you wrote it in, in reading mode too (Obsidian sorts it by first use there). It uses the normal text size, with hanging numbers and a way back to every place a reference is used. A reference used once goes straight back; one used several times offers a menu listing each use with the words before it.
- **Live Preview and reading mode look the same.** With the cursor on a marker or a definition, Live Preview shows the source for editing, as it does for other syntax.

## Styles

Settings → Readable footnotes:

| Setting | Options |
| --- | --- |
| Marker in the text | Pill (default), Superscript, Quiet superscript, Bracketed |
| References list | Numbered with ↩ links (default), Numbered, the number goes back |
| Preview on hover | On (default) / off |

Switching style is pure CSS (classes on `<body>`: `rf-marker-*`, `rf-list-*`), so it applies at once.

## How it works

| File | Role |
| --- | --- |
| `src/footnotes.ts` | Finds references and definitions in Markdown source (skipping code, comments, frontmatter), and the snippet shown in the "used in" menu. No Obsidian imports; tested with Vitest. |
| `src/live-preview.ts` | CodeMirror 6 decorations: marker widgets, the definition number, the ↩ links, the jump highlight. Highest precedence, because Obsidian also decorates `[^1]:`. |
| `src/tables.ts` | Live Preview draws each table cell on its own, without the note's definitions, so `[^1]` comes out as a bare "1". Each cell holding a reference is rendered again with markers. |
| `src/rendered.ts` | Markdown post-processor for reading mode: restyles Obsidian's own footnote elements, keeping its links so they work with lazy rendering. |
| `src/nav.ts` | Clicks, jumps, the "used in" menu, the hover preview. |
| `styles.css` | All styles, on the theme's variables. No animation, for e-ink screens. |

## Build and deploy

```sh
npm install
npm test          # indexer tests, including the two notes that prompted the plugin when run on this machine
npm run build     # type-check and bundle to main.js
npm run deploy    # build, then copy main.js, manifest.json, styles.css into ~/obsidian/.obsidian/plugins/readable-footnotes
npm run dev       # rebuild on change (then deploy and reload the plugin)
```

Set `OBSIDIAN_VAULT=/path/to/vault` to deploy elsewhere. After a deploy, reload the plugin in Obsidian (toggle it in Community plugins, or `obsidian-cli plugin:reload id=readable-footnotes` with the command-line interface turned on).

## Install on a phone or tablet

Install with BRAT, which installs plugins from GitHub releases and keeps them updated:

1. Settings → Community plugins → turn off Restricted mode if it is on → Browse → search for **BRAT** ("Obsidian42 - BRAT") → Install → Enable.
2. Settings → BRAT → **Add beta plugin** → enter `https://github.com/anton-dergunov/obsidian-readable-footnotes` → choose the latest version → **Add plugin**.
3. Settings → Community plugins → make sure **Readable footnotes** is turned on.

## Release

```sh
npm version patch          # or minor / major: updates package.json, manifest.json and versions.json, commits and tags
git push --follow-tags     # the Release workflow tests, builds and publishes main.js, manifest.json and styles.css
```

## Licence

MIT.
