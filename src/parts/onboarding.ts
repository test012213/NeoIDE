/**
 * First-run setup: four short steps (welcome, colours, comfort, start) shown
 * over the live app, so every choice is visible behind the card as you make it.
 */
import { PRESETS } from "../editor/presets";
import * as commands from "../lib/commands";
import { basename, h } from "../lib/dom";
import { logo } from "../lib/icons";
import { mount } from "../lib/overlays";
import { bus, effectivePalette, state, updateSettings, type Settings } from "../lib/store";
import { art } from "./theme-picker";

type Step = { title: string; body: () => HTMLElement; next: string };

const SNIPPET: [string, keyof ReturnType<typeof effectivePalette> | "fg"][][] = [
  [["// A cozy little function", "comment"]],
  [["export ", "keyword"], ["function ", "storage"], ["greet", "fn"], ["(", "punct"], ["name", "param"], [": ", "operator"], ["string", "typeName"], [") {", "punct"]],
  [["  const ", "storage"], ["hour", "fg"], [" = ", "operator"], ["new ", "keyword"], ["Date", "typeName"], ["().", "punct"], ["getHours", "fn"], ["();", "punct"]],
  [["  return ", "keyword"], ["hour", "fg"], [" < ", "operator"], ["18", "number"], [" ? ", "operator"], ["`Hi, ", "string"], ["${", "escape"], ["name", "fg"], ["}", "escape"], ["`", "string"], [" : ", "operator"], ['"Cocoa?"', "string"], [";", "punct"]],
  [["}", "punct"]],
];

function codePreview(): HTMLElement {
  const pre = h("div", { class: "ob-code", "aria-hidden": "true" });
  const paint = () => {
    const p = effectivePalette();
    pre.style.background = p.bg;
    pre.style.color = p.fg;
    pre.style.fontSize = `${state.settings.fontSize}px`;
    pre.style.fontVariantLigatures = state.settings.fontLigatures ? "normal" : "none";
    pre.replaceChildren(
      ...SNIPPET.map((line, i) =>
        h(
          "div",
          { class: "ob-line" },
          h("span", { class: "ob-ln", style: `color:${p.fg3}` }, String(i + 1)),
          ...line.map(([text, role]) =>
            h("span", { style: `color:${(p as unknown as Record<string, string>)[role]};${role === "comment" || role === "param" ? "font-style:italic" : ""}` }, text),
          ),
          // A blinking caret at the end of the function's first line.
          i === 1 ? h("span", { class: "ob-caret", style: `background:${p.cursor}` }) : null,
        ),
      ),
    );
  };
  paint();
  const off = bus.on("settings", paint);
  pre.addEventListener("ob-dispose", off);
  return pre;
}

function toggle(label: string, k: keyof Settings, hint: string): HTMLElement {
  const id = `ob-${String(k)}`;
  const sw = h("button", { type: "button", class: "switch", role: "switch", id, "aria-checked": String(!!state.settings[k]) });
  sw.addEventListener("click", () => {
    updateSettings({ [k]: !state.settings[k] } as Partial<Settings>);
    sw.setAttribute("aria-checked", String(!!state.settings[k]));
  });
  return h("div", { class: "ob-toggle" }, h("div", null, h("label", { for: id }, label), h("div", { class: "ob-hint" }, hint)), sw);
}

function welcomeStep(): HTMLElement {
  return h(
    "div",
    { class: "ob-hero" },
    h("div", { class: "ob-mark" }, logo()),
    h("h1", null, "Welcome to NeoIDE"),
    h("p", { class: "ob-lede" }, "A warm, quiet place to write code. Let's make it yours: it takes less than a minute, and you can change everything later in Settings."),
  );
}

