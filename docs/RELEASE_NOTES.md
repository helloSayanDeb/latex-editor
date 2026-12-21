Vezquill 2.0.9 makes Windows setup easier to resume and checks that a replacement server can start before committing a managed update.

## What's new

- **Smaller desktop packages.** The terminal installer and release downloads use the same platform files. Tests, developer tools and GitHub workflows remain available in the full source ZIP and Git clone.

- **Mac launcher.** Open Vezquill from Spotlight or Finder after setup.
- **Simpler uninstall.** Select **Uninstall and keep my work**, **Remove everything** or **Cancel** on standard Windows, macOS and Linux installations. Permanent deletion of papers and saved chats requires typing `DELETE`.
- **Table paste.** Paste LaTeX source without a table prompt. Convert spreadsheet data with standard LaTeX rules or opt into `booktabs`. Undo restores the pasted text.

- **Resume setup.** Rerun the installer after an interruption. Windows setup can resume partial Node.js downloads, verify the completed archive, and recover a missing setup file without discarding saved papers.
- **Safer updates.** Managed installations check recorded source files before launch. The updater tests the new server on a temporary loopback port and restores the previous build if that check fails.
- **Clearer runtime selection.** Windows setup reports multiple Node installations and looks for a compatible runtime with npm.
- **Workspace safeguards.** Template imports enforce expanded file size limits. ZIP exports reject duplicate filenames. Compiler logs have a read limit, and Git operations protect project metadata.
- **Editor fixes.** Assist retains per-provider timeouts, the Problems panel follows the selected filter, and PDF preview disables XFA forms.

## Download Vezquill 2.0.9

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.9/Vezquill-2.0.9-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.9/Vezquill-2.0.9-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.9/Vezquill-2.0.9-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup requires internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later with npm.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.9/SHA256SUMS.txt) · [Installation guide](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.9/README.md#install-vezquill)

## Upgrading from 2.0.8

Save open papers and back up your projects. In the local dashboard, select **Check for updates**, then **Update now**. If Windows setup stopped before the dashboard opened, rerun the Windows bootstrap from the installation guide.

## Verification

Windows x64 passed 30 QA groups and browser paste checks. It generated PDFs with pdfLaTeX, XeLaTeX and LuaLaTeX using an existing private MiKTeX installation. Native macOS and Linux installations were not tested.

[QA report](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.9/docs/QA_REPORT.md) · [Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.8...v2.0.9)
