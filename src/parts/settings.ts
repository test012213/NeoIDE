import { api } from "../lib/api";
import { h } from "../lib/dom";
import { bus, state, updateSettings, type Settings } from "../lib/store";
import { themeSection } from "./theme-picker";

type Key = keyof Settings;

let uid = 0;

function switchRow(label: string, k: Key, hint?: string): HTMLElement {
  const id = `set-${++uid}`;
  const sw = h("button", {
    type: "button",
    class: "switch",
    role: "switch",
    id,
    "aria-checked": String(!!state.settings[k]),
    onclick: () => updateSettings({ [k]: !state.settings[k] } as Partial<Settings>),
  });
  bus.on("settings", (s) => sw.setAttribute("aria-checked", String(!!s[k])));
  return h(
    "div",
    { class: "setting" },
    h("div", { class: "setting-inline" }, h("label", { for: id }, label), sw),
    hint ? h("div", { class: "hint" }, hint) : null,
  );
}

function selectRow<T extends string | number>(label: string, k: Key, options: [T, string][], hint?: string): HTMLElement {
  const id = `set-${++uid}`;
  const sel = h(
    "select",
    { class: "field", id },
    options.map(([v, text]) => h("option", { value: String(v) }, text)),
  );
  sel.value = String(state.settings[k]);
  sel.addEventListener("change", () => {
    const raw = sel.value;
    const v = typeof options[0][0] === "number" ? Number(raw) : raw;
    updateSettings({ [k]: v } as Partial<Settings>);
  });
  bus.on("settings", (s) => (sel.value = String(s[k])));
  return h("div", { class: "setting" }, h("label", { for: id }, label), sel, hint ? h("div", { class: "hint" }, hint) : null);
}

function numberRow(label: string, k: Key, min: number, max: number): HTMLElement {
  const id = `set-${++uid}`;
  const input = h("input", { class: "field", id, type: "number", min: String(min), max: String(max), value: String(state.settings[k]) });
  const commit = () => {
    const n = Math.round(Number(input.value));
    if (Number.isFinite(n)) updateSettings({ [k]: Math.min(max, Math.max(min, n)) } as Partial<Settings>);
    input.value = String(state.settings[k]);
  };
  input.addEventListener("change", commit);
  bus.on("settings", (s) => {
    if (document.activeElement !== input) input.value = String(s[k]);
  });
  return h("div", { class: "setting" }, h("label", { for: id }, label), input);
}

function textRow(label: string, k: Key, hint: string): HTMLElement {
  const id = `set-${++uid}`;
  const input = h("input", { class: "field", id, type: "text", value: String(state.settings[k]), spellcheck: false });
  input.addEventListener("change", () => updateSettings({ [k]: input.value.trim() } as Partial<Settings>));
  return h("div", { class: "setting" }, h("label", { for: id }, label), input, h("div", { class: "hint" }, hint));
}

export function settingsView(): HTMLElement {
  const shellRow = selectRow("Default shell", "defaultShell", [["", "Automatic (PowerShell)"]]);
  void api.shells().then((shells) => {
    const sel = shellRow.querySelector("select")!;
    for (const s of shells) sel.append(h("option", { value: s.path }, s.name));
    sel.value = state.settings.defaultShell;
  });

  return h(
    "section",
    { class: "view", "aria-label": "Settings" },
    h("header", { class: "view-head" }, h("h2", { class: "view-title" }, "Settings")),
    h(
      "div",
      { class: "view-body" },
      h(
        "div",
        { class: "settings" },
        h(
          "section",
          null,
          h("h3", null, "Appearance"),
          themeSection(),
          switchRow("Mica window material", "mica", "Lets your desktop colour tint the window frame, like other Windows 11 apps."),
        ),
        h(
          "section",
          null,
          h("h3", null, "Editor"),
          numberRow("Font size", "fontSize", 9, 32),
          textRow("Font family", "fontFamily", "Leave empty to use Cascadia Code, then JetBrains Mono."),
          switchRow("Font ligatures", "fontLigatures"),
          numberRow("Line height", "lineHeight", 14, 44),
          selectRow("Tab size", "tabSize", [[2, "2 spaces"], [4, "4 spaces"], [8, "8 spaces"]]),
          switchRow("Indent with spaces", "insertSpaces"),
          switchRow("Word wrap", "wordWrap"),
          switchRow("Minimap", "minimap"),
          switchRow("Sticky scroll", "stickyScroll", "Keeps the current function or class name pinned at the top while you scroll."),
          switchRow("Bracket pair colours", "bracketColors"),
          selectRow("Line numbers", "lineNumbers", [["on", "On"], ["relative", "Relative"], ["off", "Off"]]),
          selectRow("Show whitespace", "renderWhitespace", [["none", "Never"], ["selection", "In selections"], ["boundary", "Between words"], ["all", "Always"]]),
          selectRow("Cursor style", "cursorStyle", [["line", "Line"], ["block", "Block"], ["underline", "Underline"]]),
          switchRow("Smooth cursor movement", "smoothCaret"),
        ),
        h(
          "section",
          null,
          h("h3", null, "Files"),
          selectRow("Auto save", "autoSave", [["off", "Off"], ["afterDelay", "After a short delay"], ["onFocusChange", "When the editor loses focus"]]),
          switchRow("Format on save", "formatOnSave", "Works for JavaScript, TypeScript, JSON, CSS and HTML."),
        ),
        h("section", null, h("h3", null, "Terminal"), shellRow, numberRow("Terminal font size", "terminalFontSize", 9, 28)),
      ),
    ),
  );
}
