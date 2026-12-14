Vezquill 2.0.4 brings project management, citation checks and backups into the local workspace. Pick up a draft from the dashboard, jump from a citation to its source and check a paper before submission.

- **Project library.** Organize papers with folders, tags and favorites. Archive finished work or recover a deleted project with its snapshots from the recycle bin.
- **Paper tools.** Find duplicate bibliography keys, unused citations and broken references. Import BibTeX from a DOI through Crossref or paste an entry offline.
- **Backups and recovery.** Choose a folder for scheduled ZIP exports in supported browsers. Backups run while the tab stays open. Snapshots and reviews stay in the local library.
- **Compilation.** Review missing packages together and approve a single installation. Navigate between source and PDF with SyncTeX in pdfLaTeX, XeLaTeX and LuaLaTeX.
- **Maintenance.** Check for stable releases from the dashboard. Managed installations verify the download and build the update separately before switching versions.

## Download Vezquill 2.0.4

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.4/Vezquill-2.0.4-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.4/Vezquill-2.0.4-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.4/Vezquill-2.0.4-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup needs internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later and npm.

Choose **Install and run**, then select a TeX distribution or continue in editing-only mode. Keep the terminal open while Vezquill runs at `http://127.0.0.1:2303/`.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.4/SHA256SUMS.txt) · [Installation guide](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.4/README.md#install-vezquill)

## Upgrading from 2.0.3

Save open papers and stop the local server. On a managed 2.0.3 installation, **Reinstall latest** follows the main branch. For this exact version, extract the 2.0.4 download into a separate folder. Back up projects before switching folders.

## Verification

Windows x64 passed 32 regression checks and PDF compilation with all three engines. Native macOS and Linux installations were not tested.

[QA report](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.4/docs/QA_REPORT.md) · [Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.3...v2.0.4)
