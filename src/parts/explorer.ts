import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { app } from "../app";
import { api, errorText, type Entry } from "../lib/api";
import { h, clear, basename, dirname, joinPath, relPath, samePath, isInside } from "../lib/dom";
import { icon } from "../lib/icons";
import { fileIcon, folderIcon } from "../lib/lang";
import { dialog, iconButton, showMenu, toast } from "../lib/overlays";
import { bus, state } from "../lib/store";
import { openFolder } from "../workspace";

interface Row {
  entry: Entry;
  depth: number;
}

type Pending = { dir: string; kind: "file" | "folder" } | null;

const key = (p: string) => p.toLowerCase();

export class Explorer {
  readonly el: HTMLElement;
  private title: HTMLElement;
  private body: HTMLElement;
  private tree: HTMLElement;
  private children = new Map<string, Entry[]>();
  private expanded = new Set<string>();
  private selected: string | null = null;
  private rows: Row[] = [];
  private pending: Pending = null;
  private renaming: string | null = null;
  private gitMarks = new Map<string, string>();
  private dragPath: string | null = null;

  constructor() {
    this.title = h("h2", { class: "view-title" }, "Explorer");
    this.tree = h("div", { class: "tree", role: "tree", tabindex: "0", "aria-label": "Files" });
    this.body = h("div", { class: "view-body" });
    this.el = h(
      "section",
      { class: "view", "aria-label": "Explorer" },
      h(
        "header",
        { class: "view-head" },
        this.title,
        iconButton("filePlus", "New file", () => this.startCreate("file")),
        iconButton("folderPlus", "New folder", () => this.startCreate("folder")),
        iconButton("refresh", "Refresh explorer", () => this.refreshAll()),
        iconButton("collapse", "Collapse folders", () => this.collapseAll()),
      ),
      this.body,
    );
    this.tree.addEventListener("keydown", (e) => this.onKey(e));
    this.tree.addEventListener("contextmenu", (e) => {
      if (e.target === this.tree && state.root) {
        e.preventDefault();
        this.menuFor({ name: basename(state.root), path: state.root, is_dir: true }, e.clientX, e.clientY);
      }
    });
    bus.on("root", () => void this.reset());
    bus.on("git", () => this.computeGitMarks());
    bus.on("active-file", (p) => p && this.reveal(p, false));
    this.renderEmpty();
  }

  /* ---------------- Data ---------------- */

  private async reset(): Promise<void> {
    this.children.clear();
    this.expanded.clear();
    this.selected = null;
    if (!state.root) return this.renderEmpty();
    this.title.textContent = basename(state.root);
    this.expanded.add(key(state.root));
    await this.load(state.root);
    clear(this.body);
    this.body.append(this.tree);
    this.render();
  }

  private async load(dir: string): Promise<void> {
    try {
      this.children.set(key(dir), await api.readDir(dir));
    } catch (e) {
      this.children.set(key(dir), []);
      toast(`Couldn't read ${basename(dir)}. ${errorText(e)}`, "error");
    }
  }

  /** Called by the file watcher: reload only folders that are currently loaded. */
  async refreshDirs(dirs: string[]): Promise<void> {
    const loaded = dirs.filter((d) => this.children.has(key(d)));
    if (!loaded.length) return;
    await Promise.all(loaded.map((d) => this.load(d)));
    this.render();
  }

  async refreshAll(): Promise<void> {
    if (!state.root) return;
    await Promise.all([...this.children.keys()].map(async (k) => {
      const dir = this.findDirByKey(k);
      if (dir) await this.load(dir);
    }));
    this.render();
  }

  private findDirByKey(k: string): string | null {
    if (state.root && key(state.root) === k) return state.root;
    for (const list of this.children.values()) {
      const hit = list.find((e) => key(e.path) === k);
      if (hit) return hit.path;
    }
    return null;
  }

  private collapseAll(): void {
    if (!state.root) return;
    this.expanded = new Set([key(state.root)]);
    this.render();
  }

