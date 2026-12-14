Vezquill 2.0.5 makes it easier to move between a paper and the library, check local storage and read release notes without leaving the workspace.

- **Documents.** The dashboard shows four recent papers. Open **Browse all documents** for list and grid views, nested folders, drag-and-drop and multi-select.
- **Paper management.** Rename a paper inline, create numbered copies or move a selection to the recycle bin. Restore papers with their history or permanently delete them after confirmation.
- **Editor.** LaTeX commands, the quill and the dashboard illustration follow the selected accent. The active tab uses text emphasis. The command palette remains available from the top bar and Ctrl/Cmd + Shift + P.
- **Return to your library.** Select the Vezquill logo to save pending edits and open the dashboard in the same tab. If saving fails, the editor stays open.
- **Workspace controls.** Dropdowns support keyboard navigation and show which option is selected. The dashboard remembers your accent, and project filters have a clear action.
- **Diagnostics.** See compiler detection, workspace size and free disk space at a glance. A JSON export is available for technical support.
- **Release notes.** Read headings, lists, links and download tables directly in the dashboard.
- **Layout and accessibility.** Backup controls, paper actions and journal presets have more consistent spacing. Escape closes the template dialogs, and the PDF layout switch fits narrow screens.

## Download Vezquill 2.0.5

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.5/Vezquill-2.0.5-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.5/Vezquill-2.0.5-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.5/Vezquill-2.0.5-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup needs internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later and npm.

Choose **Install and run**, then select a TeX distribution or continue in editing-only mode. Keep the terminal open while Vezquill runs at `http://127.0.0.1:2303/`.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.5/SHA256SUMS.txt) · [Installation guide](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.5/README.md#install-vezquill)

## Upgrading from 2.0.4

**Already using 2.0.5?** This refresh keeps the same version number. Save your papers, stop the local server and choose **Reinstall latest** in managed setup to rebuild from the main branch. The dashboard only offers updates for higher version numbers.

Save open papers in every tab. In a managed installation, choose **Check for updates** on the local dashboard, then **Update now**. Follow the terminal and reopen Vezquill when the update completes. Papers, settings and installed compilers stay in place.

## Verification

All 33 QA groups passed on Windows x64. Native PDF tests covered pdfLaTeX, XeLaTeX and LuaLaTeX. Native macOS and Linux installations were not tested.

[QA report](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.5/docs/QA_REPORT.md) · [Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.4...v2.0.5)
