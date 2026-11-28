<p align="center">
  <img src="docs/banner.png" alt="NeoIDE: a cozy, beautiful code editor for Windows 11" width="100%">
</p>

<p align="center">
  <a href="../../releases/latest"><img alt="Download for Windows" src="https://img.shields.io/badge/Download-Windows%2011-f2b45f?style=for-the-badge&logo=windows11&logoColor=2a1c0c&labelColor=f6c47d"></a>
  <img alt="Built with Rust" src="https://img.shields.io/badge/Rust-Tauri%202-caa6e6?style=for-the-badge&logo=rust&logoColor=221d1a&labelColor=dcc1f0">
  <img alt="Monaco editor" src="https://img.shields.io/badge/Editor-Monaco-8fc8da?style=for-the-badge&logo=visualstudiocode&logoColor=221d1a&labelColor=b0d9e6">
  <img alt="MIT License" src="https://img.shields.io/badge/License-MIT-b8d08c?style=for-the-badge&labelColor=cde3a6">
</p>

<p align="center">
  <b>NeoIDE</b> is a warm, quiet place to write code.<br>
  It pairs the editor and terminal behind VS Code with a cozy, JetBrains-inspired interface made for Windows 11.
</p>

<br>

<p align="center">
  <img src="docs/screenshots/hero.png" alt="NeoIDE editing a Rust file, with cargo run in the built-in terminal" width="100%">
</p>

## Why NeoIDE

