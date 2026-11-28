import { isHex, oklch, toOklch } from "../editor/color";
import { customPalette, PRESETS, presetById, type CustomTheme } from "../editor/presets";
import type { Palette } from "../editor/themes";
import { h } from "../lib/dom";
import { bus, state, updateSettings } from "../lib/store";

/** A tiny editor drawn in the palette's own colours. */
export function art(p: Palette): HTMLElement {
  const line = (color: string, width: number, indent = 0) =>
    h("span", { class: "sw-line", style: `background:${color};width:${width}%;margin-left:${indent}%` });
  return h(
    "span",
    { class: "sw-art", style: `background:${p.bg};--sw-edge:${p.border}` },
    h("span", { class: "sw-dot", style: `background:${p.accent}` }),
    h("span", { class: "sw-row" }, line(p.storage, 22), line(p.fn, 34)),
    h("span", { class: "sw-row" }, line(p.keyword, 18, 12), line(p.string, 40)),
    h("span", { class: "sw-row" }, line(p.typeName, 30, 12), line(p.fg3, 18)),
  );
}

function swatch(value: string, label: string, detail: string, p: Palette, alt?: Palette): HTMLButtonElement {
  const a = art(p);
  if (alt) a.append(h("span", { class: "sw-split" }, art(alt)));
  return h(
    "button",
    {
      type: "button",
      class: "theme-swatch",
      "aria-pressed": String(state.settings.theme === value),
      "aria-label": `${label}: ${detail}`,
      "data-tip": detail,
      "data-value": value,
      onclick: () => updateSettings({ theme: value }),
    },
    a,
    h("span", { class: "sw-name" }, label),
  );
}

function customBuilder(): HTMLElement {
  const c = () => state.settings.custom;
  const set = (patch: Partial<CustomTheme>) => updateSettings({ theme: "custom", custom: { ...c(), ...patch } });

  // Colour inputs fire on every pixel of a drag; apply at most once per frame.
  let queued: Partial<CustomTheme> | null = null;
  const setSoon = (patch: Partial<CustomTheme>) => {
    if (!queued) requestAnimationFrame(() => (set(queued!), (queued = null)));
    queued = { ...queued, ...patch };
  };

  const picker = h("input", { type: "color", class: "color-well", id: "custom-accent", value: c().accent });
  picker.addEventListener("input", () => {
    hex.value = picker.value;
    setSoon({ accent: picker.value });
  });
  const hex = h("input", { class: "field mono", type: "text", value: c().accent, spellcheck: false, "aria-label": "Accent color hex code", maxlength: 7 });
  hex.addEventListener("change", () => {
    const v = hex.value.trim();
    if (isHex(v)) {
      const norm = (v.startsWith("#") ? v : "#" + v).toLowerCase();
      set({ accent: norm.length === 4 ? "#" + norm.slice(1).split("").map((x) => x + x).join("") : norm });
    } else hex.value = c().accent;
  });
  const surprise = h(
    "button",
    {
      type: "button",
      class: "btn",
      onclick: () => {
        // Any hue, at a lightness and chroma that suit an accent.
        const v = oklch(0.72, 0.13, Math.random() * 360);
        hex.value = picker.value = v;
        set({ accent: v });
      },
    },
    "Surprise me",
  );

  const modes = (["dark", "light"] as const).map((m) =>
    h("button", { type: "button", "aria-pressed": String(c().mode === m), onclick: () => set({ mode: m }) }, m === "dark" ? "Dark" : "Light"),
  );

  const tint = h("input", { type: "range", class: "range", id: "custom-tint", min: "0", max: "100", value: String(Math.round(c().tint * 100)) });
  tint.addEventListener("input", () => setSoon({ tint: Number(tint.value) / 100 }));

  const preview = h("div", { class: "custom-preview" });
  const note = h("div", { class: "hint" });
  const use = h("button", { type: "button", class: "btn primary", onclick: () => updateSettings({ theme: "custom" }) }, "Use my colors");

  const sync = () => {
    const p = customPalette(c());
    preview.replaceChildren(art(p));
    preview.append(
      h(
        "span",
        { class: "custom-chips" },
        [p.accent, p.keyword, p.storage, p.string, p.fn, p.typeName, p.number].map((col) => h("span", { style: `background:${col}` })),
      ),
    );
    const moved = Math.abs(toOklch(c().accent).l - toOklch(p.accent).l) > 0.02;
    note.textContent = moved
      ? `Your color was ${p.type === "dark" ? "lightened" : "deepened"} a little so it stays readable on ${p.type} backgrounds. Surfaces, syntax and terminal colors are built to match.`
      : `Surfaces, syntax and terminal colors are built to match your color.`;
    modes.forEach((b, i) => b.setAttribute("aria-pressed", String(c().mode === (i ? "light" : "dark"))));
    use.hidden = state.settings.theme === "custom";
    if (document.activeElement !== hex) hex.value = c().accent;
    if (document.activeElement !== picker) picker.value = c().accent;
    if (document.activeElement !== tint) tint.value = String(Math.round(c().tint * 100));
  };
  sync();
  bus.on("settings", sync);

  return h(
    "div",
    { class: "custom-theme" },
    h("div", { class: "custom-head" }, h("span", { class: "label" }, "Your colors"), use),
    preview,
    h("div", { class: "setting" }, h("label", { for: "custom-accent" }, "Accent color"), h("div", { class: "color-row" }, picker, hex, surprise)),
    h("div", { class: "setting" }, h("span", { class: "label", id: "custom-mode" }, "Mode"), h("div", { class: "segmented", role: "group", "aria-labelledby": "custom-mode" }, modes)),
    h("div", { class: "setting" }, h("label", { for: "custom-tint" }, "Surface tint"), tint, h("div", { class: "range-ends" }, h("span", null, "Neutral"), h("span", null, "Colorful"))),
    note,
  );
}

export function themeSection(): HTMLElement {
  const group = (type: "dark" | "light") =>
    h(
      "div",
      { class: "theme-grid" },
      PRESETS.filter((x) => x.palette.type === type).map(({ palette, detail }) => swatch(palette.name, palette.label, detail, palette)),
    );
  const system = swatch("system", "System", "Hearth or Linen, following Windows", presetById("hearth")!, presetById("linen")!);

  const current = h("span", { class: "theme-current" });
  const all = () => [...el.querySelectorAll<HTMLButtonElement>(".theme-swatch")];
  const sync = () => {
    const t = state.settings.theme;
    for (const b of all()) b.setAttribute("aria-pressed", String(b.dataset.value === t));
    current.textContent = t === "custom" ? "Your colors" : t === "system" ? "System" : (presetById(t)?.label ?? "");
  };

  const el = h(
    "div",
    { class: "theme-gallery" },
    h("div", { class: "setting-inline" }, h("span", { class: "label" }, "Color theme"), current),
    h("div", { class: "theme-group-label" }, "Dark"),
    group("dark"),
    h("div", { class: "theme-group-label" }, "Light"),
    group("light"),
    h("div", { class: "theme-group-label" }, "Automatic"),
    h("div", { class: "theme-grid" }, system),
    customBuilder(),
  );
  sync();
  bus.on("settings", sync);
  return el;
}
