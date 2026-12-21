Vezquill 2.0.10 updates private compiler setup and makes it easier to reinstall without losing papers or conversations.

## What's new

- **Dashboard updates.** Only published platform archives with a SHA-256 digest are offered for installation. Unreleased commits can be reviewed without stopping the server.
- **Windows compiler setup.** MiKTeX now uses its official portable installer. Vezquill verifies the installer, removes bundled TeXworks and keeps the compiler private. TinyTeX and TeX Live also use official downloads.
- **Mac installation.** The standard installation keeps the launcher, papers, chats and private tools under `~/Applications/Vezquill/`. Opening the updated setup moves verified legacy tools into that folder. Open the uninstaller from dashboard settings or Finder.
- **Reinstallation.** The macOS and Linux terminal installer recognizes papers and chats kept by the uninstaller. It refuses to merge with unrelated files.
- **Chat recovery.** Repeating an interrupted import preserves distinct conversations that share an ID and skips identical copies.

## Download Vezquill 2.0.10

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.10/Vezquill-2.0.10-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.10/Vezquill-2.0.10-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.10/Vezquill-2.0.10-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup requires internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later with npm.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.10/SHA256SUMS.txt) · [Installation guide](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.10/README.md#install-vezquill)

## Upgrading from 2.0.9

Save open papers and back up your projects. In the local dashboard, select **Check for updates**, then **Update now**. If Windows setup stopped before the dashboard opened, rerun the Windows bootstrap from the installation guide.

## Verification

Windows x64 passed 30 QA groups. Fresh MiKTeX, TinyTeX and TeX Live Minimal installations compiled with all three engines, installed `geometry` on demand and passed removal checks. Native macOS and Linux installations were not tested.

[QA report](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.10/docs/QA_REPORT.md) · [Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.9...v2.0.10)