  private computeGitMarks(): void {
    this.gitMarks.clear();
    const g = state.git;
    if (g && state.root) {
      for (const f of g.files) {
        const x = f.index.trim();
        const y = f.worktree.trim();
        const mark = x === "?" || y === "?" ? "U" : y === "D" || x === "D" ? "D" : x === "A" ? "A" : "M";
        const full = joinPath(state.root, f.path.replace(/\//g, "\\"));
        this.gitMarks.set(key(full), mark);
        let d = dirname(full);
        while (d.length > state.root.length && isInside(d, state.root)) {
          if (!this.gitMarks.has(key(d))) this.gitMarks.set(key(d), "dir");
          d = dirname(d);
        }
      }
    }
    if (state.root) this.render();
  }

  /* ---------------- Actions ---------------- */

  private targetDir(): string | null {
    if (!state.root) return null;
    if (!this.selected) return state.root;
    const row = this.rows.find((r) => samePath(r.entry.path, this.selected!));
    if (!row) return state.root;
    return row.entry.is_dir ? row.entry.path : dirname(row.entry.path);
  }

  async startCreate(kind: "file" | "folder", dir = this.targetDir()): Promise<void> {
    if (!dir) {
      if (kind === "file") app.editor.newUntitled();
      return;
    }
    if (!this.expanded.has(key(dir))) {
      this.expanded.add(key(dir));
      if (!this.children.has(key(dir))) await this.load(dir);
    }
    this.pending = { dir, kind };
    this.renaming = null;
    this.render();
  }

  private async commitCreate(name: string): Promise<void> {
    const p = this.pending;
    this.pending = null;
    if (!p || !name.trim()) return this.render();
    const target = joinPath(p.dir, name.trim().replace(/\//g, "\\"));
    try {
      if (p.kind === "file") await api.createFile(target);
      else await api.createDir(target);
    } catch (e) {
      toast(`Couldn't create ${name}. ${errorText(e)}`, "error");
      return this.render();
    }
    await this.load(dirname(target));
    if (!samePath(dirname(target), p.dir)) await this.load(p.dir);
    this.selected = target;
    this.render();
    if (p.kind === "file") void app.editor.open(target);
  }

  private async commitRename(entry: Entry, name: string): Promise<void> {
    this.renaming = null;
    const trimmed = name.trim();
    if (!trimmed || trimmed === entry.name) return this.render();
    const target = joinPath(dirname(entry.path), trimmed);
    try {
      await api.rename(entry.path, target);
    } catch (e) {
      toast(`Couldn't rename ${entry.name}. ${errorText(e)}`, "error");
      return this.render();
    }
    app.editor.pathRenamed(entry.path, target);
    await this.load(dirname(entry.path));
    this.selected = target;
    this.render();
    this.tree.focus();
  }

  async remove(entry: Entry): Promise<void> {
    const ok = await dialog(
      `Move "${entry.name}" to the Recycle Bin?`,
      entry.is_dir ? "The folder and everything in it can be restored from the Recycle Bin." : "You can restore it from the Recycle Bin.",
      [
        { label: "Cancel", value: false },
        { label: "Move to Recycle Bin", value: true, kind: "danger" },
      ],
      false,
    );
    if (!ok) return;
    try {
      await api.remove(entry.path);
    } catch (e) {
      toast(`Couldn't delete ${entry.name}. ${errorText(e)}`, "error");
      return;
    }
    await app.editor.pathDeleted(entry.path);
    await this.load(dirname(entry.path));
    this.selected = null;
    this.render();
  }

  private async move(from: string, toDir: string): Promise<void> {
    if (samePath(dirname(from), toDir) || isInside(toDir, from)) return;
    const target = joinPath(toDir, basename(from));
    try {
      await api.rename(from, target);
    } catch (e) {
      toast(`Couldn't move ${basename(from)}. ${errorText(e)}`, "error");
      return;
    }
    app.editor.pathRenamed(from, target);
    await Promise.all([this.load(dirname(from)), this.load(toDir)]);
    this.selected = target;
    this.render();
  }

  async reveal(path: string, focus = true): Promise<void> {
    if (!state.root || !isInside(path, state.root)) return;
    let d = dirname(path);
    const chain: string[] = [];
    while (d.length >= state.root.length && isInside(d, state.root)) {
      chain.unshift(d);
      if (samePath(d, state.root)) break;
      d = dirname(d);
    }
    for (const dir of chain) {
      this.expanded.add(key(dir));
      if (!this.children.has(key(dir))) await this.load(dir);
    }
    this.selected = path;
    this.render();
    this.tree.querySelector<HTMLElement>(".tree-row.selected")?.scrollIntoView({ block: "nearest" });
    if (focus) this.tree.focus();
  }

  private async toggle(entry: Entry, open?: boolean): Promise<void> {
    const k = key(entry.path);
    const willOpen = open ?? !this.expanded.has(k);
    if (willOpen) {
      this.expanded.add(k);
      if (!this.children.has(k)) await this.load(entry.path);
    } else this.expanded.delete(k);
    this.render();
  }

  private activateRow(entry: Entry, preview: boolean): void {
    this.selected = entry.path;
    if (entry.is_dir) void this.toggle(entry);
    else {
      this.render();
      void app.editor.open(entry.path, { preview, focus: !preview });
    }
  }

  /* ---------------- Rendering ---------------- */

  private renderEmpty(): void {
    this.title.textContent = "Explorer";
    clear(this.body);
    this.body.append(
      h(
        "div",
        { class: "empty" },
        h("h3", null, "No folder open"),
        h("p", null, "Open a folder to browse its files, search across them and use source control."),
        h("button", { class: "btn primary block", onclick: () => pickFolder() }, "Open folder"),
      ),
    );
  }

  private flatten(dir: string, depth: number, out: Row[]): void {
    for (const entry of this.children.get(key(dir)) ?? []) {
      out.push({ entry, depth });
      if (entry.is_dir && this.expanded.has(key(entry.path))) this.flatten(entry.path, depth + 1, out);
    }
  }

  render(): void {
    if (!state.root) return;
    const rows: Row[] = [];
    this.flatten(state.root, 0, rows);
    this.rows = rows;
    const frag = document.createDocumentFragment();

    const pendingRow = (depth: number) => {
      const input = h("input", { class: "rename", "aria-label": this.pending!.kind === "file" ? "New file name" : "New folder name", spellcheck: false });
      this.wireInput(input, (v) => void this.commitCreate(v), () => {
        this.pending = null;
        this.render();
      });
      queueMicrotask(() => input.focus());
      return h(
        "div",
        { class: "tree-row", style: `--depth:${depth}` },
        h("span", { class: "twisty none" }),
        this.pending!.kind === "file" ? icon("fileText", "file-icon") : folderIcon(false),
        input,
      );
    };

    if (this.pending && samePath(this.pending.dir, state.root)) frag.append(pendingRow(0));

    rows.forEach((row, i) => {
      frag.append(this.renderRow(row, i));
      if (this.pending && row.entry.is_dir && samePath(this.pending.dir, row.entry.path)) frag.append(pendingRow(row.depth + 1));
    });
    clear(this.tree);
    this.tree.append(frag);
    if (!rows.length && !this.pending) {
      this.tree.append(h("div", { class: "empty" }, h("p", null, "This folder is empty."), h("button", { class: "btn", onclick: () => this.startCreate("file") }, "New file")));
    }
    const sel = this.tree.querySelector(".tree-row.selected");
    if (sel) this.tree.setAttribute("aria-activedescendant", sel.id);
  }

  private renderRow(row: Row, i: number): HTMLElement {
    const { entry, depth } = row;
    const open = entry.is_dir && this.expanded.has(key(entry.path));
    const selected = !!this.selected && samePath(this.selected, entry.path);
    const mark = this.gitMarks.get(key(entry.path));
    const nameEl: HTMLElement =
      this.renaming && samePath(this.renaming, entry.path)
        ? this.renameInput(entry)
        : h("span", { class: "name" }, entry.name);
    const el = h(
      "div",
      {
        id: `tr-${i}`,
        class: `tree-row${open ? " open" : ""}${selected ? " selected focused" : ""}`,
        role: "treeitem",
        "aria-level": String(depth + 1),
        "aria-selected": String(selected),
        "aria-expanded": entry.is_dir ? String(open) : undefined,
        style: `--depth:${depth}`,
        draggable: "true",
        dataset: mark ? { git: mark } : {},
      },
      entry.is_dir ? icon("chevron", "twisty") : h("span", { class: "twisty none" }),
      entry.is_dir ? folderIcon(open) : fileIcon(entry.name),
      nameEl,
      mark && mark !== "dir" ? h("span", { class: "git-mark", "aria-label": gitLabel(mark) }, mark) : null,
    );
    el.addEventListener("click", () => this.activateRow(entry, true));
    el.addEventListener("dblclick", () => {
      if (!entry.is_dir) void app.editor.open(entry.path, { preview: false });
    });
    el.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.selected = entry.path;
      this.render();
      this.menuFor(entry, e.clientX, e.clientY);
    });
    el.addEventListener("dragstart", (e) => {
      this.dragPath = entry.path;
      e.dataTransfer?.setData("text/plain", entry.path);
    });
    const dropDir = entry.is_dir ? entry.path : dirname(entry.path);
    el.addEventListener("dragover", (e) => {
      if (!this.dragPath) return;
      e.preventDefault();
      el.classList.add("drop-target");
    });
    el.addEventListener("dragleave", () => el.classList.remove("drop-target"));
    el.addEventListener("drop", (e) => {
      e.preventDefault();
      el.classList.remove("drop-target");
      if (this.dragPath) void this.move(this.dragPath, dropDir);
      this.dragPath = null;
    });
    return el;
  }

  private renameInput(entry: Entry): HTMLInputElement {
    const input = h("input", { class: "rename", value: entry.name, "aria-label": `Rename ${entry.name}`, spellcheck: false });
    this.wireInput(input, (v) => void this.commitRename(entry, v), () => {
      this.renaming = null;
      this.render();
      this.tree.focus();
    });
    queueMicrotask(() => {
      input.focus();
      const dot = entry.is_dir ? -1 : entry.name.lastIndexOf(".");
      input.setSelectionRange(0, dot > 0 ? dot : entry.name.length);
    });
    return input;
  }

  private wireInput(input: HTMLInputElement, commit: (v: string) => void, cancel: () => void): void {
    let done = false;
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        done = true;
        commit(input.value);
      } else if (e.key === "Escape") {
        done = true;
        cancel();
      }
    });
    input.addEventListener("blur", () => {
      if (!done) {
        done = true;
        commit(input.value);
      }
    });
    input.addEventListener("click", (e) => e.stopPropagation());
  }

  private menuFor(entry: Entry, x: number, y: number): void {
    const dir = entry.is_dir ? entry.path : dirname(entry.path);
    const isRoot = !!state.root && samePath(entry.path, state.root);
    showMenu(
      [
        { label: "New file", run: () => this.startCreate("file", dir) },
        { label: "New folder", run: () => this.startCreate("folder", dir) },
        "sep",
        ...(entry.is_dir
          ? []
          : [
              { label: "Open", run: () => app.editor.open(entry.path) },
              { label: "Compare with HEAD", disabled: !state.git, run: () => app.editor.openDiff(entry.path) },
              "sep" as const,
            ]),
        { label: "Open in terminal", run: () => app.panel.newTerminal(dir) },
        { label: "Find in folder", run: () => app.search.focus() },
        "sep",
        { label: "Copy path", run: () => navigator.clipboard.writeText(entry.path) },
        { label: "Copy relative path", run: () => navigator.clipboard.writeText(relPath(state.root, entry.path)) },
        { label: "Show in File Explorer", run: () => api.reveal(entry.path) },
        "sep",
        { label: "Rename", keys: "F2", disabled: isRoot, run: () => this.startRename(entry) },
        { label: "Delete", keys: "Delete", danger: true, disabled: isRoot, run: () => this.remove(entry) },
      ],
      { x, y },
    );
  }

  private startRename(entry: Entry): void {
    this.pending = null;
    this.renaming = entry.path;
    this.render();
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.rows.length) return;
    const i = Math.max(0, this.rows.findIndex((r) => this.selected && samePath(r.entry.path, this.selected)));
    const cur = this.rows[i];
    const select = (j: number) => {
      const r = this.rows[Math.max(0, Math.min(this.rows.length - 1, j))];
      this.selected = r.entry.path;
      this.render();
      this.tree.querySelector(".tree-row.selected")?.scrollIntoView({ block: "nearest" });
    };
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        select(this.selected ? i + 1 : 0);
        break;
      case "ArrowUp":
        e.preventDefault();
        select(i - 1);
        break;
      case "Home":
        e.preventDefault();
        select(0);
        break;
      case "End":
        e.preventDefault();
        select(this.rows.length - 1);
        break;
      case "ArrowRight":
        e.preventDefault();
        if (cur.entry.is_dir && !this.expanded.has(key(cur.entry.path))) void this.toggle(cur.entry, true);
        else select(i + 1);
        break;
      case "ArrowLeft": {
        e.preventDefault();
        if (cur.entry.is_dir && this.expanded.has(key(cur.entry.path))) void this.toggle(cur.entry, false);
        else {
          const parent = this.rows.findIndex((r) => samePath(r.entry.path, dirname(cur.entry.path)));
          if (parent >= 0) select(parent);
        }
        break;
      }
      case "Enter":
        e.preventDefault();
        if (cur.entry.is_dir) void this.toggle(cur.entry);
        else void app.editor.open(cur.entry.path);
        break;
      case " ":
        e.preventDefault();
        this.activateRow(cur.entry, true);
        break;
      case "F2":
        e.preventDefault();
        this.startRename(cur.entry);
        break;
      case "Delete":
        e.preventDefault();
        void this.remove(cur.entry);
        break;
    }
  }
}

function gitLabel(mark: string): string {
  return { M: "Modified", U: "Untracked", A: "Added", D: "Deleted" }[mark] ?? mark;
}

export async function pickFolder(): Promise<void> {
  const picked = await openDialog({ directory: true, multiple: false, title: "Open folder" });
  if (typeof picked === "string") await openFolder(picked);
}

export async function pickFile(): Promise<void> {
  const picked = await openDialog({ multiple: true, title: "Open file", defaultPath: state.root ?? undefined });
  const list = Array.isArray(picked) ? picked : picked ? [picked] : [];
  for (const p of list) await app.editor.open(p, { preview: false });
}
