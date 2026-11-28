import type { ITheme } from "@xterm/xterm";
import type { ThemeRegistration } from "shiki";

/**
 * Each theme is one palette. The editor theme, the syntax colours and the
 * terminal's ANSI colours are all generated from it, so they always agree.
 */
export interface Palette {
  /** Unique id; also the Monaco and Shiki theme name. */
  name: string;
  label: string;
  type: "dark" | "light";
  bg: string; // editor sheet
  bg2: string; // raised: widgets, hovered lines
  bg3: string; // overlays
  fg: string;
  fg2: string;
  fg3: string; // line numbers, quiet text
  accent: string;
  accentText: string; // text drawn on an accent fill
  cursor: string;
  border: string; // 8-digit hex
  // syntax roles
  comment: string;
  keyword: string; // control flow, imports
  storage: string; // fn, let, class, pub, async
  string: string;
  escape: string; // escapes, regex
  number: string; // numbers, true/false/null, constants
  fn: string; // function and method names
  typeName: string; // types, classes, interfaces
  param: string;
  prop: string; // fields, properties, object keys
  namespace: string;
  macro: string; // decorators, attributes, macros
  tag: string;
  attr: string;
  punct: string;
  operator: string;
  added: string;
  removed: string;
  modified: string;
  // ANSI
  ansi: [string, string, string, string, string, string, string, string];
  ansiBright: [string, string, string, string, string, string, string, string];
}

/* The three hand-tuned palettes. Every other preset is generated (see presets.ts). */

// Warm charcoal, honey and cream: the default.
export const HEARTH: Palette = {
  name: "hearth",
  label: "Hearth",
  type: "dark",
  bg: "#221d1a",
  bg2: "#2b2521",
  bg3: "#342d28",
  fg: "#eedfcb",
  fg2: "#c4b39e",
  fg3: "#6f6153",
  accent: "#f2b45f",
  accentText: "#2a1c0c",
  cursor: "#f6bf6e",
  border: "#f5e1c81a",
  comment: "#8b7b6a",
  keyword: "#ee979c",
  storage: "#caa6e6",
  string: "#b8d08c",
  escape: "#94d4c1",
  number: "#f4a878",
  fn: "#f5c46c",
  typeName: "#8fc8da",
  param: "#e4b896",
  prop: "#a6d0c3",
  namespace: "#d9be93",
  macro: "#e8a8d2",
  tag: "#ee979c",
  attr: "#f5c46c",
  punct: "#a99684",
  operator: "#d3a98e",
  added: "#a9cf86",
  removed: "#ef8a86",
  modified: "#8fc8da",
  ansi: ["#3a322c", "#ee8f8a", "#b8d08c", "#f5c46c", "#8fc8da", "#caa6e6", "#94d4c1", "#e6d6c1"],
  ansiBright: ["#7a6b5d", "#f5aaa6", "#cde3a6", "#f8d792", "#b0d9e6", "#dcc1f0", "#b4e3d5", "#fbf1e3"],
};

// The original cool slate with an amber accent.
export const DUSK: Palette = {
  name: "dusk",
  label: "Dusk",
  type: "dark",
  bg: "#1d2028",
  bg2: "#242832",
  bg3: "#2b303b",
  fg: "#dce1ea",
  fg2: "#a7afbf",
  fg3: "#525a6c",
  accent: "#e9b872",
  accentText: "#1f1a12",
  cursor: "#e9b872",
  border: "#dce4ff17",
  comment: "#6e778a",
  keyword: "#c3a6ff",
  storage: "#c3a6ff",
  string: "#a8d59a",
  escape: "#8fd3c9",
  number: "#f1b77e",
  fn: "#7fc3f5",
  typeName: "#ebd28d",
  param: "#e6c2a0",
  prop: "#9cc9e8",
  namespace: "#c9b58f",
  macro: "#f0a3c5",
  tag: "#f08f8f",
  attr: "#e9b872",
  punct: "#8f99ac",
  operator: "#9aa6bb",
  added: "#8ccb98",
  removed: "#ef7470",
  modified: "#7fbef2",
  ansi: ["#2b303b", "#ef7470", "#8ccb98", "#e9c27a", "#7fbef2", "#c3a6ff", "#6cc9d8", "#c8cfdb"],
  ansiBright: ["#6e778a", "#f59894", "#a9dcb3", "#f1d39a", "#a2d0f6", "#d6c2ff", "#93dbe6", "#f2f4f8"],
};

