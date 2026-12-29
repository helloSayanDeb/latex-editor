# Vezquill verification

## 2.0.11 Build 15 - Windows x64 - 30 December 2026

Verified locally on `main` (`vezquillBuild: 15`, `version: 2.0.11`) on top of Build 14 (`8823cbb`), incorporating the complete Build 6–14 `/grill-me` design audit, the 5 user-reported visual fixes, dead legacy inline settings removal (~23 KB), mobile `412×914` header alignment fix, and mobile Lighthouse CLS fix.

### Build 15 evidence table

| Area | Verification | Status | Details |
| --- | --- | --- | --- |
| Static & automated QA | `npm run qa` | **PASS** | **37/37** groups (`tsc --noEmit`: 0 errors; `eslint`: 0 errors, 0 warnings). |
| Production build | `npm run build` | **PASS** | **30/30** routes compiled cleanly in Turbopack (`Next.js 16.5.1`). |
| Build 15 visual & alignment checks | `verify-build15-visuals.cjs` (`127.0.0.1:2304`) | **PASS** | Mobile `Preview anyway` card with landscape+portrait guidance; restored mobile Finder green/yellow dots with right-aligned opaque custom `<Dropdown>` (0px overhang) and no mobile `⋯` bulk-actions menu; mirrored `Default Workspace ▾ (sliders)` pill with extra left logo spacing and pixel-aligned `Default Workspace` / `Commands` at `412×914`; mobile PDF hides label & `%` readout while keeping chip icon, `Δ`, `Dark paper`, zoom `+/-`, Fit width/page, and Download (`372/372`, 0 overflow); single-row Assist footer (`cy: 763`, clean icon-only sliders pill below `390px`, legible `Assist GEMINI` at `320×568`); `StatusBar` slide-up toast (desktop empty middle, mobile right overlay); all 8 `FORMAT` pills on 1 desktop row (`cy: 288`); `Preview source to share` + `Compiler repair pipeline` moved into Global Settings → AI. |
| 4-provider browser matrix | `tests/build14-192-matrix-browser-tests.cjs` (`127.0.0.1:2304`) | **PASS** | **192/192** distinct cases across 4 providers, **0 skips, 0 duplicates**, including `Preview source to share` inside Global Settings → AI. |
| Edge code actions | `verify-build14-edge-code-actions.cjs` (`127.0.0.1:2304`) | **PASS** | `replace-document-accept+undo`, `insert-and-compile` (`compileCalls: 1`), and `read-only-refusal` during pending inline diff. |
| Lighthouse (Desktop & Mobile) | Chrome DevTools MCP `lighthouse_audit` (`127.0.0.1:2304/`) | **PASS** | Desktop **100 / 100 / 100 / 100**; Mobile **100 / 100 / 100 / 100** (CLS fixed via composited `opacity` skeleton pulse, `1/1.24` aspect ratio, and fixed-width `–/3` engine chip; `.engine-chip` `aria-label` aligned to include `0/3`). |
| Live LM Studio Qwen3.5 9B | Port `127.0.0.1:1234` | **UNAVAILABLE** | LM Studio offline in this session; user will test live LM Studio & DuckDuckGo after updating installed port `2303`. |
| Live DuckDuckGo discovery | Read-only probe | **UNAVAILABLE** | Anti-bot challenge page surfaced honestly as `search-failed` (no bypass). |

## 2.0.11 Build 14 - Windows x64 - 29 December 2026

Verified locally on `main` (`vezquillBuild: 14`, `version: 2.0.11`) on top of Build 13 (`1b6752e`). Per `tmp/plans/plan.md`, Shuffle and duplicate starter rows remain intentionally omitted; contextual follow-ups and 4 stable per-chat starters live inside the inline sparkle popup.

### Build 14 evidence table

| Area | Verification | Status | Details |
| --- | --- | --- | --- |
| Static & automated QA | `npm run qa` | **PASS** | **37/37** groups (`tsc --noEmit`: 0 errors; `eslint`: 0 errors, 0 warnings; includes `removal-menu-tests`, `build08`..`build13` suites). `git diff --check` **PASS**. |
| Production build | `npm run build` | **PASS** | **30/30** routes compiled cleanly in Turbopack (`Next.js 16.5.1`). |
| 4-provider browser matrix | `tests/build14-192-matrix-browser-tests.cjs` (`127.0.0.1:2304`) | **PASS** | **192/192** distinct cases (`Ask/Write/Edit × Auto/None/Selection/Document × web off/on × Saved/Temp × lmstudio/ollama/gemini/openai`), **0 skips, 0 duplicates**, exact payload checks, `Temp` non-persistence, restored follow-ups, partial stream / offline abort / retry / Stop. |
| Code actions & Edit undo | `verify-build14-code-and-popups.cjs` (`127.0.0.1:2304`) | **PASS** | `wrap`, `copy` (clipboard), `preview` (close), `download`, `insert+undo`, `append+undo`, `replace-cancel`, `new-file-collision` (`existing.tex` warning), and `edit-accept+undo` (inline diff card). |
| Popups & visual alignment | Playwright (`1440×900`, `768×1024`, `390×844`, `320×568`, `667×375`) + Chrome MCP | **PASS** | `Current chat · Writing and research` checkboxes stacked (`vGap: 10px`), `Shared with next request` popover anchored cleanly above footer stack (sticky header on `max-height: 640px`, in-panel sheet on `max-height: 500px`), `sparkle` popup lifted cleanly above entire footer stack with **0 overlap** on all 5 devices, orphaned `<hr />` below `Paper review` removed (`0` `<hr>` verified in `assist-menu-clean.png`), Dashboard/Finder/Settings/Tools/Explorer/Templates/Snapshots captured cleanly. |
| 12-viewport & palette sweep | `verify-build14-ui-sweep.cjs` | **PASS** | **12/12** Build 12 viewports (`0` horizontal overflow), **9/9** accent palettes, `LATEX` label unbroken (`16px` height) at `390×844`, all 4 code actions visible at `320×568`, `667×375` side-by-side Editor/PDF split & recovered chat height (`137/275px`, **49.6%** vs `105px`/`38%` in Build 13), `1440×900` **78.0%**, `390×844` **75.0%**, `Send` reachable on all sizes. |
| Build 7 library & updates | `tests/library-browser-tests.cjs` & `tests/dashboard-update-browser-tests.cjs` | **PASS** | Finder folders, recycle/restore, layout separation, labels, favorites, archive, duplicate, snapshots, ZIP backup, DOI fixture, and dashboard update/reconnect guards. |
| Lighthouse (Desktop) | Chrome DevTools MCP `lighthouse_audit` (`127.0.0.1:2304/`) | **PASS** | Accessibility **100** (up from 96 after darkening `.paper-run`/`.paper-foot` to `#595e68`), Best Practices **100**, SEO **100**, Agentic Browsing **100** (**48/48** passed, 0 failed). |
| Lighthouse (Mobile) | Chrome DevTools MCP `lighthouse_audit` (`127.0.0.1:2304/`) | **PASS** | Accessibility **100** (up from 86 after adding `aria-label` on mobile dock controls `Documents`/`Import ZIP`/`Engines`/`Tools`), Best Practices **100**, SEO **100**, Agentic Browsing **91** (up from 41). Residual notice: CLS `0.13` (`49/50` passed). |
| 100K multi-context benchmark | `tests/build14-research-benchmark.cjs` (`tmp/build14-benchmark.json`) | **PASS** | `98,787`-char fixture, **9/9** runs (`4K`/`8K`/`128K` × `1`/`3`/`4` workers): `4K` (19 chunks) `554/212/152 ms` (peak concurrency `1/3/4`, **100%** coverage, `3/3` facts); `8K` (11 chunks) `330/120/90 ms` (peak `1/3/4`, **100%** coverage, `3/3` facts); `128K` chunking skipped (`0 ms`, **100%** coverage). Conflict preservation, worker-loss partial recovery, abort cancellation, cloud budget cap, memory-pressure sequential fallback, concurrent chats, and long-document BibTeX/label reconciliation all **PASS**. |
| Long LaTeX compilation | Local private MiKTeX 26.5 `pdflatex.exe` (disposable temp dir) | **PASS** | Compiled `tmp/build14-long-output.tex` (2 passes, exit `0`, `-no-shell-escape`, 1 page, `45,891` bytes, 0 errors, 0 undefined citations; benign `No \author given`). |
| Upgrades, rollback & uninstall | `verify-build14-upgrades.cjs` + `tests/removal-menu-tests.cjs` | **PASS** | Real preserved Windows archives: **Build 7 → 14**, **Build 11 → 14**, **Build 12 → 14** (papers & settings intact), pre-swap build failure rollback (Build 12 intact), post-swap startup failure rollback (Build 12 restored via `recoverUpdate`), plus all 10 Windows selective/total-wipe/wrong-confirmation/symlink uninstall assertions. |
| Build 13 → Build 14 archive upgrade | N/A | **UNAVAILABLE** | Build 13 (`1b6752e`) has not been packaged/published as a release archive yet. |
| Live LM Studio Qwen3.5 9B | Port `127.0.0.1:1234` | **UNAVAILABLE** | LM Studio offline in this session; live `17+25` reasoning timing and live Edit were not executed. |
| Live DuckDuckGo discovery | Read-only probe | **UNAVAILABLE** | Returned anti-bot challenge page (`search-failed` reported honestly without bypass). |
| Paid cloud APIs & other OS/devices | Gemini/OpenAI live, macOS, Linux, Windows ARM64, Safari, physical touch | **UNAVAILABLE** | Fixture-tested only for cloud providers; native macOS/Linux/ARM64/Safari/physical devices not available on this Windows x64 host. |