- **Cozy by design.** Soft, rounded islands sit on the Windows 11 Mica material. Warm colours, a gliding caret that softly blinks in the editor *and* the terminal, and nothing shouting for attention.
- **Fully colour coded.** Syntax highlighting uses real TextMate grammars (the same ones VS Code ships, via [Shiki](https://shiki.style)). Keywords, types, functions, parameters, macros and brackets each get their own colour.
- **27 themes, or your own.** Pick a preset, or choose any colour and NeoIDE builds a full dark *or* light theme around it, tuning contrast so text always stays readable.
- **Feels like home on day one.** A short first-run setup walks you through colours, text size and comfort options, live, with the app changing behind it.
- **Small and native.** A Rust backend through Tauri 2: real ConPTY terminals, Git, fast workspace search, and no bundled Chromium.

## Themes

Seventeen dark and ten light presets, from **Hearth** (honey on warm charcoal, the default) to **Espresso**, **Obsidian**, **Midnight**, **Latte**, **Harbor** and more. In the command palette, arrow through *Change color theme…* to preview each one live.

<table>
  <tr>
    <td><img src="docs/screenshots/theme-midnight.png" alt="Midnight theme"><p align="center"><b>Midnight</b>: sky blue on deep navy</p></td>
    <td><img src="docs/screenshots/theme-latte.png" alt="Latte theme"><p align="center"><b>Latte</b>: coffee brown on steamed milk</p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/theme-forest.png" alt="Forest theme"><p align="center"><b>Forest</b>: moss green under pine</p></td>
    <td><img src="docs/screenshots/theme-harbor.png" alt="Harbor theme"><p align="center"><b>Harbor</b>: navy on misty blue</p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/theme-espresso.png" alt="Espresso theme"><p align="center"><b>Espresso</b>: caramel on dark roast</p></td>
    <td><img src="docs/screenshots/theme-plum.png" alt="Plum theme"><p align="center"><b>Plum</b>: lilac on aubergine</p></td>
  </tr>
</table>

### Your colors

Pick any colour (or press *Surprise me*), choose **Dark** or **Light**, and set how much the surfaces take on your colour. NeoIDE generates the whole theme in the OKLCH colour space: window chrome, editor, every syntax role and all 16 terminal colours. If your colour would be hard to read, it is gently lightened or deepened, and NeoIDE tells you so.

<p align="center">
  <img src="docs/screenshots/custom-colors.png" alt="The Your colors builder in Settings, generating a pink dark theme" width="100%">
</p>

## A setup that feels like moving in

The first time you open NeoIDE, a four-step setup shows up over the live app: welcome, pick your colours, get comfortable (text size, ligatures, smooth cursor, minimap, Mica), and a launchpad to open a folder or start a file. Every choice applies instantly behind the card. Run it again any time from *Help: Run first-time setup again*.

<p align="center">
  <img src="docs/screenshots/setup.png" alt="The first-run setup, on the Pick your colors step" width="100%">
</p>

The installer matches: a warm, branded wizard that installs for your account only, so there's no administrator prompt.

## Features

| Area | What you get |
| --- | --- |
| **Editor** | Monaco with syntax highlighting for 100+ languages (TextMate grammars for nearly all of them), IntelliSense for TS/JS/JSON/CSS/SCSS/LESS/HTML, inlay hints, multi-cursor, minimap, sticky scroll, bracket pair colours, folding, format on save |
| **Look and feel** | Mica window, rounded islands, project badge and branch widgets in the title bar, JetBrains-style ☰ menu (or press `Alt`), tool-window buttons, time-of-day greeting |
| **Run** | A Run widget that detects npm/pnpm/yarn/bun scripts, Cargo, Go and Python projects. `Shift+F10` runs, `Ctrl+F2` stops |
| **Tabs** | Preview tabs, unsaved dots, drag to reorder, middle-click to close, close others / to the right / saved |
| **Explorer** | Lazy file tree, keyboard navigation, inline new file/folder and rename, drag to move, delete to the Recycle Bin, Git status colours |
| **Search** | Workspace search and replace that respects `.gitignore`, with match case, whole word and regex |
| **Source control** | Stage, unstage, discard, commit, pull, push, switch or create branches, side-by-side diff against HEAD |
| **Terminal** | Real PTY terminals (PowerShell 7, Windows PowerShell, Command Prompt, Git Bash, WSL), several at once, with a gliding caret |
| **Palette** | `Ctrl+P` go to file (fuzzy), `Ctrl+Shift+P` every command, `Ctrl+G` go to line |
| **Files** | Live reload when files change on disk, auto save, drop files or folders onto the window, open a folder from the command line |

## Install

1. Download the latest installer from **[Releases](../../releases/latest)**:
   - `NeoIDE_x.y.z_x64-setup.exe`: the recommended installer, which installs per user with no admin rights needed
   - `NeoIDE_x.y.z_x64_en-US.msi`: for managed or scripted installs
2. Run it and follow the wizard. NeoIDE opens straight into its first-run setup.

> [!NOTE]
> The installers are not code-signed yet, so Windows SmartScreen may show *"Windows protected your PC"*. Choose **More info → Run anyway**. NeoIDE needs Windows 10 or 11 with WebView2, which ships with Windows 11; the installer fetches it if it's missing.

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Go to file | `Ctrl+P` |
| Show all commands | `Ctrl+Shift+P` |
| Search in files | `Ctrl+Shift+F` |
| Toggle terminal / new terminal | ``Ctrl+` `` / ``Ctrl+Shift+` `` |
| Run / stop project | `Shift+F10` / `Ctrl+F2` |
| Toggle side bar / panel | `Ctrl+B` / `Ctrl+J` |
| Save / save all | `Ctrl+S` / `Ctrl+Alt+S` |
| Open folder | `Ctrl+Alt+O` |
| Close editor | `Ctrl+W` |
| Next / previous editor | `Ctrl+Tab` / `Ctrl+Shift+Tab` |
| Explorer / Source control / Settings | `Ctrl+Shift+E` / `Ctrl+Shift+G` / `Ctrl+,` |
| Editor font size | `Ctrl+=` / `Ctrl+-` / `Ctrl+0` |

*Help → Keyboard shortcuts* lists every shortcut and runs the one you pick.

## Build from source

You'll need Rust (stable, MSVC toolchain), Node.js 18+, and the Visual Studio C++ Build Tools.

```bash
npm install
npm run app       # run in development
npm run bundle    # build the .exe and .msi installers
```

The first build compiles the Rust side and takes a few minutes. Installers are written to `src-tauri/target/release/bundle/`.

Running `npm run dev` and opening it in an ordinary browser loads a mock backend with a sample project and a pretend shell (`src/dev/preview-mock.ts`), which is handy for UI work without the Rust side. It never ships in a build.

<details>
<summary><b>Project layout</b></summary>

```
src-tauri/src/      Rust backend
  fs_ops.rs         files and folders (delete goes to the Recycle Bin)
  search.rs         workspace search and replace
  pty.rs            terminals via ConPTY
  git.rs            git status, staging, commits, branches
  watcher.rs        file system watcher
src-tauri/installer/ installer artwork (NSIS and WiX)
src/                TypeScript frontend
  editor/           Monaco setup, Shiki highlighting, theme generator and presets, editor manager
  parts/            layout, explorer, search, git, panel, run, palette, settings, onboarding
  lib/              DOM helpers, commands and keybindings, overlays, store, icons
  styles/           design tokens and app styles
docs/               README images
```

</details>

## Built with

[Tauri 2](https://tauri.app) · [Monaco Editor](https://github.com/microsoft/monaco-editor) · [Shiki](https://shiki.style) · [xterm.js](https://xtermjs.org) · [portable-pty](https://github.com/wez/wezterm/tree/main/pty) · [Lucide](https://lucide.dev) icons · [JetBrains Mono](https://www.jetbrains.com/lp/mono/)

## License

[MIT](LICENSE)
