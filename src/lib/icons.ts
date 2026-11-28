import {
  createElement,
  type IconNode,
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpen,
  Braces,
  CaseSensitive,
  Check,
  ChevronRight,
  ChevronsDownUp,
  CircleCheck,
  CircleX,
  Code,
  Copy,
  Database,
  ExternalLink,
  FileArchive,
  FileBraces,
  FileCode,
  FileCog,
  FileImage,
  FilePlus,
  FileTerminal,
  FileText,
  FileType,
  Files,
  FolderOpen,
  FolderPlus,
  GitBranch,
  GitCommitHorizontal,
  GitCompare,
  Hash,
  Info,
  Keyboard,
  Lock,
  Minus,
  Package,
  Palette,
  PanelBottom,
  PanelLeft,
  Plus,
  RefreshCw,
  Regex,
  Replace,
  ReplaceAll,
  Search,
  Settings,
  SquareTerminal,
  Terminal,
  Trash2,
  TriangleExclamationPoint,
  Undo2,
  WholeWord,
  X,
  Folder,
  Rows2,
  ChevronDown,
  Play,
  Square,
  Menu,
  Hammer,
  FlaskConical,
} from "lucide";

export const I = {
  arrowDown: ArrowDownToLine,
  arrowUp: ArrowUpFromLine,
  book: BookOpen,
  braces: Braces,
  caseSensitive: CaseSensitive,
  check: Check,
  chevron: ChevronRight,
  collapse: ChevronsDownUp,
  ok: CircleCheck,
  error: CircleX,
  code: Code,
  copy: Copy,
  database: Database,
  external: ExternalLink,
  archive: FileArchive,
  fileJson: FileBraces,
  fileCode: FileCode,
  fileCog: FileCog,
  fileImage: FileImage,
  filePlus: FilePlus,
  fileShell: FileTerminal,
  fileText: FileText,
  fileType: FileType,
  files: Files,
  folder: Folder,
  folderOpen: FolderOpen,
  folderPlus: FolderPlus,
  branch: GitBranch,
  commit: GitCommitHorizontal,
  diff: GitCompare,
  hash: Hash,
  info: Info,
  keyboard: Keyboard,
  lock: Lock,
  minus: Minus,
  package: Package,
  palette: Palette,
  panelBottom: PanelBottom,
  panelLeft: PanelLeft,
  plus: Plus,
  refresh: RefreshCw,
  regex: Regex,
  replace: Replace,
  replaceAll: ReplaceAll,
  search: Search,
  settings: Settings,
  terminalSquare: SquareTerminal,
  terminal: Terminal,
  trash: Trash2,
  warning: TriangleExclamationPoint,
  undo: Undo2,
  wholeWord: WholeWord,
  close: X,
  split: Rows2,
  chevronDown: ChevronDown,
  play: Play,
  stop: Square,
  menu: Menu,
  build: Hammer,
  test: FlaskConical,
} satisfies Record<string, IconNode>;

export type IconName = keyof typeof I;

export function icon(name: IconName, cls = "icon"): SVGElement {
  const el = createElement(I[name]);
  el.setAttribute("class", cls);
  el.setAttribute("aria-hidden", "true");
  return el;
}

/** A softer, "filled" variant: the outline plus a faint tint inside the shape. */
export function softIcon(name: IconName, color: string, cls = "file-icon"): SVGElement {
  const el = icon(name, cls);
  el.style.color = color;
  el.setAttribute("fill", "currentColor");
  el.setAttribute("fill-opacity", "0.16");
  return el;
}

const BADGE_HUES = ["#f2b45f", "#ee979c", "#b8d08c", "#8fc8da", "#caa6e6", "#94d4c1", "#e8a8d2"];

/** Project badge with initials, like JetBrains IDEs: colour is stable per name. */
export function projectBadge(name: string, size: "sm" | "lg" = "sm"): HTMLElement {
  const words = name.replace(/[-_.]+/g, " ").trim().split(/\s+|(?=[A-Z][a-z])/).filter(Boolean);
  const initials = ((words[0]?.[0] ?? "?") + (words[1]?.[0] ?? words[0]?.[1] ?? "")).toUpperCase();
  // FNV-1a: similar names still land on different hues.
  let hash = 2166136261;
  for (const ch of name.toLowerCase()) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0x5bd1e995);
  hash = (hash ^ (hash >>> 15)) >>> 0;
  const el = document.createElement("span");
  el.className = `project-badge ${size}`;
  el.textContent = initials;
  el.style.setProperty("--badge", BADGE_HUES[hash % BADGE_HUES.length]);
  el.setAttribute("aria-hidden", "true");
  return el;
}

/** The NeoIDE mark: an N finished by a text caret, in the theme's accent. */
export function logo(): SVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 1024 1024");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("neo-mark");
  svg.innerHTML =
    '<path d="M318 724 V336 L626 724" fill="none" stroke="var(--accent)" stroke-width="120" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<rect class="mark-caret" x="664" y="292" width="96" height="444" rx="48" fill="var(--accent)"/>';
  return svg;
}

/** Windows 11 caption glyphs, drawn to match the system's 10px hairlines. */
export function captionGlyph(kind: "min" | "max" | "restore" | "close"): SVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 10 10");
  svg.setAttribute("aria-hidden", "true");
  const shapes: Record<typeof kind, string> = {
    min: '<path d="M0 5.5h10" stroke="currentColor" stroke-width="1"/>',
    max: '<rect x="0.5" y="0.5" width="9" height="9" rx="1.5" fill="none" stroke="currentColor"/>',
    restore:
      '<rect x="0.5" y="2.5" width="7" height="7" rx="1.2" fill="none" stroke="currentColor"/><path d="M2.5 2.5V1.8A1.3 1.3 0 0 1 3.8.5h4.4a1.3 1.3 0 0 1 1.3 1.3v4.4a1.3 1.3 0 0 1-1.3 1.3H7.5" fill="none" stroke="currentColor"/>',
    close: '<path d="M0.5 0.5l9 9M9.5 0.5l-9 9" stroke="currentColor" stroke-width="1"/>',
  };
  svg.innerHTML = shapes[kind];
  return svg;
}