## 2.0.11 Build 13 - Windows x64 - 29 December 2026

Verified locally on `main` (`vezquillBuild: 13`, `version: 2.0.11`) on top of Build 12 (`fb8fdbe`), preserving Codex's eight WIP files and incorporating Build 13 research/edit/UI/credential fixes.

- **Static & automated QA:** `python -m py_compile scripts/crawl4ai-bridge.py` **PASS**; full `npm run qa` **37/37** groups passed (`tsc --noEmit`: 0 errors; `eslint`: 0 errors, 0 warnings; includes new `tests/build13-reliability-tests.cjs` covering TS/Python HTTP/soft-404/login-wall parity, DuckDuckGo challenge regex, Jensen Huang/NVIDIA + Oregon State fixture filtering, prompt-injection & `WEB_RESEARCH_STATUS` marker stripping outside fenced code blocks, `/evidence` partial 404 rejection, Edit title/CRLF/Unicode/zero/dup/stale/file-switch/malformed-JSON/confirm-expand, credential normalization/clearing, and Stop releasing queued workers; updated `tests/build10-research-tests.cjs` for removed `WEB_RESEARCH_STATUS=` prompt literal). `npm run build` (**30/30** routes) and `git diff --check` **PASS**.
- **Isolated `127.0.0.1:2304` Build 12 acceptance matrix (`tests/build12-matrix-browser-tests.cjs`, disposable data/history dirs; installed app on `2303` & Crawl4AI on `8769` untouched):** **PASS** — `48` live UI configs, `48/48` contract configs, 4 provider fixtures (`lmstudio`, `ollama`, `gemini`, `openai`), offline disconnect via `route.abort('internetdisconnected')` + retry recovery, partial stream + retry (no duplicate turn), Stop generation, reload persistence, portal Write options, sparkle starters (4, no Shuffle), Edit target retention, and `0` page errors.
- **Isolated `127.0.0.1:2304` Build 13 UI, viewport & credential lifecycle verification (`verify-build13-browser.cjs`):** **PASS** — Dashboard & Workbench Global Settings → AI with Assist closed (`Tools → Global settings`), memory-only OpenAI/Gemini dummy-key lifecycle (omitted from `localStorage`/`sessionStorage`/logs), `v3:` encryption + reload + wrong password rejection, endpoint change clearing previous `encryptedKey` so it cannot carry over to another endpoint, single provider header pill, sparkle 4 distinct starters remaining stable across unmount/remount (`PromptCarousel` per-`chatKey` bounded seed cache), contextual follow-ups honoring `followUpSuggestions` toggle (no auto-send; stopped/error fallback to starters; New chat reset), portal save preserving composer draft and active-chat Write overrides (`writeOptionsDirtyRef`), Edit cancel-expand hint + malformed JSON clean rejection without raw payload exposure, `More code actions` horizontal bounds & first/last item reachability, single-line narrow placeholders (`Write in LaTeX…`, `Describe a change…`), `0` leaked secrets, `0` cloud requests, `0` page errors (`consoleErrorCount: 1` from the simulated HTTP 500 error route).
- **Measured chat message region heights (Write + history + web enabled, no popup):**
  - `1440×900` desktop (`318px` panel): `575 / 774px` (**74.2%**), `Send` reachable.
  - `390×844` mobile, keyboard closed (`348px` panel): `489 / 690px` (**70.8%**), `Send` reachable.
  - `390×520` mobile, simulated keyboard (`348px` panel): `165 / 366px` (**44.9%**), `Send` reachable.
  - `320×568` small phone (`278px` panel): `213 / 414px` (**51.3%**), `Send` reachable.
  - `667×375` landscape phone (`438px` panel): `105 / 275px` (**38.0%**), `Send` reachable.
- **Additional Build 13 fixes verified from browser checks:**
  - `GlobalSettingsModal.tsx`: Clearing previous endpoint's `encryptedKey` when changing `baseUrl` without entering a new key (shared `normalizeCredentialEndpoint` + `savedEndpointsRef`).
  - `AIAssistantDrawer.tsx`: Enforcing Global Settings `followUpSuggestions` toggle (previously hardcoded `suggestFollowUps: true`), resetting `writeOptionsDirtyRef` in `handleNewChat` / syncing in `applyRestoredSession`, and single-line narrow placeholders (`Write in LaTeX…`, `Describe a change…`, `Ask about selection…`).
  - `PromptCarousel.tsx`: Bounded per-`chatKey` seed cache so the 4 starters stay stable until a new chat even when the menu unmounts/remounts.
