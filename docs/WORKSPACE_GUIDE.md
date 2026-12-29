# Vezquill workspace guide

## Dashboard and navigation

Select the Vezquill logo in the editor to return to the dashboard. Vezquill saves pending changes before navigation. If a save fails, resolve the error in the editor before leaving.

**Diagnostics and storage** reports workspace size, managed tools, caches and free disk space. Detection checks for engine executables. Choose **Check engines** to verify PDF compilation. **Export technical report** saves a JSON file for support.

Open a selector with Enter or an arrow key. Use the arrow keys, Home or End to move, Enter to select and Escape to dismiss. Change the workspace accent in Settings.

## Project library

Choose **Browse all documents** on the dashboard. Open a paper by its title, or right-click it or use the three-dot button for actions. The list and grid preference is saved in this browser.

- **Organize.** Create root folders or subfolders from the sidebar or any folder's right-click / three-dot menu. Finder-style folder rows and cards appear inside the Documents workspace alongside papers. Move papers or nested folders via drag-and-drop, multi-select **Move to**, or the folder menu, and customize folder colors. Folders are library labels and keep source paths stable for Git and TeX.
- **Find.** Search by title or tag. Sort by modification date, creation date or name. Use the arrow keys to move between titles, Enter to open and F2 to rename a selected paper or folder.
- **Duplicate.** Each copy starts with its own history. Repeating the action produces names such as *Thesis (copy)* and *Thesis (copy 2)*.
- **Recover.** Deleting a folder moves the folder tree and its non-default papers into the **Recycle bin** while safely keeping the protected default workspace active. Restoring a folder recreates the folder hierarchy, color and papers; **Delete permanently** and **Empty recycle bin** remove affected papers, folders, snapshots and reviews after confirmation.

## Citations and references

Open **Tools → Paper tools** to search bibliography entries, insert citations and check references. DOI lookup sends the identifier to Crossref. Pasting BibTeX works offline.

## Research and visual tools

- **Persistent review:** open Vezquill Assist → book icon → Persistent notes. Save source-anchored notes, reply, resolve/reopen, and retain AI findings. Use Save proposed change for later review after an Edit request to retain a focused patch, then apply or reject it from the notebook. Changed or ambiguous anchors do not silently jump. Revisions prevent concurrent-window overwrites.
- **Compiler repair:** compile first, expand Compiler repair pipeline in the assistant, inspect the errors, choose Prepare focused repair and send. This explicitly shares the displayed diagnostics and active source with the chosen provider. The proposed candidate is test-compiled locally without replacing the current PDF or applying source. Accept/reject inline, or save it for later review. A successful compilation is a syntax/build check, not proof the answer is correct.
- **Equations and matrices:** Tools → Visual equation & matrix editor. Put the cursor inside a supported equation/matrix to edit it, or insert a new one. Use expression helpers, a live KaTeX preview and a matrix grid. Matrix output needs amsmath.
- **Tables:** put the cursor inside a simple tabular, then Tools → Edit table at cursor. Edit cells/alignments/rules; the surrounding table/caption remain untouched. Advanced column specifications, multirow/multicolumn and commented/custom layouts are refused to preserve source. Cells accept LaTeX.
- **Figures:** put the cursor inside a single-image figure, then Tools → Edit figure at cursor. Choose an existing project image, change width, plain caption, label and placement. Requires graphicx. Subfigures, TikZ, nested captions and custom graphics options remain source-edited.

Each visual edit is one undoable change and refuses stale source. Notes live in `projects/<id>/.vezquill/reviews.json`, outside the compile/source-file set. They survive page refresh and source saves; ordinary source ZIP export does not include them. Back up the full project directory to retain reviews. Full AI reports can also be saved explicitly inside `.vezquill/reviews.json`; saved Assist conversations live separately in your OS app-data `Vezquill/chat-history` folder (preserved on uninstall/paper deletion, with **Temporary** mode available in the drawer for tab-only threads and browse/resume/delete controls in **AI Chat History**).

