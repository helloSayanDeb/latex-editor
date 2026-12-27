Vezquill 2.0.10 Build 8 improves paper browsing, PDF previews and keyboard navigation.

## Build 8

- Browse Documents in Columns or Gallery view. Select a paper and press Space for Quick Look.
- Keep the full paper preview when compiling a chapter. Failed thumbnail uploads retry automatically.
- Search Settings, keep search terms when switching to Documents and reach more controls on small screens.
- See a countdown after stopping the server or requesting uninstall. Retry mistyped deletion confirmations.
- Explore the updated guide, FAQs and changelog. Phones and tablets now show desktop installation requirements.

## Download Vezquill 2.0.10

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.10/Vezquill-2.0.10-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.10/Vezquill-2.0.10-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.10/Vezquill-2.0.10-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup requires internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later with npm.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.10/SHA256SUMS.txt) · [Installation guide](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.10/README.md#install-vezquill)

## Upgrading

Save open papers and back up your projects. In the local dashboard, select **Check for updates**. Choose **Install published build** on the original 2.0.10 dashboard or **Update now** on 2.0.9. Keep the tab open during the restart. Future builds appear under **Install latest fixes**.

## Verification

Build 8 passed all 30 QA groups, production build, TypeScript and ESLint on Windows x64. The additional thumbnail retention test passed. Native macOS, Linux and Windows ARM64 installs and an in-place upgrade from Build 7 were not tested in this run.

[QA report](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.10/docs/QA_REPORT.md) · [Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.9...v2.0.10)
