/**
 * Dev-only: lets the UI render in a plain browser (no Tauri backend) with a
 * small fake project, so layout and styling can be reviewed quickly.
 * Injected by vite.config.ts only when serving and only outside Tauri.
 */
import { emit } from "@tauri-apps/api/event";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";

const ROOT = "C:\\code\\aurora";
const files: Record<string, string> = {
  [`${ROOT}\\src\\main.rs`]: `use std::collections::HashMap;

/// A tiny key-value store with expiring entries.
pub struct Cache<V> {
    entries: HashMap<String, (V, u64)>,
    ttl: u64,
}

impl<V: Clone> Cache<V> {
    pub fn new(ttl: u64) -> Self {
        Self { entries: HashMap::new(), ttl }
    }

    pub fn get(&self, key: &str, now: u64) -> Option<V> {
        match self.entries.get(key) {
            Some((value, at)) if now - at < self.ttl => Some(value.clone()),
            _ => None,
        }
    }

    pub fn insert(&mut self, key: impl Into<String>, value: V, now: u64) {
        self.entries.insert(key.into(), (value, now));
    }
}

fn main() {
    let mut cache = Cache::new(30);
    cache.insert("greeting", "hello, world", 0);
    println!("{:?}", cache.get("greeting", 12));
}
`,
  [`${ROOT}\\src\\lib.ts`]: `export interface Session {
  id: string;
  user: string;
  expiresAt: number;
}

const sessions = new Map<string, Session>();

export function createSession(user: string, ttlMs = 60_000): Session {
  const s = { id: crypto.randomUUID(), user, expiresAt: Date.now() + ttlMs };
  sessions.set(s.id, s);
  return s;
}

export function isValid(id: string): boolean {
  const s = sessions.get(id);
  return !!s && s.expiresAt > Date.now();
}
`,
  [`${ROOT}\\README.md`]: "# Aurora\n\nA small cache service.\n",
  [`${ROOT}\\Cargo.toml`]: '[package]\nname = "aurora"\nversion = "0.1.0"\nedition = "2021"\n',
  [`${ROOT}\\package.json`]: '{\n  "name": "aurora-web",\n  "version": "0.1.0"\n}\n',
};

const tree: Record<string, { name: string; path: string; is_dir: boolean }[]> = {
  [ROOT.toLowerCase()]: [
    { name: "src", path: `${ROOT}\\src`, is_dir: true },
    { name: "tests", path: `${ROOT}\\tests`, is_dir: true },
    { name: ".gitignore", path: `${ROOT}\\.gitignore`, is_dir: false },
    { name: "Cargo.toml", path: `${ROOT}\\Cargo.toml`, is_dir: false },
    { name: "package.json", path: `${ROOT}\\package.json`, is_dir: false },
    { name: "README.md", path: `${ROOT}\\README.md`, is_dir: false },
  ],
  [`${ROOT}\\src`.toLowerCase()]: [
    { name: "components", path: `${ROOT}\\src\\components`, is_dir: true },
    { name: "lib.ts", path: `${ROOT}\\src\\lib.ts`, is_dir: false },
    { name: "main.rs", path: `${ROOT}\\src\\main.rs`, is_dir: false },
    { name: "styles.css", path: `${ROOT}\\src\\styles.css`, is_dir: false },
  ],
  [`${ROOT}\\tests`.toLowerCase()]: [{ name: "cache.rs", path: `${ROOT}\\tests\\cache.rs`, is_dir: false }],
  [`${ROOT}\\src\\components`.toLowerCase()]: [{ name: "Header.tsx", path: `${ROOT}\\src\\components\\Header.tsx`, is_dir: false }],
};

// A pretend shell: echoes typing and answers a few commands, so the terminal looks alive.
const ESC = "\x1b[";
const PROMPT = `${ESC}38;5;180mPS${ESC}0m C:\\code\\aurora${ESC}38;5;215m >${ESC}0m `;
const ANSWERS: Record<string, string> = {
  "cargo run": [
    `${ESC}1;32m   Compiling${ESC}0m aurora v0.3.0 (C:\\code\\aurora)`,
    `${ESC}1;32m    Finished${ESC}0m \`dev\` profile [unoptimized + debuginfo] in 1.84s`,
    `${ESC}1;32m     Running${ESC}0m \`target\\debug\\aurora.exe\``,
    `Some("hello, world")`,
    "",
  ].join("\r\n"),
  "git status": [`On branch ${ESC}36mmain${ESC}0m`, "Changes not staged for commit:", `\t${ESC}31mmodified:   src/main.rs${ESC}0m`, ""].join("\r\n"),
};
let line = "";
const ptyOut = (data: string) => void emit("pty-data", { id: 1, data });
function ptyIn(data: string): void {
  for (const ch of data) {
    if (ch === "\r") {
      const cmd = line.trim();
      line = "";
      ptyOut("\r\n" + (ANSWERS[cmd] ?? (cmd ? `${cmd}: not available in the preview\r\n` : "")) + PROMPT);
    } else if (ch === "\x7f") {
      if (line) (line = line.slice(0, -1)), ptyOut("\b \b");
    } else if (ch >= " ") {
      line += ch;
      ptyOut(ch);
    }
  }
}

if (!("__TAURI_INTERNALS__" in window)) install();

function install(): void {
  mockWindows("main");
  localStorage.setItem(
    "neoide.settings.v2",
    JSON.stringify({ ...JSON.parse(localStorage.getItem("neoide.settings.v2") ?? "{}"), recent: [ROOT, "C:\\code\\notes-app", "D:\\work\\billing-api"] }),
  );

  mockIPC((cmd, args) => {
    const a = (args ?? {}) as Record<string, unknown>;
    switch (cmd) {
      case "startup_path":
        return new URLSearchParams(location.search).has("empty") ? null : ROOT;
      case "path_exists":
        return true;
      case "read_dir": {
        const list = tree[String(a.path).toLowerCase()];
        if (!list) throw "Not a directory";
        return list;
      }
      case "read_file":
        return { text: files[String(a.path)] ?? "", binary: false, too_large: false };
      case "list_files":
        return ["src/main.rs", "src/lib.ts", "src/styles.css", "src/components/Header.tsx", "tests/cache.rs", "Cargo.toml", "package.json", "README.md"];
      case "git_status":
        return {
          branch: "main",
          upstream: "origin/main",
          ahead: 1,
          behind: 0,
          files: [
            { path: "src/main.rs", index: " ", worktree: "M" },
            { path: "src/lib.ts", index: "M", worktree: " " },
            { path: "tests/cache.rs", index: "?", worktree: "?" },
          ],
        };
      case "git_show_head":
        return files[`${ROOT}\\src\\main.rs`].replace("30", "60");
      case "search_in_files":
        return {
          truncated: false,
          files: [
            { path: `${ROOT}\\src\\main.rs`, rel: "src/main.rs", matches: [{ line: 14, start: 11, end: 14, text: "    pub fn get(&self, key: &str, now: u64) -> Option<V> {" }] },
          ],
        };
      case "list_shells":
        return [{ id: "pwsh", name: "PowerShell 7", path: "pwsh.exe" }];
      case "pty_spawn":
        setTimeout(() => ptyOut(`${ESC}38;5;245mPowerShell 7.5.0${ESC}0m\r\n\r\n` + PROMPT), 150);
        return 1;
      case "pty_write":
        ptyIn(String(a.data));
        return null;
      case "plugin:window|is_maximized":
      case "plugin:window|is_fullscreen":
        return false;
      default:
        return null;
    }
  }, { shouldMockEvents: true });
}
