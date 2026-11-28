import { getCurrentWindow } from "@tauri-apps/api/window";
import { app } from "../app";
import * as commands from "../lib/commands";
import { h, clear, basename, makeSash } from "../lib/dom";
import { icon, logo, captionGlyph, projectBadge, type IconName } from "../lib/icons";
import { showMenu, toast, type MenuItem } from "../lib/overlays";
import { bus, state, updateSettings } from "../lib/store";
import { closeFolder, openFolder } from "../workspace";
import { pickFolder } from "./explorer";
import { pickBranch } from "./git";
import { pick } from "./palette";
import { chosenKey, choose, detectConfigs, type RunConfig } from "./run";

export type ViewId = "explorer" | "search" | "git" | "settings";

const MENUS: [string, (string | "sep")[]][] = [
  [
    "File",
    ["file.new", "file.open", "folder.open", "sep", "file.save", "file.saveAs", "file.saveAll", "sep", "file.autoSave", "sep", "editor.close", "folder.close", "sep", "window.close"],
  ],
  [
    "Edit",
    ["edit.undo", "edit.redo", "sep", "edit.cut", "edit.copy", "edit.paste", "sep", "edit.find", "edit.replace", "search.focus", "sep", "edit.comment", "edit.format", "edit.selectAll"],
  ],
  [
    "View",
    ["palette.commands", "sep", "view.explorer", "view.search", "view.git", "view.settings", "sep", "layout.sidebar", "layout.panel", "view.problems", "view.output", "sep", "view.wordWrap", "view.minimap", "view.theme", "view.mica", "sep", "view.zoomIn", "view.zoomOut", "view.zoomReset", "window.fullscreen"],
  ],
  ["Go", ["palette.files", "editor.goToLine", "sep", "editor.next", "editor.prev", "sep", "edit.gotoDefinition", "edit.references", "edit.symbols"]],
  ["Run", ["run.start", "run.stop", "run.choose"]],
  ["Terminal", ["terminal.new", "terminal.toggle"]],
  ["Help", ["help.shortcuts", "help.about"]],
];

export class Layout {
  readonly shell: HTMLElement;
  readonly sidebar: HTMLElement;
  readonly editorArea: HTMLElement;
  readonly welcome: HTMLElement;
  readonly statusLeft: HTMLElement;
  readonly statusRight: HTMLElement;
  private workbench: HTMLElement;
  private activity: HTMLElement;
  private views = new Map<ViewId, HTMLElement>();
  private actButtons = new Map<ViewId, HTMLButtonElement>();
  private toolButtons = new Map<"terminal" | "problems", HTMLButtonElement>();
  private current: ViewId = "explorer";
  private menuButtons: HTMLButtonElement[] = [];
  private menubar!: HTMLElement;
  private menuToggle!: HTMLButtonElement;
  private maxBtn!: HTMLButtonElement;
  private projectWidget!: HTMLButtonElement;
  private branchWidget!: HTMLButtonElement;
  private runLabel!: HTMLButtonElement;
  private runBtn!: HTMLButtonElement;
  private runConfigs: RunConfig[] = [];
  gitBadge!: HTMLElement;

