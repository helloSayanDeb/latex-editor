<div align="center">

  <img src="public/favicon.svg" width="72" height="72" alt="Vezquill logo" />

  <h1>Vezquill</h1>

  <p><strong>A space for better papers.</strong><br />Write locally. Typeset beautifully. Keep your work yours.</p>

<p>
<a href="https://github.com/helloSayanDeb/latex-editor/releases/tag/v2.0.11"><img alt="Release 2.0.11" src="https://img.shields.io/badge/release-v2.0.11-ecbd83" /></a>
<a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-68aa87" /></a>
<img alt="Local web app" src="https://img.shields.io/badge/local%20web%20app-Windows%20%7C%20macOS%20%7C%20Linux-343e48" />
</p>

  <p><a href="#install-vezquill"><strong>Install Vezquill</strong></a> · <a href="#developer-setup">Developer setup</a> · <a href="#vezquill-assist">Vezquill Assist</a> · <a href="#architecture-and-privacy">Privacy</a> · <a href="https://github.com/helloSayanDeb/latex-editor/blob/main/docs/WORKSPACE_GUIDE.md">Workspace guide</a></p>

</div>

Vezquill is a local LaTeX editor that runs in your browser. Write in CodeMirror, compile with your own TeX distribution and see the PDF beside the source. Papers stay in ordinary files that work with Git.

**[Try the browser demo](https://vezquill.vercel.app/)** · [Release notes](docs/RELEASE_NOTES.md) · [Verification report](docs/QA_REPORT.md)

## Install Vezquill

For everyday use, choose a platform download below or use the terminal installer. Both use the same desktop packages. For the full development tree, including tests and build tools, use **Code → Download ZIP** on GitHub or clone the repository.

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/Vezquill-2.0.11-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/Vezquill-2.0.11-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/Vezquill-2.0.11-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup needs internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later and npm.

Choose **Install and run**, then select a TeX distribution or continue in editing-only mode. From your Desktop or Start Menu shortcut, Vezquill starts a hidden background server, opens `http://127.0.0.1:2303/`, and closes the launcher console automatically; use **Stop server** anytime or let it auto-close 25 minutes after the last tab closes.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/SHA256SUMS.txt) · [Release notes](docs/RELEASE_NOTES.md)

## What's new in 2.0.11 (Build 15)

- **Header, PDF & Finder polish.** Adds extra left breathing room before the wordmark, mirrors **Project | Sliders** as a left pill + floating right circle (visible on desktop and mobile), hides `PDF preview` text and the zoom `%` readout on narrow panes while keeping chip logo, `Δ`, `Dark paper`, `-`/`+`, Fit width/page, and Download visible, restores mobile Finder's green/yellow dot toggle with a right-aligned opaque custom `<Dropdown>`, and removes Finder's mobile `⋯` bulk-actions overflow.
- **Dashboard & mobile guard.** Restores the centered **Preview anyway** card with landscape+portrait guidance and replaces initial loading text with skeleton paper cards inside `.dash-content-slot`.
- **Single-row Assist footer & StatusBar toast.** Moves the compact **Message only** pill (with sliders icon) inline between Web research and **Saved / Temp**; moves **Preview source to share** and **Compiler repair pipeline** into **Global Settings → AI**; tightens `Current chat · Writing and research` pills to 1 desktop row with clearer label gaps; removes ~23 KB of dead legacy inline settings code; and slides save toasts into the empty middle of the bottom status bar (overlaying right controls briefly on narrow/mobile screens).

## Highlights from 2.0.11 (Builds 1–14)

- **Build 14:** Context popover parity, short-landscape chat space recovery (`667×375`), 192-case 4-provider browser matrix, multi-block code-action checks, 4K/8K/128K 100K-character research benchmarks, Build 7/12 viewport & library reruns, Lighthouse audits, and disposable upgrade/rollback/uninstall tests.

## Highlights from 2.0.11 (Builds 1–13)

