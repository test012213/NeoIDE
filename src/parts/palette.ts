import { app } from "../app";
import * as commands from "../lib/commands";
import { h, clear, basename, joinPath } from "../lib/dom";
import { fuzzy, highlight } from "../lib/fuzzy";
import { fileIcon } from "../lib/lang";
import { mount } from "../lib/overlays";
import { state } from "../lib/store";
import { workspaceFiles } from "../workspace";

interface Item {
  label: string;
  detail?: string;
  category?: string;
  keys?: string;
  icon?: SVGElement;
  run: () => unknown;
  indices?: number[];
}

const MAX_ITEMS = 80;
const recentCommands: string[] = [];

/** One input, several modes: files by default, ">" for commands, ":" for a line number. */
export async function openPalette(prefix = ""): Promise<void> {
  const input = h("input", {
    class: "palette-input",
    type: "text",
    spellcheck: false,
    "aria-label": "Search files and commands",
    "aria-controls": "palette-list",
    "aria-autocomplete": "list",
    role: "combobox",
    "aria-expanded": "true",
  });
  const list = h("div", { class: "palette-list", id: "palette-list", role: "listbox" });
  const foot = h(
    "div",
    { class: "palette-foot" },
    h("span", null, h("kbd", null, "↑"), h("kbd", null, "↓"), "Move"),
    h("span", null, h("kbd", null, "Enter"), "Open"),
    h("span", null, h("kbd", null, ">"), "Commands"),
    h("span", null, h("kbd", null, ":"), "Go to line"),
    h("span", null, h("kbd", null, "Esc"), "Close"),
  );
  const scrim = h("div", { class: "scrim" });
  const box = h("div", { class: "palette surface", role: "dialog", "aria-label": "Command palette" }, input, list, foot);
  const close = mount(scrim, box);
  scrim.addEventListener("pointerdown", close);

  let items: Item[] = [];
  let active = 0;
  let files: string[] = [];
  const filesReady = workspaceFiles().then((f) => (files = f)).catch(() => (files = []));

  const choose = (item: Item | undefined) => {
    if (!item) return;
    close();
    void item.run();
  };

  const paint = () => {
    clear(list);
    if (!items.length) {
      list.append(h("div", { class: "palette-empty" }, emptyText(input.value)));
      return;
    }
    items.forEach((it, i) => {
      const label = h("span", { class: "p-label" }, it.category ? h("span", { class: "p-cat" }, `${it.category}: `) : null, it.indices ? highlight(it.label, it.indices) : it.label);
      const row = h(
        "div",
        { class: `palette-item${i === active ? " active" : ""}`, role: "option", id: `pi-${i}`, "aria-selected": String(i === active) },
        it.icon ?? null,
        h("span", { class: "p-main" }, label, it.detail ? h("span", { class: "p-detail" }, it.detail) : null),
        it.keys ? h("kbd", null, it.keys) : null,
      );
      row.addEventListener("pointermove", () => {
        if (active !== i) {
          active = i;
          paint();
        }
      });
      row.addEventListener("click", () => choose(it));
      list.append(row);
    });
    input.setAttribute("aria-activedescendant", `pi-${active}`);
    list.querySelector(".palette-item.active")?.scrollIntoView({ block: "nearest" });
  };

  const update = async () => {
    const v = input.value;
    active = 0;
    if (v.startsWith(">")) items = commandItems(v.slice(1).trim());
    else if (v.startsWith(":")) items = lineItems(v.slice(1).trim());
    else {
      await filesReady;
      if (input.value !== v) return;
      items = fileItems(v.trim(), files);
    }
    paint();
  };

  input.addEventListener("input", () => void update());
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      active = (active + 1) % Math.max(1, items.length);
      paint();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      active = (active - 1 + items.length) % Math.max(1, items.length);
      paint();
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(items[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") e.preventDefault();
  });

  input.value = prefix;
  input.focus();
  await update();
}

function emptyText(v: string): string {
  if (v.startsWith(">")) return "No matching commands.";
  if (v.startsWith(":")) return "Type a line number, optionally followed by :column.";
  if (!state.root) return "Open a folder to search its files, or type > to run a command.";
  return "No matching files.";
}

