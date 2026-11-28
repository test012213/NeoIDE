/**
 * TextMate-grammar highlighting for Monaco, using Shiki's grammars (the same
 * ones VS Code ships). Grammars load on demand the first time a file needs one.
 * Adapted from @shikijs/monaco (MIT), with lazy loading and language aliases.
 */
import * as monaco from "monaco-editor";
import { bundledLanguages, createHighlighter, type BundledLanguage, type HighlighterGeneric } from "shiki";
import { textmateThemeToMonacoTheme } from "@shikijs/monaco";
import { EncodedTokenMetadata, INITIAL, type StateStack } from "@shikijs/vscode-textmate";
import { HEARTH, shikiTheme, type Palette } from "./themes";

type Highlighter = HighlighterGeneric<BundledLanguage, string>;

/** Monaco language id → Shiki grammar, where they differ. */
const GRAMMAR_FOR: Record<string, string> = {
  // The TSX/JSX grammars are supersets that also colour JSX correctly.
  typescript: "tsx",
  javascript: "jsx",
  shell: "shellscript",
  plaintext: "",
};

/** Languages Monaco doesn't know but Shiki can colour. */
const EXTRA_LANGUAGES: monaco.languages.ILanguageExtensionPoint[] = [
  { id: "toml", extensions: [".toml"], aliases: ["TOML"], filenames: ["Cargo.lock", "Pipfile"] },
  { id: "vue", extensions: [".vue"], aliases: ["Vue"] },
  { id: "svelte", extensions: [".svelte"], aliases: ["Svelte"] },
  { id: "astro", extensions: [".astro"], aliases: ["Astro"] },
  { id: "zig", extensions: [".zig"], aliases: ["Zig"] },
  { id: "haskell", extensions: [".hs"], aliases: ["Haskell"] },
  { id: "nix", extensions: [".nix"], aliases: ["Nix"] },
  { id: "prisma", extensions: [".prisma"], aliases: ["Prisma"] },
  { id: "gleam", extensions: [".gleam"], aliases: ["Gleam"] },
  { id: "make", extensions: [".mk"], aliases: ["Makefile"], filenames: ["Makefile", "makefile", "GNUmakefile"] },
  { id: "dotenv", extensions: [".env"], aliases: ["Environment"], filenames: [".env", ".env.local", ".env.example", ".env.development", ".env.production"] },
  { id: "jsonc", extensions: [".jsonc"], aliases: ["JSON with comments"], filenames: ["tsconfig.json", "jsconfig.json", ".eslintrc.json", "devcontainer.json"] },
  { id: "log", extensions: [".log"], aliases: ["Log"] },
  { id: "glsl", extensions: [".glsl", ".vert", ".frag"], aliases: ["GLSL"] },
  { id: "wgsl", extensions: [".wgsl"], aliases: ["WGSL"] },
  { id: "groovy", extensions: [".groovy", ".gradle"], aliases: ["Groovy"] },
  { id: "nginx", extensions: [".conf"], aliases: ["Nginx"], filenames: ["nginx.conf"] },
  { id: "diff", extensions: [".diff", ".patch"], aliases: ["Diff"] },
];

const PRELOAD = ["typescript", "javascript", "json", "rust", "python", "css", "html", "markdown", "toml"];

let highlighter: Highlighter | null = null;
let ready: Promise<void> | null = null;
let current: Palette = HEARTH;
let appliedName = ""; // the Monaco theme last set
const loadedThemes = new Set<string>(); // palettes already registered with Shiki
const providers = new Set<string>(); // monaco ids with a TextMate provider
const pending = new Map<string, Promise<void>>();
const colorMap: string[] = [];
const scopeByStyle = new Map<string, string>();
const monacoThemes = new Map<string, monaco.editor.IStandaloneThemeData>();

function normalizeColor(color: string | undefined): string | undefined {
  if (!color) return undefined;
  let c = (color.charCodeAt(0) === 35 ? color.slice(1) : color).toLowerCase();
  if (c.length === 3 || c.length === 4) c = c.split("").map((x) => x + x).join("");
  return c;
}

// TextMate FontStyle bit flags (a const enum upstream, so spelled out here).
const ITALIC = 1;
const BOLD = 2;
const UNDERLINE = 4;
const STRIKETHROUGH = 8;

function styleBits(fontStyle: number): string {
  if (fontStyle <= 0) return "";
  const s: string[] = [];
  if (fontStyle & ITALIC) s.push("italic");
  if (fontStyle & BOLD) s.push("bold");
  if (fontStyle & UNDERLINE) s.push("underline");
  if (fontStyle & STRIKETHROUGH) s.push("strikethrough");
  return s.join(" ");
}

const styleKey = (color: string, style: string) => (style ? `${color}|${style}` : color);

class State implements monaco.languages.IState {
  constructor(readonly stack: StateStack) {}
  clone(): State {
    return new State(this.stack);
  }
  equals(other: monaco.languages.IState): boolean {
    return other instanceof State && other.stack === this.stack;
  }
}

