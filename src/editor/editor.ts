import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { monaco, languageFor } from "./monaco-setup";
import { applyTheme } from "./highlight";
import { api, errorText } from "../lib/api";
import { h, clear, basename, relPath, samePath, isInside, debounce } from "../lib/dom";
import { icon } from "../lib/icons";
import { fileIcon } from "../lib/lang";
import { dialog, showMenu, toast, iconButton } from "../lib/overlays";
import { bus, state, effectivePalette, type Settings } from "../lib/store";

type Model = monaco.editor.ITextModel;

export interface Tab {
  id: string;
  kind: "file" | "untitled" | "diff" | "notice";
  path: string | null;
  title: string;
  model: Model | null;
  original?: Model;
  savedVersion: number;
  viewState: monaco.editor.ICodeEditorViewState | null;
  preview: boolean;
  notice?: string;
}

export interface CursorInfo {
  line: number;
  column: number;
  selected: number;
  language: string;
  eol: "LF" | "CRLF";
  tabSize: number;
  insertSpaces: boolean;
}

let untitledCount = 0;

export class EditorManager {
  tabs: Tab[] = [];
  active: Tab | null = null;
  readonly editor: monaco.editor.IStandaloneCodeEditor;
  readonly diff: monaco.editor.IStandaloneDiffEditor;

  private tabsEl: HTMLElement;
  private crumbsEl: HTMLElement;
  private editorHost: HTMLElement;
  private diffHost: HTMLElement;
  private noticeEl: HTMLElement;
  private welcomeEl: HTMLElement;
  private cursorListeners = new Set<(c: CursorInfo | null) => void>();
  private dragTab: Tab | null = null;

  constructor(area: HTMLElement, welcome: HTMLElement) {
    this.tabsEl = h("div", { class: "tabs", role: "tablist", "aria-label": "Open editors" });
    const actions = h(
      "div",
      { class: "tab-actions" },
      iconButton("split", "Compare with HEAD", () => this.active?.path && this.openDiff(this.active.path), {}),
      iconButton("close", "Close all editors", () => void this.closeAll()),
    );
    this.crumbsEl = h("nav", { class: "breadcrumbs", "aria-label": "File path" });
    this.editorHost = h("div", { class: "editor-host" });
    this.diffHost = h("div", { class: "diff-host", hidden: true });
    this.noticeEl = h("div", { class: "notice", hidden: true });
    this.welcomeEl = welcome;
    this.welcomeEl.classList.add("welcome");
    area.append(
      h("div", { class: "tabbar" }, this.tabsEl, actions),
      this.crumbsEl,
      h("div", { class: "editor-stack" }, this.editorHost, this.diffHost, this.noticeEl, this.welcomeEl),
    );

    this.editor = monaco.editor.create(this.editorHost, {
      ...this.options(state.settings),
      automaticLayout: true,
      model: null,
    });
    applyTheme(effectivePalette());
    this.diff = monaco.editor.createDiffEditor(this.diffHost, {
      ...this.options(state.settings),
      automaticLayout: true,
      renderSideBySide: true,
      originalEditable: false,
      ignoreTrimWhitespace: false,
    });

    this.editor.onDidChangeCursorSelection(() => this.emitCursor());
    this.editor.onDidChangeModel(() => this.emitCursor());
    this.editor.onDidBlurEditorText(() => {
      if (state.settings.autoSave === "onFocusChange") void this.saveAllDirty(true);
    });

    bus.on("settings", (s) => this.applySettings(s));
    this.render();
    this.showWelcome();
  }

  /* ---------------- Options ---------------- */

