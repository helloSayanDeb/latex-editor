Vezquill 2.0.10 Build 6 redesigns the public website and local dashboard, adds Finder-parity document tools and live PDF page-1 thumbnails, and improves uninstall safety.

## Build 6

- **Public website & routes.** Rebuilt the showcase with OS-aware install steps, architectural workflow showcase, interactive live demo, strict desktop context menu, and dedicated `/guide`, `/faqs`, `/changelog`, `/license`, `/privacy`, and `/terms` routes (with permanent redirects from `/troubleshooting`, `/support`, and `/changes`).
- **Local dashboard & Finder.** Rebuilt the local home with Liquid Glass navigation, ambient ruled surface, capped scope previews (`Recent` 6, `Favorites` 5, `Archived` 5, `Recycle bin` 5) with cached compiled PDF page-1 thumbnails, 9 live accent palettes, floating dock tools modals, and `FluidPill` motion.
- **Custom SVG cursors.** Accent-tinted SVG cursors enabled by default on desktop with a toggle in **Settings → TeX & Appearance**.
- **Uninstall safety.** Added a visible 15-second countdown to **Uninstall requested** before attempting to close only the Vezquill tab (leaving **Stop server** at 5 seconds) and preserving the manual fallback command. Typing lowercase `delete` (or any wrong confirmation phrase) now shows a warning and allows unlimited retries instead of closing the terminal, while `Esc` / `Ctrl+C` cancels cleanly.

## Build 5

- Windows x64 setup marks MiKTeX as recommended. Initial package selections remain unchanged.
- Vezquill checks the full list of declared styles in the main preamble in batches of ten. Background alerts distinguish multiple package matches from missing catalog entries.
- The local dashboard shows a ten-second browser notification guide until permission is granted.

- The package countdown now lasts 10 seconds. Automatic recovery recognizes missing font encoding files such as `8r.enc`.

- Assist, Settings and Paper Review keep a valid selection, prefer a running model when available and otherwise wait for a choice.
- Closing the assistant cancels model discovery on the local server. Ollama now reports running models alongside installed ones.
- Assist distinguishes waiting for the first response from generation. Interrupted replies retain partial text. Switching providers restores their saved timeouts.

## Build 4

- Faster TinyTeX and TeX Live searches on Windows, macOS and Linux. File checks run in parallel. A bundled index covers 122 common filenames when the standard 2026 catalog is unavailable locally.
- Updated parse5 to 8.1.1 to address [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84).
- Online package searches now report when TeX Live Manager cannot verify the repository signature because GPG is unavailable.
- The interactive uninstaller keeps its completion summary visible for five seconds.

## Build 3

- TeX Live and TinyTeX reuse recent local catalogs and combine unresolved filenames into one search. Wrapped font metric errors now trigger package recovery.
- When you click **Compile**, unique package matches install after a countdown by default. Choose **Install now** or **Cancel countdown**. Disable automatic installation in **Settings > TeX Engines & Appearance > Packages & notifications**. Only compile trusted documents.
- Enable background notifications for compilation results and package choices. Stop server tries to close only the current tab after five seconds where the browser allows it.

## Build 2

- **Updates.** Compare the installed and published build numbers on the dashboard. For the same version, the updater accepts only a higher build and checks that the verified archive matches its published build number.
- **Windows setup.** Slow MiKTeX downloads get more time while files are still growing. The dashboard opens a visible uninstall window and the uninstaller cleans up Vezquill shortcuts and installation files.
- **Original release.** The [first 2.0.10 build](https://github.com/helloSayanDeb/latex-editor/commit/c7cb375da89debcd5f4ddfb062959d93231391b8) counts as Build 1.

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

## Upgrading

Save open papers and back up your projects. In the local dashboard, select **Check for updates**. Choose **Install published build** on the original 2.0.10 dashboard or **Update now** on 2.0.9. Keep the tab open during the restart. Future builds appear under **Install latest fixes**.

## Verification

Windows x64 passed 30 QA groups. Fresh MiKTeX, TinyTeX and TeX Live Minimal installations compiled with all three engines, installed `geometry` on demand and passed removal checks. Native macOS and Linux installations were not tested.

[QA report](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.10/docs/QA_REPORT.md) · [Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.9...v2.0.10)
