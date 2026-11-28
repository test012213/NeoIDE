/**
 * Theme presets and the generator behind them. A preset is just an accent, a
 * mode and how much the surfaces lean toward a hue; the generator derives the
 * full palette (chrome, editor, syntax roles, terminal ANSI) from that, keeping
 * text and accent contrast readable whatever colour you start from.
 */
import { contrast, hueDistance, mix, oklch, rgba, shiftL, toOklch } from "./color";
import { DUSK, HEARTH, LINEN, type Palette } from "./themes";

export interface ThemeSpec {
  id: string;
  label: string;
  mode: "dark" | "light";
  accent: string;
  /** Colour the surfaces lean toward; defaults to the accent. */
  surface?: string;
  /** How strongly surfaces take on that colour: 0 is neutral grey, 1 is clearly tinted. */
  tint?: number;
  /** Background lightness (OKLCH L), for deeper or softer variants. */
  depth?: number;
}

export interface CustomTheme {
  accent: string;
  mode: "dark" | "light";
  tint: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// Hues for the syntax roles. Function names take the accent's hue so code and chrome feel related.
const HUE = { keyword: 12, storage: 305, string: 128, escape: 178, number: 52, fn: 82, type: 220, macro: 345 };

export function generatePalette(spec: ThemeSpec): Palette {
  const dark = spec.mode === "dark";
  const a = toOklch(spec.accent);
  const s = toOklch(spec.surface ?? spec.accent);
  // A grey accent has no meaningful hue; let surfaces follow the surface colour, or stay neutral.
  const hue = s.c < 0.015 ? a.h : s.h;
  const tint = clamp(spec.tint ?? 0.45, 0, 1);
  const c0 = tint * (dark ? 0.034 : 0.03);
  const L0 = spec.depth ?? (dark ? 0.225 : 0.975);

  const bg = oklch(L0, c0, hue);
  const bg2 = dark ? oklch(L0 + 0.032, c0 * 1.05, hue) : oklch(L0 - 0.03, c0 * 1.1, hue);
  const bg3 = dark ? oklch(L0 + 0.064, c0 * 1.1, hue) : oklch(Math.min(0.997, L0 + 0.02), c0 * 0.4, hue);
  const fg = oklch(dark ? 0.92 : 0.3, Math.min(0.035, c0 * 0.9 + 0.01), hue);
  const fg2 = oklch(dark ? 0.79 : 0.46, Math.min(0.03, c0 * 0.8 + 0.008), hue);
  const fg3 = oklch(dark ? L0 + 0.25 : 0.72, c0 * 0.8 + 0.006, hue);

  // Keep the accent's hue and chroma, but move its lightness until it reads well on the background.
  let accL = dark ? clamp(a.l, 0.72, 0.9) : clamp(a.l, 0.38, 0.58);
  let accent = oklch(accL, a.c, a.h);
  for (let i = 0; i < 24 && contrast(accent, bg) < (dark ? 5 : 4.5); i++) {
    accL += dark ? 0.012 : -0.012;
    accent = oklch(accL, a.c, a.h);
  }
  const darkText = oklch(0.22, Math.min(0.05, a.c * 0.4), a.h);
  const accentText = contrast(accent, darkText) >= contrast(accent, "#ffffff") ? darkText : "#ffffff";

  const SL = dark ? 0.8 : 0.5;
  const SC = dark ? 0.1 : 0.135;
  const fnHue = a.c > 0.04 ? a.h : HUE.fn;
  // A role whose hue sits on top of the accent's moves to the slot the accent freed.
  const free = (h: number) => (hueDistance(h, fnHue) < 40 ? (hueDistance(HUE.fn, fnHue) < 40 ? HUE.type : HUE.fn) : h);
  const role = (h: number, cm = 1, dl = 0) => oklch(SL + dl, SC * cm, h);

  const fn = role(fnHue, 1, dark ? 0.02 : 0);
  const keyword = role(free(HUE.keyword), 0.95);
  const storage = role(free(HUE.storage), 0.9);
  const typeName = role(free(HUE.type), 0.85);
  const number = role(free(HUE.number), 1);
  const macro = role(free(HUE.macro), 0.85);
  const str = role(free(HUE.string), 0.9);

  const ansiL = dark ? 0.76 : 0.5;
  const ansiB = dark ? 0.85 : 0.58;
  const ansi = (h: number, l: number) => oklch(l, dark ? 0.11 : 0.14, h);

  return {
    name: spec.id,
    label: spec.label,
    type: spec.mode,
    bg,
    bg2,
    bg3,
    fg,
    fg2,
    fg3,
    accent,
    accentText,
    cursor: shiftL(accent, dark ? 0.03 : -0.03),
    border: fg + (dark ? "1a" : "1f"),
    comment: oklch(dark ? 0.63 : 0.545, c0 * 0.9 + 0.018, hue),
    keyword,
    storage,
    string: str,
    escape: role(free(HUE.escape), 0.75),
    number,
    fn,
    typeName,
    param: oklch(SL + (dark ? 0.02 : 0), SC * 0.5, 62),
    prop: oklch(SL + (dark ? 0.03 : 0), SC * 0.45, 185),
    namespace: oklch(SL, SC * 0.4, 80),
    macro,
    tag: keyword,
    attr: fn,
    punct: oklch(dark ? 0.68 : 0.55, c0 + 0.01, hue),
    operator: oklch(dark ? 0.74 : 0.5, 0.05, a.c > 0.04 ? a.h : 50),
    added: role(135, 0.9),
    removed: role(25, 1),
    modified: role(232, 0.85),
    ansi: [
      dark ? oklch(L0 + 0.1, c0, hue) : fg,
      ansi(25, ansiL),
      ansi(135, ansiL),
      ansi(88, ansiL + (dark ? 0.04 : 0)),
      ansi(245, ansiL),
      ansi(310, ansiL),
      ansi(195, ansiL),
      dark ? fg2 : oklch(0.6, c0, hue),
    ],
    ansiBright: [
      fg3,
      ansi(25, ansiB),
      ansi(135, ansiB),
      ansi(88, ansiB + (dark ? 0.03 : 0)),
      ansi(245, ansiB),
      ansi(310, ansiB),
      ansi(195, ansiB),
      fg,
    ],
  };
}

const gen = (id: string, label: string, mode: "dark" | "light", accent: string, opts: Partial<ThemeSpec> = {}) =>
  generatePalette({ id, label, mode, accent, ...opts });

/** All built-in presets, dark first, each with a one-line description for pickers. */
export const PRESETS: { palette: Palette; detail: string }[] = [
  { palette: HEARTH, detail: "Honey on warm charcoal" },
  { palette: gen("espresso", "Espresso", "dark", "#d9a273", { surface: "#6b4a33", tint: 1 }), detail: "Caramel on dark roast brown" },
  { palette: gen("obsidian", "Obsidian", "dark", "#e6c48a", { tint: 0, depth: 0.16 }), detail: "Soft gold on true black" },
  { palette: gen("midnight", "Midnight", "dark", "#7fb2ff", { surface: "#1e3a6e", tint: 1, depth: 0.21 }), detail: "Sky blue on deep navy" },
  { palette: DUSK, detail: "Amber on cool slate" },
  { palette: gen("forest", "Forest", "dark", "#9cd38a", { surface: "#2f5a3a", tint: 0.75 }), detail: "Moss green under pine" },
  { palette: gen("ember", "Ember", "dark", "#ff9068", { surface: "#6a3324", tint: 0.6 }), detail: "Glowing coals, coral accent" },
  { palette: gen("plum", "Plum", "dark", "#d3a3ff", { surface: "#4a2d63", tint: 0.8 }), detail: "Lilac on aubergine" },
  { palette: gen("deepsea", "Deep Sea", "dark", "#5fd6c4", { surface: "#163f55", tint: 0.95, depth: 0.21 }), detail: "Sea glass on ocean blue" },
  { palette: gen("rosewood", "Rosewood", "dark", "#f39bb5", { surface: "#5a2a36", tint: 0.6 }), detail: "Pink blush on red wood" },
  { palette: gen("graphite", "Graphite", "dark", "#8ab0f0", { tint: 0.12 }), detail: "Calm blue on neutral grey" },
  { palette: gen("fjord", "Fjord", "dark", "#88d0e8", { surface: "#2a4458", tint: 0.55 }), detail: "Glacier blue on cold stone" },
  { palette: gen("olive", "Olive Grove", "dark", "#cbd071", { surface: "#4a4a24", tint: 0.6 }), detail: "Olive and lemon zest" },
  { palette: gen("copper", "Copper", "dark", "#e69a5c", { surface: "#4d3426", tint: 0.45, depth: 0.2 }), detail: "Burnished copper on iron" },
  { palette: gen("northern", "Northern Lights", "dark", "#6fe0aa", { surface: "#2b2f5e", tint: 0.7, depth: 0.2 }), detail: "Aurora green on polar night" },
  { palette: gen("ink", "Ink", "dark", "#ececec", { tint: 0, depth: 0.135 }), detail: "Monochrome, black and white" },
  { palette: gen("cherry", "Cherry", "dark", "#ff7d92", { surface: "#4f1f2a", tint: 0.5, depth: 0.2 }), detail: "Black cherry, bright red" },
  { palette: LINEN, detail: "Honey on warm paper" },
  { palette: gen("latte", "Latte", "light", "#8a5a32", { surface: "#a87b55", tint: 1 }), detail: "Coffee brown on steamed milk" },
  { palette: gen("harbor", "Harbor", "light", "#1f4fa8", { surface: "#3b5f9e", tint: 0.75 }), detail: "Navy on misty blue" },
  { palette: gen("sage", "Sage", "light", "#3f7d4e", { tint: 0.7 }), detail: "Garden green on pale sage" },
  { palette: gen("lavender", "Lavender", "light", "#7b4fc4", { tint: 0.65 }), detail: "Violet on lavender haze" },
  { palette: gen("blossom", "Blossom", "light", "#c2416b", { tint: 0.55 }), detail: "Raspberry on cherry blossom" },
  { palette: gen("mint", "Mint", "light", "#0f8577", { tint: 0.6 }), detail: "Teal on fresh mint" },
  { palette: gen("paper", "Paper", "light", "#2f5fd0", { tint: 0.04 }), detail: "Ink blue on clean white" },
  { palette: gen("dune", "Dune", "light", "#b0701a", { surface: "#c9a46b", tint: 0.9 }), detail: "Ochre on desert sand" },
  { palette: gen("arctic", "Arctic", "light", "#2a7fb8", { tint: 0.45, depth: 0.98 }), detail: "Ice blue on snow" },
];

const BY_ID = new Map(PRESETS.map((p) => [p.palette.name, p.palette]));

export function presetById(id: string): Palette | undefined {
  return BY_ID.get(id);
}

let customCache: { key: string; palette: Palette } | null = null;

/** The palette for your own colour. Its id changes with the colour so editor themes never go stale. */
export function customPalette(c: CustomTheme): Palette {
  const key = `${c.accent.toLowerCase()}-${c.mode}-${Math.round(c.tint * 100)}`;
  if (customCache?.key !== key) {
    customCache = { key, palette: generatePalette({ id: `custom-${key.replace("#", "")}`, label: "Your colors", mode: c.mode, accent: c.accent, tint: c.tint }) };
  }
  return customCache.palette;
}

/** CSS custom properties for the app chrome, derived from a palette. */
export function chromeVars(p: Palette): Record<string, string> {
  const dark = p.type === "dark";
  const fgA = (a: number) => rgba(p.fg, a);
  const chrome = shiftL(p.bg, dark ? -0.035 : -0.04);
  return {
    "--chrome": chrome,
    "--chrome-mica": rgba(chrome, dark ? 0.66 : 0.62),
    "--sheet": p.bg,
    "--sheet-2": p.bg2,
    "--sheet-3": p.bg3,
    "--hover": fgA(0.06),
    "--press": fgA(0.1),
    "--border": fgA(dark ? 0.09 : 0.12),
    "--border-strong": fgA(dark ? 0.16 : 0.2),
    "--edge-light": dark ? "inset 0 1px 0 rgba(255, 255, 255, 0.045)" : "inset 0 1px 0 rgba(255, 255, 255, 0.8)",
    "--overlay-shadow": dark
      ? "0 18px 44px rgba(0, 0, 0, 0.45), 0 2px 8px rgba(0, 0, 0, 0.28)"
      : `0 12px 32px ${fgA(0.07)}, 0 1px 3px ${fgA(0.06)}`,
    "--scrim": dark ? "rgba(0, 0, 0, 0.45)" : fgA(0.16),
    "--text": p.fg,
    "--text-2": p.fg2,
    "--text-3": mix(p.fg2, p.bg, dark ? 0.3 : 0.15),
    "--accent": p.accent,
    "--accent-text": p.accentText,
    "--accent-soft": rgba(p.accent, dark ? 0.14 : 0.11),
    "--accent-line": rgba(p.accent, dark ? 0.55 : 0.5),
    "--selection": rgba(p.accent, dark ? 0.13 : 0.1),
    "--ok": p.added,
    "--info": p.modified,
    "--warn": p.number,
    "--danger": p.removed,
    "--tint-rose": p.keyword,
    "--tint-lilac": p.storage,
    "--scrollbar": fgA(dark ? 0.12 : 0.18),
    "--scrollbar-hover": fgA(dark ? 0.22 : 0.3),
  };
}
