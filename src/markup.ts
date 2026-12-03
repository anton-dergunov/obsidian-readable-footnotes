// The DOM every mode shares, so one stylesheet styles Live Preview, tables and reading mode alike.
// Which parts show (comma, brackets, ↩ links) is decided in CSS by classes on <body>.

/** Letters that tell several ↩ links apart: a, b, … z, aa, ab, … */
export function backLetter(k: number): string {
  let s = "";
  k += 1;
  while (k > 0) {
    k -= 1;
    s = String.fromCharCode(97 + (k % 26)) + s;
    k = Math.floor(k / 26);
  }
  return s;
}

/** A marker: span.rf-ref > [span.rf-sep] a.rf-link */
export function markerEl(
  doc: Document,
  id: string,
  opts: { sep?: boolean; missing?: boolean; flash?: boolean } = {},
): HTMLElement {
  const span = doc.createElement("span");
  span.className = "rf-ref";
  if (opts.missing) span.classList.add("rf-missing");
  if (opts.flash) span.classList.add("rf-flash");
  span.dataset.rfId = id;
  if (opts.sep) span.append(sepEl(doc));
  const a = doc.createElement("a");
  a.className = "rf-link";
  a.textContent = id;
  a.setAttribute("role", "link");
  a.setAttribute("aria-label", opts.missing ? `Reference ${id} (no definition)` : `Reference ${id}`);
  span.append(a);
  return span;
}

export function sepEl(doc: Document): HTMLElement {
  const sep = doc.createElement("span");
  sep.className = "rf-sep";
  sep.textContent = ",";
  return sep;
}

/** The number in front of a definition: span.rf-num > a.rf-num-link */
export function numberEl(doc: Document, id: string, label: string, uses: number): HTMLElement {
  const span = doc.createElement("span");
  span.className = "rf-num";
  span.dataset.rfId = id;
  const a = doc.createElement("a");
  a.className = "rf-num-link";
  a.textContent = label;
  if (uses === 0) {
    span.classList.add("rf-unused");
    a.setAttribute("aria-label", `Reference ${label} is not used in this note`);
  } else {
    a.setAttribute("role", "button");
    a.setAttribute(
      "aria-label",
      uses === 1 ? `Back to where reference ${label} is used` : `Reference ${label} is used in ${uses} places`,
    );
  }
  span.append(a);
  return span;
}

/** The ↩ links after a definition: span.rf-backs > a.rf-back × uses */
export function backsEl(doc: Document, id: string, uses: number): HTMLElement {
  const span = doc.createElement("span");
  span.className = "rf-backs";
  span.dataset.rfId = id;
  for (let k = 0; k < uses; k++) {
    const a = doc.createElement("a");
    a.className = "rf-back";
    a.dataset.rfK = String(k);
    a.textContent = "↩︎";
    a.setAttribute("aria-label", uses > 1 ? `Back to use ${backLetter(k)}` : "Back to where it is used");
    if (uses > 1) {
      const sup = doc.createElement("sup");
      sup.textContent = backLetter(k);
      a.append(sup);
    }
    span.append(a);
  }
  return span;
}
