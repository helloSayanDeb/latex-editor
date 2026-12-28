Vezquill 2.0.11 Build 1 delivers a major Liquid Glass UI revamp across the `/vezquill` workbench, local dashboard, and public website alongside performance, accessibility, overlay-stacking, and Crawl4AI reliability fixes.

## Highlights

- **Liquid Glass UI revamp & restored blur:** Fixed `-webkit-backdrop-filter` ordering across all stylesheets so LightningCSS/Turbopack preserves real frosted blur on the workbench topbar, menus, modals, local dashboard, and public website header.
- **Workbench alignment & responsiveness:** Unified all four pane headers (`Explorer`, `Editor`, `PDF preview`, `Assist`) to `46px`, removed the double highlight behind active tabs, moved **Toggle fullscreen** to the topbar, shortened the docked `Assist` title, switched `NumberStepper` inputs to `Inter` (`tabular-nums`), added `10px` spacing below the `Explorer` hairline, refreshed borderless file rows and rounded `Git` pills, and kept topbar/status layouts clean from `320px` to `1440px`.
- **Zero overlapping overlays:** Coordinated `English spelling`, `Quick-AI pill`, `Find & Replace`, and `PDF zoom` with proper z-index layering and mutual dismissal, equalized spelling arrow pills, and ignored LaTeX `[htbp]` / `{lc}` syntax in spell checking.
- **Refreshed modals & panels:** Polished **AI Chat History**, **Assistant settings**, **MissingPackages**, **Paper tools**, **Visual Table Generator**, **Symbol Palette**, **Build settings**, **Vezquill Setup**, and **Crawl4AI Setup Guide** (manual steps collapsed by default with fixed flex scrolling).
- **Crawl4AI & backend fixes:** Fixed `uninstall-local` confirmation (`confirm: true`), parent state reset after stop/remove, Windows case-insensitive installation-record validation, direct-server setup acknowledgement (`PROCESS_RUN_ID`), bot-challenge filtering, and Web Research prompt guidance.
- **Public website performance & accessibility:** Added `role="region"` to the live PDF preview, raised contrast on inactive/meta labels, switched progress animations to GPU-composited `scaleX`, paused off-screen SVG/interval animations, removed duplicate `<link rel="icon">` and eager prefetch churn, added `COOP` and cacheable public CSP (keeping strict nonce CSP locally), and added modern `browserslist` targets.

## Download Vezquill 2.0.11

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/Vezquill-2.0.11-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/Vezquill-2.0.11-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/Vezquill-2.0.11-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup requires internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later with npm.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/SHA256SUMS.txt) · [Installation guide](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.11/README.md#install-vezquill)

## Upgrading

Save open papers and back up your projects. In the local dashboard on `v2.0.10`, select **Check for updates** and click **Update now**. Keep the tab open during the restart.

## Verification

- Verified `python -m py_compile scripts/crawl4ai-bridge.py`, `npx tsc --noEmit` (0 errors), `npm run lint` (0 errors/warnings), and `npm run build` (30/30 routes).
- Verified `TOTAL_BACKDROP_ORDER_BUGS=0` across `src/**/*.css` and live computed `backdropFilter` blur on `/vezquill`, `/`, and `/?showcase`.
- Verified Playwright suites (`controls`, `workspace`, `interaction`, `productivity`, `ai`, `ai-chat-history`, `context-menu`, `major`, `dashboard-update`) plus targeted overlap, Explorer/Git, Crawl4AI collapse/scroll, and public-site checks.
- Not verified in this run: native TeX compilation suites (`quality`, `build-history`, `studio`) without a system TeX distribution, native macOS/Linux/Windows ARM64 installs, and pre-existing `library-browser-tests.cjs` `.doc-list:not(.tiles)` expectation (Finder defaults to `small` tile view since Build 8).

[Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.10...v2.0.11)
