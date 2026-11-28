import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/400-italic.css";
import "./styles/tokens.css";
import "./styles/app.css";

import { getCurrentWindow, Effect } from "@tauri-apps/api/window";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { app } from "./app";
import { EditorManager } from "./editor/editor";
import { monaco } from "./editor/monaco-setup";
import { chromeVars, PRESETS } from "./editor/presets";
import { api } from "./lib/api";
import * as commands from "./lib/commands";
import { h } from "./lib/dom";
import { dialog, initOverlays, overlayOpen, toast } from "./lib/overlays";
import { bus, effectivePalette, state, updateSettings } from "./lib/store";
import { Explorer, pickFile, pickFolder } from "./parts/explorer";
import { GitView } from "./parts/git";
import { Layout } from "./parts/layout";
import { openPalette, pick } from "./parts/palette";
import { Panel } from "./parts/panel";
import { SearchView } from "./parts/search";
import { settingsView } from "./parts/settings";
import { runOnboarding } from "./parts/onboarding";
import { initStatusBar } from "./parts/statusbar";
import { closeFolder, initWorkspaceEvents, openFolder, refreshGit } from "./workspace";

const win = getCurrentWindow();

/* ---------------- Theme & window material ---------------- */

let micaApplied: boolean | null = null;

function applyAppearance(): void {
  const root = document.documentElement;
  const p = effectivePalette();
  if (root.dataset.palette !== p.name) {
    root.dataset.palette = p.name;
    root.dataset.mode = p.type;
    root.style.colorScheme = p.type;
    for (const [k, v] of Object.entries(chromeVars(p))) root.style.setProperty(k, v);
  }
  root.classList.toggle("mica", state.settings.mica);
  if (micaApplied !== state.settings.mica) {
    micaApplied = state.settings.mica;
    const req = state.settings.mica ? win.setEffects({ effects: [Effect.Mica] }) : win.clearEffects();
    void req.catch(() => root.classList.remove("mica"));
  }
}

/* ---------------- Editor helpers ---------------- */

function trigger(action: string): void {
  const ed = app.editor.currentEditor();
  if (!ed) return;
  ed.focus();
  const a = ed.getAction(action);
  if (a) void a.run();
  else ed.trigger("menu", action, null);
}

const hasEditor = () => !!app.editor.currentEditor();
const hasRoot = () => !!state.root;

async function requestClose(): Promise<void> {
  const dirty = app.editor.dirtyTabs();
  if (dirty.length) {
    const choice = await dialog(
      `Save changes to ${dirty.length === 1 ? dirty[0].title : `${dirty.length} files`} before closing?`,
      "Your changes will be lost if you don't save them.",
      [
        { label: "Cancel", value: "cancel" },
        { label: "Don't save", value: "discard" },
        { label: dirty.length === 1 ? "Save and close" : "Save all and close", value: "save", kind: "primary" },
      ],
      "cancel",
    );
    if (choice === "cancel") return;
    if (choice === "save") {
      for (const t of dirty) if (!(await app.editor.save(t, { silent: true }))) return;
    }
  }
  await win.destroy();
}

