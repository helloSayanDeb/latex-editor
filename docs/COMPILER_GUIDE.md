# How Vezquill compiles a paper

## Windows MiKTeX download errors

Mirrors can serve different revisions under the same filename. After trying CTAN, Windows setup checks the [Vezquill backup](https://github.com/helloSayanDeb/vezquill-toolchains) for the missing archive. Each installer selects a snapshot using its own package list. It accepts a backup file only if it matches the original SHA-256 checksum. This fallback applies to initial setup. The MiKTeX package manager still handles additional packages.

The public backup covers [selected files](https://github.com/helloSayanDeb/vezquill-toolchains/blob/main/public-files.json). If a file is unavailable or fails verification, retry MiKTeX to reuse verified downloads, or choose TinyTeX, TeX Live or an existing compiler directory. Leave checksum verification enabled.

## Compilation and supporting tools

- Startup failures retain executable, stage, exit code and hexadecimal Windows status. Missing DLL, architecture/load failure, permissions and format initialization have distinct guidance. Setup exposes executable startup problems instead of silently reporting every broken executable as absent.
- BibTeX, Biber and MakeIndex resolve beside the selected engine rather than falling back to another distribution. Standard/final builds run MakeIndex when a nonempty index is generated; quick builds skip auxiliary stages.
- Nested main files compile from their source directory, with uploaded project resources available to TeX and bibliography tools. Generated outputs stay in the disposable build directory.
- Root/program/engine directives are validated. Missing roots, cycles, project escapes and engine conflicts produce actionable errors; engines are never silently switched. Resolved main-file identity travels with the PDF for SyncTeX.
- Cancel build aborts the request and terminates the native process tree. Timeouts use the same tree cleanup. Existing revision checks reject stale responses; cancellation retains the previous preview.
- Existing catalog-based package approval and TikZ library recovery remain in place.

## Package lookup

A working compiler can still need extra `.sty`, `.cls`, TikZ/PGF `.code.tex` libraries or other LaTeX support files. When compilation reports one missing, Vezquill opens a recovery prompt with the exact filename. Choose **Find packages**, inspect the catalog match, then **Install packages & retry**. Lookup itself never installs. Ambiguous matches require a selection; missing custom journal files may have no catalog match and must be supplied with the template.

The selected engine determines the package manager: MiKTeX uses `miktex packages`; TeX Live, TinyTeX, BasicTeX and MacTeX use `tlmgr`. File catalog contents map filenames to package IDs rather than guessing from filenames. MiKTeX catalog refresh is available in the dialog. Installation uses the configured repository and may include dependencies. Internet access, a compatible repository and writable installation folders are needed. Vezquill never requests an administrator password or runs `sudo`: administrator-only installations need the vendor package manager. System fonts, images, project `.tex` files and syntax errors are separate problems.

Normal MiKTeX compile jobs disable its hidden/unattended installer for that invocation only; Vezquill presents its own approval prompt. Successful installation retries compilation; another missing dependency may produce another prompt. Recovery does not rewrite source. Installation events are recorded in the local audit log. Adding a package does not make a pre-existing distribution owned by the Vezquill uninstaller.

Vendor references: [MiKTeX package commands](https://docs.miktex.org/manual/miktex-packages.html), [MiKTeX installer flags](https://docs.miktex.org/manual/miktex-pdftex.html), [TeX Live package manager](https://tug.org/texlive/tlmgr.html).

[Engine verification](QA_REPORT.md#compilation-and-installation-history)
