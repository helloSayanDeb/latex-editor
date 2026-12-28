Vezquill 2.0.11 Build 2 polishes the five local dashboard maintenance modals, the public website scrolled mobile menu drawer, split-view PDF toolbar spacing, and library test coverage on top of the Build 1 Liquid Glass revamp.

## What's new in Build 2

- **Dashboard maintenance modals:** Upgraded **Updates & repair** with stacked status cards and rounded every action button, input, and dropdown trigger/menu across all five maintenance modals (**Updates & repair**, **Backups & packages**, **Diagnostics & storage**, **Storage & privacy**, and **Uninstall Vezquill**) into matching `999px` pills and Liquid Glass sheets.
- **Public website mobile drawer:** Tightened the scrolled floating mobile drawer gap from `22px` to `10px` below the pill header, added a morphing two-bar menu icon, smooth open/close spring and scroll-morph transitions, staggered row reveals, and `Escape` dismissal.
- **PDF toolbar & Crawl4AI check:** Stopped `.pdf-page-count` from crowding `ZoomOut` in split view, verified Crawl4AI v0.9.0+ `/health` is intentionally public (bearer token required on `/crawl` and `/md`), and added an inline code comment documenting that contract.
- **Responsive & test fixes:** Verified `/vezquill` header fits cleanly with zero horizontal overflow at `480px` and `620px`, and updated `tests/library-browser-tests.cjs` for the Finder `small` grid default.

## Highlights from Build 1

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

Save open papers and back up your projects. On a managed **v2.0.11 · Build 1** install, select **Check for updates** and click **Install latest fixes**. On `v2.0.10`, select **Check for updates** and click **Update now**. Keep the tab open during the restart.

## Verification

- Verified `npx tsc --noEmit` (0 errors), `npm run lint` (0 errors/warnings), `npm run build` (30/30 routes), and `TOTAL_BACKDROP_ORDER_BUGS=0` across `src/**/*.css`.
- Visually verified all five dashboard maintenance modals, scrolled mobile drawer (`10px` gap + morphing animation), `480px`/`620px` `/vezquill` header fit, `SnapshotComparison`, populated `AI Chat History`, `WorkbenchTools`, and `GitRemote` on an isolated Build 2 preview server.
- Previously verified all three native TeX suites (`quality`, `build-history`, `studio`) against live MiKTeX 26.5 Portable on `v2.0.11 · Build 1`; Build 2 modifies only CSS/mobile-drawer chrome, a test assertion, and version/docs metadata.

[Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.10...v2.0.11)
