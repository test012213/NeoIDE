import { listen } from "@tauri-apps/api/event";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { app } from "../app";
import { monaco } from "../editor/monaco-setup";
import { terminalTheme } from "../editor/themes";
import { api, errorText, type Shell } from "../lib/api";
import { h, clear, basename, debounce } from "../lib/dom";
import { icon } from "../lib/icons";
import { fileIcon } from "../lib/lang";
import { iconButton, showMenu, toast } from "../lib/overlays";
import { bus, effectivePalette, state } from "../lib/store";
import { SmoothCursor } from "./smooth-cursor";

const currentTermTheme = () => terminalTheme(effectivePalette());

type Page = "terminal" | "problems" | "output";

interface Term {
  id: number;
  name: string;
  term: Terminal;
  fit: FitAddon;
  host: HTMLElement;
  exited: boolean;
  cursor: SmoothCursor;
  /** Set when the terminal was started by the Run widget. */
  runKey?: string;
}

export class Panel {
  readonly el: HTMLElement;
  private page: Page = "terminal";
  private tabButtons = new Map<Page, HTMLButtonElement>();
  private pages = new Map<Page, HTMLElement>();
  private termStack: HTMLElement;
  private termList: HTMLElement;
  private terms: Term[] = [];
  private activeTerm: Term | null = null;
  private problemsEl: HTMLElement;
  private problemCount: HTMLElement;
  private outputEl: HTMLElement;
  private termActions: HTMLElement;
  private shells: Shell[] = [];
  /** The first terminal while it spawns, so toggles in quick succession don't open two. */
  private firstSpawn: Promise<Term | null> | null = null;

  constructor() {
    const tab = (p: Page, label: string, extra?: HTMLElement) => {
      const b = h("button", { type: "button", class: "panel-tab", role: "tab", "aria-selected": "false", onclick: () => this.show(p) }, label, extra ?? null);
      this.tabButtons.set(p, b);
      return b;
    };
    this.problemCount = h("span", { class: "count" });

    this.termStack = h("div", { class: "term-stack" });
    this.termList = h("div", { class: "term-list", role: "tablist", "aria-label": "Terminals", hidden: true });
    this.problemsEl = h("div", { class: "panel-page problems", role: "tree", "aria-label": "Problems" });
    this.outputEl = h("div", { class: "panel-page output-log", role: "log" });
    const termPage = h("div", { class: "panel-page term-wrap" }, this.termStack, this.termList);
    this.pages.set("terminal", termPage);
    this.pages.set("problems", this.problemsEl);
    this.pages.set("output", this.outputEl);

    const shellBtn = iconButton("chevron", "Choose a shell", (e) => this.shellMenu(e.currentTarget as HTMLElement));
    shellBtn.setAttribute("aria-haspopup", "menu");
    shellBtn.firstElementChild?.setAttribute("style", "transform:rotate(90deg)");
    this.termActions = h(
      "div",
      { style: "display:flex;gap:2px" },
      iconButton("plus", "New terminal", () => void this.newTerminal(), { kbd: "Ctrl+Shift+`" }),
      shellBtn,
      iconButton("trash", "Kill terminal", () => this.activeTerm && this.kill(this.activeTerm)),
    );

    this.el = h(
      "section",
      { class: "panel sheet", "aria-label": "Panel" },
      h(
        "header",
        { class: "panel-head", role: "tablist" },
        tab("terminal", "Terminal"),
        tab("problems", "Problems", this.problemCount),
        tab("output", "Output"),
        h("span", { class: "spacer" }),
        this.termActions,
        iconButton("close", "Hide panel", () => app.layout.togglePanel(false), { kbd: "Ctrl+J" }),
      ),
      h("div", { class: "panel-body" }, termPage, this.problemsEl, this.outputEl),
    );

    void listen<{ id: number; data: string }>("pty-data", ({ payload }) => {
      this.terms.find((t) => t.id === payload.id)?.term.write(payload.data);
    });
    void listen<number>("pty-exit", ({ payload }) => {
      const t = this.terms.find((x) => x.id === payload);
      if (!t) return;
      t.exited = true;
      if (t.runKey) bus.emit("run-state", { key: t.runKey, running: false });
      t.term.write("\r\n\x1b[2mProcess exited. Press any key to close this terminal.\x1b[0m\r\n");
    });

    new ResizeObserver(debounce(() => this.fitActive(), 30)).observe(this.termStack);
    monaco.editor.onDidChangeMarkers(debounce(() => this.renderProblems(), 150));
    bus.on("settings", (s) => {
      for (const t of this.terms) {
        t.term.options.theme = currentTermTheme();
        t.term.options.fontSize = s.terminalFontSize;
      }
      this.fitActive();
    });
    void api.shells().then((s) => (this.shells = s));
    this.show("terminal");
    this.renderProblems();
  }

