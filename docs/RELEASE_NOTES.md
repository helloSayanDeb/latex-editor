Vezquill 2.0.11 Build 13 hardens web research evidence gating (rejecting HTTP errors, soft 404s, login walls, and detecting DuckDuckGo challenge pages), eliminates `WEB_RESEARCH_STATUS` answer leaks, simplifies the Assist composer and Global Settings → AI consolidation, and hardens Edit target retention and in-memory credential isolation.

## What's new in Build 13

- **Evidence integrity:** Rejects HTTP `>= 400`, soft 404s, and login/challenge walls before assigning evidence IDs in both bridge and server, reports DuckDuckGo anti-bot challenges explicitly as `search-failed`, and records sanitized `rejectionCounts` / `httpOutcomes`.
- **No internal marker leaks:** Replaces `WEB_RESEARCH_STATUS=` prompt tokens with natural instructions and strips echoed internal markers outside fenced code blocks in streaming, visible text, Copy, Insert, and saved history.
- **Composer, Settings & Edit/credential hardening:** Removes duplicate starter rows and Shuffle, moves current-chat Write/URL options into Global Settings → AI portal without clobbering overrides on unrelated saves, keeps one provider badge and compact resolver-derived context summary, compacts narrow code-block menus, retains authorized Edit targets on blur, normalizes and isolates memory-only credentials by provider and endpoint, and adds `firstAnswerMs`/`completionMs`/`reasoningChars` stream timing metadata.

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
