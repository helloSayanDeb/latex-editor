# How Vezquill compiles a paper

## Download verification

| Download | Integrity check |
| --- | --- |
| Vezquill desktop archives | SHA-256 from GitHub release metadata |
| Windows private Node.js | SHA-256 from the Node.js distribution checksums |
| Windows MiKTeX setup utility | Pinned SHA-256 from the [MiKTeX download page](https://miktex.org/download) |
| TinyTeX | SHA-256 from the TinyTeX GitHub release |
| TeX Live installer | SHA-512 from CTAN |

A checksum from the same download service detects corruption but cannot independently authenticate that service. Subsequent package downloads use the selected distribution's package manager. TeX Live and TinyTeX use `tlmgr`. If a search reports that GPG is unavailable, the repository signature could not be verified. Vezquill does not install a system GPG executable. For manual review before installation, disable automatic package installation in Settings.

## Private compiler setup

Vezquill downloads installers inside the recorded compiler directory and clears staging files after setup. Both uninstall options remove the recorded compiler tree. Existing distributions selected by path are outside this process.

| Platform | Private downloads |
| --- | --- |
| Windows x64 | MiKTeX Portable, TinyTeX, TeX Live |
| Windows ARM64 | TeX Live under x64 emulation |
| macOS and Linux | TinyTeX, TeX Live |

Setup verifies the Windows MiKTeX utility against its pinned SHA-256, TinyTeX against the official release asset digest and TeX Live against the CTAN SHA-512 file. Package managers handle subsequent downloads. A checksum failure stops setup before execution. No Vezquill package mirror is required.

The MiKTeX Essentials bundle includes TeXworks during staging. Vezquill removes the editor and its launcher. Choose TinyTeX if you want to avoid that download entirely.

## Compilation and supporting tools

- Startup failures retain executable, stage, exit code and hexadecimal Windows status. Missing DLL, architecture/load failure, permissions and format initialization have distinct guidance. Setup exposes executable startup problems instead of silently reporting every broken executable as absent.
- BibTeX, Biber and MakeIndex resolve beside the selected engine rather than falling back to another distribution. Standard/final builds run MakeIndex when a nonempty index is generated; quick builds skip auxiliary stages.
- Nested main files compile from their source directory, with uploaded project resources available to TeX and bibliography tools. Generated outputs stay in the disposable build directory.
- Root/program/engine directives are validated. Missing roots, cycles, project escapes and engine conflicts produce actionable errors; engines are never silently switched. Resolved main-file identity travels with the PDF for SyncTeX.
- Cancel build aborts the request and terminates the native process tree. Timeouts use the same tree cleanup. Existing revision checks reject stale responses; cancellation retains the previous preview.
- Existing catalog-based package approval and TikZ library recovery remain in place.

## Package lookup

Vezquill checks all distinct literal styles declared with `\usepackage` and `\RequirePackage` in the main preamble. Checks and missing-file searches run in batches of ten. Each installation batch has its own countdown when enabled. Later searches skip files supplied by earlier batches. During compilation it also reads errors for indirect dependencies, including font metrics, Type 1 fonts, encoding files and BibTeX styles. Project files with matching names stay out of catalog searches. Recovery pauses if the same file is still missing after verification. The compiler can discover additional dependencies in later passes.

On port 2303 the local dashboard asks for browser notification permission on first visit. A ten-second guide appears on each dashboard load until permission is granted. If Chrome hides the request, click **Notifications blocked** in the address bar and choose **Allow for this site**. For a blocked site, open site controls and allow notifications. The editor never shows the guide. Turn alerts off in **Settings > TeX Engines & Appearance > Packages & notifications** without revoking browser permission. Background alerts omit document names and source text.

A working compiler can still need extra `.sty`, `.cls`, TikZ/PGF `.code.tex` libraries or other LaTeX support files. When compilation reports one missing, Vezquill opens a recovery prompt with the exact filename. Clicking **Compile** starts a 10-second countdown after all missing files have a single catalog match. Choose **Install now** to skip the wait or **Cancel countdown** to review manually. Each retry can find another group. Dashboard package searches and automatic previews always require manual approval. Disable timed installs in **Settings > TeX Engines & Appearance > Packages & notifications**. Ambiguous matches require a selection; missing custom journal files may have no catalog match and must be supplied with the template.

TeX Live and TinyTeX check installed files and the configured repository snapshot first. Vezquill uses a snapshot for up to 24 hours. Without a current snapshot, TeX Live 2026 installations using the CTAN redirector or TinyTeX's tlnet.yihui.org can resolve 123 common filenames from a bundled index. Other years and custom repositories skip that fallback. Vezquill groups unresolved names into one online query. Changing the local package database or repository invalidates cached matches. Cancel a search or countdown before installation. Once the manager starts writing files, let it finish. Reported package counts track installation steps, not downloaded bytes.

The selected engine determines the package manager: MiKTeX uses `miktex packages`; TeX Live, TinyTeX, BasicTeX and MacTeX use `tlmgr`. File catalog contents map filenames to package IDs rather than guessing from filenames. MiKTeX catalog refresh is available in the dialog. Installation uses the configured repository and may include dependencies. Internet access, a compatible repository and writable installation folders are needed. Vezquill never requests an administrator password or runs `sudo`: administrator-only installations need the vendor package manager. System fonts, images, project `.tex` files and syntax errors are separate problems.

Normal MiKTeX compile jobs disable its hidden/unattended installer for that invocation only. Vezquill handles package recovery. Successful installation retries compilation; another missing dependency may produce another prompt. Recovery does not rewrite source. Installation events are recorded in the local audit log. Adding a package does not make a pre-existing distribution owned by the Vezquill uninstaller.

Vendor references: [MiKTeX package commands](https://docs.miktex.org/manual/miktex-packages.html), [MiKTeX installer flags](https://docs.miktex.org/manual/miktex-pdftex.html), [TeX Live package manager](https://tug.org/texlive/tlmgr.html).

[Engine verification](QA_REPORT.md#compilation-and-installation-history)
