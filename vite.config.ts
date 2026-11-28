import { defineConfig, type Plugin } from "vite";

/**
 * When the dev server is opened in an ordinary browser (not inside Tauri),
 * load a mock backend so the UI can still be previewed. Never part of a build.
 */
function browserPreview(): Plugin {
  return {
    name: "neoide-browser-preview",
    apply: "serve",
    transformIndexHtml() {
      // Module scripts run in document order, so this lands before main.ts.
      return [{ tag: "script", attrs: { type: "module", src: "/src/dev/preview-mock.ts" }, injectTo: "head-prepend" }];
    },
  };
}

// Tauri expects a fixed dev port and no screen clearing so Rust errors stay visible.
export default defineConfig({
  plugins: [browserPreview()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 8000,
  },
});
