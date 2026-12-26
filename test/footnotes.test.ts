import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { indexFootnotes, maskInlineCode, plainText, renderedList, useContext } from "../src/footnotes";

describe("indexFootnotes", () => {
  it("finds references and definitions", () => {
    const md = "Text[^1][^2] and more[^2].\n\n## References\n\n[^1]: First.\n[^2]: Second.\n";
    const ix = indexFootnotes(md);
    expect(ix.refs.map((r) => r.id)).toEqual(["1", "2", "2"]);
    expect([...ix.defs.keys()]).toEqual(["1", "2"]);
    expect(ix.uses.get("2")!.length).toBe(2);
    expect(ix.order).toEqual(["1", "2"]);
    const d1 = ix.defs.get("1")!;
    expect(md.slice(d1.from, d1.prefixTo)).toBe("[^1]: ");
    expect(md.slice(d1.lineFrom, d1.lineTo)).toBe("[^1]: First.");
    const r = ix.refs[0];
    expect(md.slice(r.from, r.to)).toBe("[^1]");
  });

  it("skips code, frontmatter, comments and escapes", () => {
    const md = [
      "---",
      "tags: [^x]",
      "---",
      "```",
      "a[^1]",
      "```",
      "inline `x[^2]` code",
      "~~~~",
      "[^3]: not a def",
      "~~~~",
      "%% hidden[^4] %%",
      "escaped \\[^5]",
      "real[^6]",
    ].join("\n");
    const ix = indexFootnotes(md);
    expect(ix.refs.map((r) => r.id)).toEqual(["6"]);
    expect(ix.defs.size).toBe(0);
  });

  it("marks table rows and finds references in them", () => {
    const md = "| A | B |\n| --- | --- |\n| x[^1] | y |\n";
    const ix = indexFootnotes(md);
    expect(ix.refs).toHaveLength(1);
    expect(ix.refs[0].inTable).toBe(true);
  });

  it("keeps non-numeric labels and matches them case-insensitively", () => {
    const ix = indexFootnotes("See[^Pinker].\n\n[^pinker]: Steven Pinker.");
    expect(ix.refs[0].id).toBe("pinker");
    expect(ix.defs.has("pinker")).toBe(true);
  });

  it("finds a reference inside a definition, but not the definition's own label", () => {
    const ix = indexFootnotes("a[^1]\n\n[^1]: See also[^2].\n[^2]: B.");
    expect(ix.refs.map((r) => r.id)).toEqual(["1", "2"]);
  });

  it("reports undefined references", () => {
    const ix = indexFootnotes("a[^9]");
    expect(ix.uses.has("9")).toBe(true);
    expect(ix.defs.has("9")).toBe(false);
  });
});

describe("renderedList", () => {
  const written = (md: string) =>
    renderedList(indexFootnotes(md))
      .sort((a, b) => a.pos - b.pos)
      .map((d) => d.id);

  it("follows first use, and gives the written position", () => {
    const md = "a[^2] b[^3] c[^4] d[^1]\n\n[^1]: A.\n[^2]: B.\n[^3]: C.\n[^4]: D.";
    expect(renderedList(indexFootnotes(md)).map((d) => d.id)).toEqual(["2", "3", "4", "1"]);
    expect(written(md)).toEqual(["1", "2", "3", "4"]);
  });

  it("leaves out references without a definition and definitions without a reference", () => {
    const md = "a[^9] b[^2] c[^1]\n\n[^1]: A.\n[^5]: Unused.\n[^2]: B.";
    expect(renderedList(indexFootnotes(md))).toEqual([
      { id: "2", pos: 2 },
      { id: "1", pos: 0 },
    ]);
  });

  it("uses the written order for named labels, not the alphabet", () => {
    expect(written("a[^Adams] b[^Zola]\n\n[^zola]: Z.\n[^adams]: A.")).toEqual(["zola", "adams"]);
  });
});

describe("helpers", () => {
  it("masks inline code of any fence length", () => {
    expect(maskInlineCode("a `b` c")).toBe("a     c");
    expect(maskInlineCode("a ``b`c`` d")).toBe("a         d");
    expect(maskInlineCode("a `open")).toBe("a `open");
  });

  it("strips Markdown to plain text", () => {
    expect(plainText("**Bold** [*link*](http://x) [[Note|alias]] x[^1]")).toBe("Bold link alias x");
  });

  it("gives the section and the words before a reference", () => {
    const md = "## Holding modifiers\n\n- **Opposite hand.** Type the letter with the other hand[^1][^2]: ⌘C.\n\n| Source | Gives |\n| --- | --- |\n| Julia Evans, *Patterns*[^3] | x |\n";
    const ix = indexFootnotes(md);
    const c2 = useContext(md, ix, ix.refs[1]);
    expect(c2.section).toBe("Holding modifiers");
    expect(c2.before).toBe("Opposite hand. Type the letter with the other hand");
    const c3 = useContext(md, ix, ix.refs[2]);
    expect(c3.section).toBe("Holding modifiers · table");
    expect(c3.before).toBe("Julia Evans, Patterns");
    const short = useContext(md, ix, ix.refs[1], 30);
    expect(short.before.startsWith("…")).toBe(true);
    expect(short.before.length).toBeLessThanOrEqual(31);
  });
});

// The two notes that prompted the plugin, when run on Anton's machine.
const vault = join(homedir(), "obsidian", "10 Knowledge", "Computing");
const notes = [
  join(vault, "Hardware", "Cornix mechanical keyboard.md"),
  join(vault, "Writing & Publishing", "Writing technical blog posts.md"),
];
describe.runIf(notes.every((p) => existsSync(p)))("vault notes", () => {
  it.each(notes)("%s: every reference has a definition and every definition is used", (path) => {
    const md = readFileSync(path, "utf8");
    const ix = indexFootnotes(md);
    expect(ix.defs.size).toBeGreaterThan(0);
    for (const r of ix.refs) expect(ix.defs.has(r.id)).toBe(true);
    for (const id of ix.defs.keys()) expect(ix.uses.has(id)).toBe(true);
  });
});