  private options(s: Settings): monaco.editor.IEditorOptions & monaco.editor.IGlobalEditorOptions {
    return {
      fontFamily: (s.fontFamily ? `"${s.fontFamily}", ` : "") + `"JetBrains Mono", "Cascadia Code", Consolas, monospace`,
      fontSize: s.fontSize,
      lineHeight: s.lineHeight,
      fontLigatures: s.fontLigatures,
      tabSize: s.tabSize,
      insertSpaces: s.insertSpaces,
      detectIndentation: true,
      wordWrap: s.wordWrap ? "on" : "off",
      minimap: { enabled: s.minimap, renderCharacters: false, scale: 1, showSlider: "mouseover" },
      lineNumbers: s.lineNumbers,
      renderWhitespace: s.renderWhitespace,
      cursorStyle: s.cursorStyle,
      cursorWidth: 2,
      cursorBlinking: "smooth",
      inlayHints: { enabled: "on", fontSize: 12, padding: true },
      cursorSmoothCaretAnimation: s.smoothCaret ? "on" : "off",
      smoothScrolling: true,
      stickyScroll: { enabled: s.stickyScroll },
      bracketPairColorization: { enabled: s.bracketColors },
      guides: { bracketPairs: "active", indentation: true },
      padding: { top: 14, bottom: 14 },
      scrollBeyondLastLine: true,
      roundedSelection: true,
      renderLineHighlight: "all",
      fixedOverflowWidgets: true,
      mouseWheelZoom: true,
      linkedEditing: true,
      "semanticHighlighting.enabled": true,
      scrollbar: { verticalScrollbarSize: 12, horizontalScrollbarSize: 12, useShadows: false },
      overviewRulerBorder: false,
      hideCursorInOverviewRuler: true,
      unicodeHighlight: { ambiguousCharacters: false },
    };
  }

  applySettings(s: Settings): void {
    const opts = this.options(s);
    this.editor.updateOptions(opts);
    this.diff.updateOptions(opts);
    applyTheme(effectivePalette());
  }

  /* ---------------- Cursor / status ---------------- */

  onCursor(fn: (c: CursorInfo | null) => void): void {
    this.cursorListeners.add(fn);
  }

  emitCursor(): void {
    const tab = this.active;
    const model = tab?.kind === "diff" ? this.diff.getModifiedEditor().getModel() : this.editor.getModel();
    let info: CursorInfo | null = null;
    if (tab && model && tab.kind !== "notice") {
      const ed = tab.kind === "diff" ? this.diff.getModifiedEditor() : this.editor;
      const pos = ed.getPosition();
      const sel = ed.getSelections() ?? [];
      const selected = sel.reduce((n, s) => n + (model.getValueInRange(s).length || 0), 0);
      const o = model.getOptions();
      info = {
        line: pos?.lineNumber ?? 1,
        column: pos?.column ?? 1,
        selected,
        language: model.getLanguageId(),
        eol: model.getEOL() === "\r\n" ? "CRLF" : "LF",
        tabSize: o.tabSize,
        insertSpaces: o.insertSpaces,
      };
    }
    this.cursorListeners.forEach((fn) => fn(info));
  }

  currentEditor(): monaco.editor.ICodeEditor | null {
    if (!this.active || this.active.kind === "notice") return null;
    return this.active.kind === "diff" ? this.diff.getModifiedEditor() : this.editor;
  }

  /* ---------------- Opening ---------------- */

  private find(path: string, kind: Tab["kind"] = "file"): Tab | undefined {
    return this.tabs.find((t) => t.kind === kind && t.path && samePath(t.path, path));
  }

  private modelFor(path: string, text: string): Model {
    const uri = monaco.Uri.file(path);
    const existing = monaco.editor.getModel(uri);
    if (existing) {
      if (existing.getValue() !== text) existing.setValue(text);
      return existing;
    }
    return monaco.editor.createModel(text, languageFor(basename(path)), uri);
  }