  constructor(mountPoint: HTMLElement) {
    this.sidebar = h("aside", { class: "sidebar sheet", "aria-label": "Side bar" });
    this.editorArea = h("section", { class: "editor-area sheet", "aria-label": "Editor" });
    this.welcome = h("div", { class: "welcome" });
    this.statusLeft = h("div", { class: "sb-group" });
    this.statusRight = h("div", { class: "sb-group" });

    const sashV = h("div", { class: "sash sash-v", role: "separator", "aria-orientation": "vertical", "aria-label": "Resize side bar" });
    const sashH = h("div", { class: "sash sash-h", role: "separator", "aria-orientation": "horizontal", "aria-label": "Resize panel" });

    this.activity = this.buildActivityBar();
    this.workbench = h("div", { class: "workbench" }, this.editorArea, sashH);

    this.shell = h(
      "div",
      { class: "shell" },
      this.buildTitlebar(),
      h("div", { class: "main" }, this.activity, this.sidebar, sashV, this.workbench),
      h("footer", { class: "statusbar", "aria-label": "Status bar" }, this.statusLeft, h("span", { class: "spacer" }), this.statusRight),
    );
    mountPoint.append(this.shell);

    makeSash(
      sashV,
      "x",
      (d, start) => this.setSidebarWidth(start + d),
      () => state.settings.sidebarWidth,
      () => updateSettings({ sidebarWidth: state.settings.sidebarWidth }),
    );
    makeSash(
      sashH,
      "y",
      (d, start) => this.setPanelHeight(start - d),
      () => state.settings.panelHeight,
      () => updateSettings({ panelHeight: state.settings.panelHeight }),
    );
    sashV.addEventListener("dblclick", () => this.setSidebarWidth(280));

    this.setSidebarWidth(state.settings.sidebarWidth);
    this.setPanelHeight(state.settings.panelHeight);
    this.shell.classList.toggle("no-sidebar", !state.settings.sidebarVisible);
    this.shell.classList.toggle("no-panel", !state.settings.panelVisible);

    bus.on("root", () => {
      this.renderProject();
      this.renderWelcome();
      void this.refreshRun();
    });
    bus.on("git", () => this.renderBranch());
    bus.on("active-file", () => void this.refreshRun());
    bus.on("run-state", () => this.renderRun());
    bus.on("settings", () => {
      this.renderWelcome();
      this.syncToolButtons();
    });
    // Alt on its own reveals the menu bar, like a classic Windows app.
    let altAlone = false;
    window.addEventListener("keydown", (e) => (altAlone = e.key === "Alt" && !e.ctrlKey && !e.shiftKey));
    window.addEventListener("keyup", (e) => {
      if (e.key === "Alt" && altAlone) {
        e.preventDefault();
        this.toggleMenubar();
        if (this.shell.classList.contains("menus-open")) this.menuButtons[0]?.focus();
      }
      altAlone = false;
    });
    this.renderProject();
    this.renderBranch();
    this.renderWelcome();
    this.renderRun();
  }

  attachPanel(panel: HTMLElement): void {
    this.workbench.append(panel);
  }

  addView(id: ViewId, el: HTMLElement): void {
    el.hidden = id !== this.current;
    this.views.set(id, el);
    this.sidebar.append(el);
  }

  /* ---------------- Sizing ---------------- */

  private setSidebarWidth(w: number): void {
    const max = Math.max(240, window.innerWidth * 0.5);
    state.settings.sidebarWidth = Math.round(Math.min(max, Math.max(200, w)));
    this.shell.style.setProperty("--sidebar-w", `${state.settings.sidebarWidth}px`);
  }

  private setPanelHeight(px: number): void {
    const max = Math.max(160, window.innerHeight - 260);
    state.settings.panelHeight = Math.round(Math.min(max, Math.max(120, px)));
    this.shell.style.setProperty("--panel-h", `${state.settings.panelHeight}px`);
  }

  /* ---------------- Views ---------------- */

  showView(id: ViewId): void {
    if (!state.settings.sidebarVisible) this.toggleSidebar(true);
    this.current = id;
    for (const [k, el] of this.views) el.hidden = k !== id;
    for (const [k, b] of this.actButtons) b.setAttribute("aria-pressed", String(k === id));
  }

  /** Activity-bar click: switch views, or hide the sidebar when the view is already showing. */
  toggleView(id: ViewId): void {
    if (this.current === id && state.settings.sidebarVisible) this.toggleSidebar(false);
    else this.showView(id);
  }

  toggleSidebar(show = !state.settings.sidebarVisible): void {
    this.shell.classList.toggle("no-sidebar", !show);
    for (const [k, b] of this.actButtons) b.setAttribute("aria-pressed", String(show && k === this.current));
    updateSettings({ sidebarVisible: show });
  }

