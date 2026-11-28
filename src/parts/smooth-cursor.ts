import type { Terminal } from "@xterm/xterm";

/**
 * A caret for xterm.js that glides between cells and fades while idle,
 * matching Monaco's smooth caret. xterm's own cursor is made transparent by
 * the terminal theme, and this element is drawn on top of the text instead.
 */
export class SmoothCursor {
  private el: HTMLElement;
  private frame = 0;
  private idleTimer: number | undefined;
  private focused = false;
  private disposers: { dispose(): void }[] = [];

  constructor(private term: Terminal, private host: HTMLElement) {
    this.el = document.createElement("div");
    this.el.className = "term-caret";
    this.el.setAttribute("aria-hidden", "true");
    host.append(this.el);

    const schedule = () => this.schedule();
    this.disposers.push(
      term.onCursorMove(schedule),
      term.onRender(schedule),
      term.onScroll(schedule),
      term.onResize(schedule),
      term.onWriteParsed(schedule),
    );
    const ta = term.textarea;
    ta?.addEventListener("focus", this.onFocus);
    ta?.addEventListener("blur", this.onBlur);
    this.schedule();
  }

  private onFocus = () => {
    this.focused = true;
    this.el.classList.add("focused");
    this.schedule();
  };

  private onBlur = () => {
    this.focused = false;
    this.el.classList.remove("focused");
  };

  private schedule(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.update();
    });
  }

  private update(): void {
    const term = this.term;
    const screen = term.element?.querySelector<HTMLElement>(".xterm-screen");
    if (!screen || !term.cols || !term.rows) return;
    const buf = term.buffer.active;
    const row = buf.cursorY + buf.baseY - buf.viewportY;
    // xterm keeps cursor visibility (DECTCEM) in its core service; respect it when available.
    const core = (term as unknown as { _core?: { coreService?: { isCursorHidden?: boolean } } })._core;
    const hidden = core?.coreService?.isCursorHidden === true;
    if (hidden || row < 0 || row >= term.rows) {
      this.el.style.opacity = "0";
      return;
    }
    this.el.style.opacity = "";

    const hostRect = this.host.getBoundingClientRect();
    const rect = screen.getBoundingClientRect();
    const cellW = rect.width / term.cols;
    const cellH = rect.height / term.rows;
    const x = rect.left - hostRect.left + buf.cursorX * cellW;
    const y = rect.top - hostRect.top + row * cellH;
    this.el.style.height = `${Math.round(cellH * 0.9)}px`;
    this.el.style.setProperty("--cell-w", `${cellW}px`);
    this.el.style.transform = `translate(${x}px, ${y + cellH * 0.05}px)`;

    // Stay solid while output or typing is moving the caret; resume the soft blink when idle.
    this.el.classList.remove("idle");
    clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => this.focused && this.el.classList.add("idle"), 550);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.idleTimer);
    this.disposers.forEach((d) => d.dispose());
    this.term.textarea?.removeEventListener("focus", this.onFocus);
    this.term.textarea?.removeEventListener("blur", this.onBlur);
    this.el.remove();
  }
}
