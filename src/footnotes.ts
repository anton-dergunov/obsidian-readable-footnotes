// Find footnote references and definitions in Markdown source.
// Pure functions with no Obsidian imports, so they can be tested with Node.

export interface FnRef {
  id: string;
  /** Offset of "[" in "[^id]". */
  from: number;
  /** Offset just after "]". */
  to: number;
  /** Offset of the start of the line holding the reference. */
  lineFrom: number;
  /** True when the line is a table row. */
  inTable: boolean;
}

export interface FnDef {
  id: string;
  /** Offset of "[" in "[^id]:", also the line start (up to 3 spaces of indent aside). */
  from: number;
  /** Offset just after "[^id]:" and the spaces that follow it. */
  prefixTo: number;
  lineFrom: number;
  lineTo: number;
}

export interface FnIndex {
  refs: FnRef[];
  /** Definitions by id; the first definition of an id wins, as in Markdown. */
  defs: Map<string, FnDef>;
  /** References by id, in document order. */
  uses: Map<string, FnRef[]>;
  /** Referenced ids in order of first use, including ids without a definition. */
  order: string[];
  /** Line starts, for line lookups. */
  lineStarts: number[];
}

const DEF_RE = /^ {0,3}\[\^([^\]\s^]+)\]:[ \t]*/;
const REF_RE = /\[\^([^\]\s^]+)\]/g;
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;

/** Ids are matched case-insensitively, as Markdown labels are. */
export const normId = (id: string): string => id.toLowerCase();

/** Replace inline code spans with spaces of the same length, so offsets stay valid. */
export function maskInlineCode(line: string): string {
  let out = "";
  let i = 0;
  while (i < line.length) {
    if (line[i] !== "`") {
      out += line[i++];
      continue;
    }
    let n = 0;
    while (line[i + n] === "`") n++;
    // The span closes at the next run of exactly n backticks.
    let end = -1;
    let j = i + n;
    while (j < line.length) {
      if (line[j] !== "`") {
        j++;
        continue;
      }
      let k = 0;
      while (line[j + k] === "`") k++;
      if (k === n) {
        end = j;
        break;
      }
      j += k;
    }
    if (end === -1) {
      out += line.slice(i, i + n);
      i += n;
      continue;
    }
    out += " ".repeat(end + n - i);
    i = end + n;
  }
  return out;
}

export function indexFootnotes(text: string): FnIndex {
  const refs: FnRef[] = [];
  const defs = new Map<string, FnDef>();
  const uses = new Map<string, FnRef[]>();
  const order: string[] = [];
  const seen = new Set<string>();
  const lineStarts: number[] = [];

  const lines = text.split("\n");
  let pos = 0;
  let fence: string | null = null;
  let inFrontmatter = lines[0] === "---";
  let inComment = false;

  lines.forEach((line, n) => {
    const lineFrom = pos;
    pos += line.length + 1;
    lineStarts.push(lineFrom);

    if (inFrontmatter) {
      if (n > 0 && (line === "---" || line === "...")) inFrontmatter = false;
      return;
    }
    const fm = FENCE_RE.exec(line);
    if (fence) {
      if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length && line.trim() === fm[1]) fence = null;
      return;
    }
    if (fm) {
      fence = fm[1];
      return;
    }
    let masked = maskInlineCode(line);
    // Obsidian comments: %% ... %%, possibly over several lines.
    if (inComment || masked.includes("%%")) {
      let out = "";
      let i = 0;
      while (i < masked.length) {
        const k = masked.indexOf("%%", i);
        const end = k === -1 ? masked.length : k;
        const chunk = masked.slice(i, end);
        out += inComment ? " ".repeat(chunk.length) : chunk;
        if (k === -1) break;
        out += "  ";
        inComment = !inComment;
        i = k + 2;
      }
      masked = out;
    }

    let scanFrom = 0;
    const dm = DEF_RE.exec(masked);
    if (dm) {
      const id = normId(dm[1]);
      if (!defs.has(id)) {
        defs.set(id, {
          id,
          from: lineFrom + dm[0].indexOf("["),
          prefixTo: lineFrom + dm[0].length,
          lineFrom,
          lineTo: lineFrom + line.length,
        });
      }
      scanFrom = dm[0].length;
    }
    const inTable = /^\s*\|/.test(line);
    REF_RE.lastIndex = scanFrom;
    let m: RegExpExecArray | null;
    while ((m = REF_RE.exec(masked))) {
      if (m.index > 0 && masked[m.index - 1] === "\\") continue;
      const id = normId(m[1]);
      const ref: FnRef = { id, from: lineFrom + m.index, to: lineFrom + m.index + m[0].length, lineFrom, inTable };
      refs.push(ref);
      let list = uses.get(id);
      if (!list) uses.set(id, (list = []));
      list.push(ref);
      if (!seen.has(id)) {
        seen.add(id);
        order.push(id);
      }
    }
  });

  return { refs, defs, uses, order, lineStarts };
}

export interface ListedDef {
  id: string;
  /** Position among the note's definitions, as written. */
  pos: number;
}

/**
 * The items of the list Obsidian makes in reading mode, in its order: the definitions
 * that are used, by first use. References without a definition are not counted.
 */
export function renderedList(index: FnIndex): ListedDef[] {
  const written = [...index.defs.keys()];
  return index.order.filter((id) => index.defs.has(id)).map((id) => ({ id, pos: written.indexOf(id) }));
}

/** Index of the line holding offset `pos`. */
export function lineAt(index: FnIndex, pos: number): number {
  const s = index.lineStarts;
  let lo = 0;
  let hi = s.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (s[mid] <= pos) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Strip Markdown syntax for a short plain-text snippet. */
export function plainText(md: string): string {
  return md
    .replace(/\[\^[^\]]+\]/g, "")
    .replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/(\*\*|__|\*|_|~~|==|`)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export interface UseContext {
  /** Heading the reference sits under, or the note's top. */
  section: string;
  /** Plain text just before the reference, shortened from the left. */
  before: string;
}

/** Where a reference is used: its section and the words leading up to it. */
export function useContext(text: string, index: FnIndex, ref: FnRef, maxLen = 64): UseContext {
  const lineNo = lineAt(index, ref.from);
  let section = "";
  for (let n = lineNo - 1; n >= 0; n--) {
    const start = index.lineStarts[n];
    const end = n + 1 < index.lineStarts.length ? index.lineStarts[n + 1] - 1 : text.length;
    const h = /^#{1,6}\s+(.*)$/.exec(text.slice(start, end));
    if (h) {
      section = plainText(h[1]);
      break;
    }
  }

  let raw = text.slice(ref.lineFrom, ref.from);
  if (ref.inTable) {
    // Only the cell holding the reference.
    const cells = raw.split(/(?<!\\)\|/);
    raw = cells[cells.length - 1];
    if (section) section += " · table";
  } else {
    raw = raw.replace(/^\s*(>\s*)*([-*+]\s+(\[.\]\s+)?|\d+[.)]\s+)?/, "");
  }
  let before = plainText(raw);
  if (before.length > maxLen) {
    before = before.slice(before.length - maxLen);
    const sp = before.indexOf(" ");
    if (sp !== -1 && sp < 20) before = before.slice(sp + 1);
    before = "…" + before;
  }
  return { section, before };
}
