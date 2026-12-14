Vezquill 2.0.5 makes it easier to move between a paper and the library, check local storage and read release notes without leaving the workspace.

- **Documents and Finder-style folders.** The dashboard shows four recent papers. Open **Browse all documents** for list and grid views with folder items alongside papers, nested subfolders, folder colors, drag-and-drop and multi-select. Right-click or use the three-dot menu on any folder in the sidebar or Documents view to open, create a subfolder, rename, recolor, move or delete it.
- **Paper and folder recovery.** Rename papers or folders, create numbered copies, or move selections and non-empty folders to the recycle bin (while keeping the protected default workspace active). Restoring a paper or folder brings the hierarchy and snapshots back intact; **Empty recycle bin** and permanent delete remove selected items after confirmation.
- **Vezquill Assist streaming and timeout.** Responses stream live for LM Studio, Ollama, OpenAI and Gemini with elapsed timing, collapsible reasoning progress, **Stop** (cancelling server generation), **Retry**, and a configurable request timeout defaulting to 10 minutes (shared with **Paper Review**).
- **Updater restart, ZIP toolchain & background launcher.** Dashboard updates detect both newer versions and refreshed builds of the same version, then automatically apply and restart the local server. Extracted platform ZIPs default to `%LOCALAPPDATA%\Vezquill\source` (Windows) with portable mode optional, reuse existing Node and Vezquill TeX runtimes across updates/downgrades, and let setup safely detect and remove orphaned toolchains. Desktop shortcuts launch Vezquill silently in the background (`Vezquill.lnk --run`), open your browser and auto-close the console window, monitor open tabs via heartbeat (auto-stopping after 25 minutes idle with zero open tabs/active jobs and OS-sleep protection), and provide one-click **Stop server** controls in the dashboard and editor **Tools** menu.
- **Clack CLI & safe settings uninstall.** Bootstrap, Node setup, installation, repair and uninstall share a cohesive warm-amber terminal UI powered by `@clack/prompts` once dependencies are installed. Uninstalling now inspects `vezquill-settings.json` upfront before removing any compiler or build files and lets you keep modified settings, restore/remove them, or cancel cleanly without leaving partial state.
- **Editor.** LaTeX commands, the quill and the dashboard illustration follow the selected accent. The active tab uses text emphasis. The command palette remains available from the top bar and Ctrl/Cmd + Shift + P. Find & Replace inputs include single-click clear (`×`) buttons when non-empty while preserving match count clearance and input focus.
- **Return to your library.** Select the Vezquill logo to save pending edits and open the dashboard in the same tab. If saving fails, the editor stays open.
- **Workspace controls.** Dropdowns support keyboard navigation and show which option is selected. The dashboard remembers your accent, and project filters have a clear action.
- **Diagnostics.** See compiler detection, workspace size and free disk space at a glance. A JSON export is available for technical support.
- **Release notes.** Read headings, lists, links and download tables directly in the dashboard.
- **Layout and accessibility.** Backup controls, paper actions and journal presets have more consistent spacing, and Paper Review and Persistent Notes inputs/textareas stay bounded without horizontal overflow across desktop and narrow viewports. Escape closes the template dialogs, and the PDF layout switch fits narrow screens.
- **Package recovery progress.** Missing-package lookup, catalog refresh and installation display a progress card with an orbital status indicator, live elapsed timer, phased steps and reduced-motion accessibility.

## Download Vezquill 2.0.5

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.5/Vezquill-2.0.5-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.5/Vezquill-2.0.5-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.5/Vezquill-2.0.5-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup needs internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later and npm.

Choose **Install and run**, then select a TeX distribution or continue in editing-only mode. From your Desktop or Start Menu shortcut, Vezquill starts a hidden background server, opens `http://127.0.0.1:2303/`, and closes the launcher console automatically; use **Stop server** in the dashboard or **Tools** menu anytime, or let it auto-close 25 minutes after the last tab closes.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.5/SHA256SUMS.txt) · [Installation guide](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.5/README.md#install-vezquill)

## Upgrading from 2.0.4

**Already using 2.0.5?** Dashboard **Check for updates** compares both version numbers and the published release build digest. Select **Install published build** when a refreshed 2.0.5 build is available — Vezquill downloads, rebuilds and automatically restarts the local server. You can also extract the platform archive and run **Vezquill Setup.cmd** (or `bash ./setup.sh`) to update or repair your standard installation while reusing Node and TeX runtimes, or choose **Reinstall latest** to track `main`.

Save open papers in every tab. In a managed installation, choose **Check for updates** on the local dashboard, then **Update now** or **Install published build**. Vezquill applies the update and restarts automatically; papers, settings and installed compilers stay in place.

## Verification

All 34 core/browser QA groups (`qa-check.cjs --browser`), `tsc --noEmit`, `eslint`, `next build`, `package-browser-tests.cjs`, `landing-demo-browser-tests.cjs`, `landing-privacy-tests.cjs`, `windows-runtime-regression.cjs`, `smoke-test.js`, `workspace-live-tests.cjs`, `privacy-regressions.cjs --live`, `workflow-regressions.cjs`, `format-regressions.cjs --live`, `pdf-chat-regressions.cjs --live`, `engine-identity-audit.cjs` and `edge-case-audit.cjs` (5/5) passed on Windows x64 across pdfLaTeX, XeLaTeX and LuaLaTeX (MiKTeX). `feature-audit.cjs` passed 18/25 on minimal MiKTeX (7 failures require optional CTAN packages: `biblatex.sty`, `kvsetkeys.sty`, `siunitx.sty`, `amsthm.sty`, `exam.cls`, `geometry.sty`, `beamer.cls`). Native macOS and Linux installs were not tested.

[QA report](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.5/docs/QA_REPORT.md) · [Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.4...v2.0.5)
