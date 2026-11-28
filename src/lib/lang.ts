import { softIcon, type IconName } from "./icons";

interface FileKind {
  icon: IconName;
  color: string;
}

// Colours are muted so the tree reads as text first; hue only hints at type.
const C = {
  blue: "#7fbef2",
  sky: "#6cc9d8",
  yellow: "#dcc27a",
  orange: "#e3965f",
  red: "#ef7470",
  green: "#8ccb98",
  purple: "#b9a3f0",
  pink: "#e08fb8",
  grey: "var(--text-3)",
};

const BY_EXT: Record<string, FileKind> = {
  ts: { icon: "fileCode", color: C.blue },
  tsx: { icon: "fileCode", color: C.blue },
  js: { icon: "fileCode", color: C.yellow },
  jsx: { icon: "fileCode", color: C.yellow },
  mjs: { icon: "fileCode", color: C.yellow },
  cjs: { icon: "fileCode", color: C.yellow },
  rs: { icon: "fileCode", color: C.orange },
  py: { icon: "fileCode", color: C.sky },
  go: { icon: "fileCode", color: C.sky },
  java: { icon: "fileCode", color: C.red },
  kt: { icon: "fileCode", color: C.purple },
  cs: { icon: "fileCode", color: C.purple },
  c: { icon: "fileCode", color: C.blue },
  h: { icon: "fileCode", color: C.purple },
  cpp: { icon: "fileCode", color: C.blue },
  hpp: { icon: "fileCode", color: C.purple },
  swift: { icon: "fileCode", color: C.orange },
  rb: { icon: "fileCode", color: C.red },
  php: { icon: "fileCode", color: C.purple },
  lua: { icon: "fileCode", color: C.blue },
  dart: { icon: "fileCode", color: C.sky },
  html: { icon: "code", color: C.orange },
  htm: { icon: "code", color: C.orange },
  vue: { icon: "code", color: C.green },
  svelte: { icon: "code", color: C.orange },
  xml: { icon: "code", color: C.orange },
  css: { icon: "hash", color: C.blue },
  scss: { icon: "hash", color: C.pink },
  less: { icon: "hash", color: C.blue },
  json: { icon: "fileJson", color: C.yellow },
  jsonc: { icon: "fileJson", color: C.yellow },
  toml: { icon: "fileCog", color: C.grey },
  yaml: { icon: "fileCog", color: C.purple },
  yml: { icon: "fileCog", color: C.purple },
  ini: { icon: "fileCog", color: C.grey },
  env: { icon: "lock", color: C.yellow },
  lock: { icon: "lock", color: C.grey },
  md: { icon: "book", color: C.sky },
  mdx: { icon: "book", color: C.sky },
  txt: { icon: "fileText", color: C.grey },
  log: { icon: "fileText", color: C.grey },
  csv: { icon: "fileText", color: C.green },
  sql: { icon: "database", color: C.pink },
  sh: { icon: "fileShell", color: C.green },
  bash: { icon: "fileShell", color: C.green },
  ps1: { icon: "fileShell", color: C.blue },
  bat: { icon: "fileShell", color: C.green },
  cmd: { icon: "fileShell", color: C.green },
  png: { icon: "fileImage", color: C.purple },
  jpg: { icon: "fileImage", color: C.purple },
  jpeg: { icon: "fileImage", color: C.purple },
  gif: { icon: "fileImage", color: C.purple },
  svg: { icon: "fileImage", color: C.orange },
  ico: { icon: "fileImage", color: C.purple },
  webp: { icon: "fileImage", color: C.purple },
  zip: { icon: "archive", color: C.grey },
  gz: { icon: "archive", color: C.grey },
  ttf: { icon: "fileType", color: C.grey },
  woff: { icon: "fileType", color: C.grey },
  woff2: { icon: "fileType", color: C.grey },
};

const BY_NAME: Record<string, FileKind> = {
  "package.json": { icon: "package", color: C.green },
  "cargo.toml": { icon: "package", color: C.orange },
  dockerfile: { icon: "fileCog", color: C.sky },
  ".gitignore": { icon: "fileCog", color: C.orange },
  license: { icon: "fileText", color: C.yellow },
};

export function fileKind(name: string): FileKind {
  const lower = name.toLowerCase();
  if (BY_NAME[lower]) return BY_NAME[lower];
  const ext = lower.includes(".") ? lower.split(".").pop()! : "";
  return BY_EXT[ext] ?? { icon: "fileText", color: C.grey };
}

export function fileIcon(name: string): SVGElement {
  const k = fileKind(name);
  return softIcon(k.icon, k.color);
}

export function folderIcon(open: boolean): SVGElement {
  return softIcon(open ? "folderOpen" : "folder", "var(--accent)");
}
