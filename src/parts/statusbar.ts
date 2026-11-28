import { app } from "../app";
import { monaco, languageName } from "../editor/monaco-setup";
import type { CursorInfo } from "../editor/editor";
import * as commands from "../lib/commands";
import { h, clear } from "../lib/dom";
import { icon, type IconName } from "../lib/icons";
import { bus } from "../lib/store";
import { pick } from "./palette";

function item(label: string, onClick?: () => void, ic?: IconName): HTMLElement {
  const content = [ic ? icon(ic) : null, h("span", null, label)].filter(Boolean) as Node[];
  if (!onClick) return h("span", { class: "sb-item" }, ...content);
  return h("button", { type: "button", class: "sb-item", "aria-label": label, dataset: { tip: label }, onclick: onClick }, ...content);
}

export function initStatusBar(left: HTMLElement, right: HTMLElement): void {
  const problems = h("button", { type: "button", class: "sb-item", "aria-label": "Show problems", dataset: { tip: "Show problems" }, onclick: () => commands.run("view.problems") });
  const unsaved = h("span", { class: "sb-item sb-dirty", hidden: true });
  left.append(problems, unsaved);

  const renderProblems = ({ errors, warnings }: { errors: number; warnings: number }) => {
    clear(problems);
    problems.append(
      h("span", { class: errors ? "err" : "", style: "display:inline-flex" }, icon("error")),
      h("span", null, String(errors)),
      h("span", { class: warnings ? "warn" : "", style: "display:inline-flex;margin-left:4px" }, icon("warning")),
      h("span", null, String(warnings)),
    );
    problems.setAttribute("aria-label", `${errors} errors, ${warnings} warnings. Show problems`);
  };
  renderProblems({ errors: 0, warnings: 0 });
  bus.on("problems", renderProblems);

  bus.on("dirty-change", (n) => {
    unsaved.hidden = n === 0;
    unsaved.textContent = `${n} unsaved`;
  });

  const cursor = item("", () => commands.run("editor.goToLine"));
  const indent = item("", () => void pickIndent());
  const encoding = item("UTF-8");
  const eol = item("", () => toggleEol());
  const lang = item("", () => void pickLanguage());
  const term = h(
    "button",
    { type: "button", class: "sb-item", "aria-label": "Toggle terminal", dataset: { tip: "Toggle terminal", kbd: "Ctrl+`" }, onclick: () => commands.run("terminal.toggle") },
    icon("terminal"),
  );
  right.append(cursor, indent, encoding, eol, lang, term);

  const set = (el: HTMLElement, text: string) => {
    el.querySelector("span")!.textContent = text;
    el.setAttribute("aria-label", text);
  };
  const renderCursor = (c: CursorInfo | null) => {
    for (const el of [cursor, indent, encoding, eol, lang]) el.hidden = !c;
    if (!c) return;
    set(cursor, `Ln ${c.line}, Col ${c.column}${c.selected ? ` (${c.selected} selected)` : ""}`);
    cursor.dataset.tip = "Go to line";
    set(indent, `${c.insertSpaces ? "Spaces" : "Tab size"}: ${c.tabSize}`);
    indent.dataset.tip = "Change indentation";
    set(eol, c.eol);
    eol.dataset.tip = "Switch line endings";
    set(lang, languageName(c.language));
    lang.dataset.tip = "Change language mode";
  };
  app.editor.onCursor(renderCursor);
  renderCursor(null);
}

async function pickIndent(): Promise<void> {
  const model = app.editor.currentEditor()?.getModel();
  if (!model) return;
  const v = await pick("Choose indentation for this file", [
    ...[2, 4, 8].map((n) => ({ label: `Indent with spaces: ${n}`, value: { spaces: true, n } })),
    ...[2, 4, 8].map((n) => ({ label: `Indent with tabs: width ${n}`, value: { spaces: false, n } })),
  ]);
  if (!v) return;
  model.updateOptions({ insertSpaces: v.spaces, tabSize: v.n, indentSize: v.n });
  app.editor.emitCursor();
}

function toggleEol(): void {
  const model = app.editor.currentEditor()?.getModel();
  if (!model) return;
  const crlf = model.getEOL() === "\r\n";
  model.pushEOL(crlf ? monaco.editor.EndOfLineSequence.LF : monaco.editor.EndOfLineSequence.CRLF);
  app.editor.emitCursor();
}

async function pickLanguage(): Promise<void> {
  const model = app.editor.currentEditor()?.getModel();
  if (!model) return;
  const langs = monaco.languages
    .getLanguages()
    .map((l) => ({ label: l.aliases?.[0] ?? l.id, detail: l.id, value: l.id }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const id = await pick("Choose a language mode", langs);
  if (!id) return;
  monaco.editor.setModelLanguage(model, id);
  app.editor.emitCursor();
}
