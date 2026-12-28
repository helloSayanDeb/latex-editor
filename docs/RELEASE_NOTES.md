Vezquill 2.0.11 Build 4 fixes Crawl4AI lifecycle/token handling, adds direct chat URL extraction for local Web research, upgrades mobile/narrow-screen layouts (including a single-line status pill popover and mobile Finder slide-over drawer), makes `Packages & notifications` full clickable toggle cards, and flushes the outer topbar when Floating Glass Islands is turned off.

## What's new in Build 4

- **Crawl4AI lifecycle & token fixes:** Forwarded `onDisconnected` inside `Crawl4AIGuideModal` so removing or stopping Crawl4AI clears tokens and Web research state immediately (plus removes stale `localStorage` crawler fields on uninstall), added live removing/stopping progress banners without leaving the old `100%` install bar behind, reverted unsaved crawler state on **Discard**, unlocked **Save AI Settings** when LM Studio/Ollama is offline, replaced **Generate** with **Rotate & restart bridge** on the managed `:8769` bridge (keeping **Generate** for custom/Docker endpoints), wrapped narrow Settings token rows, and clarified `401` token-mismatch errors in `scripts/crawl4ai-bridge.py`.
- **AI Web Research chat URLs:** When **Web research** is on for a local model, public HTTPS URLs pasted directly in the chat prompt are extracted, validated with `reviewURL`, merged with Assistant settings URLs (up to 20), and crawled directly — non-HTTPS or private/loopback links are skipped with a brief note.
- **Settings & flush/stacked layout polish:** Converted **Packages & notifications** options into full clickable mutually exclusive toggle cards, added `14px` top padding inside Crawl4AI manual setup instructions, made the outer workbench topbar and status bar flush when **Floating glass islands** is OFF (inner buttons stay rounded pills), and added the matching open gap between stacked Editor and PDF islands at narrow widths.
- **Mobile & narrow-screen overhaul (`375px` / `746px`):** Turned the bottom status bar into a crisp single-line pill with a floating details popover (`Ln/Col`, word goal, engine, build status, local compilation, Zen), kept the compact dashboard back link visible at `375px`, prevented clipped header dropdown menus on mobile, improved mobile Settings/Snapshot/Explorer padding, and moved Finder's mobile sidebar behind a left hamburger slide-over drawer.

## Highlights from Builds 1–3

- **Build 3:** Promoted detached **Floating Glass Islands** as the default `/vezquill` workbench layout with a live **Settings → TeX Engines & Appearance → Appearance** toggle back to the classic flush layout (`vezquill_workbench_layout`).
- **Build 2:** Rounded all five dashboard maintenance modals (`999px` pills + stacked update cards), tightened the scrolled website mobile drawer gap to `10px` with a morphing two-bar menu button and spring animation, fixed `BAD_BF=0` `-webkit-backdrop-filter` ordering across all stylesheets, spaced `.pdf-page-count` in split view, and fixed `tests/library-browser-tests.cjs` for Finder's `small` grid default.
- **Build 1:** Major Liquid Glass revamp across `/vezquill`, local dashboard, and public website; aligned all four pane headers to `46px`; coordinated floating popovers and z-index stacking; refreshed modals/panels; and upgraded public website performance & accessibility.

## Download Vezquill 2.0.11

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/Vezquill-2.0.11-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/Vezquill-2.0.11-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/Vezquill-2.0.11-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup requires internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later with npm.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.11/SHA256SUMS.txt) · [Installation guide](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.11/README.md#install-vezquill)

## Upgrading

Save open papers and back up your projects. On a managed **v2.0.11 · Build 1–3** install, select **Check for updates** and click **Install latest fixes**. On `v2.0.10`, select **Check for updates** and click **Update now**. Keep the tab open during the restart.

## Verification

- Verified `python -m py_compile scripts/crawl4ai-bridge.py`, `BAD_BF=0` across `src/**/*.css`, `npx tsc --noEmit` (0 errors), `npm run lint` (0 errors/warnings), and `npm run build` (30/30 routes).
- Verified isolated `127.0.0.1:2304` Playwright checks and screenshots across `375×920`, `746×920`, and `1440×900`: flush outer topbar, stacked split gap, single-line status pill + details popover, visible `375px` dashboard icon, unclipped header dropdown, mobile Finder hamburger drawer, `Packages & notifications` clickable toggle cards, Crawl4AI manual padding, and `onDisconnected` / offline `Save AI Settings` flows.
- Passed `tests/library-browser-tests.cjs` (Finder & academic tools). Previously verified all three native TeX suites (`quality`, `build-history`, `studio`) against live MiKTeX 26.5 Portable on Build 1.

[Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.10...v2.0.11)
