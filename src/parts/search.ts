import { app } from "../app";
import { api, errorText, type FileMatches, type SearchOptions } from "../lib/api";
import { h, clear, basename, debounce } from "../lib/dom";
import { icon } from "../lib/icons";
import { fileIcon } from "../lib/lang";
import { dialog, iconButton, toast } from "../lib/overlays";
import { bus, state } from "../lib/store";

export class SearchView {
  readonly el: HTMLElement;
  private query: HTMLInputElement;
  private replaceInput: HTMLInputElement;
  private replaceLine: HTMLElement;
  private results: HTMLElement;
  private summary: HTMLElement;
  private opts = { caseSensitive: false, wholeWord: false, isRegex: false };
  private collapsed = new Set<string>();
  private lastFiles: FileMatches[] = [];
  private seq = 0;

  constructor() {
    this.query = h("input", {
      class: "field",
      type: "text",
      id: "search-query",
      placeholder: "Search",
      spellcheck: false,
      "aria-label": "Search in files",
    });
    this.replaceInput = h("input", {
      class: "field",
      type: "text",
      placeholder: "Replace",
      spellcheck: false,
      "aria-label": "Replace with",
    });

    const toggle = (name: "caseSensitive" | "wholeWord" | "isRegex", ic: "caseSensitive" | "wholeWord" | "regex", label: string, kbd: string) => {
      const b = iconButton(ic, label, () => {
        this.opts[name] = !this.opts[name];
        b.setAttribute("aria-pressed", String(this.opts[name]));
        this.runSoon();
      }, { kbd });
      b.setAttribute("aria-pressed", "false");
      return b;
    };

    const replaceToggle = iconButton("chevron", "Toggle replace", () => {
      const show = this.replaceLine.hidden;
      this.replaceLine.hidden = !show;
      replaceToggle.setAttribute("aria-expanded", String(show));
      replaceToggle.style.transform = show ? "rotate(90deg)" : "";
      if (show) this.replaceInput.focus();
    });
    replaceToggle.setAttribute("aria-expanded", "false");

    this.replaceLine = h(
      "div",
      { class: "search-line replace", hidden: true },
      this.replaceInput,
      h("div", { class: "toggles" }, iconButton("replaceAll", "Replace all", () => void this.replaceAll())),
    );

    this.summary = h("div", { class: "search-summary", "aria-live": "polite" });
    this.results = h("div", { class: "view-body", role: "tree", "aria-label": "Search results" });

    this.el = h(
      "section",
      { class: "view", "aria-label": "Search" },
      h(
        "header",
        { class: "view-head" },
        h("h2", { class: "view-title" }, "Search"),
        iconButton("refresh", "Run search again", () => void this.run()),
        iconButton("collapse", "Collapse results", () => {
          this.lastFiles.forEach((f) => this.collapsed.add(f.path));
          this.renderResults();
        }),
        iconButton("close", "Clear search results", () => {
          this.query.value = "";
          this.lastFiles = [];
          this.renderResults();
          this.summary.textContent = "";
        }),
      ),
      h(
        "div",
        { class: "search-form" },
        h(
          "div",
          { style: "display:flex;gap:2px;align-items:flex-start" },
          replaceToggle,
          h(
            "div",
            { style: "flex:1;display:grid;gap:6px;min-width:0" },
            h(
              "div",
              { class: "search-line" },
              this.query,
              h(
                "div",
                { class: "toggles" },
                toggle("caseSensitive", "caseSensitive", "Match case", "Alt+C"),
                toggle("wholeWord", "wholeWord", "Match whole word", "Alt+W"),
                toggle("isRegex", "regex", "Use regular expression", "Alt+R"),
              ),
            ),
            this.replaceLine,
          ),
        ),
      ),
      this.summary,
      this.results,
    );

    this.query.addEventListener("input", () => this.runSoon());
    this.query.addEventListener("keydown", (e) => {
      if (e.key === "Enter") void this.run();
      if (e.altKey && ["c", "w", "r"].includes(e.key.toLowerCase())) {
        e.preventDefault();
        const idx = { c: 0, w: 1, r: 2 }[e.key.toLowerCase() as "c" | "w" | "r"];
        (this.el.querySelectorAll<HTMLButtonElement>(".search-line .toggles .icon-btn")[idx])?.click();
      }
    });
    this.replaceInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.ctrlKey) void this.replaceAll();
    });
    bus.on("root", () => {
      this.lastFiles = [];
      this.renderResults();
      this.summary.textContent = "";
    });
    this.renderResults();
  }

  focus(): void {
    app.layout.showView("search");
    const sel = app.editor.currentEditor()?.getModel()?.getValueInRange(app.editor.currentEditor()!.getSelection()!);
    if (sel && !sel.includes("\n") && sel.length < 200) {
      this.query.value = sel;
      this.runSoon();
    }
    this.query.focus();
    this.query.select();
  }

  private options(): SearchOptions {
    return { query: this.query.value, ...this.opts };
  }

  private runSoon = debounce(() => void this.run(), 280);

  async run(): Promise<void> {
    if (!state.root) return;
    const q = this.query.value;
    const seq = ++this.seq;
    if (!q) {
      this.lastFiles = [];
      this.summary.textContent = "";
      return this.renderResults();
    }
    try {
      const res = await api.search(state.root, this.options());
      if (seq !== this.seq) return;
      this.lastFiles = res.files;
      const total = res.files.reduce((n, f) => n + f.matches.length, 0);
      this.summary.textContent = total
        ? `${total.toLocaleString()} result${total === 1 ? "" : "s"} in ${res.files.length.toLocaleString()} file${res.files.length === 1 ? "" : "s"}${res.truncated ? " — showing the first 5,000" : ""}`
        : "";
      this.renderResults();
    } catch (e) {
      if (seq !== this.seq) return;
      this.summary.textContent = errorText(e);
      this.lastFiles = [];
      this.renderResults();
    }
  }

  private async replaceAll(): Promise<void> {
    if (!state.root || !this.query.value) return;
    const total = this.lastFiles.reduce((n, f) => n + f.matches.length, 0);
    if (!total) return;
    const ok = await dialog(
      `Replace ${total} occurrence${total === 1 ? "" : "s"} in ${this.lastFiles.length} file${this.lastFiles.length === 1 ? "" : "s"}?`,
      `Every match of "${this.query.value}" becomes "${this.replaceInput.value}". Files are written to disk straight away.`,
      [
        { label: "Cancel", value: false },
        { label: "Replace all", value: true, kind: "primary" },
      ],
      false,
    );
    if (!ok) return;
    try {
      const n = await api.replace(state.root, this.options(), this.replaceInput.value);
      toast(`Replaced ${n} occurrence${n === 1 ? "" : "s"}.`, "success");
      await app.editor.syncFromDisk(this.lastFiles.map((f) => f.path));
      await this.run();
    } catch (e) {
      toast(`Replace stopped. ${errorText(e)}`, "error");
    }
  }

  private renderResults(): void {
    clear(this.results);
    if (!state.root) {
      this.results.append(h("div", { class: "empty" }, h("p", null, "Open a folder to search across its files.")));
      return;
    }
    if (!this.lastFiles.length) {
      if (this.query.value && this.summary.textContent === "") {
        this.results.append(
          h("div", { class: "empty" }, h("h3", null, "No results"), h("p", null, "Try fewer words, turn off Match case or Match whole word, or check the pattern.")),
        );
      }
      return;
    }
    const frag = document.createDocumentFragment();
    for (const file of this.lastFiles) {
      const collapsed = this.collapsed.has(file.path);
      const dir = file.rel.includes("/") ? file.rel.slice(0, file.rel.lastIndexOf("/")) : "";
      const head = h(
        "div",
        { class: "result-file", role: "treeitem", "aria-expanded": String(!collapsed), tabindex: "0" },
        h("span", { style: `display:inline-grid;transform:rotate(${collapsed ? 0 : 90}deg);color:var(--text-3)` }, icon("chevron")),
        fileIcon(basename(file.path)),
        h("span", null, basename(file.path)),
        h("span", { class: "dir" }, dir),
        h("span", { class: "count" }, String(file.matches.length)),
      );
      const toggleFile = () => {
        if (collapsed) this.collapsed.delete(file.path);
        else this.collapsed.add(file.path);
        this.renderResults();
      };
      head.addEventListener("click", toggleFile);
      head.addEventListener("keydown", (e) => e.key === "Enter" && toggleFile());
      frag.append(head);
      if (collapsed) continue;
      for (const m of file.matches) {
        const lead = Math.max(0, m.start - 24);
        const pre = (lead > 0 ? "…" : "") + m.text.slice(lead, m.start).trimStart();
        const line = h(
          "div",
          { class: "result-line", role: "treeitem", tabindex: "0" },
          h("span", { class: "ln" }, String(m.line)),
          h("span", { class: "txt" }, pre, h("mark", null, m.text.slice(m.start, m.end)), m.text.slice(m.end, m.end + 160)),
        );
        const go = (preview: boolean) =>
          void app.editor.open(file.path, { preview, line: m.line, column: m.start + 1, endColumn: m.end + 1, focus: !preview });
        line.addEventListener("click", () => go(true));
        line.addEventListener("dblclick", () => go(false));
        line.addEventListener("keydown", (e) => e.key === "Enter" && go(false));
        frag.append(line);
      }
    }
    this.results.append(frag);
  }
}