function registerCommands(): void {
  const L = app.layout;
  const E = app.editor;
  commands.register(
    // Palette
    { id: "palette.commands", title: "Show all commands", keys: "Ctrl+Shift+P", run: () => openPalette(">") },
    { id: "palette.commandsF1", title: "Show all commands", keys: "F1", run: () => openPalette(">"), when: () => false },
    { id: "palette.files", title: "Go to file…", keys: "Ctrl+P", run: () => openPalette("") },
    { id: "editor.goToLine", title: "Go to line…", category: "Go", keys: "Ctrl+G", when: hasEditor, run: () => openPalette(":") },

    // File
    { id: "file.new", title: "New file", category: "File", keys: "Ctrl+N", run: () => E.newUntitled() },
    { id: "file.open", title: "Open file…", category: "File", keys: "Ctrl+O", run: () => pickFile() },
    { id: "folder.open", title: "Open folder…", category: "File", keys: "Ctrl+Alt+O", run: () => pickFolder() },
    { id: "folder.close", title: "Close folder", category: "File", when: hasRoot, run: () => closeFolder() },
    { id: "file.save", title: "Save", category: "File", keys: "Ctrl+S", when: () => !!E.active, run: () => E.save() },
    { id: "file.saveAs", title: "Save as…", category: "File", keys: "Ctrl+Shift+S", when: hasEditor, run: () => E.saveAs() },
    { id: "file.saveAll", title: "Save all", category: "File", keys: "Ctrl+Alt+S", run: () => E.saveAllDirty() },
    {
      id: "file.autoSave",
      title: "Toggle auto save",
      category: "File",
      run: () => {
        const on = state.settings.autoSave === "off";
        updateSettings({ autoSave: on ? "afterDelay" : "off" });
        toast(on ? "Auto save is on. Files save a second after you stop typing." : "Auto save is off.", "info");
      },
    },
    { id: "file.reveal", title: "Reveal active file in Explorer", category: "File", when: () => !!E.active?.path, run: () => (L.showView("explorer"), app.explorer.reveal(E.active!.path!)) },
    { id: "file.revealOs", title: "Show active file in File Explorer", category: "File", when: () => !!E.active?.path, run: () => api.reveal(E.active!.path!) },
    { id: "editor.close", title: "Close editor", category: "View", keys: "Ctrl+W", when: () => !!E.active, run: () => E.close() },
    { id: "editor.closeF4", title: "Close editor", keys: "Ctrl+F4", when: () => false, run: () => E.close() },
    { id: "editor.closeAll", title: "Close all editors", category: "View", run: () => E.closeAll() },
    { id: "editor.next", title: "Next editor", category: "Go", keys: "Ctrl+Tab", run: () => E.cycle(1) },
    { id: "editor.prev", title: "Previous editor", category: "Go", keys: "Ctrl+Shift+Tab", run: () => E.cycle(-1) },
    { id: "editor.compareHead", title: "Compare active file with HEAD", category: "Git", when: () => !!E.active?.path && !!state.git, run: () => E.openDiff(E.active!.path!) },
    { id: "window.close", title: "Exit", category: "File", keys: "Alt+F4", run: () => requestClose() },

    // Edit (Monaco owns these shortcuts; we only show them)
    { id: "edit.undo", title: "Undo", category: "Edit", hint: "Ctrl+Z", when: hasEditor, run: () => trigger("undo") },
    { id: "edit.redo", title: "Redo", category: "Edit", hint: "Ctrl+Y", when: hasEditor, run: () => trigger("redo") },
    {
      id: "edit.cut",
      title: "Cut",
      category: "Edit",
      hint: "Ctrl+X",
      when: hasEditor,
      run: () => {
        app.editor.currentEditor()?.focus();
        document.execCommand("cut");
      },
    },
    {
      id: "edit.copy",
      title: "Copy",
      category: "Edit",
      hint: "Ctrl+C",
      when: hasEditor,
      run: () => {
        app.editor.currentEditor()?.focus();
        document.execCommand("copy");
      },
    },
    {
      id: "edit.paste",
      title: "Paste",
      category: "Edit",
      hint: "Ctrl+V",
      when: hasEditor,
      run: async () => {
        const ed = app.editor.currentEditor();
        if (!ed) return;
        const text = await navigator.clipboard.readText();
        ed.focus();
        ed.trigger("menu", "paste", { text });
      },
    },
    { id: "edit.find", title: "Find", category: "Edit", hint: "Ctrl+F", when: hasEditor, run: () => trigger("actions.find") },
    { id: "edit.replace", title: "Replace", category: "Edit", hint: "Ctrl+H", when: hasEditor, run: () => trigger("editor.action.startFindReplaceAction") },
    { id: "edit.comment", title: "Toggle line comment", category: "Edit", hint: "Ctrl+/", when: hasEditor, run: () => trigger("editor.action.commentLine") },
    { id: "edit.format", title: "Format document", category: "Edit", hint: "Shift+Alt+F", when: hasEditor, run: () => trigger("editor.action.formatDocument") },
    { id: "edit.selectAll", title: "Select all", category: "Edit", hint: "Ctrl+A", when: hasEditor, run: () => trigger("editor.action.selectAll") },
    { id: "edit.gotoDefinition", title: "Go to definition", category: "Go", hint: "F12", when: hasEditor, run: () => trigger("editor.action.revealDefinition") },
    { id: "edit.references", title: "Find all references", category: "Go", hint: "Shift+F12", when: hasEditor, run: () => trigger("editor.action.goToReferences") },
    { id: "edit.symbols", title: "Go to symbol in file", category: "Go", hint: "Ctrl+Shift+O", when: hasEditor, run: () => trigger("editor.action.quickOutline") },
    { id: "edit.rename", title: "Rename symbol", category: "Edit", hint: "F2", when: hasEditor, run: () => trigger("editor.action.rename") },
    { id: "edit.multiCursorDown", title: "Add cursor below", category: "Selection", hint: "Ctrl+Alt+Down", when: hasEditor, run: () => trigger("editor.action.insertCursorBelow") },
    { id: "edit.selectNext", title: "Add next occurrence to selection", category: "Selection", hint: "Ctrl+D", when: hasEditor, run: () => trigger("editor.action.addSelectionToNextFindMatch") },
    { id: "edit.foldAll", title: "Fold all", category: "View", when: hasEditor, run: () => trigger("editor.foldAll") },
    { id: "edit.unfoldAll", title: "Unfold all", category: "View", when: hasEditor, run: () => trigger("editor.unfoldAll") },
    { id: "edit.sortLines", title: "Sort lines ascending", category: "Edit", when: hasEditor, run: () => trigger("editor.action.sortLinesAscending") },
    { id: "edit.trimWhitespace", title: "Trim trailing whitespace", category: "Edit", when: hasEditor, run: () => trigger("editor.action.trimTrailingWhitespace") },

    // Views & layout
    { id: "view.explorer", title: "Show Explorer", category: "View", keys: "Ctrl+Shift+E", run: () => L.showView("explorer") },
    { id: "view.search", title: "Show Search", category: "View", run: () => app.search.focus() },
    { id: "search.focus", title: "Search in files", category: "Search", keys: "Ctrl+Shift+F", run: () => app.search.focus() },
    { id: "view.git", title: "Show Source control", category: "View", keys: "Ctrl+Shift+G", run: () => L.showView("git") },
    { id: "view.settings", title: "Open Settings", category: "Preferences", keys: "Ctrl+,", run: () => L.showView("settings") },
    { id: "layout.sidebar", title: "Toggle side bar", category: "View", keys: "Ctrl+B", run: () => L.toggleSidebar() },
    { id: "layout.panel", title: "Toggle panel", category: "View", keys: "Ctrl+J", run: () => L.togglePanel() },
    { id: "view.problems", title: "Show problems", category: "View", keys: "Ctrl+Shift+M", run: () => (L.togglePanel(true), app.panel.show("problems")) },
    { id: "view.output", title: "Show output", category: "View", run: () => (L.togglePanel(true), app.panel.show("output")) },
    { id: "view.wordWrap", title: "Toggle word wrap", category: "View", keys: "Alt+Z", run: () => updateSettings({ wordWrap: !state.settings.wordWrap }) },
    { id: "view.minimap", title: "Toggle minimap", category: "View", run: () => updateSettings({ minimap: !state.settings.minimap }) },
    {
      id: "view.theme",
      title: "Change color theme…",
      category: "Preferences",
      run: async () => {
        const before = state.settings.theme;
        const t = await pick(
          "Choose a color theme",
          [
            ...PRESETS.map(({ palette, detail }) => ({ label: palette.label, detail: `${detail} · ${palette.type}`, value: palette.name })),
            { label: "System", detail: "Hearth or Linen, following Windows", value: "system" },
            { label: "Your colors…", detail: "Build a theme from any color", value: "custom" },
          ],
          undefined,
          // Arrowing through the list previews each theme live.
          (v) => v !== "custom" && updateSettings({ theme: v }),
        );
        if (t === "custom") {
          updateSettings({ theme: "custom" });
          app.layout.showView("settings");
        } else updateSettings({ theme: t ?? before });
      },
    },
    { id: "view.mica", title: "Toggle Mica window material", category: "Preferences", run: () => updateSettings({ mica: !state.settings.mica }) },
    { id: "view.zoomIn", title: "Increase editor font size", category: "View", keys: "Ctrl+=", run: () => updateSettings({ fontSize: Math.min(32, state.settings.fontSize + 1) }) },
    { id: "view.zoomOut", title: "Decrease editor font size", category: "View", keys: "Ctrl+-", run: () => updateSettings({ fontSize: Math.max(9, state.settings.fontSize - 1) }) },
    { id: "view.zoomReset", title: "Reset editor font size", category: "View", keys: "Ctrl+0", run: () => updateSettings({ fontSize: 14 }) },
    { id: "window.fullscreen", title: "Toggle full screen", category: "View", keys: "F11", run: async () => win.setFullscreen(!(await win.isFullscreen())) },

    // Terminal
    { id: "terminal.new", title: "New terminal", category: "Terminal", keys: "Ctrl+Shift+`", run: () => app.panel.newTerminal() },
    {
      id: "terminal.toggle",
      title: "Toggle terminal",
      category: "Terminal",
      keys: "Ctrl+`",
      run: () => (state.settings.panelVisible ? L.togglePanel(false) : app.panel.focusTerminal()),
    },

    // Run
    { id: "run.start", title: "Run", category: "Run", keys: "Shift+F10", run: () => L.startRun() },
    { id: "run.stop", title: "Stop", category: "Run", keys: "Ctrl+F2", run: () => L.stopRun() },
    { id: "run.choose", title: "Choose run configuration…", category: "Run", run: () => L.chooseRun() },

    // Git
    { id: "git.commit", title: "Commit", category: "Git", when: () => !!state.git, run: () => (L.showView("git"), app.git.commit()) },
    { id: "git.pull", title: "Pull", category: "Git", when: () => !!state.git, run: () => app.git.sync("pull") },
    { id: "git.push", title: "Push", category: "Git", when: () => !!state.git, run: () => app.git.sync("push") },
    { id: "git.refresh", title: "Refresh status", category: "Git", when: hasRoot, run: () => refreshGit() },
    { id: "explorer.newFile", title: "New file in folder", category: "Explorer", when: hasRoot, run: () => (L.showView("explorer"), app.explorer.startCreate("file")) },
    { id: "explorer.newFolder", title: "New folder", category: "Explorer", when: hasRoot, run: () => (L.showView("explorer"), app.explorer.startCreate("folder")) },

    // Help
    {
      id: "help.shortcuts",
      title: "Keyboard shortcuts",
      category: "Help",
      run: async () => {
        const list = commands
          .all()
          .filter((c) => c.keys || c.hint)
          .map((c) => ({ label: `${c.category ? c.category + ": " : ""}${c.title}`, detail: c.keys ?? c.hint, value: c.id }));
        const id = await pick("Keyboard shortcuts — choose one to run it", list);
        if (id) commands.run(id);
      },
    },
    { id: "help.setup", title: "Run first-time setup again", category: "Help", run: () => runOnboarding(openFolder) },
    {
      id: "help.about",
      title: "About NeoIDE",
      category: "Help",
      run: () =>
        dialog(
          "NeoIDE 0.1.0",
          "A code editor for Windows 11. Built with Rust and Tauri, using the Monaco editor and xterm.js from the open-source VS Code ecosystem.",
          [{ label: "Close", value: true, kind: "primary" }],
          true,
        ),
    },
  );
}