  currentPage(): Page {
    return this.page;
  }

  show(p: Page): void {
    this.page = p;
    app.layout?.syncToolButtons();
    for (const [k, b] of this.tabButtons) b.setAttribute("aria-selected", String(k === p));
    for (const [k, el] of this.pages) el.hidden = k !== p;
    this.termActions.style.display = p === "terminal" ? "flex" : "none";
    if (p === "terminal") {
      if (!this.terms.length && state.settings.panelVisible && this.el.isConnected) void this.ensureTerminal();
      else requestAnimationFrame(() => this.fitActive());
    }
  }

  private ensureTerminal(): Promise<Term | null> {
    if (this.terms.length) return Promise.resolve(this.activeTerm);
    this.firstSpawn ??= this.newTerminal().finally(() => (this.firstSpawn = null));
    return this.firstSpawn;
  }

  /** Shows the panel on the terminal page, creating a terminal if none exists. */
  async focusTerminal(): Promise<void> {
    app.layout.togglePanel(true);
    this.show("terminal");
    await this.ensureTerminal();
    this.activeTerm?.term.focus();
  }

  async newTerminal(
    cwd: string | null = state.root,
    shell: string | null = state.settings.defaultShell || null,
    opts: { name?: string; command?: string; runKey?: string } = {},
  ): Promise<Term | null> {
    app.layout.togglePanel(true);
    if (this.page !== "terminal") this.show("terminal");
    const host = h("div", { class: "term-host" });
    this.termStack.append(host);
    const term = new Terminal({
      fontFamily: '"JetBrains Mono", "Cascadia Code", Consolas, monospace',
      fontSize: state.settings.terminalFontSize,
      lineHeight: 1.3,
      cursorBlink: true,
      cursorStyle: "bar",
      allowTransparency: true,
      allowProposedApi: true,
      scrollback: 8000,
      theme: currentTermTheme(),
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    try {
      fit.fit();
    } catch {
      /* host may not be laid out yet */
    }
    let id: number;
    try {
      id = await api.ptySpawn(shell, cwd, term.cols || 80, term.rows || 24);
    } catch (e) {
      host.remove();
      term.dispose();
      toast(`Couldn't start the terminal. ${errorText(e)}`, "error");
      return null;
    }
    const shellName = this.shells.find((s) => s.path === shell)?.name ?? this.shells[0]?.name ?? "Terminal";
    const t: Term = {
      id,
      name: opts.name ?? `${shellName}${cwd ? ` · ${basename(cwd)}` : ""}`,
      term,
      fit,
      host,
      exited: false,
      cursor: new SmoothCursor(term, host),
      runKey: opts.runKey,
    };
    term.onData((data) => {
      if (t.exited) return this.kill(t);
      void api.ptyWrite(id, data).catch(() => undefined);
    });
    term.onResize(({ cols, rows }) => void api.ptyResize(id, cols, rows).catch(() => undefined));
    term.attachCustomKeyEventHandler((e) => {
      // Copy with Ctrl+C when text is selected; otherwise let the shell get the interrupt.
      if (e.type === "keydown" && e.ctrlKey && e.key === "c" && term.hasSelection()) {
        void navigator.clipboard.writeText(term.getSelection());
        term.clearSelection();
        return false;
      }
      if (e.type === "keydown" && e.ctrlKey && e.key === "v") {
        void navigator.clipboard.readText().then((txt) => api.ptyWrite(id, txt));
        return false;
      }
      return true;
    });
    host.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (term.hasSelection()) {
        void navigator.clipboard.writeText(term.getSelection());
        term.clearSelection();
      } else void navigator.clipboard.readText().then((txt) => api.ptyWrite(id, txt));
    });
    this.terms.push(t);
    this.activate(t);
    if (opts.command) window.setTimeout(() => void api.ptyWrite(id, opts.command + "\r"), 350);
    if (t.runKey) bus.emit("run-state", { key: t.runKey, running: true });
    return t;
  }

  /** Runs a command in its own terminal, replacing the previous one for the same configuration. */
  async run(key: string, name: string, command: string): Promise<void> {
    const previous = this.terms.find((t) => t.runKey === key);
    if (previous) this.kill(previous, true);
    await this.newTerminal(state.root, state.settings.defaultShell || null, { name, command, runKey: key });
  }

  stop(key: string): void {
    const t = this.terms.find((x) => x.runKey === key);
    if (!t) return;
    if (t.exited) this.kill(t);
    else void api.ptyWrite(t.id, "\x03");
  }

