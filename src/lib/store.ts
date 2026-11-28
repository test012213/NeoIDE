import type { GitStatus } from "./api";
import type { Palette } from "../editor/themes";
import { customPalette, presetById, type CustomTheme } from "../editor/presets";

/** A preset id, "system" (Hearth or Linen, following Windows) or "custom" (your own colour). */
export type ThemeName = string;

export interface Settings {
  theme: ThemeName;
  custom: CustomTheme;
  mica: boolean;
  fontSize: number;
  fontFamily: string;
  fontLigatures: boolean;
  lineHeight: number;
  tabSize: number;
  insertSpaces: boolean;
  wordWrap: boolean;
  minimap: boolean;
  lineNumbers: "on" | "relative" | "off";
  renderWhitespace: "none" | "selection" | "boundary" | "all";
  cursorStyle: "line" | "block" | "underline";
  smoothCaret: boolean;
  stickyScroll: boolean;
  bracketColors: boolean;
  formatOnSave: boolean;
  autoSave: "off" | "afterDelay" | "onFocusChange";
  terminalFontSize: number;
  defaultShell: string;
  sidebarWidth: number;
  panelHeight: number;
  sidebarVisible: boolean;
  panelVisible: boolean;
  recent: string[];
  /** Last chosen Run configuration per folder. */
  runChoice: Record<string, string>;
  /** Set once the first-run setup has been finished or skipped. */
  onboarded: boolean;
}

const DEFAULTS: Settings = {
  theme: "hearth",
  custom: { accent: "#7fb2ff", mode: "dark", tint: 0.5 },
  mica: true,
  fontSize: 14,
  fontFamily: "",
  fontLigatures: true,
  lineHeight: 22,
  tabSize: 4,
  insertSpaces: true,
  wordWrap: false,
  minimap: true,
  lineNumbers: "on",
  renderWhitespace: "selection",
  cursorStyle: "line",
  smoothCaret: true,
  stickyScroll: true,
  bracketColors: true,
  formatOnSave: false,
  autoSave: "off",
  terminalFontSize: 13,
  defaultShell: "",
  sidebarWidth: 280,
  panelHeight: 260,
  sidebarVisible: true,
  panelVisible: false,
  recent: [],
  runChoice: {},
  onboarded: false,
};

const KEY = "neoide.settings.v2";
const OLD_KEY = "neoide.settings.v1";

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
    // First run after the cozy redesign: keep old preferences but move to the new themes.
    const old = localStorage.getItem(OLD_KEY);
    if (old) {
      const parsed = JSON.parse(old) as Record<string, unknown>;
      const theme = parsed.theme === "paper" ? "linen" : parsed.theme === "system" ? "system" : "hearth";
      return { ...DEFAULTS, ...parsed, theme } as Settings;
    }
  } catch {
    /* storage unavailable: fall back to defaults */
  }
  return { ...DEFAULTS };
}

type Listener<T> = (value: T) => void;

class Emitter<Events extends Record<string, unknown>> {
  private map = new Map<keyof Events, Set<Listener<never>>>();
  on<K extends keyof Events>(type: K, fn: Listener<Events[K]>): () => void {
    if (!this.map.has(type)) this.map.set(type, new Set());
    this.map.get(type)!.add(fn as Listener<never>);
    return () => this.map.get(type)!.delete(fn as Listener<never>);
  }
  emit<K extends keyof Events>(type: K, value: Events[K]): void {
    this.map.get(type)?.forEach((fn) => (fn as Listener<Events[K]>)(value));
  }
}

export interface AppEvents extends Record<string, unknown> {
  settings: Settings;
  root: string | null;
  git: GitStatus | null;
  "file-saved": string;
  "active-file": string | null;
  "dirty-change": number;
  problems: { errors: number; warnings: number };
  "run-state": { key: string; running: boolean };
}

export const bus = new Emitter<AppEvents>();

export const state = {
  settings: load(),
  root: null as string | null,
  git: null as GitStatus | null,
};

export function updateSettings(patch: Partial<Settings>): void {
  Object.assign(state.settings, patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(state.settings));
  } catch {
    /* settings still apply for this session */
  }
  bus.emit("settings", state.settings);
}

export function pushRecent(folder: string): void {
  const recent = [folder, ...state.settings.recent.filter((r) => r.toLowerCase() !== folder.toLowerCase())];
  updateSettings({ recent: recent.slice(0, 8) });
}

export function effectivePalette(): Palette {
  const t = state.settings.theme;
  if (t === "custom") return customPalette(state.settings.custom);
  if (t === "system") return presetById(window.matchMedia("(prefers-color-scheme: light)").matches ? "linen" : "hearth")!;
  return presetById(t) ?? presetById("hearth")!;
}
