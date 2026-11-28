import { invoke } from "@tauri-apps/api/core";

export interface Entry {
  name: string;
  path: string;
  is_dir: boolean;
}

export interface FileContent {
  text: string;
  binary: boolean;
  too_large: boolean;
}

export interface SearchOptions {
  query: string;
  isRegex: boolean;
  caseSensitive: boolean;
  wholeWord: boolean;
}

export interface LineMatch {
  line: number;
  start: number;
  end: number;
  text: string;
}

export interface FileMatches {
  path: string;
  rel: string;
  matches: LineMatch[];
}

export interface GitFile {
  path: string;
  index: string;
  worktree: string;
}

export interface GitStatus {
  branch: string;
  upstream: string | null;
  ahead: number;
  behind: number;
  files: GitFile[];
}

export interface Shell {
  id: string;
  name: string;
  path: string;
}

/** Typed wrappers over the Rust commands in src-tauri/src. */
export const api = {
  startupPath: () => invoke<string | null>("startup_path"),

  readDir: (path: string) => invoke<Entry[]>("read_dir", { path }),
  readFile: (path: string) => invoke<FileContent>("read_file", { path }),
  writeFile: (path: string, content: string) => invoke<void>("write_file", { path, content }),
  createFile: (path: string) => invoke<void>("create_file", { path }),
  createDir: (path: string) => invoke<void>("create_dir", { path }),
  rename: (from: string, to: string) => invoke<void>("rename_path", { from, to }),
  remove: (path: string) => invoke<void>("delete_path", { path }),
  exists: (path: string) => invoke<boolean>("path_exists", { path }),
  listFiles: (root: string) => invoke<string[]>("list_files", { root }),
  reveal: (path: string) => invoke<void>("reveal_in_explorer", { path }),
  watch: (root: string) => invoke<void>("watch_root", { root }),

  search: (root: string, options: SearchOptions) =>
    invoke<{ files: FileMatches[]; truncated: boolean }>("search_in_files", { root, options }),
  replace: (root: string, options: SearchOptions, replacement: string) =>
    invoke<number>("replace_in_files", { root, options, replacement }),

  shells: () => invoke<Shell[]>("list_shells"),
  ptySpawn: (shell: string | null, cwd: string | null, cols: number, rows: number) =>
    invoke<number>("pty_spawn", { shell, cwd, cols, rows }),
  ptyWrite: (id: number, data: string) => invoke<void>("pty_write", { id, data }),
  ptyResize: (id: number, cols: number, rows: number) => invoke<void>("pty_resize", { id, cols, rows }),
  ptyKill: (id: number) => invoke<void>("pty_kill", { id }),

  gitStatus: (root: string) => invoke<GitStatus | null>("git_status", { root }),
  gitShowHead: (root: string, rel: string) => invoke<string>("git_show_head", { root, rel }),
  gitStage: (root: string, paths: string[]) => invoke<void>("git_stage", { root, paths }),
  gitUnstage: (root: string, paths: string[]) => invoke<void>("git_unstage", { root, paths }),
  gitDiscard: (root: string, paths: string[]) => invoke<void>("git_discard", { root, paths }),
  gitCommit: (root: string, message: string) => invoke<void>("git_commit", { root, message }),
  gitInit: (root: string) => invoke<void>("git_init", { root }),
  gitBranches: (root: string) => invoke<string[]>("git_branches", { root }),
  gitCheckout: (root: string, branch: string, create: boolean) =>
    invoke<void>("git_checkout", { root, branch, create }),
  gitPull: (root: string) => invoke<string>("git_pull", { root }),
  gitPush: (root: string) => invoke<string>("git_push", { root }),
};

export function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return JSON.stringify(e);
}