- **Legacy inline fallback inventory:** Legacy inline settings in `AIAssistantDrawer.tsx` remain gated behind `!onOpenGlobalSettings`; `Compiler repair pipeline` (`includeDiagnostics` + `Prepare focused repair`) and `Preview source to share` are not yet migrated into the Context popover and should move before deleting the fallback (Build 14 / follow-up).
- **Live / external / untested items (separated honestly):**
  - **LM Studio (`127.0.0.1:1234`) offline:** Live Qwen3.5 9B `17+25` reasoning timing and live Edit were not run in this session (re-verify once LM Studio is running).
  - **DuckDuckGo HTML challenge:** Read-only live probe returned a 15,134-byte anti-bot/anomaly challenge page (`HAS_RESULT_A: False`, `HAS_ANOMALY: True`); surfaced honestly as `search-failed` via `discoveryErrors` with no bypass attempted.
  - **Untested platforms:** Native macOS, Linux, Windows ARM64 installs, physical Android/iOS touchscreens and Safari, live paid Gemini/OpenAI API calls, and live external multi-worker LLM throughput.

## 2.0.11 Build 12 - Windows x64 - 29 December 2026

Verified on `main` (`vezquillBuild: 12`, `version: 2.0.11`) on top of Build 11 (`d18ee2a`).

- **Static & automated QA:** Full `npm run qa` **36/36** groups passed (`tsc --noEmit`: 0 errors; `eslint`: 0 errors, 0 warnings after removing the unused `prev` parameter in `tests/build12-matrix-browser-tests.cjs`; includes `build08-context-insert-tests`, `build09-write-prompts-tests`, `build10-research-tests`, `build11-research-tests`, `build12-settings-regressions`, `release-validation-tests`, `maintenance-tests`, `removal-menu-tests`). `npm run build` (**30/30** routes) **PASS**.
- **Isolated `127.0.0.1:2304` Build 12 acceptance matrix (`tests/build12-matrix-browser-tests.cjs`):** **PASS** — `48` live UI configs (`Ask/Write/Edit × Auto/None/Selection/Document × web off/on × Saved/Temp`), `48/48` contract configs, all 4 provider fixtures (`lmstudio`, `ollama`, `gemini`, `openai`), offline error/recovery, streaming interruption + partial text + retry (no duplicated prompt), cancellation via Stop generation, reopened saved chat persistence, Build 8 `Expand source context?` confirmation dialog on `Edit + No source`, and 7-group AI Settings (`Provider & Models`, `Generation`, `Source & Context`, `Web Research`, `Performance`, `Writing`, `Privacy & Storage`) with collapsed advanced controls, masked credentials, legacy plaintext key scrubbing, `gemini-1.5-flash` migration, preserved accent/layout, and non-mutating per-message overrides.
- **12-viewport Chrome check (`verify_b12_viewports.cjs`):** **PASS** — `320×568`, `360×640`, `360×800`, `375×667`, `390×844`, `667×375`, `844×390`, `768×1024`, `820×600`, `1024×768`, `1280×720`, `1440×900` (`0` overflow on Dashboard, Workbench, and Assist drawer; drawer bounds within viewport; `/guide`, `/faqs`, `/changelog` `0` overflow; `0` page errors).
- **Local TeX & platform boundaries (recorded separately):**
  - Windows x64 private MiKTeX 26.5 Portable exists in `%LOCALAPPDATA%\Vezquill\toolchains` (verified in Build 1; left untouched during Build 12 isolated runs).
  - **Untested / unavailable in this environment:** Windows standalone TinyTeX / TeX Live, Windows ARM64, native macOS (Apple Silicon / Intel), native Linux (x64 / ARM64), physical Android/iOS touchscreens and native Safari, live paid Gemini/OpenAI API calls, and live external multi-worker LLM throughput.
- **Residual risk notes:** Build 7 desktop Lighthouse was `95/96/100/100/100`; local mobile dashboard Lighthouse had `70/86/100/100/41` (LCP `8.1s`, CLS `0.13`, `button-name`, `color-contrast`, `link-name`, `agent-accessibility-tree`), remaining worth improving in a future UI polish release. Managed AI runtime installation and hardware-based model downloads remain deferred by scope.

## 2.0.11 Build 11 - Windows x64 - 29 December 2026

Verified on `main` (`vezquillBuild: 11`, `version: 2.0.11`) on top of Build 10 (`4ecef69`).

- **Static & automated QA:** `python -m py_compile scripts/crawl4ai-bridge.py` **PASS**. Full `npm run qa` passed 33/35 groups before fixing the misplaced `sendAIPrompt` pipeline block in `src/lib/ai-providers.ts`, the pipe-nav protection regex in `src/lib/research-chunker.ts` and `scripts/crawl4ai-bridge.py`, `en-US` number formatting in `research-chunker.ts`, graceful cloud-budget compose fallback in `src/lib/research-workers.ts`, and the remaining 10K cap in `src/lib/review-service.ts`. Re-verified `tests/build11-research-tests.cjs` (all 6 sections), `tsc --noEmit` (`0` errors), `eslint` (`0` errors, `0` warnings), and `npm run build` (**30/30** routes) **PASS**.
- **100K-character fixture worker benchmark (`tmp/build11-benchmark.json`, simulated 8K context, 25 ms/call):**
  - 1-worker (`sequential`): `434 ms`, `~1.08 MB` heap delta, `52.01 MB` heap used, `100%` coverage, `3` verified facts (beginning/middle/end).
  - 3-workers (`balanced`): `188 ms`, `~0.94 MB` heap delta, `52.91 MB` heap used, `100%` coverage, `3` verified facts.
  - 4-workers (`maximum`): `145 ms`, `~0.92 MB` heap delta, `53.78 MB` heap used, `100%` coverage, `3` verified facts.
- **Untested platforms:** Live multi-worker external LLM throughput, native macOS, Linux, Windows ARM64 installs, and physical mobile/Safari devices.

## 2.0.11 Build 10 - Windows x64 - 29 December 2026

Verified on `main` (`vezquillBuild: 10`, `version: 2.0.11`) on top of Build 9 (`1a1bf99`).

- **Static & automated QA:** `python -m py_compile scripts/crawl4ai-bridge.py` **PASS**; full `npm run qa` passed 32/34 groups before fixing the quote-stripping bug in `src/lib/research-planner.ts` and updating two off-topic mock stubs in `tests/review-regressions.cjs`; `tests/review-regressions.cjs` and `tests/build10-research-tests.cjs` (Jensen Huang biography/NVIDIA/Oregon State fixture rejecting medical/ceramics/writing-guide surname traps, all-irrelevant set, scientific query routing, canonical URL dedupe, explicit direct links, misleading page instructions kept as untrusted data, citation auditing, invalid IDs/URLs, reviewed BibTeX generation/validation, web-off zero discovery traffic, unreachable bridge distinct code, and secret redaction) **PASS** (`tsc --noEmit`: 0 errors; `eslint`: 0 errors, 0 warnings). `npm run build` (**30/30** routes) **PASS**.
- **Untested platforms:** Live external web/provider queries, native macOS, Linux, Windows ARM64 installs, and physical mobile/Safari devices were not run in this session.

