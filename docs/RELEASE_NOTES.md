Vezquill 2.0.11 Build 6 refines tablet vs phone breakpoints across the dashboard, Finder (**Documents**), and `/vezquill` header, keeps **Problems** and **Project Snapshots** headers single-row on narrow phones, restores translucent rounded **Explorer** drawers with left-to-right slide-in motion, and introduces macOS-style traffic dots on mobile Finder.

## What's new in Build 6

- **Dashboard tablet vs phone scaling:** Tablets (`541px–860px`, including iPad Mini) now retain the full **Documents** pill and cap **Search papers** at `260px`; phones (`<=540px`) keep the compact circle **Documents** icon and full-width search.
- **Centered `<=620px` `/vezquill` header & universal Explorer toggle:** Redesigned the `<=620px` header with Apple-aligned mirrored geometry (`18px` outer radius, generous `14px` left logo breathing room with unclipped amber stroke, aligned full-width project & search pills, and matching `128px` right-column capsule groups: **Tools/History/Fullscreen + Assist** mirroring **Compile + Editor/Split/PDF**); moved the **Explorer** sidebar toggle permanently beside `main.tex` across all devices without breaking the compact pill file-tab styling.
- **Problems & Project Snapshots mobile rows:** Swapped **Compile details** to a compact icon button below `480px` so the **Problems** header stays on one clean row without stray wrapped `×` icons; kept **Project Snapshots** actions (**Compare**, icon-only **Restore**, delete) side-by-side on row 1 on narrow phones.
- **Explorer glass polish & Finder macOS dots:** Restored Explorer's translucent glass opacity (`var(--vq-island-bg)`), removed the `4px` inner seam so header and **Git** tab hug rounded corners seamlessly, added matching left-to-right slide-in motion (`explorer-panel-enter`), switched mobile Finder (`<600px`) to **Red** (close) + **Green/Yellow** (open/close Library sidebar) dots with zero duplicate `×` icons, and hid secondary **Items/Size/Kind** columns on `600px–960px` so Date and `⋯` never clip.
- **Selective & clean uninstall (`Uninstall selectively` / `Remove everything`):** Launches Crawl4AI's Python bridge with `-B` and `PYTHONDONTWRITEBYTECODE=1` to stop generating `scripts/__pycache__` bytecode; replaces the fixed keep flow with **Uninstall selectively** (multi-select checklist for papers/projects, AI chat history, and app settings, plus `scripts/__pycache__` cleanup without following symlinks and typed `DELETE` confirmation if unchecking papers/chats); and recursively clears the entire managed `source` installation folder (including modified/added files inside it) during **Remove everything**. `bootstrap.ps1` stays strict.

## Highlights from Builds 1–5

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