function grammarFor(monacoId: string): string | null {
  const g = monacoId in GRAMMAR_FOR ? GRAMMAR_FOR[monacoId] : monacoId;
  return g && g in bundledLanguages ? g : null;
}

function provider(grammar: string): monaco.languages.TokensProvider {
  return {
    getInitialState: () => new State(INITIAL),
    tokenize(line, state) {
      const st = state as State;
      if (!highlighter || line.length > 20_000) return { endState: st, tokens: [{ startIndex: 0, scopes: "" }] };
      const result = highlighter.getLanguage(grammar).tokenizeLine2(line, st.stack, 500);
      const tokens: monaco.languages.IToken[] = [];
      for (let i = 0; i < result.tokens.length; i += 2) {
        const meta = result.tokens[i + 1];
        const color = normalizeColor(colorMap[EncodedTokenMetadata.getForeground(meta)]);
        const scope = color ? scopeByStyle.get(styleKey(color, styleBits(EncodedTokenMetadata.getFontStyle(meta)))) ?? "" : "";
        tokens.push({ startIndex: result.tokens[i], scopes: scope });
      }
      return { endState: new State(result.ruleStack), tokens };
    },
  };
}

function register(monacoId: string, grammar: string): void {
  providers.add(monacoId);
  monaco.languages.setTokensProvider(monacoId, provider(grammar));
}

/** Loads the grammar for a Monaco language (once) and attaches it. */
export function ensureLanguage(monacoId: string): Promise<void> {
  const grammar = grammarFor(monacoId);
  if (!grammar || providers.has(monacoId)) return Promise.resolve();
  if (!pending.has(monacoId)) {
    pending.set(
      monacoId,
      (async () => {
        await ready;
        if (!highlighter) return;
        await highlighter.loadLanguage(grammar as BundledLanguage);
        register(monacoId, grammar);
      })().catch((e) => console.warn(`No TextMate grammar for ${monacoId}`, e)),
    );
  }
  return pending.get(monacoId)!;
}

function defineMonacoTheme(p: Palette, source: Parameters<typeof textmateThemeToMonacoTheme>[0]): void {
  const data = textmateThemeToMonacoTheme(source) as monaco.editor.IStandaloneThemeData;
  monacoThemes.set(p.name, data);
  monaco.editor.defineTheme(p.name, data);
}

/** Switches the editor to a palette and re-tokenizes so colours follow it. */
export function applyTheme(p: Palette): void {
  if (appliedName === p.name) return;
  appliedName = p.name;
  current = p;
  // Define straight from the palette so the switch is instant; Shiki catches up below.
  if (!monacoThemes.has(p.name)) defineMonacoTheme(p, shikiTheme(p) as never);
  monaco.editor.setTheme(p.name);
  void syncHighlighter(p);
}

async function syncHighlighter(p: Palette): Promise<void> {
  await ready;
  await useInHighlighter(p);
}

async function useInHighlighter(p: Palette): Promise<void> {
  if (!highlighter || current !== p) return;
  if (!loadedThemes.has(p.name)) {
    await highlighter.loadTheme(shikiTheme(p));
    loadedThemes.add(p.name);
    // Use Shiki's normalised theme for the rule table so scope lookups match exactly.
    defineMonacoTheme(p, highlighter.getTheme(p.name) as never);
    if (current !== p) return; // another theme was picked while this one loaded
  }
  const ret = highlighter.setTheme(p.name);
  colorMap.length = 0;
  colorMap.push(...ret.colorMap);
  scopeByStyle.clear();
  for (const rule of monacoThemes.get(p.name)?.rules ?? []) {
    const c = normalizeColor(rule.foreground);
    if (!c) continue;
    const key = styleKey(c, rule.fontStyle ?? "");
    if (!scopeByStyle.has(key)) scopeByStyle.set(key, rule.token);
  }
  // Re-setting providers makes Monaco drop cached tokens and colour again.
  for (const monacoId of providers) {
    const g = grammarFor(monacoId);
    if (g) monaco.languages.setTokensProvider(monacoId, provider(g));
  }
  monaco.editor.setTheme(p.name);
}

export function initHighlighting(): Promise<void> {
  for (const lang of EXTRA_LANGUAGES) monaco.languages.register(lang);
  defineMonacoTheme(current, shikiTheme(current) as never);

  ready = (async () => {
    highlighter = (await createHighlighter({ themes: [], langs: [] })) as Highlighter;
    await useInHighlighter(current);
  })();

  monaco.editor.onDidCreateModel((model) => {
    void ensureLanguage(model.getLanguageId());
    model.onDidChangeLanguage((e) => void ensureLanguage(e.newLanguage));
  });
  void ready.then(() => Promise.all(PRELOAD.map(ensureLanguage)));
  return ready;
}
