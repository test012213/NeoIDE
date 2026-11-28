import { h, clear } from "./dom";
import { icon, type IconName } from "./icons";

let root: HTMLElement;
let toastStack: HTMLElement;
let openCount = 0;

export function initOverlays(): void {
  root = h("div", { class: "overlay-root" });
  toastStack = h("div", { class: "toasts", role: "status", "aria-live": "polite" });
  root.append(toastStack);
  document.body.append(root);
  initTooltips();
}

/** True while a menu, palette or dialog owns the keyboard. */
export function overlayOpen(): boolean {
  return openCount > 0;
}

/** Mounts an overlay and returns a closer that restores focus to where it was. */
export function mount(...els: HTMLElement[]): () => void {
  const previous = document.activeElement as HTMLElement | null;
  openCount++;
  root.append(...els);
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    openCount--;
    els.forEach((e) => e.remove());
    if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
  };
}

/* ---------------- Tooltips ---------------- */

let tip: HTMLElement | null = null;
let tipTimer: number | undefined;

function showTip(target: HTMLElement): void {
  hideTip();
  const label = target.dataset.tip;
  if (!label) return;
  tip = h("div", { class: "tooltip surface", role: "tooltip" }, label, target.dataset.kbd ? h("kbd", null, target.dataset.kbd) : null);
  root.append(tip);
  const r = target.getBoundingClientRect();
  const t = tip.getBoundingClientRect();
  const placeRight = target.dataset.tipSide === "right";
  let x = placeRight ? r.right + 8 : r.left + r.width / 2 - t.width / 2;
  let y = placeRight ? r.top + r.height / 2 - t.height / 2 : r.bottom + 6;
  if (!placeRight && y + t.height > window.innerHeight - 4) y = r.top - t.height - 6;
  x = Math.max(6, Math.min(x, window.innerWidth - t.width - 6));
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}

function hideTip(): void {
  clearTimeout(tipTimer);
  tip?.remove();
  tip = null;
}

function initTooltips(): void {
  document.addEventListener("pointerover", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-tip]");
    if (!t) return;
    clearTimeout(tipTimer);
    tipTimer = window.setTimeout(() => showTip(t), tip ? 60 : 450);
  });
  document.addEventListener("pointerout", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-tip]");
    if (t && !t.contains(e.relatedTarget as Node)) hideTip();
  });
  document.addEventListener("focusin", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-tip]");
    if (t && t.matches(":focus-visible")) showTip(t);
  });
  document.addEventListener("focusout", hideTip);
  document.addEventListener("pointerdown", hideTip, true);
  document.addEventListener("keydown", hideTip, true);
}

/** Square icon button with accessible name and tooltip (plus shortcut when one exists). */
export function iconButton(
  name: IconName,
  label: string,
  onClick: (e: MouseEvent) => void,
  opts: { kbd?: string; cls?: string; side?: "right" } = {},
): HTMLButtonElement {
  return h(
    "button",
    {
      type: "button",
      class: opts.cls ?? "icon-btn",
      "aria-label": label,
      dataset: { tip: label, ...(opts.kbd ? { kbd: opts.kbd } : {}), ...(opts.side ? { tipSide: opts.side } : {}) },
      onclick: onClick,
    },
    icon(name),
  );
}

/* ---------------- Toasts ---------------- */

export function toast(message: string, kind: "info" | "success" | "error" = "info", ms = 4200): void {
  const icons: Record<typeof kind, IconName> = { info: "info", success: "ok", error: "error" };
  const close = () => el.remove();
  const el = h(
    "div",
    { class: `toast surface ${kind}`, role: kind === "error" ? "alert" : "status" },
    h("span", { class: "t-icon" }, icon(icons[kind])),
    h("div", { class: "t-body" }, message),
    iconButton("close", "Dismiss notification", close),
  );
  toastStack.append(el);
  if (kind !== "error") window.setTimeout(close, ms);
  else window.setTimeout(close, ms * 2.5);
}

/* ---------------- Dialogs ---------------- */

export interface DialogAction<T> {
  label: string;
  value: T;
  kind?: "primary" | "danger";
}

/** Modal dialog with a focus trap. Escape resolves with `cancelValue`. */
export function dialog<T>(title: string, body: string, actions: DialogAction<T>[], cancelValue: T): Promise<T> {
  return new Promise((resolve) => {
    const scrim = h("div", { class: "scrim dim" });
    const buttons = actions.map((a) =>
      h("button", { type: "button", class: `btn ${a.kind ?? ""}`, onclick: () => done(a.value) }, a.label),
    );
    const box = h(
      "div",
      { class: "dialog surface", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "dlg-title" },
      h("h2", { id: "dlg-title" }, title),
      body ? h("p", null, body) : null,
      h("div", { class: "actions" }, buttons),
    );
    const close = mount(scrim, box);
    const done = (v: T) => {
      close();
      resolve(v);
    };
    scrim.addEventListener("pointerdown", () => done(cancelValue));
    box.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        done(cancelValue);
      } else if (e.key === "Tab") {
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });
    const primary = buttons[actions.findIndex((a) => a.kind === "primary")] ?? buttons[buttons.length - 1];
    primary.focus();
  });
}

/* ---------------- Menus ---------------- */

export type MenuItem =
  | { label: string; run: () => unknown; keys?: string; danger?: boolean; disabled?: boolean }
  | "sep";

/** Positioned menu with arrow-key navigation. Resolves when it closes. */
export function showMenu(
  items: MenuItem[],
  at: { x: number; y: number },
  opts: { onClose?: () => void; onArrow?: (dir: -1 | 1) => void } = {},
): () => void {
  const scrim = h("div", { class: "scrim" });
  const menu = h("div", { class: "menu surface", role: "menu", tabindex: "-1" });
  const buttons: HTMLButtonElement[] = [];
  for (const item of items) {
    if (item === "sep") {
      menu.append(h("div", { class: "menu-sep", role: "separator" }));
      continue;
    }
    const b = h(
      "button",
      {
        type: "button",
        class: `menu-item${item.danger ? " danger" : ""}`,
        role: "menuitem",
        disabled: item.disabled ?? false,
        onclick: () => {
          close();
          void item.run();
        },
      },
      h("span", { class: "label" }, item.label),
      item.keys ? h("span", { class: "kb" }, item.keys) : null,
    );
    buttons.push(b);
    menu.append(b);
  }
  const unmount = mount(scrim, menu);
  const close = () => {
    unmount();
    opts.onClose?.();
  };
  scrim.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    close();
  });
  scrim.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    close();
  });

  const r = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(at.x, window.innerWidth - r.width - 6)}px`;
  menu.style.top = `${Math.min(at.y, window.innerHeight - r.height - 6)}px`;

  const enabled = () => buttons.filter((b) => !b.disabled);
  menu.addEventListener("keydown", (e) => {
    const list = enabled();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      list[(i + 1) % list.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      list[(i - 1 + list.length) % list.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      list[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      list[list.length - 1]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && opts.onArrow) {
      e.preventDefault();
      close();
      opts.onArrow(e.key === "ArrowLeft" ? -1 : 1);
    } else if (e.key === "Tab") {
      e.preventDefault();
    }
  });
  (enabled()[0] ?? menu).focus();
  return close;
}

export { clear };