  togglePanel(show = !state.settings.panelVisible): void {
    if (show === state.settings.panelVisible && show === !this.shell.classList.contains("no-panel")) return;
    this.shell.classList.toggle("no-panel", !show);
    updateSettings({ panelVisible: show });
    this.syncToolButtons();
    if (!show) app.editor.currentEditor()?.focus();
  }

  syncToolButtons(): void {
    const page = app.panel?.currentPage();
    for (const [k, b] of this.toolButtons) b.setAttribute("aria-pressed", String(state.settings.panelVisible && page === k));
  }

  /* ---------------- Title bar ---------------- */

  private buildTitlebar(): HTMLElement {
    const win = getCurrentWindow();

    this.menuToggle = h(
      "button",
      { type: "button", class: "icon-btn tb-icon", "aria-label": "Main menu", "aria-expanded": "false", dataset: { tip: "Main menu", kbd: "Alt" }, onclick: () => this.toggleMenubar() },
      icon("menu"),
    );
    this.menubar = h("nav", { class: "menubar", "aria-label": "Application menu" });
    MENUS.forEach(([name], i) => {
      const b = h("button", { type: "button", class: "menu-btn", "aria-haspopup": "menu", "aria-expanded": "false" }, name);
      b.addEventListener("click", () => this.openMenu(i));
      b.addEventListener("pointerenter", () => {
        if (this.menuButtons.some((x) => x.getAttribute("aria-expanded") === "true") && b.getAttribute("aria-expanded") !== "true") {
          document.querySelector<HTMLElement>(".overlay-root .scrim")?.dispatchEvent(new PointerEvent("pointerdown"));
          this.openMenu(i);
        }
      });
      this.menuButtons.push(b);
      this.menubar.append(b);
    });

    this.projectWidget = h("button", { type: "button", class: "tb-widget project-widget", "aria-haspopup": "menu", onclick: (e: MouseEvent) => this.projectMenu(e.currentTarget as HTMLElement) });
    this.branchWidget = h("button", { type: "button", class: "tb-widget", hidden: true, onclick: () => void pickBranch() });

    const center = h(
      "button",
      {
        type: "button",
        class: "command-center",
        "aria-label": "Search files and commands",
        dataset: { tip: "Search everywhere", kbd: "Ctrl+P" },
        onclick: () => commands.run("palette.files"),
      },
      icon("search"),
      h("span", { class: "label" }, "Search files and commands"),
      h("kbd", null, "Ctrl+P"),
    );

    this.runLabel = h("button", { type: "button", class: "tb-widget run-config", "aria-haspopup": "listbox", onclick: () => void this.chooseRun() });
    this.runBtn = h("button", { type: "button", class: "icon-btn tb-icon run-btn", onclick: () => this.toggleRun() });

    const layoutBtn = (ic: IconName, label: string, cmd: string) =>
      h(
        "button",
        { type: "button", class: "icon-btn tb-icon", "aria-label": label, dataset: { tip: label, kbd: commands.keysFor(cmd) ?? "" }, onclick: () => commands.run(cmd) },
        icon(ic),
      );

    this.maxBtn = h("button", { type: "button", class: "win-btn", "aria-label": "Maximize", onclick: () => void win.toggleMaximize() }, captionGlyph("max"));
    const syncMax = async () => {
      const m = await win.isMaximized();
      clear(this.maxBtn);
      this.maxBtn.append(captionGlyph(m ? "restore" : "max"));
      this.maxBtn.setAttribute("aria-label", m ? "Restore" : "Maximize");
    };
    void win.onResized(() => void syncMax());
    void syncMax();

    return h(
      "header",
      { class: "titlebar", "data-tauri-drag-region": "" },
      h("div", { class: "tb-brand", "data-tauri-drag-region": "" }, logo()),
      this.menuToggle,
      this.menubar,
      h("div", { class: "tb-widgets" }, this.projectWidget, this.branchWidget),
      h("div", { class: "tb-center", "data-tauri-drag-region": "" }, center),
      h("div", { class: "tb-run" }, this.runLabel, this.runBtn),
      h("div", { class: "tb-actions" }, layoutBtn("panelLeft", "Toggle side bar", "layout.sidebar"), layoutBtn("panelBottom", "Toggle panel", "layout.panel")),
      h(
        "div",
        { class: "win-controls" },
        h("button", { type: "button", class: "win-btn", "aria-label": "Minimize", onclick: () => void win.minimize() }, captionGlyph("min")),
        this.maxBtn,
        h("button", { type: "button", class: "win-btn close", "aria-label": "Close", onclick: () => commands.run("window.close") }, captionGlyph("close")),
      ),
    );
  }

