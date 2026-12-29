Vezquill 2.0.11 Build 15 applies the Build 6–14 `/grill-me` design audit: mirrored **Project | Sliders** pill (visible on mobile too), narrower-pane PDF toolbar keeping key icons visible, restored mobile Finder green/yellow dots with right-aligned opaque custom `<Dropdown>` and no mobile bulk-actions `⋯`, centered Dashboard **Preview anyway** card with skeleton loading placeholders, a single-row Assist footer with inline **Message only** pill, **StatusBar** slide-up save toasts, consolidated **Global Settings → AI** (`Preview source to share` + `Compiler repair pipeline` + single-row desktop `FORMAT` pills + dead legacy inline panel removed).

## What's new in Build 15

- **Workbench header & PDF toolbar:** Extra left padding before the wordmark; **Project** pill on the left with a floating circular **Project & build settings** button on the right (desktop + mobile); narrow PDF panes hide `PDF preview` text and the zoom `%` readout while keeping the chip icon, `Δ`, `Dark paper`, `-`/`+`, Fit width/page, and Download visible (`⋯` left-aligned only at ultra-narrow widths `<= 330px`).
- **Finder & Dashboard:** Restores mobile Finder's signature green/yellow dot toggle; replaces native `<select>` with a right-aligned opaque custom `<Dropdown>`; removes the mobile `⋯` bulk-actions overflow menu; restores the centered **Preview anyway** mobile guard with landscape+portrait guidance; replaces bare loading text with skeleton paper cards inside `.dash-content-slot`.
- **Assist, Settings & toasts:** Moves the compact **Message only** pill (with sliders icon) into the empty gap between the Web globe and **Saved / Temp** for a single-row footer; moves **Preview source to share** and **Compiler repair pipeline** into **Global Settings → AI**; improves label-to-pill spacing and keeps all 8 `FORMAT` pills on 1 desktop row; removes ~23 KB of dead legacy inline settings fallback code; and moves save toasts out of Assist's header into the empty middle of **StatusBar** (brief bottom overlay on narrow/mobile screens).

## Highlights from Builds 1–14

- **Build 14:** Context popover parity, short-landscape chat space recovery (`667×375`), 192-case 4-provider browser matrix, code-action verification, multi-context 100K benchmarks, and disposable upgrade/rollback/uninstall verification.

## Highlights from Builds 1–13

- **Build 13:** HTTP `>= 400`, soft-404, login-wall, and DuckDuckGo challenge gating; `WEB_RESEARCH_STATUS` removal and out-of-fence marker stripping; consolidated Global Settings → AI portal; retained Edit targets; endpoint-normalized credential isolation; stable per-chat starters and `followUpSuggestions` enforcement.

## Highlights from Builds 1–12

- **Build 12:** Grouped 7-section AI Settings, collapsed advanced controls, safe legacy preference migration, and 48-config matrix verification.

## Highlights from Builds 1–11

- **Build 11:** Bounded full-content reading (up to 250K chars), model-aware context budgeting, adaptive parallel research workers (`Auto / Sequential / Balanced / Maximum`), expandable progress/cancel UI, and long-document writing pipeline.

## Highlights from Builds 1–10

- **Build 10:** Query planner, canonical URL deduplication, entity/domain relevance filtering, citation audit, reviewed BibTeX, distinct external-search status feedback, and explicit external-search labeling on local models.

## Highlights from Builds 1–9

- **Build 9:** **Write** mode with collapsible LaTeX/BibTeX options, refined composer (`Ask / Write / Edit`, icon-only Web globe, `Saved / Temp`, inline sparkle quick prompts), 48 curated starters with shuffle, and single-response follow-ups.

## Highlights from Builds 1–8

- **Build 8:** Unified `resolveAssistantContext` resolver, **Automatic** source sharing, removable context chips, confirmation before scope expansion, and sticky per-block **Copy code** / **Insert** controls with overflow actions.

## Highlights from Builds 1–7

- **Build 7:** Release metadata validation (`tools/release/validate.cjs`, `guarded-tag.cjs`), aligned **Uninstall selectively** / **Remove everything** copy, deterministic project-named **Sample preview** covers, Safari `-webkit-backdrop-filter` prefixes, responsive stabilization across `320×568` through `1440×900`, and deterministic welcome-modal browser checks.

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
