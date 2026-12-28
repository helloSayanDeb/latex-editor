Vezquill 2.0.11 Build 5 polishes Zen mode framing, mobile/narrow-screen layouts across `/vezquill`, the local dashboard, Finder (**Documents**), **Vezquill Settings**, **Project Snapshots**, **Problems**, and the **Crawl4AI Setup Guide**, down to `360px` viewports.

## What's new in Build 5

- **Workbench Zen, overlays & modals:** Framed distraction-free Zen focus mode cleanly with island gutters so rounded glass corners never clip at viewport edges, prevented the **Problems** popover's **Compile details** pill from wrapping/overflowing, stacked **Project Snapshots** row actions cleanly onto a right-aligned second row on narrow phones, made mobile **Explorer** and **Vezquill Assist** mutually exclusive below `1040px`, and gave mobile **Explorer** an opaque obsidian drawer (`rgba(15, 16, 22, 0.96)` + `overflow: hidden`) so the Git tab never washes out over white PDF pages.
- **Compact `/vezquill` header (`<=620px`):** Placed the **Vezquill** mark, expanding project pill, **Tools**, **History**, **Fullscreen**, and **Assist** cleanly on row 1, with the **Sidebar** toggle directly beneath the logo, an expanding **Search** pill across the center, and **Compile** directly left of the **Editor | Split | PDF** view switcher on row 2.
- **Dashboard mobile header, search & `360px` dock:** Compacted **Documents** into a circle icon button right of **Vezquill** on row 1, hid native scrollbars and balanced the four scope tabs on row 2, expanded the **Recent papers** search bar with Grid/List flush right, and tightened the bottom floating dock (`New` label + compact spacing) to fit cleanly inside `360px` screens.
- **Finder, Settings & Crawl4AI mobile polish:** Replaced the bulky mobile Finder header capsule with a clean hamburger + `Documents` + history + circle close row, full-width Search, and right-aligned view switcher; added `8px` top/bottom/left floating margins on the mobile Library drawer; stacked **Columns** and **Gallery** inspectors vertically with readable font sizes; fixed the `220px` vertical flex-basis gap in mobile **Vezquill Settings** rows; and moved the **Crawl4AI Setup Guide** close button to the top-right corner with `Re-check` aligned flush right beneath the tabs.

## Highlights from Builds 1–4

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

Save open papers and back up your projects. On a managed **v2.0.11 · Build 1–4** install, select **Check for updates** and click **Install latest fixes**. On `v2.0.10`, select **Check for updates** and click **Update now**. Keep the tab open during the restart.

## Verification

- Verified `python -m py_compile scripts/crawl4ai-bridge.py`, `BAD_BF=0` across `src/**/*.css`, `npx tsc --noEmit` (0 errors), `npm run lint` (0 errors/warnings), and `npm run build` (30/30 routes).
- Verified isolated `127.0.0.1:2304` Playwright checks and screenshots across `375×920`, `746×920`, and `1440×900`: flush outer topbar, stacked split gap, single-line status pill + details popover, visible `375px` dashboard icon, unclipped header dropdown, mobile Finder hamburger drawer, `Packages & notifications` clickable toggle cards, Crawl4AI manual padding, and `onDisconnected` / offline `Save AI Settings` flows.
- Passed `tests/library-browser-tests.cjs` (Finder & academic tools). Previously verified all three native TeX suites (`quality`, `build-history`, `studio`) against live MiKTeX 26.5 Portable on Build 1.

[Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.10...v2.0.11)