  toggleMenubar(open = !this.shell.classList.contains("menus-open")): void {
    this.shell.classList.toggle("menus-open", open);
    this.menuToggle.setAttribute("aria-expanded", String(open));
  }

  openMenu(index: number): void {
    const [, ids] = MENUS[index];
    const btn = this.menuButtons[index];
    const items: MenuItem[] = ids.map((id) => {
      if (id === "sep") return "sep";
      const c = commands.get(id);
      if (!c) return { label: id, run: () => undefined, disabled: true };
      return { label: c.title, keys: c.keys ?? c.hint, run: c.run, disabled: c.when ? !c.when() : false };
    });
    const r = btn.getBoundingClientRect();
    btn.setAttribute("aria-expanded", "true");
    showMenu(items, { x: r.left, y: r.bottom + 4 }, {
      onClose: () => {
        btn.setAttribute("aria-expanded", "false");
        if (!this.menuButtons.some((b) => b.getAttribute("aria-expanded") === "true")) this.toggleMenubar(false);
      },
      onArrow: (dir) => this.openMenu((index + dir + MENUS.length) % MENUS.length),
    });
  }

  private renderProject(): void {
    clear(this.projectWidget);
    if (state.root) {
      const name = basename(state.root);
      this.projectWidget.append(projectBadge(name), h("span", { class: "w-label" }, name), icon("chevronDown", "icon chev"));
      this.projectWidget.setAttribute("aria-label", `Project ${name}. Switch project`);
      this.projectWidget.dataset.tip = state.root;
    } else {
      this.projectWidget.append(icon("folderOpen"), h("span", { class: "w-label" }, "Open project"), icon("chevronDown", "icon chev"));
      this.projectWidget.setAttribute("aria-label", "Open a project");
      this.projectWidget.dataset.tip = "Open or switch project";
    }
  }

  private projectMenu(anchor: HTMLElement): void {
    const r = anchor.getBoundingClientRect();
    const recent = state.settings.recent.filter((p) => !state.root || p.toLowerCase() !== state.root.toLowerCase());
    showMenu(
      [
        { label: "Open folder…", keys: "Ctrl+Alt+O", run: () => pickFolder() },
        ...(recent.length ? (["sep"] as const) : []),
        ...recent.slice(0, 7).map((p) => ({ label: `${basename(p)}  ·  ${p}`, run: () => openFolder(p) })),
        "sep",
        { label: "Close project", disabled: !state.root, run: () => closeFolder() },
      ],
      { x: r.left, y: r.bottom + 4 },
    );
  }

  private renderBranch(): void {
    const g = state.git;
    this.branchWidget.hidden = !g;
    if (!g) {
      this.gitBadge.textContent = "";
      return;
    }
    clear(this.branchWidget);
    this.branchWidget.append(icon("branch"), h("span", { class: "w-label" }, g.branch || "detached"));
    if (g.ahead || g.behind) {
      this.branchWidget.append(h("span", { class: "w-sync" }, `${g.ahead ? `↑${g.ahead}` : ""}${g.behind ? ` ↓${g.behind}` : ""}`.trim()));
    }
    this.branchWidget.append(icon("chevronDown", "icon chev"));
    this.branchWidget.setAttribute("aria-label", `Branch ${g.branch}. Switch branch`);
    this.branchWidget.dataset.tip = "Switch branch";
    this.gitBadge.textContent = g.files.length ? String(g.files.length > 99 ? "99+" : g.files.length) : "";
  }

