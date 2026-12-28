Vezquill 2.0.11 Build 3 makes detached **Floating Glass Islands** the default `/vezquill` workbench layout and adds a live **Settings → TeX Engines & Appearance → Appearance** toggle to switch back to the classic flush non-island workspace anytime.

## What's new in Build 3

- **Floating Glass Islands (default workbench layout):** Detached `18px` rounded translucent glass panels for **Explorer**, **Editor**, **PDF preview**, and **Assist** separated by uniform `10px` open gutters (`6px` / `14px` on `<=768px`), hovering alongside a floating `999px` pill topbar, floating pill status dock, open-gutter glowing divider handle, and unclipped floating popovers.
- **Classic layout toggle:** Added **Floating glass islands** under **Settings → TeX Engines & Appearance → Appearance** (enabled by default, persisted in `localStorage` under `vezquill_workbench_layout`, synced live across tabs). Turning it off restores the classic flush workspace layout instantly with no reload required.
- **Zero-flash SSR scoping:** Scoped island styles to `html:not([data-workbench-layout='flush'])` so default users see the glass islands immediately on first paint while honoring `prefers-reduced-transparency`.

## Highlights from Build 2

- **Dashboard maintenance modals:** Upgraded **Updates & repair** with stacked status cards and rounded every action button, input, and dropdown trigger/menu across all five maintenance modals into matching `999px` pills and Liquid Glass sheets.
- **Public website mobile drawer:** Tightened the scrolled floating mobile drawer gap from `22px` to `10px` below the pill header, added a morphing two-bar menu icon, smooth open/close spring and scroll-morph transitions, staggered row reveals, and `Escape` dismissal.
- **Backdrop-filter ordering, PDF toolbar & tests:** Fixed all remaining `-webkit-backdrop-filter` ordering (`BAD_BF=0`), prevented `.pdf-page-count` from crowding `ZoomOut` in split view, documented public Crawl4AI v0.9.0+ `/health` checks, and fixed `tests/library-browser-tests.cjs` for Finder's `small` grid default.

## Highlights from Build 1

- **Liquid Glass UI revamp & restored blur:** Fixed `-webkit-backdrop-filter` ordering across stylesheets so LightningCSS/Turbopack preserves real frosted blur on the workbench topbar, menus, modals, local dashboard, and public website header.
- **Workbench alignment & zero overlapping overlays:** Unified all four pane headers (`Explorer`, `Editor`, `PDF preview`, `Assist`) to `46px`, moved **Toggle fullscreen** to the topbar, coordinated `English spelling`, `Quick-AI pill`, `Find & Replace`, and `PDF zoom`, and kept responsive layouts clean down to `320px`.
- **Refreshed modals & Crawl4AI/backend fixes:** Polished **AI Chat History**, **Assistant settings**, **MissingPackages**, **Paper tools**, **Visual Table Generator**, **Symbol Palette**, **Build settings**, **Vezquill Setup**, and **Crawl4AI Setup Guide**; fixed `uninstall-local` confirmation, Windows case-insensitive installation-record checks, and direct-server acknowledgement.
- **Public website performance & accessibility:** Added `role="region"` to the live PDF preview, WCAG contrast upgrades, GPU `scaleX` progress bars, off-screen animation pausing, `COOP` + cacheable public CSP, and modern `browserslist` targets.

## Download Vezquill 2.0.11

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/Vezquill-2.0.11-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/Vezquill-2.0.11-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/Vezquill-2.0.11-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup requires internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later with npm.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/SHA256SUMS.txt) · [Installation guide](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.11/README.md#install-vezquill)

## Upgrading

Save open papers and back up your projects. On a managed **v2.0.11 · Build 1 or Build 2** install, select **Check for updates** and click **Install latest fixes**. On `v2.0.10`, select **Check for updates** and click **Update now**. Keep the tab open during the restart.

## Verification

- Verified `BAD_BF=0` across `src/**/*.css`, `npx tsc --noEmit` (0 errors), `npm run lint` (0 errors/warnings), and `npm run build` (30/30 routes).
- Visually verified default **Floating glass islands** mode, the **Settings → Appearance → Floating glass islands** switch, and live switching to/from **Classic flush** mode (plus reload persistence) on an isolated `127.0.0.1:2304` preview server.
- Previously verified all three native TeX suites (`quality`, `build-history`, `studio`) against MiKTeX 26.5 Portable on Build 1 and `tests/library-browser-tests.cjs` on Build 2.

[Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.10...v2.0.11)