  async open(
    path: string,
    opts: { preview?: boolean; line?: number; column?: number; endColumn?: number; focus?: boolean } = {},
  ): Promise<void> {
    let tab = this.find(path) ?? this.find(path, "notice");
    if (!tab) {
      let content;
      try {
        content = await api.readFile(path);
      } catch (e) {
        toast(`Couldn't open ${basename(path)}. ${errorText(e)}`, "error");
        return;
      }
      if (content.binary || content.too_large) {
        tab = {
          id: crypto.randomUUID(),
          kind: "notice",
          path,
          title: basename(path),
          model: null,
          savedVersion: 0,
          viewState: null,
          preview: !!opts.preview,
          notice: content.binary
            ? "This file is binary, so NeoIDE doesn't show it as text."
            : "This file is larger than 25 MB, so it isn't opened in the editor.",
        };
      } else {
        const model = this.modelFor(path, content.text);
        tab = {
          id: crypto.randomUUID(),
          kind: "file",
          path,
          title: basename(path),
          model,
          savedVersion: model.getAlternativeVersionId(),
          viewState: null,
          preview: !!opts.preview,
        };
        this.watchModel(tab);
      }
      // A new preview replaces the previous preview tab, if it's still clean.
      const oldPreview = opts.preview ? this.tabs.find((t) => t.preview && !this.isDirty(t)) : undefined;
      if (oldPreview) {
        const i = this.tabs.indexOf(oldPreview);
        this.tabs.splice(i, 1, tab);
        this.disposeTab(oldPreview);
      } else {
        const at = this.active ? this.tabs.indexOf(this.active) + 1 : this.tabs.length;
        this.tabs.splice(at, 0, tab);
      }
    } else if (!opts.preview) {
      tab.preview = false;
    }
    this.activate(tab, opts.focus ?? true);
    if (opts.line && tab.kind === "file") {
      const range = new monaco.Range(opts.line, opts.column ?? 1, opts.line, opts.endColumn ?? opts.column ?? 1);
      this.editor.setSelection(range);
      this.editor.revealRangeInCenterIfOutsideViewport(range, monaco.editor.ScrollType.Smooth);
    }
  }

  async openDiff(path: string): Promise<void> {
    if (!state.root) return;
    const existing = this.find(path, "diff");
    if (existing) return this.activate(existing);
    const rel = relPath(state.root, path);
    let head = "";
    let current = "";
    try {
      head = await api.gitShowHead(state.root, rel);
      current = (await api.exists(path)) ? (await api.readFile(path)).text : "";
    } catch (e) {
      toast(`Couldn't load changes for ${rel}. ${errorText(e)}`, "error");
      return;
    }
    const lang = languageFor(basename(path));
    const original = monaco.editor.createModel(head, lang, monaco.Uri.parse(`neo-head:/${encodeURIComponent(path)}`));
    const fileModel = monaco.editor.getModel(monaco.Uri.file(path));
    const modified = fileModel ?? monaco.editor.createModel(current, lang, monaco.Uri.file(path));
    const tab: Tab = {
      id: crypto.randomUUID(),
      kind: "diff",
      path,
      title: basename(path),
      model: modified,
      original,
      savedVersion: modified.getAlternativeVersionId(),
      viewState: null,
      preview: false,
    };
    if (!fileModel) this.watchModel(tab);
    this.tabs.push(tab);
    this.activate(tab);
  }

  newUntitled(language = "plaintext", text = ""): void {
    untitledCount++;
    const model = monaco.editor.createModel(text, language, monaco.Uri.parse(`untitled:Untitled-${untitledCount}`));
    const tab: Tab = {
      id: crypto.randomUUID(),
      kind: "untitled",
      path: null,
      title: `Untitled-${untitledCount}`,
      model,
      savedVersion: text ? -1 : model.getAlternativeVersionId(),
      viewState: null,
      preview: false,
    };
    this.watchModel(tab);
    this.tabs.push(tab);
    this.activate(tab);
  }

  private autoSave = debounce(() => void this.saveAllDirty(true), 1000);

  private watchModel(tab: Tab): void {
    tab.model?.onDidChangeContent(() => {
      if (tab.preview) tab.preview = false;
      this.render();
      if (state.settings.autoSave === "afterDelay") this.autoSave();
    });
  }

  activate(tab: Tab, focus = true): void {
    if (this.active && this.active.kind === "file") this.active.viewState = this.editor.saveViewState();
    this.active = tab;
    this.editorHost.hidden = tab.kind !== "file" && tab.kind !== "untitled";
    this.diffHost.hidden = tab.kind !== "diff";
    this.noticeEl.hidden = tab.kind !== "notice";
    this.welcomeEl.hidden = true;

    if (tab.kind === "diff" && tab.original && tab.model) {
      this.diff.setModel({ original: tab.original, modified: tab.model });
      if (focus) this.diff.getModifiedEditor().focus();
    } else if (tab.kind === "notice") {
      clear(this.noticeEl);
      this.noticeEl.append(
        h(
          "div",
          { class: "empty", style: "align-items:center;max-width:360px" },
          h("h3", null, tab.title),
          h("p", null, tab.notice ?? ""),
          h("button", { class: "btn", onclick: () => tab.path && api.reveal(tab.path) }, "Show in File Explorer"),
        ),
      );
    } else if (tab.model) {
      this.editor.setModel(tab.model);
      if (tab.viewState) this.editor.restoreViewState(tab.viewState);
      if (focus) this.editor.focus();
    }
    this.render();
    this.emitCursor();
    bus.emit("active-file", tab.path);
    this.revealTab(tab);
  }