// Warm linen paper for daylight.
export const LINEN: Palette = {
  name: "linen",
  label: "Linen",
  type: "light",
  bg: "#fbf7f1",
  bg2: "#f3ece2",
  bg3: "#ffffff",
  fg: "#3a2e25",
  fg2: "#6b5a4b",
  fg3: "#b3a291",
  accent: "#a5620f",
  accentText: "#ffffff",
  cursor: "#b8721c",
  border: "#5a3c1e1f",
  comment: "#857463",
  keyword: "#b4475a",
  storage: "#7c4fb0",
  string: "#4d7a26",
  escape: "#1f8574",
  number: "#b3591e",
  fn: "#8a5c00",
  typeName: "#1d7290",
  param: "#9a5a36",
  prop: "#257d6d",
  namespace: "#7a6440",
  macro: "#a8458a",
  tag: "#b4475a",
  attr: "#8a5c00",
  punct: "#7f6d5e",
  operator: "#8b6a52",
  added: "#3f8a36",
  removed: "#c0443e",
  modified: "#1d72b0",
  ansi: ["#3a2e25", "#b4475a", "#4d7a26", "#8a5c00", "#1d7290", "#7c4fb0", "#1f8574", "#8f7e6e"],
  ansiBright: ["#6b5a4b", "#cc5c6e", "#5f9431", "#a87310", "#2a8bab", "#9465c8", "#2a9e8b", "#3a2e25"],
};

const hex = (c: string, alpha: string) => c.slice(0, 7) + alpha;

function tokenColors(p: Palette): ThemeRegistration["tokenColors"] {
  const t = (scope: string | string[], foreground: string, fontStyle?: string) => ({
    scope,
    settings: fontStyle ? { foreground, fontStyle } : { foreground },
  });
  return [
    t(["comment", "punctuation.definition.comment", "string.comment"], p.comment, "italic"),
    t(["comment.block.documentation", "comment.line.documentation"], p.comment, "italic"),
    t("storage.type.class.jsdoc", p.storage, "italic"),

    t(["keyword", "keyword.control", "keyword.other.using", "keyword.other.import", "keyword.control.import", "keyword.control.from", "keyword.control.export"], p.keyword),
    t(["keyword.operator.new", "keyword.operator.expression", "keyword.operator.logical.python", "keyword.operator.wordlike", "keyword.operator.instanceof", "keyword.operator.typeof", "keyword.operator.delete", "keyword.operator.in", "keyword.operator.of"], p.keyword),
    t(["storage", "storage.type", "storage.modifier", "keyword.declaration", "keyword.other.fn", "keyword.other.rust", "keyword.function", "keyword.type", "keyword.struct", "keyword.class"], p.storage),
    t(["keyword.operator", "keyword.operator.assignment", "keyword.operator.arithmetic", "keyword.operator.comparison", "keyword.operator.relational"], p.operator),
    t(["keyword.operator.arrow", "storage.type.function.arrow", "punctuation.separator.key-value", "keyword.operator.type.annotation"], p.operator),

    t(["string", "string.quoted", "string.template", "punctuation.definition.string"], p.string),
    t(["constant.character.escape", "string.regexp", "constant.other.character-class.regexp", "constant.character.format.placeholder", "punctuation.definition.template-expression", "punctuation.section.embedded"], p.escape),

    t(["constant.numeric", "constant.language", "constant.character", "constant.other.color", "support.constant", "keyword.other.unit"], p.number),
    t(["variable.other.constant", "variable.other.enummember", "entity.name.constant", "constant.other.caps"], p.number),
    t("constant.language.boolean", p.number, "italic"),

    t(["entity.name.function", "support.function", "meta.function-call.generic", "meta.function-call entity.name.function", "entity.name.method", "variable.function", "support.function.builtin"], p.fn),
    t(["entity.name.function.macro", "support.function.macro", "entity.name.function.preprocessor", "meta.preprocessor", "keyword.other.macro"], p.macro),

    t(["entity.name.type", "entity.name.class", "entity.other.inherited-class", "support.class", "support.type", "entity.name.struct", "entity.name.enum", "entity.name.interface", "entity.name.trait", "storage.type.primitive", "storage.type.built-in", "storage.type.numeric", "entity.name.type.numeric", "entity.name.type.primitive", "support.type.primitive", "meta.type.annotation entity.name.type"], p.typeName),
    t(["entity.name.type.parameter", "variable.type.parameter", "entity.name.type.template"], p.typeName, "italic"),

    t(["variable.parameter", "meta.parameter variable", "variable.parameter.function"], p.param, "italic"),
    t(["variable", "variable.other", "variable.other.readwrite", "meta.definition.variable variable"], p.fg),
    t(["variable.language", "variable.language.this", "variable.language.self", "variable.language.super", "variable.language.special.self"], p.keyword, "italic"),

    t(["variable.other.property", "variable.other.object.property", "meta.property-name", "support.variable.property", "variable.other.member", "entity.name.field", "meta.object-literal.key", "support.type.property-name", "entity.name.tag.yaml", "variable.other.field"], p.prop),
    t(["support.type.property-name.json", "support.type.property-name.toml", "entity.name.tag.toml", "support.type.property-name.css", "meta.property-name.css", "support.type.vendored.property-name"], p.prop),

    t(["entity.name.namespace", "entity.name.module", "support.module", "entity.name.scope-resolution", "storage.modifier.import", "storage.modifier.package", "entity.name.package", "meta.import variable.other"], p.namespace),
    t(["meta.decorator", "punctuation.decorator", "entity.name.function.decorator", "meta.attribute", "punctuation.definition.attribute", "storage.type.annotation", "punctuation.definition.annotation", "meta.annotation"], p.macro),
    t("meta.attribute.rust entity.name", p.macro),

    t(["entity.name.tag", "punctuation.definition.tag", "meta.tag.sgml"], p.tag),
    t(["entity.name.tag punctuation", "punctuation.definition.tag.begin", "punctuation.definition.tag.end"], p.punct),
    t(["entity.other.attribute-name", "entity.other.attribute-name.html", "entity.other.attribute-name.jsx"], p.attr, "italic"),
    t(["entity.other.attribute-name.class.css", "entity.other.attribute-name.id.css", "entity.other.attribute-name.pseudo-class.css", "entity.other.attribute-name.pseudo-element.css"], p.fn),
    t(["support.constant.property-value.css", "support.constant.font-name", "support.constant.color"], p.number),
    t(["entity.name.tag.css", "entity.name.tag.reference.scss"], p.tag),

    t(["punctuation", "meta.brace", "punctuation.separator", "punctuation.terminator", "punctuation.accessor", "meta.delimiter"], p.punct),

    t(["markup.heading", "markup.heading entity.name", "entity.name.section.markdown", "punctuation.definition.heading.markdown"], p.fn, "bold"),
    t("markup.bold", p.number, "bold"),
    t("markup.italic", p.param, "italic"),
    t(["markup.underline.link", "string.other.link", "markup.link"], p.typeName, "underline"),
    t(["markup.inline.raw", "markup.fenced_code.block", "markup.raw"], p.string),
    t(["markup.list punctuation.definition.list", "punctuation.definition.list.begin.markdown", "beginning.punctuation.definition.list.markdown"], p.keyword),
    t("markup.quote", p.comment, "italic"),
    t(["markup.inserted", "meta.diff.header.to-file", "punctuation.definition.inserted"], p.added),
    t(["markup.deleted", "meta.diff.header.from-file", "punctuation.definition.deleted"], p.removed),
    t(["markup.changed", "punctuation.definition.changed"], p.modified),

    t(["invalid", "invalid.illegal"], p.removed, "underline"),
    t("invalid.deprecated", p.comment, "strikethrough"),
  ];
}