function colorsStep(): HTMLElement {
  let mode: "dark" | "light" = effectivePalette().type;
  const grid = h("div", { class: "ob-themes", role: "radiogroup", "aria-label": "Color theme" });
  const paint = () => {
    grid.replaceChildren(
      ...PRESETS.filter((x) => x.palette.type === mode).map(({ palette, detail }) => {
        const b = h(
          "button",
          {
            type: "button",
            class: "ob-theme",
            role: "radio",
            "aria-checked": String(state.settings.theme === palette.name),
            "aria-label": `${palette.label}: ${detail}`,
            onclick: () => {
              updateSettings({ theme: palette.name });
              grid.querySelectorAll(".ob-theme").forEach((x) => x.setAttribute("aria-checked", String(x === b)));
            },
          },
          art(palette),
          h("span", { class: "ob-theme-name" }, palette.label),
          h("span", { class: "ob-theme-detail" }, detail),
        );
        return b;
      }),
    );
  };
  const modes = (["dark", "light"] as const).map((m) =>
    h(
      "button",
      {
        type: "button",
        "aria-pressed": String(mode === m),
        onclick: () => {
          mode = m;
          modes.forEach((b, i) => b.setAttribute("aria-pressed", String((i ? "light" : "dark") === m)));
          paint();
        },
      },
      m === "dark" ? "Dark" : "Light",
    ),
  );
  paint();

  const well = h("input", { type: "color", class: "color-well", id: "ob-own", value: state.settings.custom.accent });
  const useOwn = () => updateSettings({ theme: "custom", custom: { ...state.settings.custom, accent: well.value, mode } });
  well.addEventListener("input", useOwn);

  return h(
    "div",
    { class: "ob-colors" },
    h("div", { class: "ob-row" }, h("div", { class: "segmented ob-modes", role: "group", "aria-label": "Show dark or light themes" }, modes)),
    grid,
    h(
      "div",
      { class: "ob-own" },
      well,
      h("label", { for: "ob-own" }, "Or start from any color you like"),
      h("span", { class: "ob-hint" }, "NeoIDE builds a matching theme in the mode you picked."),
    ),
  );
}

function comfortStep(): HTMLElement {
  const size = h("output", { class: "ob-size", "aria-live": "polite" }, `${state.settings.fontSize}px`);
  const step = (d: number) => {
    updateSettings({ fontSize: Math.min(24, Math.max(11, state.settings.fontSize + d)) });
    size.textContent = `${state.settings.fontSize}px`;
  };
  return h(
    "div",
    { class: "ob-comfort" },
    h(
      "div",
      { class: "ob-controls" },
      h(
        "div",
        { class: "ob-toggle" },
        h("div", null, h("span", { class: "label" }, "Text size"), h("div", { class: "ob-hint" }, "For code in the editor")),
        h(
          "div",
          { class: "ob-stepper" },
          h("button", { type: "button", class: "btn", "aria-label": "Smaller text", onclick: () => step(-1) }, "−"),
          size,
          h("button", { type: "button", class: "btn", "aria-label": "Larger text", onclick: () => step(1) }, "+"),
        ),
      ),
      toggle("Font ligatures", "fontLigatures", "Joins symbols like => and !== into one glyph"),
      toggle("Smooth cursor", "smoothCaret", "The caret glides as you type"),
      toggle("Minimap", "minimap", "A small overview of the file on the right"),
      toggle("Mica window", "mica", "Lets your wallpaper softly tint the frame"),
    ),
    codePreview(),
  );
}