- **Build 13:** HTTP `>= 400` / soft-404 / login-wall / DuckDuckGo challenge gating, `WEB_RESEARCH_STATUS` removal and out-of-fence marker stripping, consolidated Global Settings → AI portal, retained Edit targets, endpoint-normalized credential isolation, stable per-chat starters (no Shuffle), and `followUpSuggestions` enforcement.

## Highlights from 2.0.11 (Builds 1–12)

- **Build 12:** 7-group **Settings → AI Assistant & History** with collapsed advanced controls, masked credentials, safe legacy preference migration, and 48-config acceptance matrix.

## Highlights from 2.0.11 (Builds 1–11)

- **Build 11:** Bounded full-content reading (up to 250,000 chars), model-aware context budgeting, adaptive parallel worker queue (**Auto / Sequential / Balanced / Maximum**), expandable progress & cancellation UI, and the multi-section long-document writing pipeline.

## Highlights from 2.0.11 (Builds 1–10)

- **Build 10:** Query planner (`src/lib/research-planner.ts`), canonical URL deduplication, entity/domain relevance filtering (stopping unrelated arXiv/Crossref substitutions), citation auditing, reviewed BibTeX generation/validation, distinct external-search status feedback, and explicit external-search labeling during local inference.

## Highlights from 2.0.11 (Builds 1–9)

- **Build 9:** **Write** mode with collapsible LaTeX/BibTeX options, `Ask / Write / Edit` + icon-only Web globe + `Saved / Temp` composer footer, clickable context summary popover, inline sparkle quick prompts inside the input, 48 curated starters with shuffle, and single-response follow-up suggestions.

## Highlights from 2.0.11 (Builds 1–8)

- **Build 8:** Unified `resolveAssistantContext` resolver with **Automatic** source sharing, removable context chips, confirmation before expanding Edit scope, and sticky per-block **Copy code** / **Insert** controls with overflow actions and revision/range/path safeguards.

## Highlights from 2.0.11 (Builds 1–7)

- **Release integrity & validation.** Added `tools/release/validate.cjs` and `tools/release/guarded-tag.cjs` to check `package.json` version/build, resolved Git tags, `START-HERE.txt` revision/build, `.vezquill-source.sha256` manifests, `SHA256SUMS.txt`, GitHub digests, and `(Build N)` platform asset labels before tagging or publishing. Added regression tests (`tests/release-validation-tests.cjs`) verifying failures on stale tags, missing labels, wrong builds, digest mismatches, and downgrade attempts.
- **Aligned uninstall guidance.** Synchronized **Uninstall selectively** and **Remove everything** copy across the dashboard, maintenance modals, README, guide, and FAQs, explaining exactly what each choice keeps or permanently deletes.
- **Responsive UI stabilization.** Reserved dashboard floating-dock clearance at `1280 × 720`, balanced 1–2 paper grids, improved secondary contrast and hidden scrollbars (preserving keyboard scrolling), kept Editor + PDF side-by-side on short landscape phones (`667 × 375`), moved narrow PDF controls into the overflow menu (`320px`), kept Quick Look actions on one line (`360px`), enlarged mobile hit areas toward `40–44px`, simplified Finder mobile header/footer/selection/view controls (with `PanelLeft` sidebar toggle and no duplicate `Library` heading), auto-scrolled active Settings tabs into view, compacted the AI assistant footer at narrow widths, and unified small-screen welcome guidance.
- **Deterministic sample previews & Safari glass.** Papers without a compiled full-document PDF now display clearly marked **Sample preview** covers with their actual project name and unique deterministic linework, replaced only by real compiled previews. Added `-webkit-backdrop-filter` prefixes to the three remaining backdrop rules.

## Highlights from 2.0.11 (Builds 1–6)