  /* ---------------- Run widget ---------------- */

  async refreshRun(): Promise<void> {
    this.runConfigs = await detectConfigs().catch(() => []);
    this.renderRun();
  }

  private selectedRun(): RunConfig | undefined {
    const key = chosenKey();
    return this.runConfigs.find((c) => c.key === key) ?? this.runConfigs[0];
  }

  private renderRun(): void {
    const cfg = this.selectedRun();
    clear(this.runLabel);
    clear(this.runBtn);
    const running = !!cfg && app.panel?.isRunning(cfg.key);
    this.runLabel.disabled = !this.runConfigs.length;
    this.runBtn.disabled = !cfg;
    if (cfg) {
      this.runLabel.append(icon(cfg.icon), h("span", { class: "w-label" }, cfg.label), icon("chevronDown", "icon chev"));
      this.runLabel.setAttribute("aria-label", `Run configuration ${cfg.label}. Change configuration`);
      this.runLabel.dataset.tip = cfg.detail;
    } else {
      this.runLabel.append(h("span", { class: "w-label" }, "No run configuration"));
      this.runLabel.setAttribute("aria-label", "No run configuration found");
      this.runLabel.dataset.tip = "Open a project with a package.json, Cargo.toml or go.mod, or a script file";
    }
    this.runBtn.classList.toggle("running", running);
    this.runBtn.append(icon(running ? "stop" : "play"));
    const label = running ? `Stop ${cfg?.label}` : cfg ? `Run ${cfg.label}` : "Run";
    this.runBtn.setAttribute("aria-label", label);
    this.runBtn.dataset.tip = label;
    this.runBtn.dataset.kbd = running ? "Ctrl+F2" : "Shift+F10";
  }

  async chooseRun(): Promise<void> {
    await this.refreshRun();
    if (!this.runConfigs.length) {
      toast("Nothing to run yet. Open a project with a package.json, Cargo.toml or go.mod, or open a script file.", "info");
      return;
    }
    const cfg = await pick(
      "Choose what to run",
      this.runConfigs.map((c) => ({ label: c.label, detail: c.detail, value: c })),
    );
    if (!cfg) return;
    choose(cfg.key);
    this.renderRun();
    void this.startRun();
  }

  async startRun(): Promise<void> {
    if (!this.runConfigs.length) await this.refreshRun();
    const cfg = this.selectedRun();
    if (!cfg) return void this.chooseRun();
    await app.panel.run(cfg.key, cfg.label, cfg.command);
    this.renderRun();
  }

  stopRun(): void {
    const cfg = this.selectedRun();
    if (cfg) app.panel.stop(cfg.key);
  }

  private toggleRun(): void {
    const cfg = this.selectedRun();
    if (cfg && app.panel.isRunning(cfg.key)) this.stopRun();
    else void this.startRun();
  }

  /* ---------------- Activity bar ---------------- */

