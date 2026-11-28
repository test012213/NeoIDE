import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import JsonWorker from "monaco-editor/language/json/json.worker?worker";
import CssWorker from "monaco-editor/language/css/css.worker?worker";
import HtmlWorker from "monaco-editor/language/html/html.worker?worker";
import TsWorker from "monaco-editor/language/typescript/ts.worker?worker";
import { initHighlighting } from "./highlight";

self.MonacoEnvironment = {
  getWorker(_id: string, label: string) {
    if (label === "json") return new JsonWorker();
    if (label === "css" || label === "scss" || label === "less") return new CssWorker();
    if (label === "html" || label === "handlebars" || label === "razor") return new HtmlWorker();
    if (label === "typescript" || label === "javascript") return new TsWorker();
    return new EditorWorker();
  },
};

// Files are opened one at a time without a project graph, so semantic errors
// would mostly be false "cannot find module" reports. Keep syntax checks.
const ts = monaco.typescript;
for (const defaults of [ts.typescriptDefaults, ts.javascriptDefaults]) {
  defaults.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: false });
  defaults.setCompilerOptions({
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    jsx: ts.JsxEmit.Preserve,
    allowJs: true,
    allowNonTsExtensions: true,
    esModuleInterop: true,
  });
  // Parameter-name and type hints inline, the way JetBrains IDEs show them.
  defaults.setInlayHintsOptions({
    includeInlayParameterNameHints: "literals",
    includeInlayFunctionLikeReturnTypeHints: true,
    includeInlayEnumMemberValueHints: true,
  });
}

export const highlightingReady = initHighlighting();

let extMap: Map<string, string> | null = null;
let nameMap: Map<string, string> | null = null;

/** Picks a Monaco language id from a file name, falling back to plain text. */
export function languageFor(fileName: string): string {
  if (!extMap || !nameMap) {
    extMap = new Map();
    nameMap = new Map();
    for (const lang of monaco.languages.getLanguages()) {
      for (const ext of lang.extensions ?? []) extMap.set(ext.toLowerCase(), lang.id);
      for (const fn of lang.filenames ?? []) nameMap.set(fn.toLowerCase(), lang.id);
    }
    extMap.set(".gitignore", "ini");
  }
  const lower = fileName.toLowerCase();
  if (nameMap.has(lower)) return nameMap.get(lower)!;
  const dot = lower.lastIndexOf(".");
  if (dot >= 0 && extMap.has(lower.slice(dot))) return extMap.get(lower.slice(dot))!;
  return "plaintext";
}

export function languageName(id: string): string {
  const lang = monaco.languages.getLanguages().find((l) => l.id === id);
  return lang?.aliases?.[0] ?? id;
}

export { monaco };