- **Tablet & phone breakpoint precision.** Dashboard tablets (`541px–860px`, iPad Mini) retain the full **Documents** pill and `260px` Search bar; phones (`<=540px`) use the circle icon and full-width Search. Finder keeps its sidebar visible across `600px–960px` while hiding secondary **Items/Size/Kind** columns so Date and `⋯` actions never clip.
- **Apple-aligned `<=620px` `/vezquill` header & universal Explorer toggle.** Mirrored `128px` right-column capsule groups (**Tools/History/Fullscreen + Assist** above **Compile + Editor/Split/PDF**), generous `14px` left logo breathing room with unclipped amber stroke, aligned full-width project/search pills, **Explorer** toggle moved permanently left of `main.tex` across all devices with compact pill file tabs intact, and comfortable side margins on the floating **Problems** popover.
- **Single-row mobile modals & macOS Finder dots.** Single-row **Problems** header below `480px` (icon-only **Compile details**), side-by-side **Project Snapshots** actions (**Compare**, icon-only **Restore**, delete), restored translucent rounded **Explorer** drawer with left-to-right slide-in motion, and macOS-style dots on mobile Finder (**Red** = close, **Green** = open sidebar, **Yellow** = close sidebar; zero duplicate `×` icons).
- **Selective & clean uninstall.** Runs Crawl4AI's Python bridge with `-B` / `PYTHONDONTWRITEBYTECODE=1`, adds an **Uninstall selectively** checklist (choose whether to keep papers, AI chat history, or app settings while removing `scripts/__pycache__` without following symlinks), and recursively deletes the entire managed `source` folder on **Remove everything** (removing `Vezquill` when empty).
- **Floating Glass Islands (default) & Classic Flush toggle.** Detached `18px` rounded glass islands with uniform `10px` gutters, floating pill topbar and status dock, and a live **Settings → TeX Engines & Appearance → Appearance** switch back to the classic flush layout.

## Setup guide

### Windows

1. Extract the Windows ZIP using **Extract All**.
2. Double-click **Vezquill Setup.cmd**.
3. Choose whether to install into or update the standard Vezquill location (`%LOCALAPPDATA%\Vezquill\source`, preserving papers, settings and compilers while reusing verified Node and TeX runtimes), run portably in the extracted folder, or manage/uninstall existing installations and orphaned toolchains.
4. Choose the TeX option that suits your work and select a default engine after the check completes. Vezquill opens at `http://127.0.0.1:2303/`.