## 2.0.11 Build 9 - Windows x64 - 29 December 2026

Verified on `main` (`vezquillBuild: 9`, `version: 2.0.11`) on top of Build 8 (`cefedf4`).

- **Static & automated QA:** `tests/build09-write-prompts-tests.cjs` (mode/Write options validation, Write no-evidence citation safeguards, focused Edit JSON + `followUps` separation, malformed/partial/streaming marker stripping, marker-inside-code preservation, 48-prompt `PromptCarousel` distinct sampling/shuffle/image/diagnostics defaults, and legacy/Build 9 chat-history persistence) **PASS**. Full `npm run qa` passed 32/33 groups prior to fixing the test's `saveSession` destructuring typo, then `build09-write-prompts-tests.cjs` passed (`tsc --noEmit`: 0 errors; `eslint`: 0 errors, 0 warnings). `npm run build` (**30/30** routes) **PASS**.
- **Isolated `127.0.0.1:2304` browser checks (`verify_build9_browser.cjs`):** **PASS** — `Ask / Write / Edit` + icon-only Web globe (`aria-pressed`, `aria-label`, tooltip, independent toggle) + `Saved / Temp` ordering, inline sparkle inside right edge of composer input (hidden while typing/generating, restored when empty, drawer-contained popover, ArrowRight navigation, Escape focus return, outside click), collapsible Write options (`Article`, `Separate BibTeX block`), empty-file Write review & accept, single-request follow-up parsing (no extra request, never auto-sends), malformed follow-up exclusion preserving last valid chips, saved vs temporary chat reload persistence, clickable context summary popover, and zero horizontal drawer overflow / sparkle clipping across `320px`, `360px`, `390px`, and `430px`.
- **Untested platforms:** Native macOS, Linux, Windows ARM64 installs, physical mobile/Safari touch devices, and live cloud provider calls were not run in this session.

## 2.0.11 Build 8 - Windows x64 - 29 December 2026

Verified on isolated worktree `tmp/wt-b08` (`vezquillBuild: 8`, `version: 2.0.11`) on top of Build 7 (`f09e993`).

- **Targeted Build 8 tests:** `tests/build08-context-insert-tests.cjs` exercises Ask/Edit across all four scopes (`auto`, `none`, `selection`, `document`), web off/on, Saved/Temp, blank files, deselection, stale ranges, chip removal, confirm-before-expand, code-block fence stripping, CRLF/Unicode preservation, `validateCodeApply` (incomplete/read-only/stale revision/wrong file/out-of-bounds), commented/missing `\end{document}`, unsafe path & collision checks, and ambiguous destination detection.
- **Untested platforms:** Native macOS, Linux, Windows ARM64 installs, physical mobile/Safari touch devices, and live cloud provider calls were not run in this session.

## 2.0.11 Build 7 — Post-commit verification (`f09e9936bc798675774a89081c9a954edef9815e`) - 29 December 2026

- **Release validation & static QA:** `node tools/release/validate.cjs --assets tmp/release-4EFrBy/assets --skip-tag` **PASS** (all 3 archives + `SHA256SUMS.txt` verified); `--check-remote` correctly flagged stale remote `v2.0.11` (`765a843` Build 1) and Build 6 asset labels; `tsc --noEmit`, `eslint` (`0` errors / `0` warnings), `next build` (`30/30` routes), `npm run qa` (`31/31` groups), and `tests/thumbnail-retention-regressions.cjs` **PASS**.
- **Isolated Build 6 (`7e8370d`) → Build 7 (`f09e993`) upgrade & rollback (`step4.cjs`):**
  - Rollback Test A (pre-swap build failure keeps Build 6 intact): **PASS**.
  - Rollback Test B (post-swap `verifyStartup` failure triggers `recoverUpdate`, restores Build 6 + papers/settings): **PASS**.
  - Upgrade Test C (Build 6 → Build 7 via `scripts/maintenance.cjs` preserves papers/settings): **PASS**.
- **Isolated `127.0.0.1:2304` browser & Lighthouse checks:**
  - Clean & returning profile `tests/library-browser-tests.cjs` + `tests/dashboard-update-browser-tests.cjs`: **PASS**.
  - Compiled multi-page PDF Quick Look (`1440×900` & `360×640`): **PASS**.
  - Lighthouse desktop (`http://127.0.0.1:2304/`): Performance `95`, Accessibility `96`, Best Practices `100`, SEO `100`, Agentic Browsing `100` (FCP `0.4s`, LCP `1.5s`, TBT `0ms`, CLS `0.023`).
  - Lighthouse mobile (`http://127.0.0.1:2304/`): Performance `70`, Accessibility `86`, Best Practices `100`, SEO `100`, Agentic Browsing `41` (FCP `1.7s`, LCP `8.1s`, TBT `70ms`, CLS `0.13`; flags `button-name`, `color-contrast`, `link-name`, `agent-accessibility-tree` on local mobile dashboard route).
- **Untested platforms:** Native macOS, Linux, Windows ARM64 installs, and physical mobile/Safari devices.

## 2.0.11 Build 7 - Windows x64 - 29 December 2026

Verified from baseline commit `7e8370d` (uncommitted Build 7 working tree; clean-commit packaging via `npm run release:build` pending user review/commit).

- **Static & automated QA:**
  - `npm run qa`: **31/31** groups passed (`tsc --noEmit`: 0 errors; `eslint`: 0 errors, 0 warnings; `tests/removal-menu-tests.cjs`: PASS; `tests/release-validation-tests.cjs`: PASS; `tests/maintenance-tests.cjs`: PASS; `tests/update-source-tests.cjs`: PASS; plus all remaining core regression groups). Evidence: `tmp/qa-results.json`.
  - `tests/thumbnail-retention-regressions.cjs`: PASS.
  - `npm run build`: **30/30** routes compiled cleanly in Turbopack (`Next.js 16.5.1`).
  - `backdrop-filter` CSS audit: `BAD_BF=0` (added `-webkit-backdrop-filter` prefixes in `src/app/build8.css`, `src/app/premium.css`, and `src/app/workspace.css`).
  - Live read-only tag audit via `node tools/release/validate.cjs --check-remote`: correctly flagged remote `v2.0.11` as stale (`765a843aab6ab8a1ca1441110d37559779ad498d` Build 1 vs Build 6 `7e8370d`).
