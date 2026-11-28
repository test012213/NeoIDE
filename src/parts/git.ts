import { app } from "../app";
import { api, errorText, type GitFile } from "../lib/api";
import { h, clear, basename, joinPath } from "../lib/dom";
import { icon } from "../lib/icons";
import { fileIcon } from "../lib/lang";
import { dialog, iconButton, toast } from "../lib/overlays";
import { bus, state } from "../lib/store";
import { refreshGit } from "../workspace";
import { pick } from "./palette";

function letter(code: string): string {
  if (code === "?") return "U";
  return code.trim() || "";
}

export class GitView {
  readonly el: HTMLElement;
  private body: HTMLElement;
  private message: HTMLTextAreaElement;
  private commitBtn: HTMLButtonElement;
  private busy = false;
  private collapsed = new Set<string>();

  constructor() {
    this.body = h("div", { class: "view-body" });
    this.message = h("textarea", {
      class: "field",
      id: "commit-message",
      rows: 3,
      placeholder: "Describe what changed",
      spellcheck: true,
    });
    this.commitBtn = h("button", { class: "btn primary block", onclick: () => void this.commit() }, icon("check"), "Commit");
    this.message.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.ctrlKey) {
        e.preventDefault();
        void this.commit();
      }
    });
    this.message.addEventListener("input", () => this.updateCommitState());

    this.el = h(
      "section",
      { class: "view", "aria-label": "Source control" },
      h(
        "header",
        { class: "view-head" },
        h("h2", { class: "view-title" }, "Source control"),
        iconButton("arrowDown", "Pull", () => void this.sync("pull")),
        iconButton("arrowUp", "Push", () => void this.sync("push")),
        iconButton("refresh", "Refresh status", () => void refreshGit()),
      ),
      this.body,
    );
    bus.on("git", () => this.render());
    bus.on("root", () => this.render());
    this.render();
  }

  private stagedFiles(): GitFile[] {
    return state.git?.files.filter((f) => f.index !== " " && f.index !== "?") ?? [];
  }

  private changedFiles(): GitFile[] {
    return state.git?.files.filter((f) => f.worktree !== " ") ?? [];
  }

  private updateCommitState(): void {
    const hasChanges = (state.git?.files.length ?? 0) > 0;
    this.commitBtn.disabled = !hasChanges || this.busy;
  }

  private async run(label: string, fn: () => Promise<unknown>): Promise<boolean> {
    if (!state.root) return false;
    try {
      await fn();
      return true;
    } catch (e) {
      toast(`${label} didn't finish. ${errorText(e)}`, "error");
      return false;
    } finally {
      await refreshGit();
    }
  }

  async commit(): Promise<void> {
    if (!state.root || this.busy) return;
    const msg = this.message.value.trim();
    if (!msg) {
      this.message.focus();
      toast("Add a commit message describing the change, then commit.", "info");
      return;
    }
    let staged = this.stagedFiles();
    if (!staged.length) {
      const all = state.git?.files ?? [];
      if (!all.length) return;
      const ok = await dialog(
        "Commit all changes?",
        `Nothing is staged yet. NeoIDE can stage all ${all.length} changed file${all.length === 1 ? "" : "s"} and commit them together.`,
        [
          { label: "Cancel", value: false },
          { label: "Stage all and commit", value: true, kind: "primary" },
        ],
        false,
      );
      if (!ok) return;
      if (!(await this.run("Staging", () => api.gitStage(state.root!, all.map((f) => f.path))))) return;
      staged = this.stagedFiles();
    }
    this.busy = true;
    this.updateCommitState();
    const ok = await this.run("Commit", () => api.gitCommit(state.root!, msg));
    this.busy = false;
    if (ok) {
      this.message.value = "";
      toast(`Committed ${staged.length} file${staged.length === 1 ? "" : "s"} to ${state.git?.branch ?? "the current branch"}.`, "success");
    }
    this.updateCommitState();
  }

  async sync(kind: "pull" | "push"): Promise<void> {
    if (!state.root || !state.git) return;
    toast(kind === "pull" ? "Pulling from remote…" : "Pushing to remote…", "info", 2000);
    const ok = await this.run(kind === "pull" ? "Pull" : "Push", () => (kind === "pull" ? api.gitPull(state.root!) : api.gitPush(state.root!)));
    if (ok) toast(kind === "pull" ? "Pulled the latest changes." : "Pushed your commits.", "success");
  }

  private async discard(files: GitFile[]): Promise<void> {
    const tracked = files.filter((f) => f.worktree !== "?");
    if (!tracked.length) {
      toast("Untracked files aren't discarded. Delete them from the Explorer instead.", "info");
      return;
    }
    const name = tracked.length === 1 ? `"${basename(tracked[0].path)}"` : `${tracked.length} files`;
    const ok = await dialog(
      `Discard changes to ${name}?`,
      "This restores the last committed version. Your edits can't be recovered afterwards.",
      [
        { label: "Cancel", value: false },
        { label: "Discard changes", value: true, kind: "danger" },
      ],
      false,
    );
    if (ok) await this.run("Discard", () => api.gitDiscard(state.root!, tracked.map((f) => f.path)));
  }

  render(): void {
    clear(this.body);
    if (!state.root) {
      this.body.append(h("div", { class: "empty" }, h("h3", null, "No folder open"), h("p", null, "Open a folder that contains a git repository to see its changes.")));
      return;
    }
    const g = state.git;
    if (!g) {
      this.body.append(
        h(
          "div",
          { class: "empty" },
          h("h3", null, "Not a git repository"),
          h("p", null, "Initialize a repository to track changes in this folder."),
          h("button", { class: "btn primary block", onclick: () => void this.run("Initialize", () => api.gitInit(state.root!)) }, "Initialize repository"),
        ),
      );
      return;
    }

    const sync = g.ahead || g.behind ? `  ↑${g.ahead} ↓${g.behind}` : "";
    this.body.append(
      h("div", { class: "scm-branch" }, icon("branch"), h("span", null, g.branch || "detached"), sync ? h("span", { style: "color:var(--text-3)" }, sync) : null),
      h("div", { class: "scm-commit" }, h("label", { class: "sr-only", for: "commit-message" }, "Commit message"), this.message, this.commitBtn),
    );

    const staged = this.stagedFiles();
    const changed = this.changedFiles();
    if (staged.length) this.body.append(this.group("Staged changes", staged, true));
    if (changed.length) this.body.append(this.group("Changes", changed, false));
    if (!staged.length && !changed.length) {
      this.body.append(h("div", { class: "empty" }, h("p", null, "No changes. Your working tree matches the last commit.")));
    }
    this.updateCommitState();
  }

  private group(title: string, files: GitFile[], staged: boolean): HTMLElement {
    const collapsed = this.collapsed.has(title);
    const head = h(
      "button",
      {
        class: "section-head",
        "aria-expanded": String(!collapsed),
        onclick: () => {
          if (collapsed) this.collapsed.delete(title);
          else this.collapsed.add(title);
          this.render();
        },
      },
      h("span", { style: `display:inline-grid;transform:rotate(${collapsed ? 0 : 90}deg)` }, icon("chevron")),
      title,
      h("span", { class: "count" }, String(files.length)),
    );
    const groupActions = h(
      "div",
      { style: "display:flex;gap:1px;padding-right:8px" },
      staged
        ? iconButton("minus", "Unstage all", () => void this.run("Unstage", () => api.gitUnstage(state.root!, files.map((f) => f.path))))
        : iconButton("plus", "Stage all", () => void this.run("Stage", () => api.gitStage(state.root!, files.map((f) => f.path)))),
      staged ? null : iconButton("undo", "Discard all changes", () => void this.discard(files)),
    );
    const wrap = h("div", { role: "group", "aria-label": title }, h("div", { style: "display:flex;align-items:center" }, head, groupActions));
    if (collapsed) return wrap;

    for (const f of files) {
      const code = staged ? letter(f.index) : letter(f.worktree);
      const name = basename(f.path);
      const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
      const full = joinPath(state.root!, f.path.replace(/\//g, "\\"));
      const row = h(
        "div",
        { class: "scm-row", tabindex: "0", role: "button", "aria-label": `${name}, ${code}` },
        fileIcon(name),
        h("span", { class: "name" }, name),
        h("span", { class: "dir" }, dir),
        h(
          "span",
          { class: "actions" },
          iconButton("fileText", "Open file", (e) => {
            e.stopPropagation();
            void app.editor.open(full);
          }),
          staged
            ? iconButton("minus", "Unstage", (e) => {
                e.stopPropagation();
                void this.run("Unstage", () => api.gitUnstage(state.root!, [f.path]));
              })
            : iconButton("undo", "Discard changes", (e) => {
                e.stopPropagation();
                void this.discard([f]);
              }),
          staged
            ? null
            : iconButton("plus", "Stage", (e) => {
                e.stopPropagation();
                void this.run("Stage", () => api.gitStage(state.root!, [f.path]));
              }),
        ),
        h("span", { class: "state", dataset: { s: code } }, code),
      );
      const open = () => (code === "D" || code === "U" ? void app.editor.open(full) : void app.editor.openDiff(full));
      row.addEventListener("click", open);
      row.addEventListener("keydown", (e) => e.key === "Enter" && open());
      wrap.append(row);
    }
    return wrap;
  }
}

export async function pickBranch(): Promise<void> {
  if (!state.root || !state.git) return;
  let branches: string[] = [];
  try {
    branches = await api.gitBranches(state.root);
  } catch (e) {
    toast(`Couldn't list branches. ${errorText(e)}`, "error");
    return;
  }
  type Choice = { name: string; create: boolean };
  const choice = await pick<Choice>(
    "Switch to a branch, or type a new branch name",
    branches.map((b) => ({ label: b, detail: b === state.git?.branch ? "current" : undefined, value: { name: b, create: false } })),
    (text) => ({ name: text.replace(/\s+/g, "-"), create: true }),
  );
  if (!choice || choice.name === state.git.branch) return;
  try {
    await api.gitCheckout(state.root, choice.name, choice.create);
    toast(choice.create ? `Created and switched to ${choice.name}.` : `Switched to ${choice.name}.`, "success");
  } catch (e) {
    toast(`Couldn't switch branch. ${errorText(e)}`, "error");
  }
  await refreshGit();
}
