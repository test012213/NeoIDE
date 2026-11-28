type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown> & {
  class?: string;
  style?: string;
  dataset?: Record<string, string>;
};

/** Tiny element factory: h("button", { class: "btn", onclick }, "Save"). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props | null = null,
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "class") el.className = String(value);
      else if (key === "style") el.setAttribute("style", String(value));
      else if (key === "dataset") Object.assign(el.dataset, value);
      else if (key.startsWith("on") && typeof value === "function") {
        el.addEventListener(key.slice(2), value as EventListener);
      } else if (key in el && typeof value !== "string") {
        (el as unknown as Record<string, unknown>)[key] = value;
      } else {
        el.setAttribute(key, value === true ? "" : String(value));
      }
    }
  }
  append(el, children);
  return el;
}

export function append(el: Element, children: (Child | Child[])[]): void {
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(typeof c === "string" ? document.createTextNode(c) : c);
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.firstChild.remove();
}

export function basename(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

export function dirname(path: string): string {
  const i = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return i > 0 ? path.slice(0, i) : path;
}

export function joinPath(dir: string, name: string): string {
  return dir.replace(/[\\/]+$/, "") + "\\" + name;
}

/** Path relative to root with forward slashes, or the original path if outside root. */
export function relPath(root: string | null, path: string): string {
  if (!root) return path;
  const r = root.replace(/[\\/]+$/, "").toLowerCase();
  if (path.toLowerCase().startsWith(r + "\\") || path.toLowerCase().startsWith(r + "/")) {
    return path.slice(r.length + 1).replace(/\\/g, "/");
  }
  return path;
}

export function samePath(a: string, b: string): boolean {
  return a.replace(/\//g, "\\").toLowerCase() === b.replace(/\//g, "\\").toLowerCase();
}

export function isInside(path: string, dir: string): boolean {
  const p = path.replace(/\//g, "\\").toLowerCase();
  const d = dir.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
  return p === d || p.startsWith(d + "\\");
}

export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  let t: number | undefined;
  return (...args: A) => {
    clearTimeout(t);
    t = window.setTimeout(() => fn(...args), ms);
  };
}

/** Wires a drag handle to resize something along one axis. */
export function makeSash(
  sash: HTMLElement,
  axis: "x" | "y",
  onMove: (delta: number, start: number) => void,
  getStart: () => number,
  onEnd?: () => void,
): void {
  sash.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const origin = axis === "x" ? e.clientX : e.clientY;
    const start = getStart();
    sash.setPointerCapture(e.pointerId);
    sash.classList.add("dragging");
    document.body.classList.add(axis === "x" ? "resizing-v" : "resizing-h");
    const move = (ev: PointerEvent) => onMove((axis === "x" ? ev.clientX : ev.clientY) - origin, start);
    const up = () => {
      sash.removeEventListener("pointermove", move);
      sash.removeEventListener("pointerup", up);
      sash.classList.remove("dragging");
      document.body.classList.remove("resizing-v", "resizing-h");
      onEnd?.();
    };
    sash.addEventListener("pointermove", move);
    sash.addEventListener("pointerup", up);
  });
}