If Windows reports a path length error, use a short writable extraction path for the ZIP. Long path support depends on both Windows and the tools handling each file. See [download verification](docs/COMPILER_GUIDE.md#download-verification) for installer checks and package signature warnings.

On first launch choose **Install** or **Install and run**. After installation, open **Vezquill** from Start or the desktop to launch the editor directly. Open **Vezquill Setup.cmd** to run, reinstall or uninstall it. To pin Vezquill to the Windows taskbar, right-click its Start entry and select **Pin to taskbar**.

On Windows x64, choose **MiKTeX** (recommended), **TinyTeX** or **TeX Live**. Windows ARM64 offers portable TeX Live under x64 emulation. The official MiKTeX Essentials download temporarily includes TeXworks. Setup removes it before finishing. TinyTeX starts with TinyTeX-0 and adds the packages needed for all three engines. TeX Live offers **Minimal** and **Full** profiles.

### macOS

1. Double-click the macOS archive to extract it.
2. Open Terminal in the extracted folder and run `bash ./setup.sh`. This source installation uses Terminal and works without an executable bit on the script.
3. Choose private TinyTeX or portable TeX Live, or use a distribution you already have. Vezquill does not install system-wide BasicTeX or MacTeX.

If package lookup says `tlmgr itself needs to be updated`, update TeX Live Manager for your installed release in TeX Live Utility, then search again. For a writable installation, `tlmgr update --self` updates the manager. If the repository targets a different TeX Live year, upgrade the distribution or select a repository for your installed year.

### Linux

1. Install [Node.js](https://nodejs.org/) with npm. Node.js 24 LTS is recommended. Check with `node --version` and `npm --version`.
2. Extract the Linux archive, open Terminal in the extracted folder and run `bash ./setup.sh`.
3. Use an existing TeX distribution, choose TinyTeX or portable TeX Live, or continue in editing-only mode.

### One-line Windows install

Paste this command into PowerShell. It starts a fresh installer process with a temporary execution policy. If a school or work policy blocks setup, ask your device administrator.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/helloSayanDeb/latex-editor/v2.0.11/bootstrap.ps1 | iex"
```

It downloads Vezquill, opens the guided setup, checks that it can create a PDF, and opens your browser when it is ready. Keep the setup window open while using Vezquill; closing it stops the local app.

Rerun the same command to resume a recognized existing installation after a failure. Stop a running Vezquill server before rerunning setup. If Windows reports that your organization requires signed scripts, ask the device administrator about running the launcher.

### Updating a managed installation

**Already using a managed installation?** Save your work in every tab and choose **Check for updates**. Select **Update now** for a newer version or **Install latest fixes** for a higher build of the same version. The original 2.0.10 dashboard calls this **Install published build**. The dashboard offers only published downloads with a SHA-256 digest for your platform.

**Repair installation** rebuilds the installed version without needing a new archive.

Save your work and stop the local server. Open setup and choose **Reinstall latest**. On older installations, rerun the website installation command once and answer **Y** when asked to download the latest Vezquill. Answer **N** to open the old setup menu instead.

Managed updates verify the release archive and prepare a temporary build. Allow space for a second build and keep the tab open during restart. Your papers, chat history, settings and installed TeX tools stay in place. A failed download or build leaves the previous app available. If setup reports an edited source file, back up your edits before restoring the original file.

The website command and 2.0.10 platform bundles support updates. Extract the full bundle, including hidden files. **Reinstall latest** follows `main`, which can contain changes newer than the latest release. Git checkouts and GitHub's automatic source archives are unmanaged. Update those files separately before rebuilding.

### Choosing a TeX engine

The installer checks pdfLaTeX, XeLaTeX and LuaLaTeX. If your computer needs one, choose a TeX distribution from the menu. For most papers, **pdfLaTeX** is a good first choice. Choose **XeLaTeX** for system fonts or multilingual documents, and **LuaLaTeX** for documents made for LuaLaTeX. You can change this later in **Tools → Vezquill setup & engine checks**.

If a document needs an additional LaTeX package, Vezquill explains what is missing and asks before it installs anything.

In Documents, try Columns or Gallery view and press Space on a selected paper for Quick Look. At localhost, the dashboard shows recent papers, project creation, editor access and compiler settings. When you click **Compile**, unique package matches install after 10 seconds by default. Choose **Install now** or **Cancel countdown** to intervene. Disable timed installation under **Settings > TeX Engines & Appearance > Packages & notifications**. Only compile trusted documents.

### Storage and privacy

Open **Storage and privacy** on the dashboard to check Windows BitLocker protection for the project drive. **Unknown** means Windows could not confirm the status. Vezquill never changes drive settings.

Papers, snapshots and reviews are ordinary files for compatibility with TeX and Git. Drive encryption protects data when the volume is locked. Vezquill does not provide end-to-end encryption. The browser connects to the local server over loopback HTTP. Browser preferences and optional password-encrypted AI keys are separate from the installation folder and may remain after uninstall.

### Reopen Vezquill on macOS

Open **Vezquill** in Spotlight or open `~/Applications/Vezquill/Vezquill.app` in Finder. The launcher starts the local server and opens the dashboard. The standard macOS installer keeps the launcher, papers, saved chats and private tools under `~/Applications/Vezquill/`. After upgrading, quit Vezquill and reopen setup to move recorded tools from `~/.local/share/Vezquill/toolchains/`. Keep the installation folder in place. If the launcher is missing, run `bash ~/Applications/Vezquill/setup.sh` in Terminal and choose **Run Vezquill**.

To uninstall on macOS, select **Open Mac uninstaller** in dashboard settings or double-click **Vezquill Uninstall.command** in Finder. Choose **Uninstall selectively** to pick which papers, saved chats, settings, app files, shortcuts, caches, and private tools to remove or keep, or **Remove everything** and type `DELETE` to permanently erase the entire managed installation folder and personal data on a standard installation.

### Remove Vezquill

On Windows, save your work in all tabs and expand **Uninstall Vezquill** on the dashboard. Choose **Open Windows uninstaller** and confirm that you want to stop the server. Review the removal list in the Vezquill terminal and confirm there. You can also copy the PowerShell command and run it after stopping the server.

Stop Vezquill and open a terminal in its source folder. In Windows PowerShell run `& ".\Vezquill Setup.cmd" --uninstall`. On macOS/Linux run `bash ./setup.sh --uninstall`.

For a default bootstrap installation, you can also open the uninstall menu from any folder with the corresponding online command.

**Windows PowerShell**

```powershell
& ([scriptblock]::Create((Invoke-RestMethod 'https://raw.githubusercontent.com/helloSayanDeb/latex-editor/v2.0.11/bootstrap.ps1'))) -Uninstall
```

**macOS Terminal**

```sh
curl --proto '=https' --proto-redir '=https' -fsSL https://raw.githubusercontent.com/helloSayanDeb/latex-editor/v2.0.11/bootstrap.sh | bash -s -- --uninstall
```

**Windows, macOS and Linux**

- **Uninstall selectively** lets you choose exactly which items to remove or keep: papers/projects, AI chat history, app settings, app source & launcher files, generated build outputs, shortcuts, caches, and private toolchains (keeping the app receipt if you retain a managed tool).
- **Remove everything** permanently deletes the entire managed installation folder (including modified or added files inside it), private tools, settings, papers, the recycle bin, snapshots, reviews, and saved chats. Review the folders and type `DELETE` to confirm. This option is available on standard managed installations. Saved chats may be shared across installations.
- **Cancel** leaves everything in place.

Cleanup removes empty installation folders. Browser data, external backups, unrelated files and independently installed programs stay in place. Custom installations and developer checkouts have no bulk deletion of personal data.

On Windows, cleanup removes the private MiKTeX installation directly. Older installations recorded through winget open the MiKTeX vendor uninstaller. For legacy BasicTeX and MacTeX installations recorded by older versions, cleanup may request administrator approval and reports shared resources that still require attention.

For a bootstrap download, cleanup verifies the source manifest before removing downloaded source files. A development checkout stays in place. Papers, snapshots and reviews have a separate deletion option with their own confirmation.

<details>
<summary>Advanced setup details</summary>

Vezquill can reuse an existing TeX installation. New downloads use a private toolchain folder. Setup deletes temporary installers when it exits. Uninstall removes the recorded distribution, its package manager and packages installed in that tree. Existing external distributions remain separate.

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

See the [compiler guide](docs/COMPILER_GUIDE.md) for package catalogs, custom style files and installation permissions.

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

Vezquill keeps your selected model when it is available. Otherwise it prefers a running model. If none is running, select one manually. Refresh reads the server's model list without loading a model. Closing Assist cancels discovery. A chat request can load a selected model according to the server's settings.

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

See the [development guide](docs/DEVELOPMENT.md) for test commands and the [compiler guide](docs/COMPILER_GUIDE.md) for build behavior.

## Contributing

See the [contribution guide](https://github.com/helloSayanDeb/latex-editor/blob/main/CONTRIBUTING.md) for local setup, tests and pull requests. For sensitive reports, follow the [security policy](https://github.com/helloSayanDeb/latex-editor/blob/main/SECURITY.md).

## License

[MIT](LICENSE).

The website demo uses [texlive.js](https://github.com/robin-rpr/texlive.js) and selected TeX Live files under their respective licenses. See the [versioned distribution](https://registry.npmjs.org/texlive/-/texlive-1.2.0.tgz) and the license copied alongside the generated worker.