  isRunning(key: string): boolean {
    return this.terms.some((t) => t.runKey === key && !t.exited);
  }

  private activate(t: Term): void {
    this.activeTerm = t;
    for (const x of this.terms) x.host.hidden = x !== t;
    this.renderTermList();
    requestAnimationFrame(() => {
      this.fitActive();
      t.term.focus();
    });
  }

  kill(t: Term, keepPanel = false): void {
    void api.ptyKill(t.id);
    t.cursor.dispose();
    t.term.dispose();
    t.host.remove();
    const i = this.terms.indexOf(t);
    this.terms.splice(i, 1);
    if (this.activeTerm === t) {
      const next = this.terms[i] ?? this.terms[i - 1];
      this.activeTerm = null;
      if (next) this.activate(next);
      else {
        this.renderTermList();
        if (!keepPanel) app.layout.togglePanel(false);
      }
    } else this.renderTermList();
    if (t.runKey) bus.emit("run-state", { key: t.runKey, running: false });
  }

  private fitActive(): void {
    const t = this.activeTerm;
    if (!t || t.host.hidden || !t.host.offsetWidth) return;
    try {
      t.fit.fit();
    } catch {
      /* ignore transient layout states */
    }
  }

  private shellMenu(anchor: HTMLElement): void {
    const r = anchor.getBoundingClientRect();
    showMenu(
      this.shells.map((s) => ({ label: s.name, run: () => this.newTerminal(state.root, s.path) })),
      { x: r.left, y: r.bottom + 4 },
    );
  }

  private renderTermList(): void {
    clear(this.termList);
    this.termList.hidden = this.terms.length < 2;
    for (const t of this.terms) {
      this.termList.append(
        h(
          "button",
          { type: "button", class: "term-item", role: "tab", "aria-selected": String(t === this.activeTerm), onclick: () => this.activate(t) },
          icon("terminal"),
          h("span", null, t.name),
        ),
      );
    }
  }

  /* ---------------- Problems ---------------- */

  private renderProblems(): void {
    const markers = monaco.editor
      .getModelMarkers({})
      .filter((m) => m.resource.scheme === "file" && m.severity >= monaco.MarkerSeverity.Info);
    const errors = markers.filter((m) => m.severity === monaco.MarkerSeverity.Error).length;
    const warnings = markers.filter((m) => m.severity === monaco.MarkerSeverity.Warning).length;
    this.problemCount.textContent = markers.length ? String(markers.length) : "";
    bus.emit("problems", { errors, warnings });

    clear(this.problemsEl);
    if (!markers.length) {
      this.problemsEl.append(h("div", { class: "empty" }, h("p", null, "No problems in open files.")));
      return;
    }
    const byFile = new Map<string, monaco.editor.IMarker[]>();
    for (const m of markers) {
      const k = m.resource.fsPath;
      if (!byFile.has(k)) byFile.set(k, []);
      byFile.get(k)!.push(m);
    }
    for (const [path, list] of byFile) {
      this.problemsEl.append(
        h("div", { class: "problem-file" }, fileIcon(basename(path)), basename(path), h("span", { style: "color:var(--text-3);font-size:var(--fs-meta);font-weight:400" }, String(list.length))),
      );
      list.sort((a, b) => b.severity - a.severity || a.startLineNumber - b.startLineNumber);
      for (const m of list) {
        const sev = m.severity === monaco.MarkerSeverity.Error ? "error" : m.severity === monaco.MarkerSeverity.Warning ? "warning" : "info";
        const row = h(
          "div",
          { class: "problem", tabindex: "0", role: "treeitem" },
          h("span", { class: `sev-${sev}`, style: "display:inline-grid" }, icon(sev === "info" ? "info" : sev === "error" ? "error" : "warning")),
          h("span", { class: "msg" }, m.message),
          h("span", { class: "where" }, `${m.source ? m.source + " · " : ""}Ln ${m.startLineNumber}, Col ${m.startColumn}`),
        );
        const go = () => void app.editor.open(path, { line: m.startLineNumber, column: m.startColumn, endColumn: m.endLineNumber === m.startLineNumber ? m.endColumn : m.startColumn });
        row.addEventListener("click", go);
        row.addEventListener("keydown", (e) => e.key === "Enter" && go());
        this.problemsEl.append(row);
      }
    }
  }

  /* ---------------- Output ---------------- */

  log(message: string, isError = false): void {
    const time = new Date().toLocaleTimeString([], { hour12: false });
    this.outputEl.append(h("div", { class: isError ? "err" : "" }, h("span", { class: "time" }, `[${time}] `), message));
    this.outputEl.scrollTop = this.outputEl.scrollHeight;
  }
}
