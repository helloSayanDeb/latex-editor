<div align="center">

  <img src="public/favicon.svg" width="72" height="72" alt="Vezquill logo" />

  <h1>Vezquill</h1>

  <p><strong>A space for better papers.</strong><br />Write locally. Typeset beautifully. Keep your work yours.</p>

<p>
<a href="#whats-new-in-204"><img alt="Source version 2.0.4" src="https://img.shields.io/badge/source-v2.0.4-ecbd83" /></a>
<a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-68aa87" /></a>
<img alt="Local web app" src="https://img.shields.io/badge/local%20web%20app-Windows%20%7C%20macOS%20%7C%20Linux-343e48" />
</p>

  <p><a href="#install-vezquill"><strong>Install Vezquill</strong></a> · <a href="#developer-setup">Developer setup</a> · <a href="#vezquill-assist">Vezquill Assist</a> · <a href="#architecture-and-privacy">Privacy</a> · <a href="docs/FEATURE_AUDIT.md">Feature status</a></p>

</div>

A personal LaTeX workspace with a CodeMirror editor, fast PDF preview and optional Vezquill Assist. Run it locally in your browser. Your installed TeX distribution handles compilation; a separately configured AI provider handles AI requests.

> **Vezquill is under active development.** It runs as a local web app and includes guided terminal installers for Windows, macOS and Linux. It does not ship an EXE or DMG desktop application.

## Vezquill setup and engine switching

On startup, choose an engine in the shared setup screen, then run **Verify engine**. **Check welcome packages** tests the default document. Open **Tools → Vezquill setup & engine checks** any time to refresh detection, inspect executable paths or set a custom TeX bin directory. Mac users can choose MacTeX or BasicTeX guidance; Windows users can choose MiKTeX or TeX Live. Downloads and system installation remain explicit user actions. The initial welcome document uses only base LaTeX packages.

The app resolves each selected engine separately, launches a fresh process for each job and checks the response's engine identity. No app restart is required for engine changes. Installation discovery is repeated after Vezquill setup. Documents using packages/fonts not installed on your machine still need distribution-specific setup.

An interactive terminal launch (`npm run dev` or `npm start`) asks for the default engine for new projects. Use `npm run dev -- --engine xelatex` to choose explicitly, or `--no-engine-prompt` to skip. CI and noninteractive shells never wait for input. Existing projects keep their saved engine; the startup screen lets you change it.

Existing installations keep their local API identifiers and preference keys. Recognized browser preferences migrate on read, and legacy encrypted keys remain decryptable. Local scripts use environment names prefixed `VEZQUILL_`.

| Write | Typeset | Get help |
| --- | --- | --- |
| Syntax highlighting, completion, formatting and local spelling | Native pdfLaTeX, XeLaTeX and LuaLaTeX with SyncTeX navigation | Text or reference images, explicit source sharing and inline AI edit review |

### Organize and recover projects

The local dashboard supports favorites, folders, tags, search, archiving and duplication. Folders are library labels. Moving a paper between folders keeps its filesystem path stable. Duplicate copies the saved working files into a new project with independent history. **Recycle bin** restores deleted projects with their saved history. The default workspace cannot be deleted.

**Download ZIP** exports the saved source, bibliography, styles and figures. **Scheduled ZIP backups** writes one ZIP per saved paper, including archived papers, to a folder you choose in a compatible desktop browser. Keep this tab running. The schedule continues when navigating into the editor and ends on reload or close. The browser can delay timers while suspended. Source ZIPs exclude reviews, snapshots and deleted projects. Choose a separate backup drive and check available space.

### Academic writing

Open **Tools ? Paper tools** or **Check paper** on the dashboard. Health flags duplicate keys, repeated DOIs, missing references and possibly unused entries. Run submission preflight for missing assets, packages and journal requirements. Overleaf ZIP import lists skipped files and lets you confirm the main source and compiler.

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