- **Isolated `127.0.0.1:2304` browser suites (disposable data/chat directories; installed app on `2303` untouched):**
  - `tests/library-browser-tests.cjs` (clean profile, deterministic `/api/system` welcome check): PASS.
  - `tests/ai-chat-history-browser-tests.cjs`: PASS.
  - `tests/dashboard-update-browser-tests.cjs` (after syncing stale Build 2 assertions `Up to date` / `Unreleased commits` and awaiting `/api/system` before dismissing `Welcome to Vezquill`): PASS.
  - Custom 12-viewport visual & geometry audit (`320×568`, `360×640`, `360×800`, `375×667`, `390×844`, `667×375`, `844×390`, `768×1024`, `820×600`, `1024×768`, `1280×720`, `1440×900`): **12/12** assertions passed with 0 horizontal overflows and 0 console/page errors — `1280×720` dock clearance at rest (`dockTop=646`, `metaBottom=639`) and scrolled (`footBottom=596`), 6/6 distinct sample covers, all 9 palettes, single Finder `Library` heading, non-overlapping `40×40` mobile close/sidebar controls, compact mobile selection actions (`Open paper`, `Move to`, `More`), single-line `360×640` Quick Look header with `Open editor to compile` empty state, `375×667` active Settings tab auto-scrolled fully into view, `320×568` overflow-safe PDF toolbar & single-row AI Assist footer, and side-by-side `667×375` landscape Editor/PDF split.
  - Screenshot review caught and verified fixes for `.doc-foot span` hiding `New project` / overriding dark text on amber (changed to `.doc-foot > span`), Small Grid card vertical compression (`flex: 0 0 auto; grid-auto-rows: max-content`), Gallery 2-line title clamp, and short-height PDF empty-state padding.
- **Not yet run / pending authorization:**
  - Clean-commit `npm run release:build`, guarded remote `v2.0.11` tag update, and GitHub release publishing (awaiting commit/publish authorization).
  - Isolated Build 6 → Build 7 dashboard upgrade & rollback test against a packaged Build 7 archive.
  - Native macOS, Linux, and Windows ARM64 installs; physical Android/iOS touchscreens and native Safari rendering; compiled multi-page PDF Quick Look check; and Lighthouse desktop/mobile reruns.

## 2.0.11 Build 6 - Windows x64 - 29 December 2026

Production build (`30/30` routes), TypeScript (`npx tsc --noEmit`), ESLint (`0` errors, `0` warnings), PowerShell `bootstrap.ps1` syntax check, and `backdrop-filter` declaration ordering check (`0` inverted pairs) passed cleanly. Three pre-existing `::backdrop`/overlay rules (`src/app/build8.css:53`, `src/app/premium.css:65`, `src/app/workspace.css:92`) remain unprefixed with `-webkit-backdrop-filter`.

- Verified on isolated `127.0.0.1:2304` with Playwright geometry assertions and visual screenshot inspection across `360×800`, `375×892`, `415×892`, `450×892`, `616×892`, `664×892`, `768×1024`, `796×892`, and `1440×900`:
  - **Dashboard & tablet breakpoints:** `360×800` phone shows the compact circle **Documents** icon, full-width **Search papers**, and centered dock; `768×1024` tablet keeps the full **Documents** pill and caps **Search papers** at `260px`.
  - **Workbench mobile header & Explorer toggle:** `375×892` and `616×892` render mirrored `128px` right-column capsules (`[Tools ▾ | History | Fullscreen]` + Assist above Compile + `[Code | Split | PDF]`), unclipped `14px`-inset logo, `18px` outer radius, and aligned **Project** & **Search** pills; the **Explorer** toggle sits permanently left of `main.tex` across all widths while preserving Build 5's compact `main.tex` chip (`27.6px` high, `6px` radius, visually confirmed at `1440×900`; the script's `chipR === '999px'` check was outdated).
  - **Explorer glass, Problems & Snapshots:** Mobile Explorer drawer restores `rgba(18, 19, 25, 0.68)` translucent glass, `0px` inner seam, and `explorer-panel-enter` slide-in animation; **Problems** popover at `415×892` and `450×892` uses a single-row header with icon-only **Compile details** and `18px` horizontal inset inside the PDF pane; **Project Snapshots** at `375×892` keeps `Compare`, icon-only `Restore`, and `Trash` side-by-side on Row 1.
  - **Finder (`Documents`) macOS dots & tablet columns:** Below `600px`, hamburger and duplicate `×` icons are replaced by macOS dots (Red = close Documents, Green = open Library sidebar, Yellow = collapse Library sidebar); `664×892` and `796×892` keep the sidebar visible and hide secondary columns so **Modified** dates and `⋯` actions never clip.
- `tests/removal-menu-tests.cjs` passed all 10 assertions (`shortcuts`, `cancel`, `wrong`, `wrong-retry`, `keep`, `select-drop-chats`, `erase`, `unrelated`, `locked`, and symlink refusal for `scripts/__pycache__`), verifying selective uninstall, total-wipe standard removal, receipt retention when keeping a managed tool, and `PYTHONDONTWRITEBYTECODE=1` / `-B` bytecode suppression.
- Native macOS, Linux, and Windows ARM64 installs were not tested in this run.

## 2.0.11 Build 5 - Windows x64 - 28 December 2026

Production build (30/30 routes), TypeScript (`npx tsc --noEmit`), ESLint (`0` errors, `0` warnings), and `BAD_BF=0` stylesheet ordering check (including pre-existing `src/app/theme.css:44` fix) passed cleanly.

- Verified on isolated `127.0.0.1:2304` with Playwright geometry assertions and visual screenshot inspection across `360×800`, `375×892`, `746×920`, and `1440×900`:
  - **Dashboard `360×800` / `375×892`:** Row-1 brand + `0/3` + Power + Settings + compact circle **Documents** button aligned without overflow, Row-2 scope bar scrollbar-free (`scopeOverflow=0px`), full-width **Search papers** bar with Grid/List flush right, and bottom floating dock fitted cleanly centered (`dock=[42,318]` on `360px`).
  - **Finder (`Documents`) `375×892`:** macOS traffic capsule hidden, circle close button right-aligned, full-width Search bar, right-aligned view switcher, `8px` floating margins on mobile Library drawer, and stacked **Columns** (`factsW=291px`) / **Gallery** inspectors without narrow letter wrapping.
  - **Workbench Zen, header, overlays & modals:** Desktop Zen mode framed symmetrically with `12px` glass gutters; `375×892` header aligned with **Sidebar** below logo, expanding **Search** pill (`167px`), and **Compile** beside the view switcher (`11px` gap); mobile **Explorer** & **Assist** mutually exclusive below `1040px` with opaque obsidian drawer surface (`rgba(15, 16, 22, 0.96)`); **Problems → Compile details** contained single-line (`28px` height); **Project Snapshots** mobile actions stacked with `0` clipped buttons; **Vezquill Settings** `220px` flex-basis vertical void fixed (`maxCopyH=66px`); and **Crawl4AI Setup Guide** close button pinned top-right with `Re-check` flush right.
- `tests/library-browser-tests.cjs` Finder folders, recycle/restore, layout separation, labels, favorites, archive, duplicate, snapshots, and ZIP backup checks passed on `2304`; line 315 hit the first-run welcome modal timing race on unconfigured isolated data dir. Native macOS, Linux, and Windows ARM64 installs were not tested in this run.

## 2.0.11 Build 4 - Windows x64 - 28 December 2026