function commandItems(q: string): Item[] {
  const cmds = commands.all();
  const scored = cmds
    .map((c) => {
      const text = `${c.category ? c.category + ": " : ""}${c.title}`;
      const m = fuzzy(q, text);
      return m ? { c, m, offset: c.category ? c.category.length + 2 : 0 } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  if (q) scored.sort((a, b) => b.m.score - a.m.score);
  else scored.sort((a, b) => rank(b.c.id) - rank(a.c.id) || a.c.title.localeCompare(b.c.title));
  return scored.slice(0, MAX_ITEMS).map(({ c, m, offset }) => ({
    label: c.title,
    category: c.category,
    keys: c.keys ?? c.hint,
    indices: m.indices.filter((i) => i >= offset).map((i) => i - offset),
    run: () => {
      recentCommands.splice(recentCommands.indexOf(c.id) >>> 0, recentCommands.includes(c.id) ? 1 : 0);
      recentCommands.unshift(c.id);
      return c.run();
    },
  }));
}

function rank(id: string): number {
  const i = recentCommands.indexOf(id);
  return i < 0 ? 0 : 100 - i;
}

function lineItems(q: string): Item[] {
  const ed = app.editor.currentEditor();
  const model = ed?.getModel();
  if (!ed || !model) return [];
  const [ln, col] = q.split(/[:,]/).map((n) => parseInt(n, 10));
  if (!ln) return [{ label: `Current line ${ed.getPosition()?.lineNumber ?? 1} of ${model.getLineCount()}. Type a line number to go there.`, run: () => undefined }];
  const line = Math.min(Math.max(1, ln), model.getLineCount());
  return [
    {
      label: `Go to line ${line}${col ? `, column ${col}` : ""}`,
      run: () => {
        const pos = { lineNumber: line, column: col || 1 };
        ed.setPosition(pos);
        ed.revealPositionInCenter(pos);
        ed.focus();
      },
    },
  ];
}

function fileItems(q: string, files: string[]): Item[] {
  const root = state.root;
  const openTabs = app.editor.tabs.filter((t) => t.path);
  if (!q) {
    const seen = new Set<string>();
    const recent: Item[] = [];
    for (const t of openTabs) {
      if (seen.has(t.path!)) continue;
      seen.add(t.path!);
      recent.push({ label: t.title, detail: "open", icon: fileIcon(t.title), run: () => app.editor.open(t.path!) });
    }
    const rest = files.slice(0, MAX_ITEMS).map((rel) => fileItem(rel, root!, []));
    return [...recent, ...rest].slice(0, MAX_ITEMS);
  }
  const scored: { rel: string; score: number; indices: number[] }[] = [];
  for (const rel of files) {
    const m = fuzzy(q, rel);
    if (m) scored.push({ rel, score: m.score, indices: m.indices });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, MAX_ITEMS).map((s) => fileItem(s.rel, root!, s.indices));
}

function fileItem(rel: string, root: string, indices: number[]): Item {
  const name = basename(rel);
  const nameStart = rel.length - name.length;
  const dir = rel.slice(0, Math.max(0, nameStart - 1));
  return {
    label: name,
    detail: dir,
    icon: fileIcon(name),
    indices: indices.filter((i) => i >= nameStart).map((i) => i - nameStart),
    run: () => app.editor.open(joinPath(root, rel.replace(/\//g, "\\")), { preview: false }),
  };
}

/** Generic picker used by the status bar (language, indentation, branch…). */
export function pick<T>(
  placeholder: string,
  options: { label: string; detail?: string; value: T }[],
  custom?: (text: string) => T,
  onActive?: (value: T) => void,
): Promise<T | undefined> {
  return new Promise((resolve) => {
    const input = h("input", { class: "palette-input", type: "text", placeholder, "aria-label": placeholder, spellcheck: false });
    const list = h("div", { class: "palette-list", role: "listbox" });
    const scrim = h("div", { class: "scrim" });
    const box = h("div", { class: "palette surface", role: "dialog", "aria-label": placeholder }, input, list);
    const close = mount(scrim, box);
    let settled = false;
    const done = (v: T | undefined) => {
      if (settled) return;
      settled = true;
      close();
      resolve(v);
    };
    scrim.addEventListener("pointerdown", () => done(undefined));
    let shown = options;
    let active = 0;
    const paint = () => {
      clear(list);
      shown.slice(0, 200).forEach((o, i) => {
        const row = h(
          "div",
          { class: `palette-item${i === active ? " active" : ""}`, role: "option", "aria-selected": String(i === active) },
          h("span", { class: "p-main" }, h("span", { class: "p-label" }, o.label), o.detail ? h("span", { class: "p-detail" }, o.detail) : null),
        );
        row.addEventListener("click", () => done(o.value));
        list.append(row);
      });
      if (!shown.length) list.append(h("div", { class: "palette-empty" }, "No matches."));
      list.querySelector(".palette-item.active")?.scrollIntoView({ block: "nearest" });
    };
    const moved = () => {
      paint();
      if (onActive && shown[active]) onActive(shown[active].value);
    };
    input.addEventListener("input", () => {
      const q = input.value.trim();
      shown = q ? options.filter((o) => fuzzy(q, o.label + " " + (o.detail ?? ""))) : options;
      active = 0;
      moved();
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        active = Math.min(shown.length - 1, active + 1);
        moved();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        active = Math.max(0, active - 1);
        moved();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (shown[active]) done(shown[active].value);
        else if (custom && input.value.trim()) done(custom(input.value.trim()));
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        done(undefined);
      }
    });
    input.focus();
    paint();
  });
}
