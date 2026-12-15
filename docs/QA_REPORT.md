# Vezquill 2.0.5 verification

| Area | Result |
| --- | --- |
| Windows x64 | 34 of 34 core &amp; browser QA groups passed (`qa-check.cjs --browser`), plus standalone live API, showcase, lifecycle probe, package &amp; runtime checks |
| Production build | Passed TypeScript and lint checks with zero warnings |
| Native PDF builds | pdfLaTeX, XeLaTeX and LuaLaTeX passed with MiKTeX |
| Browser | Dashboard, editor, template dialogs and responsive layout |
| macOS and Linux | Native installation tests were not run |

## Workspace controls

Playwright checked the dashboard and editor in Chromium, including release-note tables, keyboard selection, accent persistence, diagnostic results, Escape in both template dialogs, Find &amp; Replace single-click clear buttons (visible only when non-empty, clearing each field independently and resetting regex alerts without closing the panel or losing input focus, with dynamic right-padding clearance beside match counters including `>= 1,000` matches), Paper Review and Persistent Notes overflow-safe inputs/textareas across `320`-`1500` px viewports and `amber`/`metallic`/`cyan` palettes, and the redesigned missing-package progress card (`MissingPackages` orbital ring indicator, indeterminate `progressbar`, live `status` announcements, focus containment and Escape guard while busy, step transitions from lookup to install, 320px narrow mobile wrapping and reduced-motion meter styling). Layout checks covered 320, 390, 768 and 1440 pixel widths. The release dialog used a simulated GitHub response with the published Markdown format.

The navigation test entered text and immediately selected the Vezquill logo. The dashboard opened in the same tab, and the project API returned the saved edit. A separate simulated save conflict kept the editor open with an error message.

## Project library, AI streaming and academic writing

The Documents browser test uses disposable papers and folders to check sidebar/main-view Finder folders, right-click and three-dot menus, folder rename/recolor/move, drag-and-drop for papers and folders, view persistence after reload, inline renaming, numbered duplication, non-empty folder recycling and intact folder restoration, Empty recycle bin, and confirmed permanent deletion. A permanent deletion request for an active project is rejected.

The AI provider and Assist browser suites cover configurable timeout settings (default 600s / 10 minutes, presets, custom range and No limit shared with Paper Review), SSE/NDJSON live streaming with reasoning deltas, server-side Undici timeout bypass for multi-minute local inference, Stop server cancellation (verified end-to-end against a loopback streaming server), Retry error recovery, and accurate timeout/abort/connection error classification.

The Windows browser run covered folder and tag filters, favorites, archiving, copying a project, restoring a recycled project with its snapshot, duplicate citation detection, unused citations, missing references, section estimates, glossary suggestions, snippets and bibliography insertion. A separate check created a new paper from a saved template.

The backup test substitutes browser-private storage for the native folder chooser, opens the generated ZIP and checks the image bytes. It triggers the scheduled callback after navigating into the editor and waits for a second ZIP. Native folder permissions and long-running background timers still depend on the browser. The DOI dialog uses a controlled response in automated tests. A separate live lookup of `10.1038/nature12373` returned a BibTeX record from Crossref.

## Compilation and installation history

Windows verification also covered `smoke-test.js` (5/5), `engine-identity-audit.cjs` (all three engines), `workspace-live-tests.cjs`, `workflow-regressions.cjs`, `format-regressions.cjs --live`, `pdf-chat-regressions.cjs --live`, `privacy-regressions.cjs --live`, and `edge-case-audit.cjs` (5/5, including nested source compilation and SyncTeX round-trip compatibility for both `file` and `sourceFile` payloads). Native PDF and SyncTeX checks covered pdfLaTeX, XeLaTeX and LuaLaTeX with MiKTeX, including stale-map rejection (`409`). On the minimal portable MiKTeX base (155 archives), `feature-audit.cjs` passed 18/25 checks; the 7 failures are `Biber resolves citation` (`biblatex.sty`) and templates `article` (`kvsetkeys.sty`), `circuit` (`siunitx.sty`), `math` (`amsthm.sty`), `exam` (`exam.cls`), `minimal` (`geometry.sty`) and `beamer` (`beamer.cls`), which depend on optional CTAN packages beyond the minimal base. `package-browser-tests.cjs` verified missing-package diagnostics, catalog lookup, refusal of unapproved installs and unknown custom classes without modifying the distribution.

Run `scripts/grouped-packages-browser-tests.cjs` only against a disposable, freshly installed MiKTeX environment. Set `VEZQUILL_TEST_URL` to its loopback address and `VEZQUILL_TEST_DISPOSABLE=yes`. The test approves real package installation into that distribution.

Windows x64 checks include a production build, TypeScript, lint, and installer and project recovery tests. The update fixture terminates a child process after the new build directory is moved, then tests rollback. This simulates process loss during installation.

The Windows 2.0.4 maintenance run used an isolated installation with a borrowed Node runtime and its own npm cache and MiKTeX. The dashboard reached the live GitHub 2.0.3 release and completed a repair. A local release fixture exercised a partial download, SHA-256 verification, extraction, rebuild and replacement. A corrupt archive was rejected in a separate regression test.

The missing-package dialog installed booktabs, multirow, esint and geometry with approval. The corrected sample loaded amsmath before esint, rendered a PDF and compiled again after the simulated upgrade without downloading more packages. Native checks covered all three engines. The uninstaller removed tracked outputs, tools, cache and unchanged source while retaining test papers. Website tests use the public build with browser TeX assets.

The dashboard browser test simulates release metadata, same-version `differentBuild` updates (`Install published build`), `X-Vezquill-Run` auto-reconnect polling, and offline transitions; an isolated managed instance test verified live `launch-local.cjs` IPC maintenance, rebuild and automatic server respawn with a fresh run ID. Installer, lifecycle and updater regressions verify standard destination bundle upgrades/downgrades, runtime/TeX reuse, fresh bundle Node adoption, `.vezquill-root` ownership markers, safe orphan toolchain cleanup, pre-flight modified-settings uninstall protection (`inspectSettings`, `keep`/`overwrite`/`strict` modes, non-interactive `--confirmed-full-cleanup` preservation), bounded Clack/fallback TUI rendering (`@clack/prompts` + Stage A renderer, including real Windows ConPTY TTY navigation, disabled-option skipping, Escape-to-back, Numpad Enter, and upfront modified-settings uninstall flows), 4-minute tab heartbeat TTL, `sendBeacon` `bye` cleanup, `5 × 5 min` idle auto-shutdown with active-job and OS-sleep clock-jump guards, authenticated `POST /api/system { action: 'shutdown' }`, and isolated detached `--detached --idle-shutdown` Playwright probes across Dashboard and Editor **Stop server** flows. `windows-runtime-regression.cjs` passed all uninstall and recovery cases. PowerShell (`6/6` scripts) and shell (`4/4` scripts) syntax validation passed with `0` errors.

[Test commands and prerequisites](DEVELOPMENT.md#verification)
