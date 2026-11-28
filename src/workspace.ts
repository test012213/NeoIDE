import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { app } from "./app";
import { api, errorText } from "./lib/api";
import { basename, debounce } from "./lib/dom";
import { toast } from "./lib/overlays";
import { bus, pushRecent, state, updateSettings } from "./lib/store";

let fileList: string[] | null = null;

export async function openFolder(path: string): Promise<void> {
  if (!(await api.exists(path))) {
    toast(`${path} no longer exists. It was removed from recent folders.`, "error");
    updateSettings({ recent: state.settings.recent.filter((r) => r !== path) });
    return;
  }
  if (state.root && app.editor.dirtyTabs().length && !(await app.editor.closeAll())) return;
  state.root = path;
  fileList = null;
  pushRecent(path);
  bus.emit("root", path);
  void getCurrentWindow().setTitle(`${basename(path)} — NeoIDE`);
  try {
    await api.watch(path);
  } catch (e) {
    toast(`Live file updates are off for this folder. ${errorText(e)}`, "error");
  }
  await refreshGit();
}

export function closeFolder(): void {
  void app.editor.closeAll().then((ok) => {
    if (!ok) return;
    state.root = null;
    state.git = null;
    fileList = null;
    bus.emit("root", null);
    bus.emit("git", null);
    void getCurrentWindow().setTitle("NeoIDE");
  });
}

export async function refreshGit(): Promise<void> {
  if (!state.root) return;
  try {
    state.git = await api.gitStatus(state.root);
  } catch {
    state.git = null;
  }
  bus.emit("git", state.git);
}

/** All file paths in the workspace (relative), cached until something changes. */
export async function workspaceFiles(): Promise<string[]> {
  if (!state.root) return [];
  if (!fileList) fileList = await api.listFiles(state.root);
  return fileList;
}

const gitSoon = debounce(() => void refreshGit(), 400);

export async function initWorkspaceEvents(): Promise<void> {
  await listen<{ dirs: string[]; files: string[]; git: boolean }>("fs-changed", ({ payload }) => {
    if (payload.dirs.length) {
      fileList = null;
      void app.explorer.refreshDirs(payload.dirs);
    }
    if (payload.files.length) void app.editor.syncFromDisk(payload.files);
    gitSoon();
  });
  bus.on("file-saved", () => gitSoon());
}
