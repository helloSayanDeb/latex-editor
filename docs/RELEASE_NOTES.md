Vezquill 2.0.6 upgrades the local workstation with persistent uninstall-safe AI chat history, themed Strict Desktop right-click menus, a unified Global Settings dialog and a suite of LaTeX editor productivity tools.

- **Personal uninstall-safe local AI chat history.** Save Vezquill Assist threads (local and cloud) as JSON inside your OS personal app-data `chat-history` folder (`%LOCALAPPDATA%\Vezquill\chat-history` on Windows, `~/Library/Application Support/Vezquill/chat-history` on macOS, `${XDG_DATA_HOME:-~/.local/share}/Vezquill/chat-history` on Linux), decoupled completely from `source/` and `projects/` so uninstalls, upgrades, repairs, downgrades and paper deletions leave your history intact while scrubbing API keys and secrets. Switch between **Saved** and **Temporary** in the chat header, start `+ New chat`, auto-title/auto-restore threads per paper, and browse, search, filter by provider, pin, inline-rename, copy per message, resume or delete conversations inside the two-pane **AI Chat History** modal next to **Paper review**.
- **Strict Desktop right-click system.** Suppresses Chrome's native context menu globally across local workstation and public website routes under `BackupSession`, rendering themed Vezquill context menus with keyboard navigation (`Shift + F10`), viewport clamping and clipboard fallback guidance across seven configurable zones (**Documents & Folders**, **Code Editor** with LaTeX quick-wrap, **Open File Tabs**, **PDF Preview**, **File Tree**, **AI Assist Chat**, and **Text Inputs**).
- **Unified Global Settings modal.** Consolidates Dashboard and Editor settings into one tabbed dialog (**TeX Engines & Appearance**, **AI Assistant & History** via in-modal **"Go to AI Settings"**, **Editor & Productivity**, **Right-Click Controls**, and **Backups & Storage**) with real-time preference synchronization across open controls.
- **Editor QoL productivity suite.** Adds **Auto / On-demand / Off** controls for **Live Inline KaTeX Math Preview**, **Multi-File Editor Tabs** above CodeMirror, **Spreadsheet / CSV / HTML Table Paste** to LaTeX `tabular` / `booktabs`, **Zen writing mode** (`Alt + Shift + Z`) with optional per-paper `wordGoal` progress in the status bar, **Floating Quick-AI Selection Pill**, one-click **"Fix with Assist"** on compile errors, and **Outline** & **AI Chats** tabs inside **Workspace Navigator** (`Ctrl/Cmd + Shift + P` or `Ctrl + K`).
- **Update check & CLI polish.** Supports Dashboard **Install latest fix** detection for same-version bugfix commits on `main` alongside published release builds, and brings full Windows ConPTY Unicode `@clack/prompts` rendering, single hero banners and calm initial TeX checks across installer scripts.

## Download Vezquill 2.0.6

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.6/Vezquill-2.0.6-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.6/Vezquill-2.0.6-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.6/Vezquill-2.0.6-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup needs internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later and npm.

Choose **Install and run**, then select a TeX distribution or continue in editing-only mode. From your Desktop or Start Menu shortcut, Vezquill starts a hidden background server, opens `http://127.0.0.1:2303/`, and closes the launcher console automatically; use **Stop server** in the dashboard or **Tools** menu anytime, or let it auto-close 25 minutes after the last tab closes.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.6/SHA256SUMS.txt) · [Installation guide](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.6/README.md#install-vezquill)

## Upgrading from 2.0.5

Save open papers in every tab. In a managed installation, choose **Check for updates** on the local dashboard, then **Update now**, **Install published build**, or **Install latest fix**. Vezquill applies the update and restarts automatically; saved papers, personal `chat-history`, settings and installed compilers stay in place. You can also extract the platform archive and run **Vezquill Setup.cmd** (or `bash ./setup.sh`) to update or repair your standard installation cleanly while reusing Node and TeX runtimes.

## Verification

All **40 of 40** QA groups (`qa-check.cjs --browser`, covering 26 unit/API/TypeScript/ESLint checks and 14 Playwright Chromium browser suites), `next build`, `npm ci --dry-run --omit=dev`, PowerShell (`6/6`) and Bash (`4/4`) syntax checks, and 10 standalone live/runtime checks (`workspace-live-tests.cjs`, `privacy-regressions.cjs --live`, `workflow-regressions.cjs`, `format-regressions.cjs --live`, `pdf-chat-regressions.cjs --live`, `package-browser-tests.cjs`, `landing-demo-browser-tests.cjs`, `landing-privacy-tests.cjs`, `windows-runtime-regression.cjs`, and `smoke-test.js` 5/5) passed on Windows x64 across pdfLaTeX, XeLaTeX and LuaLaTeX (MiKTeX). Native macOS and Linux runtime installations were not executed.

[QA report](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.6/docs/QA_REPORT.md) · [Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.5...v2.0.6)
