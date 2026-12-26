# Developing Vezquill

## Source and desktop packages

Git clones and GitHub source ZIPs include the full development tree. Desktop installers and stable updates download the platform archives from GitHub Releases.

| Path | Purpose |
| --- | --- |
| `src/`, `public/` | Application code, fonts and browser assets |
| `scripts/` | Setup, runtime, compiler and maintenance entry points |
| `scripts/installer/` | Platform launchers and compiler installation helpers |
| `scripts/maintenance/` | Distribution policy and managed cleanup |
| `tests/` | Regression tests, browser checks, lifecycle tests and fixtures |
| `tools/` | Website assets, style generation and release packaging |

Run `npm run release:build` from a clean commit with Git, tar and Node.js available. It creates Windows, macOS and Linux packages in a new `tmp/release-*/assets/` directory. The builder reopens each archive, checks its manifest and revision, verifies platform entry points and writes `SHA256SUMS.txt`. It does not publish anything.

The desktop file policy lives in `scripts/maintenance/distribution.cjs`. Desktop packages retain the dependency lockfile and setup scripts. Development commands, tests, workflows and internal documentation stay in the source repository. The README links to the tagged documentation.

Vezquill is a local Next.js workspace served in your browser. Editing runs in CodeMirror, PDF parsing runs in a PDF.js worker, and an installed TeX distribution performs compilation. Source and PDF stay side by side; the assistant docks when space permits.

## Local routes

- `/` opens the dashboard on loopback hosts. Use `/?showcase` to preview the public website locally.
- `/vezquill` opens the editor. The dashboard passes the selected project ID in the `project` query parameter.
- On Windows, run `node tests/windows-runtime-regression.cjs` to exercise disposable uninstall fixtures, including launcher removal. Run `node tests/wizard-regressions.cjs` to check menu sizing and private TeX Live profiles.

## Browser demo

Use `npm ci` with development dependencies and `npm run build` or `npm run dev` for the public site. Both prepare PDF.js and run `tools/demo-assets.cjs` to stage the pinned compiler, its license and a compressed article bundle under `public/vendor/tex-demo/`. Direct `next build` skips this preparation. The guided local installer omits these development dependencies.

Run `node tests/landing-demo-browser-tests.cjs` with Playwright and `VEZQUILL_TEST_URL` pointing to a running test instance. The test reads the downloaded PDF to verify edits and checks the missing-package prompt, setup handoff and syntax-error recovery.

## Release numbering

For small UI corrections, increment `vezquillBuild` in `package.json` and replace the platform archives and checksums together. Keep the filenames stable. Set each GitHub archive label to the filename followed by ` (Build N)`, where N matches the packaged build. Unnumbered archives count as build 1. Record the revision in the release history and keep the version tag aligned with the published source.

For significant fixes and security changes, increment the patch version. For new features, increment the minor version. Reset the build to 1 with each new version.

## Windows release testing

On a disposable Windows account, run `node tests/removal-menu-tests.cjs` alongside the runtime and wizard checks above. Test the Windows release archive and the published PowerShell installer separately. Record the selected Node.js runtime and TeX distribution.

Launch Vezquill from Start, compile a sample paper and save it. Choose **Uninstall and keep my work**, reinstall and reopen the paper. Test **Remove everything** only with disposable data. Verify that the shortcuts are removed and independently installed tools remain available.

## Source layout

| Directory | Purpose |
| --- | --- |
| `src/app` | Landing page, `/vezquill` workspace, API routes and styles |
| `src/components` | Editor, preview, assistant and dialogs |
| `src/lib` | Compilation, storage, AI adapters, source analysis and editor integrations |
| `public` | Shared SVG branding, licensed fonts and offline PDF assets |
| `scripts` | Launchers, asset synchronization, packaging and repeatable checks |
| `docs` | Setup, supported features, QA and release documentation |

The PDF viewer uses Canvas 2D and a parsing worker. The landing illustration uses a separate high-DPI Canvas 2D scene. Build scripts synchronize the PDF module/worker/font data. The browser uses `public/favicon.svg`. Keep third-party licenses and design credits with their assets.

## Local data and generated files

`projects/` and `vezquill-settings.json` are private local data. Preserve them when cleaning a checkout. `node_modules/` is required to run/build from source. `.next/` is generated and required by the production launcher after a build.

Temporary test logs, screenshots, PDFs and machine-readable results belong in ignored `tmp/`, not in `docs/`. Test scripts create this directory as needed. They create disposable projects; always use isolated server storage for API/browser checks.

Installed TeX, Java/Ghidra and optional browser/research tools are external prerequisites, not application source. The local cleanup preserved development tools under the user's cache at `~/.cache/vezquill/development-tools`; that machine-specific location is not needed by other users or bundled in releases. `vezquill-settings.json` points to the configured TeX bin directory. Optional testing tools are selected with environment variables.

## Verification

```sh
npm ci
npm run build
npm run qa
npm run qa -- --api --browser
```

The last command requires an isolated running server, Playwright/Chromium, Git and the required TeX engines/packages. Use `VEZQUILL_TEST_URL`, `VEZQUILL_TEST_DATA_DIR`, `VEZQUILL_TEST_TEX_BIN` and `VEZQUILL_PLAYWRIGHT_PATH` to point at those prerequisites. Ordinary tests do not make paid AI calls; live model/crawler checks are opt-in.

See [QA results](QA_REPORT.md), [workspace guide](WORKSPACE_GUIDE.md), [paper-review setup](PAPER_REVIEW_GUIDE.md).

## Release archives

Each platform download includes the tagged source, `START-HERE.txt` and `.vezquill-source.sha256`. The installer records the manifest digest on first launch. The updater checks tracked files before replacement. GitHub’s automatic source archives and Git checkouts use the local rebuild workflow.