Production build (30/30 routes), TypeScript, ESLint, `BAD_BF=0` stylesheet check, and `python -m py_compile scripts/crawl4ai-bridge.py` passed with zero errors.

- Verified on isolated `127.0.0.1:2304` with Playwright and screenshot inspection across `375×920`, `746×920`, and `1440×900`:
  - **Crawl4AI & AI settings:** `onDisconnected` forwarding, live removing/stopping progress indicator, **Discard** session rollback, offline local-LLM **Save AI Settings** unlock, **Rotate & restart bridge** vs custom **Generate token**, wrapped narrow token actions, manual-guide top padding, and distinct `401` token-mismatch errors.
  - **Packages & notifications:** Full clickable mutually exclusive toggle cards (`Auto-install missing packages` / `Ask before searching package catalogs` / review mode).
  - **Layout & mobile responsiveness:** Truly flush outer topbar and status bar when **Floating glass islands** is off, open gap between stacked Editor/PDF islands at `746×920`, single-line bottom status pill with floating details popover, always-visible compact dashboard icon at `375×920`, unclipped header dropdown menus, mobile Settings/Snapshot/Explorer spacing, and Finder's mobile hamburger slide-over drawer.
- `tests/library-browser-tests.cjs` passed end-to-end (Finder & academic tools).
- Native macOS, Linux, and Windows ARM64 installations were not tested in this run.

## 2.0.11 Build 3 - Windows x64 - 28 December 2026

Production build (30/30 routes), TypeScript, ESLint, and `BAD_BF=0` passed. Verified default **Floating Glass Islands** layout (`18px` panels, `999px` pill topbar/dock, `10px` gutters), the **Settings → Appearance → Floating glass islands** toggle switching cleanly to/from classic flush mode, and reload persistence on isolated `127.0.0.1:2304`.

## 2.0.11 Build 2 - Windows x64 - 28 December 2026

Production build (30/30 routes), TypeScript, ESLint, `BAD_BF=0`, and `tests/library-browser-tests.cjs` passed. Visually verified all five dashboard maintenance modals (`999px` pills + stacked update cards), scrolled website mobile drawer (`10px` gap + morphing two-bar menu animation), populated `AI Chat History`, `WorkbenchTools`, `SnapshotComparison`, `GitRemote`, and `480px`/`620px` `/vezquill` header fit on `127.0.0.1:2304`.

## 2.0.11 Build 1 - Windows x64 - 28 December 2026

Production build (30/30 routes), TypeScript, ESLint, `python -m py_compile scripts/crawl4ai-bridge.py`, and Playwright suites (`controls`, `workspace`, `interaction`, `productivity`, `ai`, `ai-chat-history`, `context-menu`, `major`, `dashboard-update`) passed. Native TeX suites (`quality`, `build-history`, `studio`) passed against live MiKTeX 26.5 Portable (`pdflatex 4.27`, `xelatex 4.18`, `lualatex 1.25.7`).

## 2.0.10 Build 8 - Windows x64 - 28 December 2026

Build 8 passed all 30 QA groups, production build, TypeScript and ESLint on Windows x64. The additional thumbnail retention test passed. Native macOS, Linux and Windows ARM64 installs and an in-place upgrade from Build 7 were not tested in this run. Chrome checks included all nine palettes and a simulated 114-paper library. Chrome preview checks covered Documents, Quick Look with sample PDFs, Settings and website guide navigation on port 2304.

## 2.0.10 Build 7 - Windows x64 - 27 December 2026

Production build (30/30 routes), TypeScript and ESLint passed with zero errors or warnings.

- Chromium assertions and screenshot review verified:
  - Dark `#0b0c0e` text on Tungsten Amber `Documents`, `Done`, `+ New paper`, and `Open Windows uninstaller` buttons.
  - Single rounded focus ring on `Search papers` (no inner `<input>` outline) and spaced Finder sidebar items.
  - Zero `<text>` nodes in the local dashboard ambient SVG, positioned below the `Search papers` row.
  - Liquid Glass obsidian styling on `Vezquill Settings` (`20px` radius, pill actions), `Stop Vezquill and open the uninstaller?`, `Uninstall requested`, and `Vezquill server stopped`.
  - No pre-click countdown inside `Uninstall Vezquill`; 15-second countdown starts on `Uninstall requested`, and `Stop server` remains 5 seconds.
  - Desktop navbar hides `.nav-burger` (`display: none` at `1440px`), and Live Demo renders its 3 side-by-side columns (`PROJECT` | `SOURCE` | `PREVIEW`) immediately on load without dragging `.demo-split`.
- Mobile `.nav-burger` computed `flex` (flex-item blockified `inline-flex`) at `390×844`.
- Native macOS, Linux, and Windows ARM64 installations were not tested in this run.

## 2.0.10 Build 6 - Windows x64 - 27 December 2026

Production build (30/30 routes), TypeScript and ESLint passed with zero errors or warnings.

- Prior to the two uninstall safety fixes, all 30 QA groups passed (`tests/qa-check.cjs`), along with `tests/thumbnail-retention-regressions.cjs` and end-to-end Chromium verification across desktop and mobile viewports (0 failures, 0 console/page errors).
- After adding the 15-second `Uninstall requested` countdown and uppercase `DELETE` retry loop:
  - `tests/removal-menu-tests.cjs` passed all cases (`cancel`, `wrong` warning + `Esc`, `wrong-retry` warnings on `delete`/`Delete` then `DELETE`, `keep`, `erase`, `unrelated`, `locked`, and Windows shortcuts).
  - Non-Clack piped `question()` validation confirmed repeated warnings on wrong input and clean EOF cancellation.
  - Chromium verified the ticking 15-second `Uninstall requested` countdown with visible fallback command on `390×844` and the 5-second `Stop server` countdown on `1440×900`.
- Native macOS, Linux, and Windows ARM64 installations were not tested in this run.

## 2.0.10 Build 5 - Windows x64 - 27 December 2026

Production build and all 30 QA groups passed. Lint reported no errors or warnings.

- A preamble longer than 65,536 characters yielded all 127 unique style names in 13 checks. Package API tests accepted ten filenames and rejected eleven in one request.
- Chromium used simulated package responses for 127 declarations and 31 missing files. Four lookup batches led to three installs because dependencies supplied the second batch. The editor compiled once and paused when a verified file appeared again.
- Chromium also checked countdown cancellation, ambiguous matches and background alerts. Installer menu tests checked the Windows x64 MiKTeX recommendation and the macOS and Linux TinyTeX recommendations.

## 2.0.10 Build 5 - Windows x64 - 26 December 2026

Production build and 30 QA groups passed. TypeScript and lint passed. Chromium verified the ten-second countdown, cancellation, retry and manual selection for ambiguous files. A loopback HTTP test confirmed that closing Assist disconnects the provider during discovery.

