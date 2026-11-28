export interface FuzzyMatch {
  score: number;
  indices: number[];
}

/**
 * Subsequence match favouring consecutive runs, word starts and matches in the
 * file name over the folder path. Returns null when `query` isn't contained.
 */
export function fuzzy(query: string, target: string): FuzzyMatch | null {
  if (!query) return { score: 0, indices: [] };
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  const nameStart = Math.max(t.lastIndexOf("/"), t.lastIndexOf("\\")) + 1;
  const indices: number[] = [];
  let score = 0;
  let ti = 0;
  let prev = -2;
  for (const ch of q) {
    if (ch === " ") continue;
    const found = t.indexOf(ch, ti);
    if (found === -1) return null;
    let s = 1;
    if (found === prev + 1) s += 5;
    const before = target[found - 1];
    if (found === 0 || before === "/" || before === "\\" || before === "-" || before === "_" || before === "." || before === " ") s += 4;
    else if (target[found] !== t[found] && before === before?.toLowerCase()) s += 3;
    if (found >= nameStart) s += 2;
    score += s;
    indices.push(found);
    prev = found;
    ti = found + 1;
  }
  score -= target.length * 0.02;
  return { score, indices };
}

export function highlight(text: string, indices: number[]): DocumentFragment {
  const frag = document.createDocumentFragment();
  const set = new Set(indices);
  let run = "";
  let bold = false;
  const flush = () => {
    if (!run) return;
    if (bold) {
      const b = document.createElement("b");
      b.textContent = run;
      frag.append(b);
    } else frag.append(run);
    run = "";
  };
  for (let i = 0; i < text.length; i++) {
    const isHit = set.has(i);
    if (isHit !== bold) {
      flush();
      bold = isHit;
    }
    run += text[i];
  }
  flush();
  return frag;
}