  private buildActivityBar(): HTMLElement {
    const item = (id: ViewId, ic: IconName, label: string, cmd: string) => {
      const b = h(
        "button",
        {
          type: "button",
          class: "act-btn",
          "aria-label": label,
          "aria-pressed": String(id === this.current && state.settings.sidebarVisible),
          dataset: { tip: label, kbd: commands.keysFor(cmd) ?? "", tipSide: "right" },
          onclick: () => this.toggleView(id),
        },
        icon(ic),
      );
      this.actButtons.set(id, b);
      return b;
    };
    const tool = (id: "terminal" | "problems", ic: IconName, label: string, cmd: string) => {
      const b = h(
        "button",
        {
          type: "button",
          class: "act-btn",
          "aria-label": label,
          "aria-pressed": "false",
          dataset: { tip: label, kbd: commands.keysFor(cmd) ?? "", tipSide: "right" },
          onclick: () => {
            const showing = state.settings.panelVisible && app.panel.currentPage() === id;
            if (showing) this.togglePanel(false);
            else if (id === "terminal") void app.panel.focusTerminal();
            else commands.run("view.problems");
            this.syncToolButtons();
          },
        },
        icon(ic),
      );
      this.toolButtons.set(id, b);
      return b;
    };
    this.gitBadge = h("span", { class: "act-badge", "aria-hidden": "true" });
    const git = item("git", "branch", "Source control", "view.git");
    git.append(this.gitBadge);
    return h(
      "nav",
      { class: "activitybar", "aria-label": "Tool windows" },
      item("explorer", "files", "Project", "view.explorer"),
      item("search", "search", "Find in files", "search.focus"),
      git,
      h("span", { class: "spacer" }),
      tool("terminal", "terminal", "Terminal", "terminal.toggle"),
      tool("problems", "warning", "Problems", "view.problems"),
      h("span", { class: "act-sep", "aria-hidden": "true" }),
      item("settings", "settings", "Settings", "view.settings"),
    );
  }

  /* ---------------- Welcome ---------------- */

  renderWelcome(): void {
    clear(this.welcome);
    const hour = new Date().getHours();
    const greeting = hour < 5 ? "Burning the midnight oil" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
    const recent = state.settings.recent;
    const shortcut = (label: string, cmd: string) => h("li", null, label, h("kbd", null, commands.keysFor(cmd) ?? ""));
    this.welcome.append(
      h(
        "div",
        { class: "welcome-inner" },
        h(
          "div",
          { class: "welcome-head" },
          h("div", { class: "welcome-mark" }, logo()),
          h("h1", null, greeting),
          h(
            "p",
            { class: "lede" },
            state.root ? `${basename(state.root)} is open and ready. Pick a file from the project, or jump straight to one.` : "Open a project to get started, or pick up where you left off.",
          ),
        ),
        h(
          "div",
          { class: "welcome-actions" },
          state.root
            ? h("button", { class: "btn primary", onclick: () => commands.run("palette.files") }, icon("search"), "Go to file")
            : h("button", { class: "btn primary", onclick: () => commands.run("folder.open") }, icon("folderOpen"), "Open folder"),
          h("button", { class: "btn", onclick: () => commands.run("file.open") }, "Open file"),
          h("button", { class: "btn", onclick: () => commands.run("file.new") }, "New file"),
        ),
        h(
          "div",
          { class: "welcome-cols" },
          h(
            "section",
            { class: "welcome-card" },
            h("h2", null, "Recent projects"),
            recent.length
              ? h(
                  "ul",
                  { class: "recent-list" },
                  recent.slice(0, 5).map((p) =>
                    h(
                      "li",
                      null,
                      h(
                        "button",
                        { type: "button", onclick: () => void openFolder(p), "aria-label": `Open ${p}` },
                        projectBadge(basename(p), "lg"),
                        h("span", { class: "r-text" }, h("span", { class: "r-name" }, basename(p)), h("span", { class: "r-path" }, p)),
                      ),
                    ),
                  ),
                )
              : h("p", { class: "muted" }, "Projects you open will appear here."),
          ),
          h(
            "section",
            { class: "welcome-card" },
            h("h2", null, "Handy shortcuts"),
            h(
              "ul",
              { class: "shortcut-list" },
              shortcut("Search everywhere", "palette.files"),
              shortcut("Run a command", "palette.commands"),
              shortcut("Find in files", "search.focus"),
              shortcut("Run project", "run.start"),
              shortcut("Toggle terminal", "terminal.toggle"),
            ),
          ),
        ),
      ),
    );
  }
}