/* ---------------- Boot ---------------- */

async function boot(): Promise<void> {
  applyAppearance();
  initOverlays();

  const layout = new Layout(document.getElementById("app")!);
  app.layout = layout;
  app.editor = new EditorManager(layout.editorArea, layout.welcome);
  app.explorer = new Explorer();
  app.search = new SearchView();
  app.git = new GitView();
  app.panel = new Panel();

  layout.addView("explorer", app.explorer.el);
  layout.addView("search", app.search.el);
  layout.addView("git", app.git.el);
  layout.addView("settings", settingsView());
  layout.attachPanel(app.panel.el);
  layout.showView("explorer");
  if (!state.settings.sidebarVisible) layout.toggleSidebar(false);

  registerCommands();
  commands.installKeybindings(() => overlayOpen());
  initStatusBar(layout.statusLeft, layout.statusRight);
  await initWorkspaceEvents();

  bus.on("settings", applyAppearance);
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
    if (state.settings.theme === "system") bus.emit("settings", state.settings);
  });
  void document.fonts.ready.then(() => monaco.editor.remeasureFonts());

  // Alt+F4 and taskbar close go through the same unsaved-changes check.
  void win.onCloseRequested((e) => {
    e.preventDefault();
    void requestClose();
  });

  // Dropping files opens them; dropping a folder opens it as the workspace.
  void getCurrentWebview().onDragDropEvent(async (e) => {
    if (e.payload.type !== "drop") return;
    for (const p of e.payload.paths) {
      try {
        await api.readDir(p);
        await openFolder(p);
        return;
      } catch {
        await app.editor.open(p, { preview: false });
      }
    }
  });

  // Keep the browser's own shortcuts (reload, find, print) out of the way.
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if ((e.ctrlKey && ["r", "p", "u"].includes(k)) || e.key === "F5" || (e.ctrlKey && e.shiftKey && k === "i" && !import.meta.env.DEV)) e.preventDefault();
  });
  document.addEventListener("contextmenu", (e) => {
    const t = e.target as HTMLElement;
    if (!t.closest("input, textarea, .monaco-editor")) e.preventDefault();
  });

  if (state.settings.panelVisible) void app.panel.newTerminal();

  const startup = await api.startupPath().catch(() => null);
  if (startup) {
    try {
      await api.readDir(startup);
      await openFolder(startup);
    } catch {
      await app.editor.open(startup, { preview: false });
    }
  } else if (state.settings.recent[0] && (await api.exists(state.settings.recent[0]))) {
    await openFolder(state.settings.recent[0]);
  }

  document.body.append(h("span", { class: "sr-only", role: "status" }, "NeoIDE is ready"));
  if (!state.settings.onboarded && !startup) void runOnboarding(openFolder);
}

void boot();
