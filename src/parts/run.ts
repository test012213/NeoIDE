import { app } from "../app";
import { api } from "../lib/api";
import { basename, joinPath } from "../lib/dom";
import type { IconName } from "../lib/icons";
import { state, updateSettings } from "../lib/store";

export interface RunConfig {
  key: string;
  label: string;
  command: string;
  detail: string;
  icon: IconName;
}

const SCRIPT_ORDER = ["dev", "start", "serve", "build", "test", "lint"];

async function readText(path: string): Promise<string | null> {
  try {
    if (!(await api.exists(path))) return null;
    return (await api.readFile(path)).text;
  } catch {
    return null;
  }
}

async function packageManager(root: string): Promise<string> {
  if (await api.exists(joinPath(root, "pnpm-lock.yaml"))) return "pnpm";
  if (await api.exists(joinPath(root, "yarn.lock"))) return "yarn";
  if ((await api.exists(joinPath(root, "bun.lockb"))) || (await api.exists(joinPath(root, "bun.lock")))) return "bun";
  return "npm";
}

const quote = (p: string) => `"${p}"`;

/** Finds things worth running in the open folder, plus the active file. */
export async function detectConfigs(): Promise<RunConfig[]> {
  const out: RunConfig[] = [];
  const root = state.root;
  if (root) {
    const pkg = await readText(joinPath(root, "package.json"));
    if (pkg) {
      try {
        const scripts = Object.keys((JSON.parse(pkg).scripts ?? {}) as Record<string, string>);
        const pm = await packageManager(root);
        scripts.sort((a, b) => {
          const ia = SCRIPT_ORDER.indexOf(a);
          const ib = SCRIPT_ORDER.indexOf(b);
          return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
        });
        for (const s of scripts) {
          out.push({
            key: `npm:${s}`,
            label: s,
            command: `${pm} run ${s}`,
            detail: `${pm} run ${s}`,
            icon: s.includes("test") ? "test" : s.includes("build") ? "build" : "play",
          });
        }
      } catch {
        /* malformed package.json: skip its scripts */
      }
    }
    if (await api.exists(joinPath(root, "Cargo.toml"))) {
      out.push(
        { key: "cargo:run", label: "cargo run", command: "cargo run", detail: "Rust", icon: "play" },
        { key: "cargo:test", label: "cargo test", command: "cargo test", detail: "Rust", icon: "test" },
        { key: "cargo:build", label: "cargo build", command: "cargo build --release", detail: "Rust, release", icon: "build" },
      );
    }
    if (await api.exists(joinPath(root, "go.mod"))) {
      out.push(
        { key: "go:run", label: "go run .", command: "go run .", detail: "Go", icon: "play" },
        { key: "go:test", label: "go test", command: "go test ./...", detail: "Go", icon: "test" },
      );
    }
    for (const entry of ["main.py", "app.py", "manage.py"]) {
      if (await api.exists(joinPath(root, entry))) {
        out.push({ key: `py:${entry}`, label: entry, command: `python ${entry}${entry === "manage.py" ? " runserver" : ""}`, detail: "Python", icon: "play" });
        break;
      }
    }
  }

  const file = app.editor.active?.path;
  if (file) {
    const ext = file.slice(file.lastIndexOf(".") + 1).toLowerCase();
    const runners: Record<string, string> = {
      py: "python",
      js: "node",
      mjs: "node",
      ts: "npx tsx",
      rb: "ruby",
      go: "go run",
      ps1: "&",
      php: "php",
      lua: "lua",
      sh: "bash",
    };
    if (runners[ext]) {
      out.push({ key: "file:current", label: `Current file`, command: `${runners[ext]} ${quote(file)}`, detail: basename(file), icon: "play" });
    }
  }
  return out;
}

export function chosenKey(): string | undefined {
  return state.root ? state.settings.runChoice[state.root] : undefined;
}

export function choose(key: string): void {
  if (!state.root) return;
  updateSettings({ runChoice: { ...state.settings.runChoice, [state.root]: key } });
}