A working compiler can still need extra `.sty`, `.cls`, TikZ/PGF `.code.tex` libraries or other LaTeX support files. When compilation reports one missing, Vezquill opens a recovery prompt with the exact filename. Choose **Find packages**, inspect the catalog match, then **Install packages & retry**. Lookup itself never installs. Ambiguous matches require a selection; missing custom journal files may have no catalog match and must be supplied with the template.

The selected engine determines the package manager: MiKTeX uses `miktex packages`; TeX Live, TinyTeX, BasicTeX and MacTeX use `tlmgr`. File catalog contents map filenames to package IDs rather than guessing from filenames. MiKTeX catalog refresh is available in the dialog. Installation uses the configured repository and may include dependencies. Internet access, a compatible repository and writable installation folders are needed. Vezquill never requests an administrator password or runs `sudo`: administrator-only installations need the vendor package manager. System fonts, images, project `.tex` files and syntax errors are separate problems.

Normal MiKTeX compile jobs disable its hidden/unattended installer for that invocation only; Vezquill presents its own approval prompt. Successful installation retries compilation; another missing dependency may produce another prompt. Recovery does not rewrite source. Installation events are recorded in the local audit log. Adding a package does not make a pre-existing distribution owned by the Vezquill uninstaller.

Vendor references: [MiKTeX package commands](https://docs.miktex.org/manual/miktex-packages.html), [MiKTeX installer flags](https://docs.miktex.org/manual/miktex-pdftex.html), [TeX Live package manager](https://tug.org/texlive/tlmgr.html).

### Try LaTeX in the browser

The public website makes no background checks for local services. On desktop, choose **Open workspace** and then **Open local workspace** to visit `http://localhost:2303/` after starting Vezquill. On mobile, choose **Try live demo**.

On the public website, scroll to **The workspace → Write**. Edit the sample article, try a matrix, or press **Compile** (Ctrl/⌘ + Enter). The preview rebuilds after you pause typing. **Download PDF** saves the last successful build. **Build** displays compiler errors and warnings for the same draft. **Refine** offers rule-based wording suggestions for plain text. Accepting a change recompiles the document. Drag the divider to resize the panes, zoom or fit the PDF, and double-click a page for fullscreen.

The demo runs in your browser and keeps edits in the current tab only. It supports a single small article with basic LaTeX and `amsmath`, up to 12,000 source characters and five pages. For missing packages or custom files, save `main.tex` from the prompt and choose **Install Vezquill**. Closing or refreshing the page discards the draft.

### What's new in 2.0.4

This is a development version. The published downloads below still point to 2.0.3.

- **Local dashboard** — Check for updates compares the installed version with the latest published GitHub release on request. The button is disabled offline. The check sends no project information. Managed installations offer **Update now** for a newer stable release after confirmation. Save work in every tab first. Follow the terminal and reopen the app after completion. The updater checks the release asset against GitHub's SHA-256 digest, resumes partial downloads where supported and builds separately before replacing files. **Repair installation** rebuilds the current verified source. Modified or missing source files require manual recovery.
- **Dashboard** ? Import ZIP projects, open snapshot history, choose a snapshot interval and export a diagnostic report under **Diagnostics and storage**.
- **Workbench** ? Use Ctrl/Cmd+Shift+P for project replacement, paired environment renaming, focus mode and additional shortcuts. Use F12 over a known reference or custom command to open its definition. Tabs and positions are saved in this browser.
- **Website** ? The demo exports source and includes series and integral examples. See the footer for the guide, troubleshooting and changelog.
- **Recovery** — Setup can roll back an interrupted managed update. The editor checks for external file changes before saving. Use **Save my edits as a copy** to keep both versions after a conflict.
- **Snapshots** — On the first changed save after the configured interval (five minutes by default) and before removing a file, the editor saves the previous files. Open snapshot history to compare and restore them. The newest 50 automatic snapshots share the project's disk and follow the project into the recycle bin. Keep separate backups.
- **Citations** — Search by key, author, title, publication year or DOI. The index understands nested fields, quoted values, string concatenation, earlier string definitions and same-file cross-references.
- **Journal presets** — In **Tools → Journal templates & submission check**, choose a main file, compiler and required files. Save a named preset in the current browser and reapply it to another submission.

### What's new in 2.0.3

- **Local dashboard.** Open [your workspace](http://127.0.0.1:2303/) after launch to create a project, resume a paper or check your TeX engines.
- **Smaller Windows installs.** MiKTeX and TinyTeX start with a compact package set. TeX Live offers Minimal and Full. The editor asks for approval before installing each newly discovered group of packages.
- **Windows cleanup.** The installer tracks private tools and keeps your papers. The launcher can now finish successfully when uninstall removes its own batch file.
- **Storage and privacy.** The dashboard explains local file storage and checks BitLocker status on Windows. An unknown result means protection could not be verified.

See [installation](#install-vezquill), [removal](#remove-vezquill) and [verification notes](docs/QA_REPORT.md).

### Earlier changes in 2.0.2

- Image references through upload **or clipboard paste**, with model capability badges.
- Explicit source sharing, optional history, conversations separated by provider/endpoint and stronger saved-key encryption.
- Protected loopback APIs and bounded compiler jobs. This remains a trusted local tool, **not an OS-sandboxed compiler**.
- Compact sharing controls, consistent custom checkboxes/settings fields and a shorter message composer.

See the [QA report](docs/QA_REPORT.md) for verification and compatibility limits.

See the [development guide](docs/DEVELOPMENT.md) for the source layout and optional future work, and the [feature audit](docs/FEATURE_AUDIT.md) for supported behavior and limitations.

### Workspace tools in the current source

- **Problems**: compiler errors/warnings with file-line navigation, severity filters, compile details and a stale-source notice. Source checks flag citation/label keys missing from project files. Successful PDF responses carry a bounded summary of up to 12 compiler warnings.
- **Citation/reference completion**: actual keys from project `.bib` files, inline `\bibitem` entries and `\label` commands, with source/metadata previews. Comments and common literal environments are excluded. This is a lightweight index, not a complete TeX/BibTeX interpreter.
- **PDF-to-source navigation**: Ctrl/Cmd-click a rendered PDF location to jump to its source when the document was compiled with SyncTeX. Recompile after source changes; locations depend on TeX's SyncTeX map.
- **Commands and project search**: **Ctrl/Cmd + Shift + P** opens commands, **Ctrl/Cmd + P** finds files, **Ctrl/Cmd + Shift + S** searches text across the project, and **Ctrl/Cmd + Shift + M** toggles Problems. Project search is literal, optionally case-sensitive, excludes binary attachments and caps results at 300. Keyboard navigation and Escape are supported.

**Built-in paper review:** open Vezquill Assist and click the book icon. Choose source files, preview sharing, approve the destination and run a source-linked review. Web research is off by default. Review supports Gemini search grounding, OpenAI Responses web search and Claude web search; Claude is available in review, not general chat. Local review supports LM Studio/Ollama plus an optional token-protected Crawl4AI bridge for up to five explicitly approved URLs. No model can edit files automatically from this panel. Stale/unverifiable source anchors cannot be clicked, and external sources require confirmation.

Read the [research-backed paper review guide](docs/PAPER_REVIEW_GUIDE.md) for provider/model requirements, crawler setup, budgets and privacy. A cloud key alone does not enable browsing: the review panel's research toggle does. Ordinary chat still has no browsing tools. Local URL retrieval is not automatic literature discovery; a search service would be an additional integration.

Verification commands: `node scripts/workspace-regressions.cjs` and optional `node scripts/workspace-browser-tests.cjs`. The browser harness needs Playwright/Chromium, an isolated running app (default `http://127.0.0.1:2306`) and optionally `VEZQUILL_PLAYWRIGHT_PATH` for a separate Playwright installation. It creates/deletes its own fixture project and mocks PDF/SyncTeX responses to test UI wiring; it does not establish native TeX correctness.

`node scripts/review-regressions.cjs` checks all five review adapters with mocks, provenance, consent and secret redaction. `node scripts/workspace-live-tests.cjs` checks real engines and SyncTeX against an isolated running app; set `VEZQUILL_TEST_TEX_BIN` to a portable TeX bin directory if needed. The optional crawler bridge is `scripts/crawl4ai-bridge.py`. Python/Crawl4AI and local models are optional external dependencies, not bundled runtimes. The real crawler integration harness is `scripts/review-live-tests.cjs`; see [development and test setup](docs/DEVELOPMENT.md).

## Install Vezquill

Download the **2.0.3** package for your system and extract it to a writable folder you plan to keep. Setup requires internet access. Windows and macOS offer a private Node.js download if needed. On Linux, install Node.js 22.13 or newer and npm first.

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.3/Vezquill-2.0.3-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.3/Vezquill-2.0.3-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.3/Vezquill-2.0.3-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Choose **Install and run** to open the dashboard. Reopen the same launcher to run, reinstall or uninstall. See the [release notes and SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/tag/v2.0.3).

### Windows

1. Extract the Windows ZIP using **Extract All**.
2. Double-click **Vezquill Setup.cmd**.
3. In the setup window, choose the TeX option that suits your work. The descriptions explain each choice and the required storage.
4. Choose a default engine after the check completes. Vezquill opens at `http://127.0.0.1:2303/`.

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

Save your work and stop the local server. Open setup and choose **Reinstall latest**. On older installations, rerun the website installation command once and answer **Y** when asked to download the latest Vezquill. Answer **N** to open the old setup menu instead.

Setup downloads a specific commit from `main` and builds it in a temporary folder. Allow space for a second build. After the update finishes, launch Vezquill again. Your papers, settings and installed TeX tools stay in place. A failed download or build leaves the previous app available. If setup reports an edited source file, back up your edits before restoring the original file.

The website command and refreshed 2.0.3 platform bundles support updates. Extract the full bundle, including hidden files. **Reinstall latest** follows `main`, which can contain changes newer than the latest release. Git checkouts and GitHub's automatic source archives are unmanaged. Update those files separately before rebuilding.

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

## Developer requirements

- Node.js **22.13 or newer** and npm for the guided setup.
- MiKTeX or TeX Live with the engines you want to use: `pdflatex`, `xelatex`, `lualatex`.
- Packages and fonts required by your documents. Selecting an engine does not install missing fonts or repair invalid LaTeX.

## Developer setup

```sh
git clone https://github.com/helloSayanDeb/latex-editor.git
cd latex-editor
npm install
npm run build
npm start
```

Open `http://localhost:2303` for the local dashboard, or `http://localhost:2303/vezquill` for the editor. For development, use `npm run dev`. These commands bind to loopback and generate a private session token for the local API. Use these launchers rather than invoking `next start`/`next dev` directly. Set `VEZQUILL_PORT` to use another port.

Windows users can run **Vezquill Setup.cmd**. On macOS/Linux run `bash ./setup.sh`. These scripts install dependencies, build the application, run environment checks and launch it. Distribution installation may require administrator access and internet connectivity.

## Features

- Native pdfLaTeX, XeLaTeX and LuaLaTeX compilation with bibliography passes and compiler diagnostics.
- CodeMirror 6 syntax highlighting, command completion, find/replace, document outline, local English spelling and two-space LaTeX formatting.
- PDF.js parsing worker and Canvas 2D preview, nearby-page rendering, retained canvases during zoom, fit controls, dark paper and PDF download. Recompiling preserves the visible page and scroll position. No additional WebGL compositing pass.
- Ctrl/Command-click PDF to jump to source using SyncTeX. Mapping accuracy depends on the boxes recorded by TeX.
- Multiple projects and files, debounced ordered autosaves, project deletion, submission ZIP export, compile snapshots and manual snapshots.
- Templates, a table generator and math/symbol tools.
- Vezquill Assist beside the editor/PDF on wide workspaces, or in a slide-over on narrower ones. Resizable desktop panel with remembered width.
- A mobile welcome recommending tablet/desktop and landscape orientation. Continue here is remembered in browser storage until cleared.

## Vezquill Assist

Supports Google Gemini, OpenAI, LM Studio and Ollama. Configure the provider in assistant settings.

- **LM Studio:** start its local server, load a chat model, then choose the detected model. Default endpoint: `http://localhost:1234/v1`.
- **Ollama:** run the local server with an available chat model, then choose it from the detected list. Default endpoint: `http://localhost:11434`.
- **Gemini/OpenAI:** supply your API key and model. Keys remain in the tab unless encrypted with your optional master password. Local providers need no API key or master password.

**Ask + No source is the default.** Expand the compact Sharing row to choose Selection or Active document and preview the source before sending. Other project files are never automatically attached. Include recent chat can be switched off; prior replies may contain source you previously shared. Conversations are kept in memory, separated by provider and endpoint, and can be cleared. They are not automatically transferred when you switch providers.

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
| Ctrl/Cmd + Z | Undo accepted edit or formatting |

## Verification and implementation status

```sh
npm test
npm run build
node scripts/ai-conversation-regressions.cjs
node scripts/pdf-chat-regressions.cjs
node scripts/format-regressions.cjs
node scripts/image-regressions.cjs
node scripts/privacy-regressions.cjs
```

Additional live audit scripts require the running app and, for AI tests, a configured local LM Studio server. See [the feature audit](docs/FEATURE_AUDIT.md) for checks, limitations and remaining work. Source-to-PDF navigation, remote Git synchronization/conflict resolution and persistent review notes/proposals are available in source. These are personal local workflows, not real-time co-author collaboration.

## Architecture and privacy

The current app uses **Next.js 16 App Router, React 19 and TypeScript**, with local route handlers for compilation, projects, snapshots, Git, spelling, exports and local AI. Documents live in `projects/`; that directory, build output and local verification images/PDFs are excluded from Git. `npm start` runs the Next.js app; the obsolete vanilla/Express implementation has been removed.

The public repository includes application source/assets, build configuration, the dependency lockfile, developer setup scripts, reusable regression tests, license and current documentation. These let contributors reproduce and maintain the app. Local coding-agent instructions (`AGENTS.md`), generated Next.js declarations (`next-env.d.ts`), workspace-specific maintenance scripts and historical repair notes are excluded. Next.js regenerates its declaration file during development/build.

Compilation and spell checking run locally. AI sends your message, enabled recent chat, explicitly selected source context and current image to the chosen provider. Cloud AI sends this remotely; LM Studio/Ollama send it to your loopback model server. The interface has no analytics or remote font requests. First dependency installation and missing TeX package installation can require internet access.

The local API checks the exact loopback host, Origin/Fetch Metadata and a per-launch session cookie (HttpOnly, SameSite=Strict). This blocks ordinary cross-site API requests and DNS-rebinding hosts. It is a local access guard, not a user account system or protection against malicious software already running as your user. The local launch scripts generate the session token.

Optional saved-key encryption uses AES-GCM with a random salt/IV and PBKDF2-SHA256 (600,000 iterations). Legacy encrypted keys remain readable; unlock and save settings to upgrade them. Without a master password, new keys stay in tab memory. Unlocked keys remain accessible to app JavaScript, so encryption cannot protect a compromised app or browser. Gemini keys travel in a request header, not the URL; provider errors redact keys.

AI has no filesystem or terminal tools. Reference content is labelled untrusted, remote Markdown images are blocked, and generated external links require confirmation. Prompt injection can still affect model answers; these measures do not guarantee model obedience. Review generated code before compiling.

Compilation disables shell escape, validates paths, restricts risky source primitives (including direct Lua/file I/O), strips unrelated environment secrets and limits requests, files, concurrency, time and compiler output. **This is not an OS sandbox.** Advanced documents using restricted primitives may fail; run only trusted projects. Ordinary pdfLaTeX, XeLaTeX and LuaLaTeX, fontspec, templates and bibliography flows are tested. The browser does not isolate the native TeX process.

This is designed as a trusted local workstation. Deploying to Vercel is not supported by the current native-compilation and disk-storage backend; a hosted deployment needs separate storage, authentication and a TeX compilation service. The mobile notice does not change these backend requirements.

## Workspace interaction update

Word wrap is on by default; toggle it in the source toolbar. The project explorer has Files, Outline, History and search shortcuts; the top bar exposes Commands. Vezquill Assist settings have a Back to chat action, and Escape returns to chat. Engine setup is acknowledged once per local server run, survives refresh/new tabs, and returns on a new launcher run. Tools can reopen it anytime. Runtime environment variables, session cookie/header, saved preference names now use Vezquill. Recognized previous preferences are migrated without deleting rollback copies; legacy encrypted keys remain decryptable.

## Research and visual studio update

The dark workspace uses amber accents, charcoal/steel surfaces and restrained glass for menus and dialogs. Fonts are bundled for offline use; writing and PDF surfaces remain solid. Design and asset credits remain with the source and licenses.

- **Persistent review:** open Vezquill Assist → book icon → Persistent notes. Save source-anchored notes, reply, resolve/reopen, and retain AI findings. Use Save proposed change for later review after an Edit request to retain a focused patch, then apply or reject it from the notebook. Changed or ambiguous anchors do not silently jump. Revisions prevent concurrent-window overwrites.
- **Compiler repair:** compile first, expand Compiler repair pipeline in the assistant, inspect the errors, choose Prepare focused repair and send. This explicitly shares the displayed diagnostics and active source with the chosen provider. The proposed candidate is test-compiled locally without replacing the current PDF or applying source. Accept/reject inline, or save it for later review. A successful compilation is a syntax/build check, not proof the answer is correct.
- **Equations and matrices:** Tools → Visual equation & matrix editor. Put the cursor inside a supported equation/matrix to edit it, or insert a new one. Use expression helpers, a live KaTeX preview and a matrix grid. Matrix output needs amsmath.
- **Tables:** put the cursor inside a simple tabular, then Tools → Edit table at cursor. Edit cells/alignments/rules; the surrounding table/caption remain untouched. Advanced column specifications, multirow/multicolumn and commented/custom layouts are refused to preserve source. Cells accept LaTeX.
- **Figures:** put the cursor inside a single-image figure, then Tools → Edit figure at cursor. Choose an existing project image, change width, plain caption, label and placement. Requires graphicx. Subfigures, TikZ, nested captions and custom graphics options remain source-edited.

Each visual edit is one undoable change and refuses stale source. Notes live in `projects/<id>/.vezquill/reviews.json`, outside the compile/source-file set. They survive page refresh and source saves; ordinary source ZIP export does not include them. Back up the full project directory to retain reviews. Full AI reports can also be saved explicitly, including their approved source snapshot; unsaved reports and chat remain in memory. Current native checks use Windows portable TinyTeX; cloud inference is contract-tested, not verified against live paid accounts.

Additional checks: `node scripts/review-visual-regressions.cjs` and `node scripts/studio-browser-tests.cjs`. The latter needs an isolated running application, Playwright, all required TeX packages and optionally `VEZQUILL_TEST_TEX_BIN`; model responses are controlled fixtures while storage and compilation are real.

## Interface and submission workflow

The public website and local dashboard share interactive SVG line drawings. On localhost, / opens the dashboard and /vezquill opens the editor. The editor pairs CodeMirror with a PDF.js preview and an optional assistant. The interface respects reduced-motion preferences.

- **Paper review:** save up to ten full reports per project, reload findings/evidence, filter by severity/category and jump to verified source anchors. Source snapshots remain local in `.vezquill/reviews.json`; changed source disables stale report links. Saving a report does not call AI.
- **Journal templates:** open **Tools → Journal templates & submission check**. Import a user-supplied ZIP into a new project (existing work is preserved), select its main file and inspect the supported files. Limits: 20 MB ZIP, 16 MB expanded total, 8 MB per file, 200 entries. Hidden metadata, unsupported files and executable types are excluded; traversal, duplicates and oversized archives are rejected. Templates must use UTF-8 source.
- **Submission preflight:** inspect project/system classes and packages using `kpsewhich`, referenced source/graphics/bibliography files, static citation/label diagnostics and your required-file checklist. Fonts, dynamic TeX paths and publisher-specific formatting require manual review and actual compilation. Preflight does not install packages or certify journal compliance.
- **Remote Git:** open the sidebar's **Git Versioning → Remote sync & conflicts**. Configure origin, fetch, push and fast-forward pull. For diverged branches, explicitly merge, inspect conflicts, keep a side or stage a manual text resolution, then finish or abort. Pull/merge create local snapshots and reload the editor. Use your OS credential manager or SSH agent; no embedded tokens/passwords, interactive authentication, force-push or destructive reset is supported. External Git clients are needed for linked worktrees, submodules and unsupported conflict types. Private notes, snapshots, SyncTeX cache and project metadata are excluded from new commits; already tracked private files require cleanup outside the app.

Run `node scripts/journal-git-regressions.cjs` for bounded ZIP/dependency/report tests and real disposable Git remote/conflict checks. `node scripts/premium-browser-tests.cjs` verifies the production landing/editor, composer, template import, report persistence and remote settings. It uses the same isolated browser setup as the other UI harnesses; set `VEZQUILL_TEST_DATA_DIR` to that server's isolated data directory to additionally exercise a real UI pull/reload. Never point test-data variables at your personal project storage.

Vezquill is distributed as a local web app with guided setup. PDF.js, nested math renderers and development dependencies are included through the normal installation flow. The complete npm audit reported zero known advisories on 28 October 2026; that is not a guarantee of zero bugs or complete security.

See the [full QA report](docs/QA_REPORT.md) for the request-by-request results, corrections and unverified platform/service paths. Run `npm run qa` for repeatable regression/type/lint checks, or `npm run qa -- --api --browser` against an isolated server with the documented test prerequisites. Tests preserve personal projects; do not point isolated test-data variables at personal storage.

### Project builds and selective history

Open **Project & build settings** beside Compile (also in Tools) to rename your project, choose its main document, select Standard / Quick preview / Final document, or enable auto-compile. Auto-compile is off by default; when enabled it waits 1.2 seconds after edits and pauses during setup, pending AI proposals, history review and Git operations. Quick preview skips bibliography and can leave unresolved references; Final runs bounded extra passes. Recipes never run custom shell commands.

Open **Version history → Compare** to inspect a snapshot against current files. Restore one changed region or select whole files, including binary assets. Each restore first saves a safety snapshot. Other current edits remain intact. Large differences may appear as one grouped change; the preview limit does not truncate restored content. Find/Replace now marks every nonempty match and highlights the active one.

Real-time collaboration (#14) remains outside this personal local tool's scope.

## License

[MIT](LICENSE).

The website demo uses [texlive.js](https://github.com/robin-rpr/texlive.js) and selected TeX Live files under their respective licenses. See the [versioned distribution](https://registry.npmjs.org/texlive/-/texlive-1.2.0.tgz) and the license copied alongside the generated worker.
