Vezquill 2.0.7 upgrades Vezquill Assist web research setup, refines the Desktop Finder and Workspace layout/split workflows, separates TeX engine diagnostics into its own modal, replaces all remaining native browser prompts, and adds a 90-second self-update refresh countdown guard.

- **Assist Web research & interactive Crawl4AI setup.** Supports optional web research for both local models (via Vezquill's private loopback bridge on `127.0.0.1:8769` or the official Crawl4AI REST container `/health` + `/md` on `127.0.0.1:11235`) and cloud providers, with hardened assistant prompts preventing disclosure of internal implementation architecture or credentials. Upgrades **Crawl4AI Setup Guide** with OS auto-detection and live graphical setup for AppData-isolated Python/`uv`/Chromium or Docker Desktop (with WSL2 checks and reboot recovery), disables bridge token generation until Crawl4AI is configured, and adds show/hide eye and copy controls for the crawler token in both **Assistant settings** and **Global Settings**.
- **Fixed-width Assist drawer & header stability.** Locks docked **Vezquill Assist** to a fixed 25% workbench width (`320–460px`, removing the Assist resize handle so users only adjust Code vs PDF) so `Close Drawer` never clips, removes the duplicate `More >` settings trigger above the composer, and moves the interactive **Saved** / **Temporary** / **History off** status pill cleanly into that composer slot so toggling chat history never shifts the header.
- **Workspace split rules & custom dialogs.** Guarantees 100% single-pane width (**Editor only** / **PDF only**) and default 50/50 Code/PDF split whether Assist is open or closed, persisting custom Code/PDF divider ratios per active server run (`X-Vezquill-Run` / `/api/system` `runId`) across page reloads and resetting back to 50/50 on every fresh server restart. Replaces the remaining browser `window.prompt` dialogs with a custom **PDF Zoom %** popover (custom `20–300%` integer input + `50%`–`200%` presets) and a themed **Rename both environment tags** `AppDialog`.
- **Desktop Finder Documents, FolderColorPicker & Dashboard controls.** Defaults **Documents** to **List** view cleanly, aligns **Move to** horizontally inline with **Choose folder**, replaces the legacy **Folders on top** checkbox with a rounded toggle button, updates **FolderColorPicker** to keep a square rounded outer trigger and full circular color swatch alongside **HEX / RGB / HSL** format tabs, gives Dashboard **Check engines** its own dedicated **TeX Engine Check** modal separate from full 5-tab **Vezquill Settings**, ensures clean spacing beneath the background self-update progress card, and locks self-update **Refresh now** for the first 90 seconds (`Refresh in m:ss`) while automatic background reconnect probes reload immediately on completion.

## Download Vezquill 2.0.7

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.7/Vezquill-2.0.7-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.7/Vezquill-2.0.7-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.7/Vezquill-2.0.7-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup needs internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later and npm.

Choose **Install and run**, then select a TeX distribution or continue in editing-only mode. From your Desktop or Start Menu shortcut, Vezquill starts a hidden background server, opens `http://127.0.0.1:2303/`, and closes the launcher console automatically; use **Stop server** anytime or let it auto-close 25 minutes after the last tab closes.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.7/SHA256SUMS.txt) · [Installation guide](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.7/README.md#install-vezquill)

## Upgrading from 2.0.6

Save open papers in every tab. In a managed installation, choose **Check for updates** on the local dashboard, then **Update now**, **Install published build**, or **Install latest fix**. Vezquill applies the update and restarts automatically; saved papers, personal `chat-history`, settings and installed compilers stay in place. You can also extract the platform archive and run **Vezquill Setup.cmd** (or `bash ./setup.sh`) to update or repair your standard installation cleanly while reusing Node and TeX runtimes.

## Verification

All **40 of 40** QA groups (`qa-check.cjs --browser`, covering 26 regression/API/TypeScript/ESLint checks — including Crawl4AI `/md` & `/api/crawl4ai` checks in `review-regressions.cjs` and `'crawl4ai'` ownership checks in `installer-regressions.cjs` — and 14 Playwright Chromium suites), `tsc --noEmit`, `eslint . --max-warnings=0` (`0` errors, `0` warnings), `next build` (`24/24` generated pages), `npm ci --dry-run --omit=dev`, custom PDF zoom popover Playwright check, and standalone live/runtime checks (`workspace-live-tests.cjs`, `privacy-regressions.cjs --live`, `workflow-regressions.cjs`, `format-regressions.cjs --live`, `edge-case-audit.cjs`, `engine-identity-audit.cjs`, `package-browser-tests.cjs`, `landing-demo-browser-tests.cjs`, `landing-privacy-tests.cjs`, and `windows-runtime-regression.cjs`) passed on Windows x64 (`pdfLaTeX`, `XeLaTeX`, `LuaLaTeX` via MiKTeX). Native macOS and Linux runtime installations were not executed.

[QA report](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.7/docs/QA_REPORT.md) · [Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.6...v2.0.7)
