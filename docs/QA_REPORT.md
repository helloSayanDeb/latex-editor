# Vezquill 2.0.6 verification

| Area | Result |
| --- | --- |
| Windows x64 | 40 of 40 core &amp; browser QA groups passed (`qa-check.cjs --browser`), plus 10 standalone live/browser/runtime/smoke checks |
| Production build &amp; static | `tsc --noEmit` (`0` errors), `eslint .` (`226` files, `0` errors, `0` warnings), `next build` (`23/23` static pages, PDF.js `4.10.38`, `441` browser TeX resources), `npm ci --dry-run --omit=dev` (`exit 0`) |
| Native PDF builds | `pdfLaTeX`, `XeLaTeX` and `LuaLaTeX` passed with portable MiKTeX (`smoke-test.js` 5/5, `workspace-live-tests.cjs`) |
| Browser (Playwright Chromium) | 14/14 suites passed, including AI Chat History, Strict Desktop Context Menus, Unified Global Settings &amp; Editor QoL |
| Script syntax | PowerShell AST (`6/6` `.ps1` scripts) and Bash `bash -n` (`4/4` Unix/command scripts) passed with `0` errors |
| macOS and Linux | Native installation and runtime tests were not run |

## AI chat history, Global Settings and Strict Desktop right-click controls

- `scripts/chat-history-regressions.cjs` (isolated `VEZQUILL_CHAT_HISTORY_DIR` / `VEZQUILL_DATA_DIR`) verified OS directory precedence, schema round-trip and auto-title preservation (`> 4500` chars), deep secret scrubbing (`apiKey`, `encryptedKey`, `masterPass` absent without truncating long replies), UUID &amp; symlink guards, self-healing `index.json` rebuild across deletion/corruption/untracked files, search (content + reasoning), filters, pin/inline rename, single delete, paper-deletion decoupling, and Next.js `/api/ai/history` &amp; `/api/ai/history/[id]` routes.
- `scripts/ai-chat-history-browser-tests.cjs` verified `Saved`/`Temporary` header toggles, Settings toggle syncing, `+ New chat`, page-reload auto-restore, **AI Chat History** panel (**This paper** / **All papers** after paper deletion, search, provider filter, pin, inline rename, per-message copy, **Resume in chat**, single delete and confirmed **Delete all**).
- `scripts/context-menu-policy-tests.cjs` &amp; `scripts/context-menu-browser-tests.cjs` verified native `contextmenu` suppression (`defaultPrevented`) globally across workstation and showcase routes (`/?showcase`, `/guide`, `/changes`, `/troubleshooting`, Dashboard, `/vezquill`), custom Vezquill menus across all seven zones (`Documents`, `Code Editor`, `Open File Tabs`, `PDF Preview`, `File Tree`, `AI Assist Chat`, `Text Inputs`), keyboard navigation, viewport clamping, and live toggling via **Right-Click Controls** inside `GlobalSettingsModal`.
- `scripts/windows-runtime-regression.cjs` verified Windows uninstall and interrupted bootstrap cleanup paths preserve personal `chat-history` and saved papers intact.

## Editor QoL suite, workspace controls and compiler/installer history

- `scripts/editor-productivity-tests.cjs` &amp; `scripts/productivity-browser-tests.cjs` verified `GlobalSettingsModal` navigation (`Go to AI Settings` without nested dialogs), **Auto / On-demand / Off** preference sync, `latex-math-span` delimiter extraction &amp; Live Inline KaTeX Math Preview, Multi-File Editor Tabs, CSV/TSV/HTML Table Paste (`latex-table-paste`), Zen writing mode (`Alt + Shift + Z`) &amp; `wordGoal` progress pill, Floating Quick-AI Selection Pill, `ProblemsPanel` **"Fix with Assist"**, and `WorkspaceNavigator` (`Ctrl + K`) **Outline** &amp; **AI Chats** tabs.
- All core &amp; browser suites (`interaction`, `workspace`, `studio`, `premium`, `quality`, `ai`, `build-history`, `dashboard-update`, `major`, `library`, `controls`) and standalone checks (`workspace-live-tests.cjs`, `privacy-regressions.cjs --live`, `workflow-regressions.cjs`, `format-regressions.cjs --live`, `pdf-chat-regressions.cjs --live`, `package-browser-tests.cjs`, `landing-demo-browser-tests.cjs`, `landing-privacy-tests.cjs`, `smoke-test.js`) passed against the `2.0.6` production build.

[Test commands and prerequisites](DEVELOPMENT.md#verification)
