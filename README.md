<div align="center">

  <img src="public/favicon.svg" width="72" height="72" alt="Vezquill logo" />

  <h1>Vezquill</h1>

  <p><strong>A space for better papers.</strong><br />Write locally. Typeset beautifully. Keep your work yours.</p>

<p>
<a href="https://github.com/helloSayanDeb/latex-editor/releases/tag/v2.0.8"><img alt="Release 2.0.8" src="https://img.shields.io/badge/release-v2.0.8-ecbd83" /></a>
<a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-68aa87" /></a>
<img alt="Local web app" src="https://img.shields.io/badge/local%20web%20app-Windows%20%7C%20macOS%20%7C%20Linux-343e48" />
</p>

  <p><a href="#install-vezquill"><strong>Install Vezquill</strong></a> · <a href="#developer-setup">Developer setup</a> · <a href="#vezquill-assist">Vezquill Assist</a> · <a href="#architecture-and-privacy">Privacy</a> · <a href="docs/FEATURE_AUDIT.md">Workspace guide</a></p>

</div>

Vezquill is a local LaTeX editor that runs in your browser. Write in CodeMirror, compile with your own TeX distribution and see the PDF beside the source. Papers stay in ordinary files that work with Git.

**[Try the browser demo](https://vezquill.vercel.app/)** · [Release notes](docs/RELEASE_NOTES.md) · [Verification report](docs/QA_REPORT.md)

## Install Vezquill

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.8/Vezquill-2.0.8-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.8/Vezquill-2.0.8-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.8/Vezquill-2.0.8-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup needs internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later and npm.

Choose **Install and run**, then select a TeX distribution or continue in editing-only mode. From your Desktop or Start Menu shortcut, Vezquill starts a hidden background server, opens `http://127.0.0.1:2303/`, and closes the launcher console automatically; use **Stop server** anytime or let it auto-close 25 minutes after the last tab closes.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.8/SHA256SUMS.txt) · [Upgrading from 2.0.7](docs/RELEASE_NOTES.md#upgrading-from-207)

## What's new in 2.0.8

- **Comprehensive security hardening (`SEC-01` – `SEC-32`).** Pins `/usr/bin/sudo --` and explicit system binaries across setup, bootstrap, updater, and uninstaller flows; inspects release and bootstrap archives before extraction with Zip Slip, symlink, SHA-256 asset-digest, and TeX Live SHA-512 verification; fail-closes `/api/system` and `/api/crawl4ai` mutation boundaries; centralizes allowlisted `sanitizedChildEnv()` so session/run tokens never reach external subprocesses; prevents OpenAI base-URL SSRF, Crawl4AI CLI token exposure, floating Docker image tags, local bare-repo Git remotes, flag injection, and ReDoS; enforces per-request CSP nonces (`'strict-dynamic'`) with dynamic App Router rendering; and removes the legacy `v2` static-salt PBKDF2 fallback.
- **100% clean Vezquill rebranding.** Deletes `scripts/brand-path.cjs` and removes every remaining legacy branding reference and fallback across scripts, bootstrappers, `.gitignore`, CI workflows, preferences, and stores.

## Highlights carried from 2.0.7

- **Assist Web research & graphical Crawl4AI setup.** Hardens system prompts against internal architecture or credential disclosure and adds opt-in web research for local and cloud models using either Vezquill's private loopback bridge (`127.0.0.1:8769`) or the official Crawl4AI REST container (`/health` + `/md` on `127.0.0.1:11235`). Includes an OS-aware **Crawl4AI Setup Guide** with graphical live setup (isolated AppData `uv` + Python 3.12 + `crawl4ai` + Chromium, or Docker Desktop with WSL2 readiness checks and reboot recovery), plus readiness-gated crawler token generation with show/hide and copy buttons.
- **Assist layout, status pill & prompt decluttering.** Locks docked Vezquill Assist to a compact fixed width (`20.5%`, clamped `320–360px` — `350px` at 1707px) so `Close Drawer` never clips and Code/PDF retain maximum breathing room, removes the redundant composer settings button, and moves the **Saved** / **Temporary** / **History off** status pill into the bottom mode bar so toggling chat history never shifts the header.
- **Workspace split & custom UI dialogs.** Guarantees 100% single-pane width (`Editor only` / `PDF only`) and 50/50 Code/PDF split with Assist open or closed, persisting custom Code/PDF proportions per active server run while resetting back to 50/50 on every fresh server restart. Replaces the remaining browser `window.prompt` dialogs with a custom PDF Zoom `%` popover (arbitrary `20–300%` + quick presets) and a themed environment-rename `AppDialog`.
- **Finder Documents, FolderColorPicker & Dashboard polish.** Defaults Documents to **List** view, keeps `"Move to"` aligned inline with the folder picker, replaces the legacy `"Folders on top"` checkbox with a rounded toggle button, updates **FolderColorPicker** with a crisp rounded-square/full-circle swatch and **HEX / RGB / HSL** tabs, separates Dashboard **Check engines** into a dedicated **TeX Engine Check** modal, and guards self-update **Refresh now** with a 90-second rebuild countdown alongside live progress telemetry.

## Highlights carried from 2.0.6

- **Personal uninstall-safe local AI chat history.** Save local and cloud Vezquill Assist threads as JSON inside your OS personal data folder (`%LOCALAPPDATA%\Vezquill\chat-history`, `~/Library/Application Support/Vezquill/chat-history`, or `${XDG_DATA_HOME:-~/.local/share}/Vezquill/chat-history`), decoupled from `source/` and `projects/` (with automatic one-time migration from legacy `source/chat-history`) so uninstalls, upgrades, repairs, and paper deletions keep your history intact while scrubbing API keys and secrets. Switch between **Saved** and **Temporary** in chat, start `+ New chat`, auto-restore active paper threads, and browse past sessions (**This paper** / **All papers**, search, provider filter, pin, inline rename, per-message copy, **Resume in chat**, and confirmed delete) in the two-pane **AI Chat History** modal next to **Paper review**.
- **Desktop Finder Documents experience & custom color picker.** Replaces card checkboxes with desktop file-manager selection (single-click select, Ctrl/Cmd-click toggle, Shift-click range, double-click/Enter open, F2 rename, Delete/Backspace recycle, Ctrl/Cmd+A select all, blank-canvas right-click menu), adds **List**, **Small grid**, **Medium grid**, and **Large grid** views alongside **Name**, **Kind**, **Files**, **Size**, **Created**, and **Modified** sorting with **Folders on top**, and renders a custom rounded **FolderColorPicker** popover with preset swatches and hex input across Documents modals.
- **Assist Web research, interactive Crawl4AI installer & prompt hardening.** Hardens the system prompt and AI routes against internal architecture, prompt, or credential leakage. Declutters the Vezquill Assist header into a clean single row (`+ New chat`, **Assistant menu** with **Save this chat**, **Chat history**, **Paper review**, **Assistant settings**, and **Close Drawer**). Supports both Vezquill's private loopback bridge (`127.0.0.1:8769`) and the official Crawl4AI REST container (`/health` + `/md` on `127.0.0.1:11235`), adding one-click token generation and an OS-aware **Crawl4AI Setup Guide** with graphical multi-stage SSE setup for isolated AppData `uv`+Python+`crawl4ai` or Docker Desktop (with WSL2 checks and reboot-resume dialogs).
- **Strict Desktop right-click context menus.** Suppresses Chrome's native context menu globally across local workstation and public website routes, rendering themed Vezquill menus with keyboard navigation (`Shift + F10`) and viewport clamping across seven configurable zones (**Documents & Folders**, **Code Editor** with LaTeX quick-wrap, **Open File Tabs**, **PDF Preview**, **File Tree**, **AI Assist Chat**, and **Text Inputs**).
- **Custom dialogs, backdrop guards & UI consistency.** Replaces browser confirm popups with styled `AppDialog` confirmations, enforces safe backdrop outside-click closing (including unsaved-change Save/Discard/Keep guards on dirty modals and busy-install protection), styles the Zen **Exit focus** button, aligns header/history icons, binds checkboxes globally to `var(--accent)`, swaps OS number spinners for themed `NumberStepper` controls, and renders custom hover tooltips via `TooltipProvider`.
- **Unified Global Settings modal.** Consolidates Dashboard and Editor settings into one tabbed dialog (**TeX Engines & Appearance**, **AI Assistant & History** via **"Go to AI Settings"**, **Editor & Productivity**, **Right-Click Controls**, and **Backups & Storage**) with live custom-event preference syncing across tabs and panes.
- **Editor QoL productivity suite.** Adds explicit **Auto**, **On-demand**, and **Off** controls for **Live Inline KaTeX Math Preview**, **Multi-File Editor Tabs** above CodeMirror, **Spreadsheet / CSV / HTML Table Paste** to LaTeX `tabular` / `booktabs`, **Zen writing mode** (`Alt + Shift + Z`) with optional per-paper `wordGoal` tracking in the status bar, **Floating Quick-AI Selection Pill**, one-click **"Fix with Assist"** on compile errors, and **Outline** & **AI Chats** tabs in **Workspace Navigator** (`Ctrl/Cmd + Shift + P` or `Ctrl + K`).
- **Upgrades from 2.0.5.** Includes Dashboard **Install latest fix** detection for same-version bugfix commits pushed to `main` alongside refreshed release builds and a modernized Unicode `@clack/prompts` Windows/Unix CLI flow.

## Setup guide

### Windows

1. Extract the Windows ZIP using **Extract All**.
2. Double-click **Vezquill Setup.cmd**.
3. Choose whether to install into or update the standard Vezquill location (`%LOCALAPPDATA%\Vezquill\source`, preserving papers, settings and compilers while reusing verified Node and TeX runtimes), run portably in the extracted folder, or manage/uninstall existing installations and orphaned toolchains.
4. Choose the TeX option that suits your work and select a default engine after the check completes. Vezquill opens at `http://127.0.0.1:2303/`.

On first launch choose **Install** or **Install and run**. After installation, open **Vezquill** from Start or the desktop to launch the editor directly. Open **Vezquill Setup.cmd** to run, reinstall or uninstall it. To pin Vezquill to the Windows taskbar, right-click its Start entry and select **Pin to taskbar**.

On Windows x64, choose **MiKTeX** for private pdfLaTeX, XeLaTeX and LuaLaTeX with package lookup in the editor. Setup verifies the package archives, excludes TeXworks, and checks all three engines by compiling a document. The smaller Windows MiKTeX base uses 155 archives. TinyTeX starts with TinyTeX-0 and adds the essentials for all three engines. Select **TeX Live** and choose **Minimal** for three engines, SyncTeX and on-demand packages, or **Full** for a larger offline collection (roughly 5 to 7 GB to download). Both use a private portable installation. You can also reuse an existing distribution.

### macOS

1. Double-click the macOS archive to extract it.
2. Open Terminal in the extracted folder and run `bash ./setup.sh`. This source installation uses Terminal and works without an executable bit on the script.
3. Follow the setup steps, then choose your default engine. Choose **TinyTeX** if you want Vezquill to install LaTeX packages from the editor. BasicTeX and MacTeX can require administrator approval in TeX Live Utility.

If package lookup says `tlmgr itself needs to be updated`, update TeX Live Manager for your installed release in TeX Live Utility, then search again. For a writable installation, `tlmgr update --self` updates the manager. If the repository targets a different TeX Live year, upgrade the distribution or select a repository for your installed year.

### Linux

1. Install [Node.js](https://nodejs.org/) with npm. Node.js 24 LTS is recommended. Check with `node --version` and `npm --version`.
2. Extract the Linux archive, open Terminal in the extracted folder and run `bash ./setup.sh`.
3. Use an existing TeX distribution, choose TinyTeX, or continue in editing-only mode.

### One-line Windows install

Paste this command into PowerShell. It starts a fresh installer process with a temporary execution policy. If a school or work policy blocks setup, ask your device administrator.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/helloSayanDeb/latex-editor/main/bootstrap.ps1 | iex"
```

It downloads Vezquill, opens the guided setup, checks that it can create a PDF, and opens your browser when it is ready. Keep the setup window open while using Vezquill; closing it stops the local app.

Rerun the same command to resume a recognized existing installation after a failure. Stop a running Vezquill server before rerunning setup. If Windows reports that your organization requires signed scripts, ask the device administrator about running the launcher.

### Updating a managed installation

**Already using 2.0.6 or 2.0.7?** Dashboard **Check for updates** compares version numbers, published release digests, and bugfix commits pushed to `main`. When a newer release, refreshed build, or same-version fix update is available, save work in every tab and select **Update now**, **Install published build**, or **Install latest fix** — Vezquill rebuilds, swaps in the updated build and automatically restarts the local workstation. You can also run setup with an extracted release ZIP to update or downgrade cleanly while reusing existing Node and TeX runtimes, or choose **Reinstall latest** to rebuild from `main`.

On the dashboard, choose **Check for updates** while online. **Repair installation** rebuilds the installed version without needing a new archive.

Save your work and stop the local server. Open setup and choose **Reinstall latest**. On older installations, rerun the website installation command once and answer **Y** when asked to download the latest Vezquill. Answer **N** to open the old setup menu instead.

Setup downloads a specific commit from `main` and builds it in a temporary folder. Allow space for a second build. After the update finishes, launch Vezquill again. Your papers, chat history, settings and installed TeX tools stay in place. A failed download or build leaves the previous app available. If setup reports an edited source file, back up your edits before restoring the original file.

The website command and 2.0.7 platform bundles support updates. Extract the full bundle, including hidden files. **Reinstall latest** follows `main`, which can contain changes newer than the latest release. Git checkouts and GitHub's automatic source archives are unmanaged. Update those files separately before rebuilding.

### Choosing a TeX engine

The installer checks pdfLaTeX, XeLaTeX and LuaLaTeX. If your computer needs one, choose a TeX distribution from the menu. For most papers, **pdfLaTeX** is a good first choice. Choose **XeLaTeX** for system fonts or multilingual documents, and **LuaLaTeX** for documents made for LuaLaTeX. You can change this later in **Tools → Vezquill setup & engine checks**.

If a document needs an additional LaTeX package, Vezquill explains what is missing and asks before it installs anything.

At localhost, the dashboard shows recent papers, project creation, editor access and compiler settings. If a retry reveals another missing package, you can review and approve the next group.

### Storage and privacy

Open **Storage and privacy** on the dashboard to check Windows BitLocker protection for the project drive. **Unknown** means Windows could not confirm the status. Vezquill never changes drive settings.

Papers, snapshots and reviews are ordinary files for compatibility with TeX and Git. Drive encryption protects data when the volume is locked. Vezquill does not provide end-to-end encryption. The browser connects to the local server over loopback HTTP. Browser preferences and optional password-encrypted AI keys are separate from the installation folder and may remain after uninstall.

### Remove Vezquill

On Windows, save your work in all tabs and expand **Uninstall Vezquill** on the dashboard. Choose **Open Windows uninstaller** and confirm that you want to stop the server. Review the removal list in the Vezquill terminal and confirm there. You can also copy the PowerShell command and run it after stopping the server.

Stop Vezquill and open a terminal in its source folder. In Windows PowerShell run `& ".\Vezquill Setup.cmd" --uninstall`. On macOS/Linux run `bash ./setup.sh --uninstall`.

For a default bootstrap installation, you can also open the uninstall menu from any folder with the corresponding online command.

**Windows PowerShell**

```powershell
& ([scriptblock]::Create((Invoke-RestMethod 'https://raw.githubusercontent.com/helloSayanDeb/latex-editor/main/bootstrap.ps1'))) -Uninstall
```

**macOS Terminal**

```sh
curl -fsSL https://raw.githubusercontent.com/helloSayanDeb/latex-editor/main/bootstrap.sh | bash -s -- --uninstall
```

Choose **Uninstall** to preview the recorded tools, build files, shortcuts and saved-paper location. On Windows, any detected shared programs appear separately. Press Enter to keep those programs, or select the numbers of the ones you want removed. Confirm the preview once with **Y**, or choose **A** for individual cleanup options. Cleanup restores settings and build files that existed before setup.

On Windows, cleanup removes the private MiKTeX installation directly. Older installations recorded through winget open the MiKTeX vendor uninstaller. For BasicTeX and MacTeX, cleanup may request administrator approval and reports shared resources that still require attention.

For a bootstrap download, cleanup verifies the source manifest before removing downloaded source files. A development checkout stays in place. Papers, snapshots and reviews have a separate deletion option with their own confirmation.

<details>
<summary>Advanced setup details</summary>

Vezquill can reuse an existing TeX installation. Windows setup offers TinyTeX, MiKTeX and TeX Live. macOS setup offers TinyTeX, BasicTeX and MacTeX.

To use MiKTeX on a Mac, finish the per-user setup in MiKTeX Console, then run Vezquill’s engine check. Vezquill checks `~/bin` for MiKTeX. If you installed it elsewhere, choose **Use an existing compiler directory** and enter its absolute bin path. Homebrew’s MiKTeX Console package uses Rosetta 2 on Apple Silicon. Vezquill preserves externally installed MiKTeX during uninstall. [MiKTeX macOS setup](https://miktex.org/howto/install-miktex-mac) · [Homebrew package requirements](https://formulae.brew.sh/cask/miktex-console)

</details>

## Using the workspace

### Organize and recover projects

Choose **Browse all documents** on the dashboard. Vezquill uses a desktop Finder-style workflow: click a paper or folder once to select, Ctrl/⌘-click to multi-select, Shift-click for ranges, double-click or press Enter to open, press F2 to rename, press Ctrl/⌘+A to select all, or right-click empty canvas space or any item for actions. Switch between **List**, **Small grid**, **Medium grid**, and **Large grid** views (persisted in your browser).

- **Organize.** Create root folders or subfolders from the sidebar or any folder's right-click / three-dot menu. Folder cards and rows appear directly inside the Documents list and grid alongside papers. Move papers or folders by drag-and-drop, multi-select **Move to**, or the folder action menu, and customize folder colors using the rounded **Folder color picker** popover. Folders are library labels and keep the source paths stable for Git and TeX.
- **Find & sort.** Search by title or tag, sort by **Modified**, **Created**, **Name**, **Kind**, **Files**, or **Size** (ascending or descending, with clickable list headers), and toggle **Folders on top**. Use the arrow keys to move selection, Enter to open and F2 to rename a selected paper or folder.
- **Duplicate.** Each copy starts with its own history. Repeating the action produces names such as *Thesis (copy)* and *Thesis (copy 2)*.
- **Recover.** Deleting a folder moves the folder and its papers (moving the protected default workspace up safely instead of recycling it) to the **Recycle bin**. Restoring a folder restores the folder metadata, color, subfolders and papers intact; **Empty recycle bin** and permanent delete remove recycled papers and folders after confirmation.

**Download ZIP** exports the saved source, bibliography, styles and figures. **Scheduled ZIP backups** writes one ZIP per saved paper, including archived papers, to a folder you choose in a compatible desktop browser. Keep this tab running. The schedule continues when navigating into the editor and ends on reload or close. The browser can delay timers while suspended. Source ZIPs exclude reviews, snapshots and deleted projects. Choose a separate backup drive and check available space.

### Academic writing

Open **Tools → Paper tools** or **Check paper** on the dashboard. Health flags duplicate keys, repeated DOIs, missing references and possibly unused entries. Run submission preflight for missing assets, packages and journal requirements. Overleaf ZIP import lists skipped files and lets you confirm the main source and compiler.

**Citations** searches local records and inserts citation commands. Paste BibTeX offline or explicitly send a DOI to [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) and review the generated entry before saving. **Words** estimates counts by heading within each file. **Glossary** suggests repeated terms and acronym definitions. **Snippets** saves plain text and single-file project templates in this browser. Use ZIP import for multi-file templates.

### PDF preview and navigation

- Use **Fit to Width**, **Fit to Page** or click the zoom percentage to enter a value from 20 to 300. **Highlight PDF changes** compares previously rendered page regions at the same scale. It uses a bounded in-memory sample and may miss small changes.
- Select a source line and run **Show source line in PDF** from the command palette. Ctrl/Cmd-click the PDF to return to the source. Recompile if another tab has replaced the navigation map.
- For a project with direct `\include{chapter}` entries, open a chapter and run **Quick preview of active included chapter**. This uses a temporary `\includeonly` directive without editing your files. Run a full build before export to resolve references and include all chapters.
- **Cancel compilation** keeps the previous preview. Builds have time and pass limits.

### Missing package recovery

When a main preamble declares several packages, Vezquill checks up to eight literal style names locally before compiling. A project-provided style is skipped. **Compile without installing** bypasses the preliminary check for conditional dependencies. TeX still reports missing files discovered during compilation. Repeated missing files pause the retry sequence.

On the local dashboard, expand **Backups and packages** to check style names or filenames against the selected engine, or to require a click before editor catalog searches. Approve downloads separately. MiKTeX catalog sizes exclude dependencies and may differ from network traffic.

**Storage and privacy** controls cleanup of recorded PDF and SyncTeX caches on dashboard visits. Clearing these requires recompilation for navigation. Source files and project snapshots are retained. The editor warns about saves in another tab and checks disk revisions before writing.

See the [compiler guide](docs/COMPILER_FOUNDATION_PLAN.md) for package catalogs, custom style files and installation permissions.

### Try LaTeX in the browser

The public website makes no background checks for local services. On desktop, choose **Open workspace** and then **Open local workspace** to visit `http://localhost:2303/` after starting Vezquill. On mobile, choose **Try live demo**.

On the public website, scroll to **The workspace → Write**. Edit the sample article, try a matrix, or press **Compile** (Ctrl/⌘ + Enter). The preview rebuilds after you pause typing. **Download PDF** saves the last successful build. **Build** displays compiler errors and warnings for the same draft. **Refine** offers rule-based wording suggestions for plain text. Accepting a change recompiles the document. Drag the divider to resize the panes, zoom or fit the PDF, and double-click a page for fullscreen.

The demo runs in your browser and keeps edits in the current tab only. It supports a single small article with basic LaTeX and `amsmath`, up to 12,000 source characters and five pages. For missing packages or custom files, save `main.tex` from the prompt and choose **Install Vezquill**. Closing or refreshing the page discards the draft.

### Project builds and selective history

Open **Project & build settings** beside Compile (also in Tools) to rename your project, choose its main document, select Standard / Quick preview / Final document, or enable auto-compile. Auto-compile is off by default; when enabled it waits 1.2 seconds after edits and pauses during setup, pending AI proposals, history review and Git operations. Quick preview skips bibliography and can leave unresolved references; Final runs bounded extra passes. Recipes never run custom shell commands.

Open **Version history → Compare** to inspect a snapshot against current files. Restore one changed region or select whole files, including binary assets. Each restore first saves a safety snapshot. Other current edits remain intact. Large differences may appear as one grouped change; the preview limit does not truncate restored content. Find/Replace now marks every nonempty match and highlights the active one.

## Vezquill Assist

Supports Google Gemini, OpenAI, LM Studio and Ollama. Configure the provider and request timeout in assistant settings (defaults to 10 minutes / 600 seconds with presets from 2 minutes to 20 minutes, custom 30–3600 seconds, or **No limit**; shared with **Paper Review**). Replies stream live with an elapsed timer, stage indicator, collapsible reasoning/thinking trace, **Stop** (aborting active server generation) and **Retry** on error or interruption.

- **LM Studio:** start its local server, load a chat model, then choose the detected model. Default endpoint: `http://localhost:1234/v1`.
- **Ollama:** run the local server with an available chat model, then choose it from the detected list. Default endpoint: `http://localhost:11434`.
- **Gemini/OpenAI:** supply your API key and model. Keys remain in the tab unless encrypted with your optional master password. Local providers need no API key or master password.

**Ask + No source is the default.** Expand the compact Sharing row to choose Selection or Active document and preview the source before sending. Other project files are never automatically attached. **Web research** in the Assist composer defaults to **OFF** and can be toggled on per session to use native search grounding (Gemini / OpenAI) or your loopback Crawl4AI bridge (`/search`, up to 20 public HTTPS URLs) for LM Studio / Ollama, with an interactive **Crawl4AI setup guide** in Global Settings. Include recent chat can be switched off; prior replies may contain source you previously shared. Saved Assist chats persist locally as JSON inside your personal OS app-data `chat-history` folder (`%LOCALAPPDATA%\Vezquill\chat-history` on Windows, resolved independently of `source/` with automatic migration from legacy folders and secret scrubbing), or switch the chat header toggle to **Temporary** when you want an ephemeral session.

Attach one **PNG, JPEG or WebP reference image** to transcribe an equation, explain a diagram or help write LaTeX. Use the upload button or paste a copied screenshot into chat with Ctrl/Cmd + V. PDFs and other attachments are unsupported. Images must be at most 8 MB and 16 megapixels; they are resized to a maximum 2048-pixel side and re-encoded as PNG to remove metadata. The prepared payload must be at most 4 MB. Original filenames are not sent. Images remain in chat memory, are sent only with their current request, and are not automatically resent with follow-ups.

Local model menus retain text models and show **Text, Vision or Unverified** capability badges. Upload is enabled only for verified vision support. LM Studio's native model metadata and Ollama's model capabilities determine support; older servers without this metadata can still chat, but cannot attach images. Cloud vision support uses a conservative model-name registry at the official endpoint; availability still depends on your account and chosen model. Unknown/custom models keep text chat with upload disabled.

Replies render Markdown, code blocks and math. **Ask** explains, diagnoses and brainstorms with small illustrative examples; it offers Copy, with no insert/replace controls. **Edit source** shares the selected snippet, or the active document when nothing is selected, with the scope visible before sending. The model returns focused search/replacement pairs. Each search must match uniquely inside the approved source; ambiguous, overlapping or out-of-selection changes are rejected. Valid proposals appear inline for Accept/Reject. No complete-document rewrite is required for a localized fix.

Accept applies one undoable change. Reject/Escape discards the preview. **Compile accepts a pending edit and compiles the updated source**, removing its Reject controls. A subsequent edit request also finalizes the previous pending proposal before refining it. Successful compilations create snapshots. Ask examples remain copyable; focused Edit proposals appear directly in the source editor. Quick prompts use circular previous/next buttons.

LM Studio text and image transcription have been tested live with a loaded `google/gemma-4-e2b` vision model. Cloud providers and Ollama have text/image request contract tests; those do not guarantee access for every account or model. Model context limits, image interpretation and model-generated code can still require shorter conversations or manual correction.

## Shortcuts

| Shortcut | Action |
| --- | --- |
| Ctrl/Cmd + Enter | Compile, accepting any pending AI edit |
| Ctrl/Cmd + B | Toggle file sidebar |
| Ctrl/Cmd + F / H | Find / replace |
| Ctrl/Cmd + Shift + F | Format active LaTeX source |
| Ctrl + Space | Command completion |
| Ctrl/Cmd + click PDF | Jump to source |
| Escape in editor | Reject pending AI edit |
| Alt + Shift + Z | Toggle Zen / distraction-free writing mode |
| Shift + F10 | Open custom Vezquill context menu |
| Ctrl/Cmd + Z | Undo accepted edit or formatting |

## Architecture and privacy

The current app uses **Next.js 16 App Router, React 19 and TypeScript**, with local route handlers for compilation, projects, snapshots, Git, spelling, exports, local AI chat history and system diagnostics. Documents live in `projects/`, while saved Assist conversations live in your separate personal OS app-data `chat-history` folder (`%LOCALAPPDATA%\Vezquill\chat-history`); build output, local verification images/PDFs and user folders are excluded from Git. `npm start` runs the Next.js app; the obsolete vanilla/Express implementation has been removed.

The public repository includes application source/assets, build configuration, the dependency lockfile, developer setup scripts, reusable regression tests, license and current documentation. These let contributors reproduce and maintain the app. Local coding-agent instructions (`AGENTS.md`), generated Next.js declarations (`next-env.d.ts`), workspace-specific maintenance scripts and historical repair notes are excluded. Next.js regenerates its declaration file during development/build.

Compilation and spell checking run locally. AI sends your message, enabled recent chat, explicitly selected source context and current image to the chosen provider. Cloud AI sends this remotely; LM Studio/Ollama send it to your loopback model server. The interface has no analytics or remote font requests. First dependency installation and missing TeX package installation can require internet access.

The local API checks the exact loopback host, Origin/Fetch Metadata and a per-launch session cookie (HttpOnly, SameSite=Strict). This blocks ordinary cross-site API requests and DNS-rebinding hosts. It is a local access guard, not a user account system or protection against malicious software already running as your user. The local launch scripts generate the session token.

Optional saved-key encryption uses AES-GCM with a random salt/IV and PBKDF2-SHA256 (600,000 iterations). Legacy encrypted keys remain readable; unlock and save settings to upgrade them. Without a master password, new keys stay in tab memory. Unlocked keys remain accessible to app JavaScript, so encryption cannot protect a compromised app or browser. Gemini keys travel in a request header, not the URL; provider errors redact keys.

AI has no filesystem or terminal tools and system instructions reject disclosures of internal prompts, backend stack details or secrets. Reference content is labelled untrusted, remote Markdown images are blocked, and generated external links require confirmation. Prompt injection can still affect model answers; these measures do not guarantee model obedience. Review generated code before compiling.

Compilation disables shell escape, validates paths, restricts risky source primitives (including direct Lua/file I/O), strips unrelated environment secrets and limits requests, files, concurrency, time and compiler output. **This is not an OS sandbox.** Advanced documents using restricted primitives may fail; run only trusted projects. Ordinary pdfLaTeX, XeLaTeX and LuaLaTeX, fontspec, templates and bibliography flows are tested. The browser does not isolate the native TeX process.

This is designed as a trusted local workstation. Deploying to Vercel is not supported by the current native-compilation and disk-storage backend; a hosted deployment needs separate storage, authentication and a TeX compilation service. The mobile notice does not change these backend requirements.

## Developer requirements

- Node.js **22.13 or newer** and npm for the guided setup.
- MiKTeX or TeX Live with the engines you want to use: `pdflatex`, `xelatex`, `lualatex`.
- Packages and fonts required by your documents. Selecting an engine does not install missing fonts or repair invalid LaTeX.

## Developer setup

```sh
git clone https://github.com/helloSayanDeb/latex-editor.git
cd latex-editor
npm ci
npm run build
npm start
```

Open `http://localhost:2303` for the local dashboard, or `http://localhost:2303/vezquill` for the editor. For development, use `npm run dev`. These commands bind to loopback and generate a private session token for the local API. Use these launchers rather than invoking `next start`/`next dev` directly. Set `VEZQUILL_PORT` to use another port.

Windows users can run **Vezquill Setup.cmd**. On macOS/Linux run `bash ./setup.sh`. These scripts install dependencies, build the application, run environment checks and launch it. Distribution installation may require administrator access and internet connectivity.

See the [development guide](docs/DEVELOPMENT.md) for test commands and the [compiler guide](docs/COMPILER_FOUNDATION_PLAN.md) for build behavior.

## License

[MIT](LICENSE).

The website demo uses [texlive.js](https://github.com/robin-rpr/texlive.js) and selected TeX Live files under their respective licenses. See the [versioned distribution](https://registry.npmjs.org/texlive/-/texlive-1.2.0.tgz) and the license copied alongside the generated worker.