Open unified **Settings** from the dashboard or navbar for TeX engines, AI settings/chat history, Editor QoL modes (**Auto** / **On-demand** / **Off** for inline KaTeX math preview, CSV/HTML table paste, multi-file tabs, Zen mode + `wordGoal`, Quick-AI selection pill, and Problems **Fix with Assist**), and per-zone **Right-Click Controls**. Under **Settings → AI Assistant & History**, options are grouped into **Provider & Models**, **Generation**, **Source & Context**, **Web Research**, **Performance**, **Writing**, and **Privacy & Storage** with advanced sections collapsed by default:
- **Supported controls & credentials:** API keys remain masked and are hidden for local servers (`LM Studio` / `Ollama`); custom Base URL is hidden for `Gemini`. Managed AI runtime installation and hardware-based model downloads remain deferred to a later phase.
- **Local inference, external search & cloud costs:** Local servers run on `127.0.0.1` without token charges; cloud providers (`Gemini` / `OpenAI`) bill your API account per token. Turning **Web research** on performs external lookups even when using local inference.
- **Scope overrides & recovery:** Composer overrides (`Ask / Write / Edit`, source sharing chips, `Web research`, `Saved / Temp`) affect only the active turn or thread without modifying saved Global Settings defaults. Older stored preferences migrate automatically while preserving model selection, accent palette, saved chats, and layout; use **Privacy & Storage → Recovery & preference reset** to restore AI defaults safely anytime.

Current native checks use Windows portable MiKTeX; cloud inference and provider fixtures are contract-tested, not verified against live paid accounts.

## Submission and Git

- **Paper review:** save up to ten full reports per project, reload findings/evidence, filter by severity/category and jump to verified source anchors. Source snapshots remain local in `.vezquill/reviews.json`; changed source disables stale report links. Saving a report does not call AI.
- **Journal templates:** open **Tools → Journal templates & submission check**. Import a user-supplied ZIP into a new project (existing work is preserved), select its main file and inspect the supported files. Limits: 20 MB ZIP, 16 MB expanded total, 8 MB per file, 200 entries. Hidden metadata, unsupported files and executable types are excluded; traversal, duplicates and oversized archives are rejected. Templates must use UTF-8 source.
- **Submission preflight:** inspect project/system classes and packages using `kpsewhich`, referenced source/graphics/bibliography files, static citation/label diagnostics and your required-file checklist. Fonts, dynamic TeX paths and publisher-specific formatting require manual review and actual compilation. Preflight does not install packages or certify journal compliance.
- **Remote Git:** open the sidebar's **Git Versioning → Remote sync & conflicts**. Configure origin, fetch, push and fast-forward pull. For diverged branches, explicitly merge, inspect conflicts, keep a side or stage a manual text resolution, then finish or abort. Pull/merge create local snapshots and reload the editor. Use your OS credential manager or SSH agent; no embedded tokens/passwords, interactive authentication, force-push or destructive reset is supported. External Git clients are needed for linked worktrees, submodules and unsupported conflict types. Private notes, snapshots, SyncTeX cache and project metadata are excluded from new commits; already tracked private files require cleanup outside the app.

## Project history

Open **Project & build settings** beside Compile (also in Tools) to rename your project, choose its main document, select Standard / Quick preview / Final document, or enable auto-compile. Auto-compile is off by default; when enabled it waits 1.2 seconds after edits and pauses during setup, pending AI proposals, history review and Git operations. Quick preview skips bibliography and can leave unresolved references; Final runs bounded extra passes. Recipes never run custom shell commands.

Open **Version history → Compare** to inspect a snapshot against current files. Restore one changed region or select whole files, including binary assets. Each restore first saves a safety snapshot. Other current edits remain intact. Large differences may appear as one grouped change; the preview limit does not truncate restored content. Find/Replace now marks every nonempty match and highlights the active one.

[Installation](../README.md#install-vezquill) · [Paper review](PAPER_REVIEW_GUIDE.md) · [Verification](QA_REPORT.md)