  private revealTab(tab: Tab): void {
    const el = this.tabsEl.querySelector<HTMLElement>(`[data-id="${tab.id}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  /* ---------------- Dirty / saving ---------------- */

  isDirty(tab: Tab): boolean {
    if (!tab.model || tab.kind === "notice") return false;
    return tab.model.getAlternativeVersionId() !== tab.savedVersion;
  }

  dirtyTabs(): Tab[] {
    const seen = new Set<Model>();
    return this.tabs.filter((t) => {
      if (!this.isDirty(t) || !t.model || seen.has(t.model)) return false;
      seen.add(t.model);
      return true;
    });
  }

  async save(tab: Tab | null = this.active, opts: { silent?: boolean } = {}): Promise<boolean> {
    if (!tab || !tab.model || tab.kind === "notice") return false;
    if (tab.kind === "untitled") return this.saveAs(tab);
    if (!tab.path) return false;
    if (state.settings.formatOnSave && tab === this.active && tab.kind === "file") {
      await this.editor.getAction("editor.action.formatDocument")?.run().catch(() => undefined);
    }
    try {
      await api.writeFile(tab.path, tab.model.getValue());
    } catch (e) {
      toast(`Couldn't save ${tab.title}. ${errorText(e)}`, "error");
      return false;
    }
    const version = tab.model.getAlternativeVersionId();
    for (const t of this.tabs) if (t.model === tab.model) t.savedVersion = version;
    tab.preview = false;
    this.render();
    bus.emit("file-saved", tab.path);
    if (!opts.silent) this.flashSaved();
    return true;
  }

  async saveAs(tab: Tab | null = this.active): Promise<boolean> {
    if (!tab || !tab.model) return false;
    const target = await saveDialog({
      defaultPath: tab.path ?? (state.root ? `${state.root}\\${tab.title}` : tab.title),
    });
    if (!target) return false;
    try {
      await api.writeFile(target, tab.model.getValue());
    } catch (e) {
      toast(`Couldn't save to ${target}. ${errorText(e)}`, "error");
      return false;
    }
    const model = this.modelFor(target, tab.model.getValue());
    monaco.editor.setModelLanguage(model, languageFor(basename(target)));
    if (tab.kind === "untitled") tab.model.dispose();
    Object.assign(tab, {
      kind: "file",
      path: target,
      title: basename(target),
      model,
      savedVersion: model.getAlternativeVersionId(),
    });
    this.watchModel(tab);
    this.activate(tab);
    bus.emit("file-saved", target);
    return true;
  }

  async saveAllDirty(silent = false): Promise<void> {
    for (const t of this.dirtyTabs()) {
      if (t.kind === "untitled" && silent) continue;
      await this.save(t, { silent: true });
    }
    if (!silent) this.flashSaved();
  }

  private flashSaved(): void {
    bus.emit("dirty-change", this.dirtyTabs().length);
  }

  /* ---------------- Closing ---------------- */

  private async confirmClose(tabs: Tab[]): Promise<boolean> {
    const dirty = tabs.filter((t) => this.isDirty(t) && !this.tabs.some((o) => o !== t && !tabs.includes(o) && o.model === t.model));
    if (!dirty.length) return true;
    const names = dirty.length === 1 ? dirty[0].title : `${dirty.length} files`;
    const choice = await dialog(
      `Save changes to ${names}?`,
      "Your changes will be lost if you don't save them.",
      [
        { label: "Cancel", value: "cancel" },
        { label: "Don't save", value: "discard" },
        { label: dirty.length === 1 ? "Save" : "Save all", value: "save", kind: "primary" },
      ],
      "cancel",
    );
    if (choice === "cancel") return false;
    if (choice === "save") {
      for (const t of dirty) if (!(await this.save(t, { silent: true }))) return false;
    }
    return true;
  }

