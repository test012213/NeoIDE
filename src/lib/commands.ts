export interface Command {
  id: string;
  title: string;
  category?: string;
  /** Shortcut in the form "Ctrl+Shift+P". */
  keys?: string;
  /** Shortcut shown in menus but handled elsewhere (usually by Monaco). */
  hint?: string;
  run: () => unknown;
  /** Hidden from the palette when false. */
  when?: () => boolean;
}

const registry = new Map<string, Command>();
const byKeys = new Map<string, Command>();

export function register(...cmds: Command[]): void {
  for (const c of cmds) {
    registry.set(c.id, c);
    if (c.keys) byKeys.set(c.keys.toLowerCase(), c);
  }
}

export function run(id: string): void {
  const c = registry.get(id);
  if (c && (!c.when || c.when())) void c.run();
}

export function get(id: string): Command | undefined {
  return registry.get(id);
}

export function all(): Command[] {
  return [...registry.values()].filter((c) => !c.when || c.when());
}

export function keysFor(id: string): string | undefined {
  const c = registry.get(id);
  return c?.keys ?? c?.hint;
}

const CODE_NAMES: Record<string, string> = {
  Backquote: "`",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backslash: "\\",
  Equal: "=",
  Minus: "-",
  BracketLeft: "[",
  BracketRight: "]",
  Semicolon: ";",
  Quote: "'",
  NumpadAdd: "=",
  NumpadSubtract: "-",
};

export function comboFromEvent(e: KeyboardEvent): string {
  let key: string;
  if (e.code.startsWith("Key")) key = e.code.slice(3);
  else if (e.code.startsWith("Digit")) key = e.code.slice(5);
  else key = CODE_NAMES[e.code] ?? e.key;
  if (key.length === 1) key = key.toUpperCase();
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.shiftKey) parts.push("Shift");
  if (e.altKey) parts.push("Alt");
  parts.push(key);
  return parts.join("+");
}

/** Global shortcuts win over Monaco's own bindings because this listens in the capture phase. */
export function installKeybindings(isBlocked: () => boolean): void {
  window.addEventListener(
    "keydown",
    (e) => {
      if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;
      const combo = comboFromEvent(e).toLowerCase();
      const cmd = byKeys.get(combo);
      if (!cmd || isBlocked()) return;
      if (cmd.when && !cmd.when()) return;
      e.preventDefault();
      e.stopPropagation();
      void cmd.run();
    },
    true,
  );
}