function editorColors(p: Palette): Record<string, string> {
  const dark = p.type === "dark";
  return {
    "editor.background": p.bg,
    "editor.foreground": p.fg,
    "editorCursor.foreground": p.cursor,
    "editor.lineHighlightBackground": dark ? "#ffffff08" : "#5a3c1e0a",
    "editor.lineHighlightBorder": "#00000000",
    "editorLineNumber.foreground": p.fg3,
    "editorLineNumber.activeForeground": p.fg2,
    "editor.selectionBackground": hex(p.accent, dark ? "36" : "30"),
    "editor.inactiveSelectionBackground": hex(p.accent, "1c"),
    "editor.selectionHighlightBackground": hex(p.accent, "1c"),
    "editor.wordHighlightBackground": hex(p.typeName, "22"),
    "editor.wordHighlightStrongBackground": hex(p.typeName, "33"),
    "editor.findMatchBackground": hex(p.accent, "70"),
    "editor.findMatchHighlightBackground": hex(p.accent, "2c"),
    "editor.rangeHighlightBackground": hex(p.accent, "1a"),
    "editor.foldBackground": hex(p.accent, "10"),
    "editorIndentGuide.background1": dark ? "#ffffff0c" : "#5a3c1e12",
    "editorIndentGuide.activeBackground1": dark ? "#ffffff2a" : "#5a3c1e33",
    "editorWhitespace.foreground": dark ? "#ffffff1c" : "#5a3c1e24",
    "editorBracketMatch.background": hex(p.accent, "22"),
    "editorBracketMatch.border": hex(p.accent, "70"),
    "editorBracketHighlight.foreground1": p.fn,
    "editorBracketHighlight.foreground2": p.storage,
    "editorBracketHighlight.foreground3": p.typeName,
    "editorBracketHighlight.foreground4": p.keyword,
    "editorBracketHighlight.foreground5": p.string,
    "editorBracketHighlight.foreground6": p.number,
    "editorBracketPairGuide.activeBackground1": hex(p.fn, "66"),
    "editorBracketPairGuide.activeBackground2": hex(p.storage, "66"),
    "editorBracketPairGuide.activeBackground3": hex(p.typeName, "66"),
    "editorGutter.background": p.bg,
    "editorGutter.modifiedBackground": p.modified,
    "editorGutter.addedBackground": p.added,
    "editorGutter.deletedBackground": p.removed,
    "editorError.foreground": p.removed,
    "editorWarning.foreground": p.number,
    "editorInfo.foreground": p.typeName,
    "editorInlayHint.foreground": p.fg2,
    "editorInlayHint.background": hex(p.fg2, "18"),
    "editorCodeLens.foreground": p.fg3,
    "editorWidget.background": p.bg3,
    "editorWidget.border": p.border,
    "editorSuggestWidget.background": p.bg3,
    "editorSuggestWidget.border": p.border,
    "editorSuggestWidget.foreground": p.fg,
    "editorSuggestWidget.selectedBackground": hex(p.accent, "26"),
    "editorSuggestWidget.highlightForeground": p.accent,
    "editorSuggestWidget.focusHighlightForeground": p.accent,
    "editorHoverWidget.background": p.bg3,
    "editorHoverWidget.border": p.border,
    "editorStickyScroll.background": p.bg,
    "editorStickyScrollHover.background": p.bg2,
    "editorStickyScroll.shadow": "#00000000",
    "editorOverviewRuler.border": "#00000000",
    "minimap.background": p.bg,
    "minimapSlider.background": hex(p.fg, "14"),
    "minimapSlider.hoverBackground": hex(p.fg, "22"),
    "scrollbar.shadow": "#00000000",
    "scrollbarSlider.background": hex(p.fg, "1c"),
    "scrollbarSlider.hoverBackground": hex(p.fg, "30"),
    "scrollbarSlider.activeBackground": hex(p.fg, "40"),
    "diffEditor.insertedTextBackground": hex(p.added, "2a"),
    "diffEditor.removedTextBackground": hex(p.removed, "2a"),
    "diffEditor.insertedLineBackground": hex(p.added, "14"),
    "diffEditor.removedLineBackground": hex(p.removed, "14"),
    "diffEditor.diagonalFill": hex(p.fg, "10"),
    "input.background": p.bg2,
    "input.border": p.border,
    "input.foreground": p.fg,
    "inputOption.activeBorder": p.accent,
    "inputOption.activeBackground": hex(p.accent, "26"),
    focusBorder: hex(p.accent, "99"),
    "list.activeSelectionBackground": hex(p.accent, "26"),
    "list.activeSelectionForeground": p.fg,
    "list.hoverBackground": hex(p.fg, "0f"),
    "list.highlightForeground": p.accent,
    "list.focusHighlightForeground": p.accent,
    "quickInput.background": p.bg3,
    "quickInputList.focusBackground": hex(p.accent, "26"),
    "peekViewEditor.background": p.bg2,
    "peekViewResult.background": p.bg2,
    "peekViewTitle.background": p.bg3,
    "peekView.border": p.accent,
    "widget.shadow": dark ? "#00000055" : "#5a3c1e1a",
  };
}

export function shikiTheme(p: Palette): ThemeRegistration {
  return { name: p.name, type: p.type, colors: editorColors(p), tokenColors: tokenColors(p) };
}

export function terminalTheme(p: Palette): ITheme {
  const [black, red, green, yellow, blue, magenta, cyan, white] = p.ansi;
  const [bBlack, bRed, bGreen, bYellow, bBlue, bMagenta, bCyan, bWhite] = p.ansiBright;
  return {
    background: "#00000000",
    foreground: p.fg,
    // The terminal draws its own gliding caret, so the built-in one is hidden.
    cursor: "#00000000",
    cursorAccent: "#00000000",
    selectionBackground: hex(p.accent, "40"),
    black,
    red,
    green,
    yellow,
    blue,
    magenta,
    cyan,
    white,
    brightBlack: bBlack,
    brightRed: bRed,
    brightGreen: bGreen,
    brightYellow: bYellow,
    brightBlue: bBlue,
    brightMagenta: bMagenta,
    brightCyan: bCyan,
    brightWhite: bWhite,
  };
}