  async close(tab: Tab | null = this.active, force = false): Promise<boolean> {
    if (!tab) return true;
    if (!force && !(await this.confirmClose([tab]))) return false;
    const i = this.tabs.indexOf(tab);
    if (i < 0) return true;
    this.tabs.splice(i, 1);
    this.disposeTab(tab);
    if (this.active === tab) {
      this.active = null;
      const next = this.tabs[i] ?? this.tabs[i - 1];
      if (next) this.activate(next);
      else this.showWelcome();
    }
    this.render();
    return true;
  }

  async closeMany(tabs: Tab[]): Promise<boolean> {
    if (!(await this.confirmClose(tabs))) return false;
    for (const t of [...tabs]) await this.close(t, true);
    return true;
  }

  closeAll(): Promise<boolean> {
    return this.closeMany([...this.tabs]);
  }

  private disposeTab(tab: Tab): void {
    tab.original?.dispose();
    const shared = this.tabs.some((t) => t !== tab && t.model === tab.model);
    if (tab.model && !shared) tab.model.dispose();
  }

  showWelcome(): void {
    this.editor.setModel(null);
    this.editorHost.hidden = true;
    this.diffHost.hidden = true;
    this.noticeEl.hidden = true;
    this.welcomeEl.hidden = false;
    clear(this.crumbsEl);
    this.emitCursor();
    bus.emit("active-file", null);
  }

  cycle(dir: 1 | -1): void {
    if (this.tabs.length < 2 || !this.active) return;
    const i = this.tabs.indexOf(this.active);
    this.activate(this.tabs[(i + dir + this.tabs.length) % this.tabs.length]);
  }

  /* ---------------- File system sync ---------------- */

  /** Reloads clean editors whose files changed on disk. */
  async syncFromDisk(paths: string[]): Promise<void> {
    for (const tab of this.tabs) {
      if (tab.kind !== "file" || !tab.path || !tab.model || this.isDirty(tab)) continue;
      if (!paths.some((p) => samePath(p, tab.path!))) continue;
      try {
        if (!(await api.exists(tab.path))) continue;
        const { text, binary } = await api.readFile(tab.path);
        if (binary || text === tab.model.getValue()) continue;
        tab.model.pushEditOperations([], [{ range: tab.model.getFullModelRange(), text }], () => null);
        tab.savedVersion = tab.model.getAlternativeVersionId();
      } catch {
        /* the file may be mid-write; the next change event will retry */
      }
    }
    this.render();
  }

  pathRenamed(from: string, to: string): void {
    for (const tab of this.tabs) {
      if (!tab.path || !isInside(tab.path, from)) continue;
      const newPath = to + tab.path.slice(from.length);
      tab.path = newPath;
      tab.title = basename(newPath);
      if (tab.model && tab.kind === "file") {
        const text = tab.model.getValue();
        const dirty = this.isDirty(tab);
        const old = tab.model;
        tab.model = this.modelFor(newPath, text);
        tab.savedVersion = dirty ? -1 : tab.model.getAlternativeVersionId();
        this.watchModel(tab);
        if (this.active === tab) this.editor.setModel(tab.model);
        old.dispose();
      }
    }
    this.render();
  }

  async pathDeleted(path: string): Promise<void> {
    const affected = this.tabs.filter((t) => t.path && isInside(t.path, path) && !this.isDirty(t));
    for (const t of affected) await this.close(t, true);
  }

  /* ---------------- Rendering ---------------- */

  render(): void {
    clear(this.tabsEl);
    for (const tab of this.tabs) this.tabsEl.append(this.renderTab(tab));
    this.renderCrumbs();
    bus.emit("dirty-change", this.dirtyTabs().length);
  }