- Fresh private MiKTeX, TinyTeX and TeX Live Minimal installations detected and installed geometry, booktabs, enumitem and multirow. All three generated PDFs in two passes with pdfLaTeX, XeLaTeX and LuaLaTeX. Tests removed the temporary toolchains afterward.
- An isolated TinyTeX copy reproduced a missing 8r.enc error. Package recovery identified dvips and verified the file. Two pdfLaTeX runs then produced a ten-page report without source edits.
- Chromium tests covered model preference, manual selection, timeout feedback, chat recovery, editor navigation, settings, offline dashboard controls and simulated update reconnection.
- Provider tests used simulated LM Studio and Ollama responses. Native Windows ARM64, macOS and Linux were unavailable. The compilation tests used local packages with HTTP proxy settings pointed at a closed loopback port. They did not disconnect Windows from the network.

## 2.0.10 Build 4 - Windows x64 - 26 December 2026

Production build and 30 QA groups passed. TypeScript and lint passed. npm audit reported zero known vulnerabilities after the parse5 update.

- Windows TinyTeX probes used an empty TeX input path to simulate missing avant.sty, geometry.sty and microtype.sty. Three lookups without a repository snapshot took 60-76 ms each. With the snapshot they took 59-134 ms. These timings exclude installation and the browser.
- Windows fixtures exercised interrupted bootstrap recovery, reinstall with a retained paper, failed-update rollback and temporary helper cleanup.
- The uninstall tests used temporary toolchain directories for Node, npm cache, MiKTeX, TinyTeX and TeX Live. They checked cancellation, invalid confirmation, preservation, full removal, locked folders, independent software and the five-second interactive summary.
- Node read and wrote a 422-character path on a Windows system with long paths enabled. This test covers Node file access only.
- An isolated TinyTeX catalog query reported GPG unavailable. The package tests reproduce that diagnostic and verify the warning. The distribution still controls repository verification.

Native macOS and Linux installations were not tested in this run.

## 2.0.10 Build 3 - Windows x64 - 26 December 2026

All 30 QA groups passed. Chromium tests used simulated package responses to check cancellation, timed installation, retry, ambiguous matches and background alerts. Shutdown tests checked centering and tab isolation.

A local TinyTeX catalog lookup for avant.sty, geometry.sty and microtype.sty took 98 ms on first read and 1 ms from memory. These timings exclude compiler probes, network traffic and installation.

## 2.0.10 Build 2 - Windows x64 - 26 December 2026

Chromium checks covered the same-version update prompt, offline behavior, unreleased commits and automatic reconnection after a simulated restart. The maintenance tests exercise build ordering and reject a mismatch between the published label and the archive.

## 2.0.10 - Windows x64 - 21 December 2026

All 30 automated groups passed, including update rollback, runtime recovery, package manager selection and saved conversation imports. In Chromium, dashboard checks covered offline behavior, unpublished commits, release installation requests and reconnecting after a simulated restart.

A Git Bash fixture restored the application beside preserved papers and chats twice and rejected a folder containing unrelated files. Filesystem fixtures exercised Mac tool relocation, including recovery after a move interrupted before the installation record was updated. These checks simulate the layout without launching macOS.

All three distributions below found a missing `geometry.sty`, resolved the package through the application package manager, installed it on approval and produced a PDF. A Windows MiKTeX trial stalled on a CTAN mirror. The revised installer passed with an alternative CTAN mirror. Automated tests simulate mirror failure and cancellation.

### Private compiler installations

On 21 December 2026, separate Windows x64 test directories were used for three fresh installations. The installer verified the downloads, compiled PDFs and removed the recorded compiler directories through Vezquill's uninstall code.

| Distribution | PDF checks | Storage and removal |
| --- | --- | --- |
| MiKTeX Portable | pdfLaTeX, XeLaTeX, LuaLaTeX | Verified portable roots, removed bundled TeXworks and installed geometry inside the private tree |
| TinyTeX | pdfLaTeX, XeLaTeX, LuaLaTeX | Verified the official archive digest and removed the distribution and manager |
| TeX Live Minimal | pdfLaTeX, XeLaTeX, LuaLaTeX | Verified portable mode with desktop integration, PATH changes and file associations disabled |

The Windows and Unix TeX Live installer downloads passed SHA-512 checks. Native macOS, Linux, Windows ARM64 and the full TeX Live profile were outside this run.

## 2.0.9 - Windows x64 - 21 December 2026

Node.js 24.24.0 passed the production build, TypeScript checks and all 30 QA groups. ESLint reported zero errors and warnings. Both npm audits reported zero known vulnerabilities in the lockfile.

| Test | Result |
| --- | --- |
| Production-only build | A clean install with 191 production packages built all 24 routes. The public showcase still requires the browser TeX development dependency. |
| Windows uninstall | Disposable Windows installations verified cancellation, incorrect confirmation, keeping work, full removal, unrelated file preservation and recovery from a locked working folder. Terminal choices were simulated. |
| Table paste | Playwright verified full LaTeX paste, CSV conversion, document boundaries, Undo and Revert. |
| Mac launcher and uninstall | Windows fixtures simulated Apple tools and checked launcher ownership, preservation of work, complete cleanup and linked folder rejection. |
| Update recovery | A replacement server exiting before readiness triggered rollback. A responding test server passed the run-ID check. A changed server entry point was rejected. |
| Interrupted refresh | Simulated interruption after manifest replacement, recovery on retry, same-release missing-file repair, and cleanup of a marked stale staging folder passed. |
| Windows runtime download | Node 24.24.0 resumed at byte 1,369 and passed SHA-256 verification. PATH selection recognized multiple installations. |
| PowerShell policy | Direct script invocation was restricted. The supported Windows command launcher completed engine checks with exit code 0. |
| Private Node setup | Downloaded the Windows archive, verified SHA-256, extracted it and reused the runtime. A second installation recovered from an interrupted extraction. |
| Windows bootstrap | Local release fixtures exercised initial setup, interrupted refresh, repeated launch, paper preservation and protection of edited files. |
| Windows launcher | The setup command generated PDFs with pdfLaTeX, XeLaTeX and LuaLaTeX using an existing private MiKTeX installation. |
| Local production server | Verified dashboard responses, request validation, missing SyncTeX data and ZIP export with case-insensitive duplicate detection. |
| Unix scripts | Bash syntax checks passed. Native macOS and Linux installations were not tested. |

### Windows MiKTeX download check

