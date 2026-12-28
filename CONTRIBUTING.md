# Contributing to Vezquill

Search [existing issues](https://github.com/helloSayanDeb/latex-editor/issues) before opening a bug report or feature request. For a security concern, follow [SECURITY.md](SECURITY.md).

## Run a development copy

Use a Git clone of your fork. The platform downloads omit development tools and tests. Use Node.js 24 LTS and npm, and stop any local instance using port 2303.

```sh
git switch -c fix/short-description
npm ci
npm run dev
```

Open [the dashboard](http://127.0.0.1:2303/) or [the public site preview](http://127.0.0.1:2303/?showcase). For compiler changes, select an installed TeX distribution and test with a disposable paper.

## Check the change

- Run `npm run lint` and `npm run qa`. Stop the development server before running `npm run build`.
- Add a regression test for a bug fix. For interface changes, check keyboard navigation and a narrow window.
- For setup changes, use an isolated account or VM. Verify that an uninstall preserves existing tools and any work the user chose to keep.

The [development guide](docs/DEVELOPMENT.md) covers platform checks and release packaging.

## Open a pull request

Target `main`. Describe the problem, the change and the checks you ran, including the operating system and TeX engine when relevant. Include before and after screenshots for visible changes. Use synthetic examples and remove personal paths, private papers and credentials.

Keep generated builds, local settings and release archives out of commits. Update the relevant [workspace](docs/WORKSPACE_GUIDE.md) or [compiler](docs/COMPILER_GUIDE.md) guide when behavior changes.

## Per-build release checklist

Whenever publishing a new version or numbered build (`vX.Y.Z · Build N`), update all of these together in the same commit:

1. `package.json` — bump `vezquillBuild` (and `version` when releasing a new version).
2. `src/lib/site-data.ts` — add the new entry under `CHANGELOG_RELEASES` and move the previous `currentRelease` into `VERSION_OPTIONS` and release history.
3. `src/components/site/ArchitectureShowcase.tsx` — update the displayed release/build line inside the install scene.
4. `docs/RELEASE_NOTES.md` — add the new build's summary, upgrade notes, and honest verification results.
5. `README.md` — refresh the **What's new** summary and release badge/links if changed.
6. `docs/QA_REPORT.md` — record the checks executed for this build (and anything intentionally skipped).
7. GitHub Release — upload all 3 platform archives plus `SHA256SUMS.txt` labeled `(Build N)` and confirm SHA-256 digests match.
