Vezquill 2.0.11 Build 7 stabilizes release metadata validation, aligns selective/clean uninstall guidance across the app and docs, fixes the responsive UI regressions observed in Build 6 across phones/tablets/laptops, replaces identical placeholder covers with deterministic project-named **Sample preview** artwork, and fixes the remaining Safari backdrop-filter prefixes and browser-test welcome race.

## What's new in Build 7

- **Release integrity & guarded tags:** Added `tools/release/validate.cjs` (hooked into `tools/release/build.cjs`) and `tools/release/guarded-tag.cjs` to verify `package.json` version/build, resolved tag commit, `START-HERE.txt` revision/build, `.vezquill-source.sha256`, `SHA256SUMS.txt`, GitHub digests, and `(Build N)` labels, plus `tests/release-validation-tests.cjs` in `npm run qa`. Also added a defensive downgrade guard inside `stageReleaseFromAsset` (`scripts/maintenance.cjs`).
- **Uninstall copy alignment:** Replaced outdated **Uninstall and keep my work** references in `Dashboard.tsx`, `DashboardModals.tsx`, `README.md`, and `src/lib/site-data.ts` with **Uninstall selectively** and an explicit description of everything **Remove everything** permanently deletes.
- **Responsive UI & accessibility:** Reserved dashboard dock clearance at `1280×720`, balanced 1–2 paper grids, boosted secondary contrast and concealed native scrollbars while preserving keyboard scrolling, split mobile archive status cleanly, kept Editor & PDF side-by-side at `667×375`, moved narrow PDF controls into the overflow menu at `320px`, kept Quick Look actions on one line at `360px` with an actionable empty state, enlarged mobile hit areas toward `40–44px`, simplified Finder mobile header/footer/selection/view controls (adding a `PanelLeft` sidebar icon and removing duplicate **Library** headings), auto-scrolled active Settings tabs into view with an edge fade, compacted the AI assistant footer on narrow screens, and unified small-screen welcome guidance (`MobileWelcome`).
- **Sample previews & Safari glass:** Added `src/lib/sample-cover.ts` for deterministic, project-named **Sample preview** covers across Dashboard, Finder, and Quick Look (replaced strictly by real compiled full-document previews). Added `-webkit-backdrop-filter` before `backdrop-filter` in `src/app/build8.css`, `src/app/premium.css`, and `src/app/workspace.css`.
- **Deterministic first-run browser test:** Fixed the welcome modal race in `tests/library-browser-tests.cjs` by awaiting `/api/system` before asserting/dismissing **Welcome to Vezquill**.

## Highlights from Builds 1–6

- **Build 6:** Dashboard tablet vs phone breakpoints (`541px–860px` vs `<=540px`), Apple-aligned `<=620px` `/vezquill` header with mirrored `128px` right-column capsules, universal Explorer toggle, single-row mobile **Problems** and **Project Snapshots** headers, translucent Explorer glass drawer with slide-in motion, mobile Finder dots, and **Uninstall selectively** / **Remove everything** (`-B` / `PYTHONDONTWRITEBYTECODE=1`).

- **Build 5:** Framed Zen focus mode inside Floating Glass Islands gutters, mutually exclusive mobile **Explorer**/**Assist** overlays below `1040px`, `360px` bottom dock fit, Finder stacked **Columns**/**Gallery** inspectors, fixed `220px` vertical Settings flex-basis gap, and Crawl4AI top-right close / right-aligned **Re-check**.

- **Build 4:** Crawl4AI `onDisconnected` callback forwarding, live Remove/Stop progress, Discard rollback, offline local-LLM **Save AI Settings** unlock, **Rotate & restart bridge** vs custom **Generate token**, `401` token-mismatch errors, direct HTTPS URL extraction for Web research, clickable **Packages & notifications** cards, flush outer topbar/status bar when Islands is OFF, single-line status pill + popover, and Finder mobile drawer.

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

Save open papers and back up your projects. On a managed **v2.0.11 · Build 1–5** install, select **Check for updates** and click **Install latest fixes**. On `v2.0.10`, select **Check for updates** and click **Update now**. Keep the tab open during the restart.

## Verification

- Verified `python -m py_compile scripts/crawl4ai-bridge.py`, `BAD_BF=0` across `src/**/*.css`, `npx tsc --noEmit` (0 errors), `npm run lint` (0 errors/warnings), and `npm run build` (30/30 routes).
- Verified isolated `127.0.0.1:2304` Playwright checks and screenshots across `375×920`, `746×920`, and `1440×900`: flush outer topbar, stacked split gap, single-line status pill + details popover, visible `375px` dashboard icon, unclipped header dropdown, mobile Finder hamburger drawer, `Packages & notifications` clickable toggle cards, Crawl4AI manual padding, and `onDisconnected` / offline `Save AI Settings` flows.
- Passed `tests/library-browser-tests.cjs` (Finder & academic tools). Previously verified all three native TeX suites (`quality`, `build-history`, `studio`) against live MiKTeX 26.5 Portable on Build 1.

[Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.10...v2.0.11)