  private renderTab(tab: Tab): HTMLElement {
    const dirty = this.isDirty(tab);
    const isActive = tab === this.active;
    const sameName = this.tabs.filter((t) => t.title === tab.title).length > 1;
    const hint = tab.kind === "diff" ? "Changes" : sameName && tab.path ? relPath(state.root, tab.path).split("/").slice(-2, -1)[0] : "";
    const el = h(
      "div",
      {
        class: `tab${isActive ? " active" : ""}${dirty ? " dirty" : ""}${tab.preview ? " preview" : ""}`,
        role: "tab",
        tabindex: isActive ? "0" : "-1",
        "aria-selected": String(isActive),
        draggable: "true",
        dataset: { id: tab.id, tip: tab.path ?? tab.title },
      },
      tab.kind === "diff" ? icon("diff", "file-icon") : fileIcon(tab.title),
      h("span", { class: "title" }, tab.title),
      hint ? h("span", { class: "hint" }, hint) : null,
      h(
        "button",
        {
          type: "button",
          class: "close",
          "aria-label": dirty ? `Close ${tab.title}, unsaved changes` : `Close ${tab.title}`,
          tabindex: "-1",
          onclick: (e: MouseEvent) => {
            e.stopPropagation();
            void this.close(tab);
          },
        },
        icon("close"),
      ),
    );
    el.addEventListener("mousedown", (e) => {
      if (e.button === 1) {
        e.preventDefault();
        void this.close(tab);
      }
    });
    el.addEventListener("click", () => this.activate(tab));
    el.addEventListener("dblclick", () => {
      tab.preview = false;
      this.render();
    });
    el.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        this.cycle(e.key === "ArrowRight" ? 1 : -1);
        this.tabsEl.querySelector<HTMLElement>(".tab.active")?.focus();
      } else if (e.key === "Delete") {
        void this.close(tab);
      }
    });
    el.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      this.tabMenu(tab, e.clientX, e.clientY);
    });
    el.addEventListener("dragstart", (e) => {
      this.dragTab = tab;
      e.dataTransfer?.setData("text/plain", tab.title);
    });
    el.addEventListener("dragover", (e) => {
      if (!this.dragTab || this.dragTab === tab) return;
      e.preventDefault();
      el.classList.add("drop-target");
    });
    el.addEventListener("dragleave", () => el.classList.remove("drop-target"));
    el.addEventListener("drop", (e) => {
      e.preventDefault();
      el.classList.remove("drop-target");
      const from = this.dragTab;
      this.dragTab = null;
      if (!from || from === tab) return;
      this.tabs.splice(this.tabs.indexOf(from), 1);
      this.tabs.splice(this.tabs.indexOf(tab), 0, from);
      this.render();
    });
    return el;
  }

  private tabMenu(tab: Tab, x: number, y: number): void {
    const i = this.tabs.indexOf(tab);
    showMenu(
      [
        { label: "Close", keys: "Ctrl+W", run: () => this.close(tab) },
        { label: "Close others", run: () => this.closeMany(this.tabs.filter((t) => t !== tab)) },
        { label: "Close to the right", run: () => this.closeMany(this.tabs.slice(i + 1)) },
        { label: "Close saved", run: () => this.closeMany(this.tabs.filter((t) => !this.isDirty(t))) },
        { label: "Close all", run: () => this.closeAll() },
        "sep",
        { label: "Keep open", disabled: !tab.preview, run: () => ((tab.preview = false), this.render()) },
        { label: "Compare with HEAD", disabled: !tab.path || !state.git, run: () => tab.path && this.openDiff(tab.path) },
        "sep",
        { label: "Copy path", disabled: !tab.path, run: () => navigator.clipboard.writeText(tab.path ?? "") },
        {
          label: "Copy relative path",
          disabled: !tab.path,
          run: () => navigator.clipboard.writeText(relPath(state.root, tab.path ?? "")),
        },
        { label: "Show in File Explorer", disabled: !tab.path, run: () => tab.path && api.reveal(tab.path) },
      ],
      { x, y },
    );
  }

  private renderCrumbs(): void {
    clear(this.crumbsEl);
    const tab = this.active;
    if (!tab?.path) return;
    const parts = relPath(state.root, tab.path).split(/[\\/]/).filter(Boolean);
    parts.forEach((p, i) => {
      if (i > 0) this.crumbsEl.append(icon("chevron", "icon sep"));
      this.crumbsEl.append(h("span", { class: "crumb" }, p));
    });
    if (tab.kind === "diff") this.crumbsEl.append(h("span", { class: "crumb", style: "margin-left:8px" }, "HEAD ↔ working tree"));
  }
}