function readyStep(finish: () => void, openFolder: (path: string) => unknown): HTMLElement {
  const action = (title: string, detail: string, kbd: string, run: () => void) =>
    h(
      "button",
      { type: "button", class: "ob-action", onclick: () => (finish(), run()) },
      h("span", { class: "ob-action-title" }, title),
      h("span", { class: "ob-hint" }, detail),
      h("kbd", null, kbd),
    );
  const recent = state.settings.recent[0];
  return h(
    "div",
    { class: "ob-ready" },
    h(
      "div",
      { class: "ob-actions" },
      action("Open a folder", "Work on a project from your PC", "Ctrl+Alt+O", () => commands.run("folder.open")),
      action("New file", "Start with a blank page", "Ctrl+N", () => commands.run("file.new")),
      recent
        ? action(`Open ${basename(recent)}`, "Pick up where you left off", "", () => void openFolder(recent))
        : action("Open a file", "Edit a single file", "Ctrl+O", () => commands.run("file.open")),
    ),
    h(
      "ul",
      { class: "ob-tips" },
      h("li", null, h("kbd", null, "Ctrl+P"), "Jump to any file"),
      h("li", null, h("kbd", null, "Ctrl+Shift+P"), "Every command, searchable"),
      h("li", null, h("kbd", null, "Ctrl+`"), "Open the terminal"),
      h("li", null, h("kbd", null, "Shift+F10"), "Run your project"),
    ),
  );
}

/** Shows the setup flow. Resolves when it is finished or skipped. */
export function runOnboarding(openFolder: (path: string) => unknown): Promise<void> {
  return new Promise((resolve) => {
    let index = 0;
    const scrim = h("div", { class: "ob-scrim" });
    const dots = h("div", { class: "ob-dots", "aria-hidden": "true" });
    const stepLabel = h("span", { class: "ob-step" });
    const title = h("h2", { class: "ob-title", id: "ob-title" });
    const body = h("div", { class: "ob-body" });
    const back = h("button", { type: "button", class: "btn", onclick: () => go(index - 1) }, "Back");
    const next = h("button", { type: "button", class: "btn primary" });
    const skip = h("button", { type: "button", class: "btn ghost", onclick: () => finish() }, "Skip setup");
    const card = h(
      "div",
      { class: "ob-card surface", role: "dialog", "aria-modal": "true", "aria-labelledby": "ob-title" },
      h("header", { class: "ob-head" }, dots, stepLabel, skip),
      title,
      body,
      h("footer", { class: "ob-foot" }, back, next),
    );
    const layer = h("div", { class: "ob-layer" }, scrim, card);
    const close = mount(layer);

    const finish = () => {
      updateSettings({ onboarded: true });
      body.querySelector(".ob-code")?.dispatchEvent(new Event("ob-dispose"));
      layer.classList.add("leaving");
      setTimeout(() => {
        close();
        resolve();
      }, 180);
    };

    const steps: Step[] = [
      { title: "", body: welcomeStep, next: "Let's set up" },
      { title: "Pick your colors", body: colorsStep, next: "Continue" },
      { title: "Get comfortable", body: comfortStep, next: "Continue" },
      { title: "You're all set", body: () => readyStep(finish, openFolder), next: "Start coding" },
    ];
    dots.append(...steps.map(() => h("span")));

    const go = (i: number) => {
      if (i >= steps.length) return finish();
      body.querySelector(".ob-code")?.dispatchEvent(new Event("ob-dispose"));
      const forward = i >= index;
      index = Math.max(0, i);
      const s = steps[index];
      card.dataset.step = String(index);
      title.textContent = s.title;
      title.hidden = !s.title;
      stepLabel.textContent = index ? `Step ${index} of ${steps.length - 1}` : "";
      dots.querySelectorAll("span").forEach((d, k) => d.classList.toggle("on", k <= index));
      back.hidden = index === 0;
      next.textContent = s.next;
      const content = s.body();
      content.classList.add("ob-enter", forward ? "from-right" : "from-left");
      body.replaceChildren(content);
      next.focus();
    };
    next.addEventListener("click", () => go(index + 1));

    // Esc skips; Tab stays inside the card.
    layer.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        finish();
      } else if (e.key === "Tab") {
        const f = [...card.querySelectorAll<HTMLElement>("button:not([hidden]), input, [tabindex='0']")].filter((x) => x.offsetParent);
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
        else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
      }
    });
    go(0);
  });
}