On 21 December 2026 the [hosted Windows installer](https://github.com/helloSayanDeb/latex-editor/actions/runs/50761173585) rejected `miktex-misc.tar.lzma`. A local check with an empty cache accepted the 4 December copy (23,652 bytes) from a CTAN redirect. The Illinois and MIT mirrors both served a 20 December copy (23,660 bytes) with the same new SHA-256 digest. Only the earlier file matched the value pinned in 2.0.9. This check covered a single archive. The two hosted TinyTeX jobs reached their time limit.

## 2.0.8 verification

| Area | Result |
| --- | --- |
| Windows x64 | 40 of 40 core &amp; browser QA groups passed (`qa-check.cjs --browser`), plus 11 standalone live/browser/runtime suites (`workspace-live-tests.cjs`, `workflow-regressions.cjs`, `edge-case-audit.cjs`, `engine-identity-audit.cjs`, `privacy-regressions.cjs --live`, `format-regressions.cjs --live`, `chat-history-regressions.cjs --live`, `package-browser-tests.cjs`, `landing-demo-browser-tests.cjs`, `landing-privacy-tests.cjs`, `windows-runtime-regression.cjs`) |
| Security &amp; branding sweeps | `SEC-01` – `SEC-32` implemented and regression-tested across Next.js routes/proxy/libs, bootstrappers, installers, and CI workflows; Windows `\\?\` long-path Zip extraction (`> 290` chars verified in PowerShell 5.1) &amp; stale staging cleanup verified; `npm audit --omit=dev` (`0` vulnerabilities); `git grep` scan for `lemmata` / `texstudio` / `brand-path` / byte-encoded salt returned `0` matches; PowerShell `.ps1` parser (`6/6`) and Bash `bash -n` (`3/3`) checks passed |
| Production build &amp; static | `tsc --noEmit` (`0` errors), `eslint . --max-warnings=0` (`0` errors, `0` warnings), `next build` (`24` dynamic route/page entries built cleanly with `0` warnings, PDF.js `4.10.38`, `441` browser TeX resources), `npm ci --dry-run --omit=dev` (`exit 0`) |
| Native PDF builds | `pdfLaTeX`, `XeLaTeX` and `LuaLaTeX` passed with portable MiKTeX (`engine-identity-audit.cjs`, `workspace-live-tests.cjs`, `package-browser-tests.cjs`, `studio-browser-tests.cjs`) |
| Browser (Playwright Chromium) | 14/14 QA suites + 3 standalone browser suites (`package`, `landing-demo`, `landing-privacy`) passed under dynamic per-request CSP nonces (`'strict-dynamic'`) |
| macOS and Linux | Native installation and runtime tests were not run |

## AI chat history, Global Settings and Strict Desktop right-click controls

- `tests/chat-history-regressions.cjs` (isolated `VEZQUILL_CHAT_HISTORY_DIR` / `VEZQUILL_DATA_DIR`) verified OS directory precedence, ignoring `VEZQUILL_DATA_DIR === VEZQUILL_APP_ROOT`, automatic non-destructive legacy `source/chat-history` migration, schema round-trip and auto-title preservation (`> 4500` chars), deep secret scrubbing (`apiKey`, `encryptedKey`, `masterPass`, `crawlerToken` absent without truncating long replies), UUID &amp; symlink guards, self-healing `index.json` rebuild across deletion/corruption/untracked files, search (content + reasoning), filters, pin/inline rename, single delete, paper-deletion decoupling, and Next.js `/api/ai/history` &amp; `/api/ai/history/[id]` routes.
- `tests/ai-provider-regressions.cjs`, `tests/privacy-regressions.cjs`, `tests/review-regressions.cjs`, &amp; `tests/installer-regressions.cjs` verified prompt/stack/credential confidentiality hardening, 20-URL bridge bounds, SSRF protection, query discovery (`/search`), official Crawl4AI `/health` `{ status: 'ok' }` &amp; `/md` REST extraction fallback, `/api/crawl4ai` session/origin/action boundaries, and install-ledger `'crawl4ai'` ownership &amp; uninstall cleanup in isolated temp directories.
- `tests/ai-chat-history-browser-tests.cjs` &amp; `tests/ai-browser-tests.cjs` verified the static Assist header (`New chat`, `Assistant menu`, `Close Drawer`, never shifting in Saved/Temporary/History-off modes), bottom composer `.assist-mode-pill` (`Saved` / `Temporary` / `History off`), removed redundant `More >` trigger, `NumberStepper` sans font, readiness-gated Crawl4AI token `Generate` button with show/hide eye toggle &amp; copy action, `Optional source URLs` placeholder fit without scrolling, OS-detected `Crawl4AI Setup Guide` scrollable code blocks, live Settings syncing, page-reload auto-restore, and delete confirmations.
- `tests/context-menu-policy-tests.cjs` &amp; `tests/context-menu-browser-tests.cjs` verified native `contextmenu` suppression (`defaultPrevented`) globally across workstation and showcase routes (`/?showcase`, `/guide`, `/changes`, `/troubleshooting`, Dashboard, `/vezquill`), custom Vezquill menus across all seven zones (`Documents`, `Code Editor`, `Open File Tabs`, `PDF Preview`, `File Tree`, `AI Assist Chat`, `Text Inputs`), keyboard navigation, viewport clamping, and live toggling via **Right-Click Controls** inside `GlobalSettingsModal`.
- `tests/windows-runtime-regression.cjs` verified Windows uninstall and interrupted bootstrap cleanup paths preserve personal `chat-history` and saved papers intact.

## Editor QoL suite, Finder Documents library and workspace controls

- `tests/editor-productivity-tests.cjs` &amp; `tests/productivity-browser-tests.cjs` verified `GlobalSettingsModal` 5 tabs (`Go to AI Settings` without nested dialogs, clean drag-out retention &amp; dirty Save/Discard/Keep backdrop guards, inline `Crawl4AIGuideModal` portal), custom `NumberStepper` spin controls, **Auto / On-demand / Off** preference sync, `latex-math-span` delimiter extraction &amp; Live Inline KaTeX Math Preview, Multi-File Editor Tabs, CSV/TSV/HTML Table Paste (`latex-table-paste`), Zen writing mode (`Alt + Shift + Z`, styled `Exit focus` button with `Minimize2` &amp; custom `TooltipProvider` overlay) &amp; `wordGoal` progress pill, Floating Quick-AI Selection Pill, `ProblemsPanel` **"Fix with Assist"**, and `WorkspaceNavigator` (`Ctrl + K`) **Outline** &amp; **AI Chats** tabs.
- `tests/library-browser-tests.cjs`, `tests/workspace-browser-tests.cjs`, `tests/dashboard-update-browser-tests.cjs`, &amp; remaining QA/standalone suites (`interaction`, `studio`, `premium`, `quality`, `build-history`, `major`, `controls`, `workspace-live-tests`, `privacy-regressions --live`, `workflow-regressions`, `format-regressions --live`, `edge-case-audit`, `engine-identity-audit`, `package-browser-tests`, `landing-demo-browser-tests`, `landing-privacy-tests`) passed against the isolated `2.0.8` standalone build, verifying Finder default List view, inline **Move to** alignment, rounded **Folders on top** toggle button highlight, square-outer/circle-inner `FolderColorPicker` with **HEX / RGB / HSL** tabs, fixed 20.5% (`320px` at 1280px, `350px` at 1707px, `360px` max) docked Assist layout, single-pane 100% / split 50/50 &amp; server-run-scoped split persistence, custom PDF zoom percentage popover (`20–300%` + presets) &amp; `AppDialog` environment rename, dedicated Dashboard **TeX Engine Check** modal (`Check engines` vs full 5-tab **Vezquill Settings**), balanced self-update progress card margins, and 90-second self-update refresh countdown guard.

[Test commands and prerequisites](DEVELOPMENT.md#verification)
