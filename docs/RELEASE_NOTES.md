Vezquill 2.0.8 delivers complete security hardening across `SEC-01` – `SEC-32` and removes all remaining legacy branding traces across the entire codebase, installers, and workflows.

- **Bootstrappers, installers & system binaries (`SEC-01`, `SEC-02`, `SEC-05`, `SEC-06`, `SEC-07`, `SEC-08`, `SEC-17`, `SEC-20`, `SEC-25`, `SEC-32`).** Pins `/usr/bin/sudo --` and absolute OS system binaries (`powershell.exe`, `tar.exe`, `rundll32.exe`, `/usr/bin/tar`, `/usr/bin/open`, direct `npm-cli.js`), inspects tarballs and ZIP archives before extraction (blocking Zip Slip and symlinks), enforces Windows `\\?\` long-path-safe extraction & cleanup (`bootstrap.ps1`, `setup-node.ps1` stripping nested top-level Node directory and auto-recovering pre-workspace interrupted runs, TeX Live `install-tl.zip`, and `uninstall-windows.ps1`/`uninstall-runtime.ps1`) so stock Windows PCs without `LongPathsEnabled` never hit the 260-character `MAX_PATH` limit, enforces SHA-512 verification for Windows TeX Live net installs and SHA-256 release asset digests in both bootstrappers, hardens `{ pid, startedAt }` checks across updater/uninstallers, and pins GitHub Actions commit SHAs plus `playwright@1.66.0`.
- **Server boundaries, SSRF, CSP nonces & subprocess isolation (`SEC-03`, `SEC-04`, `SEC-10`, `SEC-11`, `SEC-12`, `SEC-13`, `SEC-14`, `SEC-15`, `SEC-16`, `SEC-18`, `SEC-21`, `SEC-22`, `SEC-23`, `SEC-24`, `SEC-28`, `SEC-29`, `SEC-30`).** Fail-closes `/api/system` and `/api/crawl4ai` session/origin/same-origin checks, validates OpenAI `baseUrl` against SSRF/plain HTTP, moves `CRAWL4AI_API_TOKEN` out of Docker CLI flags into `env` and pins `unclecode/crawl4ai:0.9.6@sha256:4603d7c4d69769673dfa1214fa9abbcac2a874d4d9af07d784782af528b65c68`, restricts `crawl4ai-bridge.py` to `127.0.0.1`, exports allowlisted `sanitizedChildEnv()` so session/run tokens never reach external subprocesses, switches Next.js CSP to dynamic per-request nonces (`'strict-dynamic'`) with clean IPv6 handling, hardens Git remotes/flags, adds atomic symlink-safe writes & `publicErrorMessage()` error redaction, and tightens route/snapshot/archive bounds.
- **ReDoS, encryption & UI hardening (`SEC-09`, `SEC-19`, `SEC-26`, `SEC-27`, `SEC-31`).** Eliminates inline-math and diagnostics regex backtracking, removes the legacy `v2` static-salt PBKDF2 fallback (requiring `v3:` exclusively), enforces `safeExternalUrl()` before external opens, adds KaTeX `maxExpand`/`maxSize` bounds, URL-encodes project IDs, and removes direct `innerHTML` clears.
- **Clean Vezquill rebranding.** Deletes `scripts/brand-path.cjs` and removes every remaining legacy branding reference and fallback across `src/`, `scripts/`, root scripts, `.gitignore`, and `next.config.ts`.

## Download Vezquill 2.0.8

| System | Download | Start setup |
| --- | --- | --- |
| Windows x64 or ARM64 | [Windows ZIP](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.8/Vezquill-2.0.8-Windows.zip) | Double-click **Vezquill Setup.cmd** |
| macOS on Apple Silicon or Intel x64 | [macOS archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.8/Vezquill-2.0.8-macOS.tar.gz) | Open **Vezquill Setup.command** or run `bash ./setup.sh` |
| Linux x64 or ARM64 with glibc | [Linux archive](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.8/Vezquill-2.0.8-Linux.tar.gz) | Run `bash ./setup.sh` in the extracted folder |

Extract the entire archive, including hidden files, to a writable folder. Setup needs internet access. Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later and npm.

Choose **Install and run**, then select a TeX distribution or continue in editing-only mode. From your Desktop or Start Menu shortcut, Vezquill starts a hidden background server, opens `http://127.0.0.1:2303/`, and closes the launcher console automatically; use **Stop server** anytime or let it auto-close 25 minutes after the last tab closes.

[SHA-256 checksums](https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.8/SHA256SUMS.txt) · [Installation guide](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.8/README.md#install-vezquill)

## Upgrading from 2.0.7

Save open papers in every tab. In a managed installation, choose **Check for updates** on the local dashboard, then **Update now**, **Install published build**, or **Install latest fix**. Vezquill applies the update and restarts automatically; saved papers, personal `chat-history`, settings and installed compilers stay in place. You can also extract the platform archive and run **Vezquill Setup.cmd** (or `bash ./setup.sh`) to update or repair your standard installation cleanly while reusing Node and TeX runtimes.

## Verification

All **40 of 40** QA groups (`qa-check.cjs --browser`, covering 26 offline/regression/TypeScript/ESLint checks and 14 Playwright Chromium suites), `npm audit --omit=dev` (`0` vulnerabilities), `next build` (`24/24` dynamic pages, `0` warnings), `npm ci --dry-run --omit=dev`, PowerShell/Bash syntax checks, and 11 standalone live/browser/runtime suites (`workspace-live-tests.cjs`, `workflow-regressions.cjs`, `edge-case-audit.cjs`, `engine-identity-audit.cjs`, `privacy-regressions.cjs --live`, `format-regressions.cjs --live`, `chat-history-regressions.cjs --live`, `package-browser-tests.cjs`, `landing-demo-browser-tests.cjs`, `landing-privacy-tests.cjs`, and `windows-runtime-regression.cjs`) passed on Windows x64 (`pdfLaTeX`, `XeLaTeX`, `LuaLaTeX` via MiKTeX). Legacy branding scans (`lemmata`, `texstudio`, `brand-path`) returned `0` matches. Native macOS and Linux runtime installations were not executed.

[QA report](https://github.com/helloSayanDeb/latex-editor/blob/v2.0.8/docs/QA_REPORT.md) · [Full changelog](https://github.com/helloSayanDeb/latex-editor/compare/v2.0.7...v2.0.8)
