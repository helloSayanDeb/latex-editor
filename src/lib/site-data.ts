export type OSKey = 'windows' | 'macos' | 'linux';

export interface InstallCommandInfo {
  label: string;
  shell: string;
  cmd: string;
  note: string;
  zipLabel: string;
  zipHint: string;
}

export interface OsMetaInfo {
  label: string;
  shellTitle: string;
  prompt: string;
  cmd: string;
  dest: string;
  engineHead: string;
  binPath: string;
  distNote: string;
  shortcutNote: string;
  compileKey: string;
}

export interface DemoStarter {
  id: 'integral' | 'series' | 'matrix' | 'missing';
  label: string;
  title: string;
  missingPkg?: string;
  code: string;
}

export interface ArchitectureStep {
  id: 'install' | 'engines' | 'dashboard' | 'workbench' | 'ai';
  step: string;
  title: string;
  tag: string;
  summary: string;
  points: string[];
}

export interface GuideSection {
  id: string;
  group: string;
  title: string;
  intro: string;
  table?: {
    head: string[];
    rows: string[][];
  };
  steps?: string[];
  paths?: [string, string][];
  callout?: {
    type: 'note' | 'tip' | 'important';
    text: string;
  };
}

export interface FaqItem {
  q: string;
  cat: string;
  a: string;
}

export interface IssueTemplateMeta {
  id: 'bug' | 'feature' | 'security';
  label: string;
  templateFile: string;
  titlePrefix: string;
  url: string;
  notice: string;
}

export interface ChangelogRelease {
  version: string;
  date: string;
  badge: 'Latest' | 'Released' | 'Archive' | 'Initial';
  items: string[];
}

export interface LegalDoc {
  title: string;
  meta: string;
  body: string;
}

export function detectClientOs(): OSKey {
  if (typeof navigator === 'undefined') return 'windows';
  try {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    const ua = `${nav.userAgentData?.platform || ''} ${navigator.platform || ''} ${navigator.userAgent || ''}`.toLowerCase();
    if (ua.includes('mac') || ua.includes('darwin')) return 'macos';
    if (ua.includes('linux') && !ua.includes('android')) return 'linux';
    return 'windows';
  } catch {
    return 'windows';
  }
}

export function detectEnvSummary(os: OSKey = detectClientOs()): string {
  const osLabel = os === 'macos' ? 'macOS' : os === 'windows' ? 'Windows 10/11' : 'Linux';
  if (typeof navigator === 'undefined') return osLabel;
  const ua = navigator.userAgent || '';
  let browser = 'Browser';
  if (/Edg\//.test(ua)) browser = 'Edge';
  else if (/OPR\//.test(ua)) browser = 'Opera';
  else if (/Chrome\//.test(ua) && !/Chromium/.test(ua)) browser = 'Chrome';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Safari\//.test(ua)) browser = 'Safari';
  return `${osLabel} · ${browser}`;
}

export const INSTALL_COMMANDS: Record<OSKey, InstallCommandInfo> = {
  windows: {
    label: 'Windows',
    shell: 'PowerShell',
    cmd: 'powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/helloSayanDeb/latex-editor/main/bootstrap.ps1 | iex"',
    note: 'Downloads a SHA-256 verified release, sets up a private Node.js runtime if needed, and recommends private MiKTeX on Windows x64.',
    zipLabel: 'Download Windows ZIP',
    zipHint: 'Extract anywhere and run Vezquill Setup.cmd. Existing Node and Git stay unchanged.',
  },
  macos: {
    label: 'macOS',
    shell: 'Terminal',
    cmd: 'curl -fsSL https://raw.githubusercontent.com/helloSayanDeb/latex-editor/main/bootstrap.sh | sh',
    note: 'Checks /Library/TeX/texbin (MacTeX) or installs private TinyTeX inside your Vezquill application folder.',
    zipLabel: 'Download macOS ZIP',
    zipHint: 'Extract and run start-vezquill.command. Native on Apple Silicon and Intel.',
  },
  linux: {
    label: 'Linux',
    shell: 'POSIX Shell',
    cmd: 'git clone https://github.com/helloSayanDeb/latex-editor.git vezquill && cd vezquill && npm install && npm run build',
    note: 'Requires Node.js 22.13+ and npm. Uses system TeX Live or private TinyTeX; binds strictly to 127.0.0.1:2303.',
    zipLabel: 'Download Source Archive',
    zipHint: 'Extract and run bash ./setup.sh to verify compilers and build the local app.',
  },
};

export const OS_META: Record<OSKey, OsMetaInfo> = {
  windows: {
    label: 'Win',
    shellTitle: 'Windows PowerShell · bootstrap.ps1',
    prompt: 'PS>',
    cmd: 'irm https://raw.githubusercontent.com/helloSayanDeb/latex-editor/main/bootstrap.ps1 | iex',
    dest: 'C:\\Users\\you\\AppData\\Local\\Vezquill\\source',
    engineHead: 'Windows x64 · MiKTeX',
    binPath: 'C:\\Users\\you\\AppData\\Local\\Vezquill\\miktex\\bin',
    distNote: 'Private MiKTeX recommended',
    shortcutNote: 'Desktop & Start Menu shortcuts',
    compileKey: 'Ctrl + Enter',
  },
  macos: {
    label: 'Mac',
    shellTitle: 'Terminal · bootstrap.sh',
    prompt: '%',
    cmd: 'curl -fsSL https://raw.githubusercontent.com/helloSayanDeb/latex-editor/main/bootstrap.sh | sh',
    dest: '~/Library/Application Support/Vezquill',
    engineHead: 'macOS · MacTeX / TinyTeX',
    binPath: '/Library/TeX/texbin',
    distNote: 'MacTeX or private TinyTeX',
    shortcutNote: 'Single-folder macOS launcher',
    compileKey: '⌘ + Enter',
  },
  linux: {
    label: 'Linux',
    shellTitle: 'Bash · setup.sh',
    prompt: '$',
    cmd: 'git clone https://github.com/helloSayanDeb/latex-editor.git vezquill && cd vezquill && bash ./setup.sh',
    dest: '~/.local/share/vezquill',
    engineHead: 'Linux · TeX Live / TinyTeX',
    binPath: '/usr/bin/pdflatex',
    distNote: 'TeX Live or private TinyTeX',
    shortcutNote: 'Local launcher & port 2303',
    compileKey: 'Ctrl + Enter',
  },
};

export const DEMO_STARTERS: DemoStarter[] = [
  {
    id: 'integral',
    label: 'Gaussian',
    title: 'A Gaussian integral',
    code: String.raw`\documentclass{article}
\usepackage{amsmath}
\title{A Gaussian integral}
\author{Vezquill Workspace}
\date{}

\begin{document}
\maketitle
\section{Evaluation by symmetry}
Squaring the improper integral starts with a line integral and turns it into a radially symmetric integral over the first quadrant:

\[ I = \int_{0}^{\infty} e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2} \]

\end{document}`,
  },
  {
    id: 'series',
    label: 'Basel',
    title: 'Basel problem identity',
    code: String.raw`\documentclass{article}
\usepackage{amsmath}
\title{Basel problem identity}
\author{Vezquill Workspace}
\date{}

\begin{document}
\maketitle
\section{Inverse-square summation}
Matching coefficients in the Maclaurin expansion of $\sin(x)/x$ gives the exact sum:

\[ \sum_{n=1}^{\infty} \frac{1}{n^2} = \zeta(2) = \frac{\pi^2}{6} \]

\end{document}`,
  },
  {
    id: 'matrix',
    label: 'Matrix',
    title: 'Planar rotation group',
    code: String.raw`\documentclass{article}
\usepackage{amsmath}
\title{Planar rotation group}
\author{Vezquill Workspace}
\date{}

\begin{document}
\maketitle
\section{Orthogonal generator}
Every counter-clockwise planar rotation admits an orthogonal representation with unit determinant:

\[ R(\theta) = \begin{pmatrix} \cos\theta & -\sin\theta \\ \sin\theta & \cos\theta \end{pmatrix} \]

\end{document}`,
  },
  {
    id: 'missing',
    label: 'Missing pkg',
    title: 'Commutative diagram',
    missingPkg: 'tikz-cd.sty',
    code: String.raw`\documentclass{article}
\usepackage{amsmath}
\usepackage{tikz-cd}
\title{Commutative diagram}
\author{Vezquill Workspace}
\date{}

\begin{document}
\maketitle
\section{External package required}
This example declares tikz-cd, which is outside the lightweight browser TeXLive demo engine:

\begin{tikzcd}
  A \arrow[r, "f"] & B \arrow[r, "g"] & C
\end{tikzcd}

\end{document}`,
  },
];

export const ARCHITECTURE_STEPS: ArchitectureStep[] = [
  {
    id: 'install',
    step: '01',
    title: 'Terminal install & verification',
    tag: 'BOOTSTRAP',
    summary: 'Paste one PowerShell or POSIX command. Setup fetches the latest archive, verifies SHA-256 checksums, isolates a private Node runtime, and leaves your system tools untouched.',
    points: [
      'Windows PowerShell, macOS & Linux POSIX scripts',
      'SHA-256 manifest verification & Zip Slip guards',
      'Zero admin elevation needed for standard installs',
    ],
  },
  {
    id: 'engines',
    step: '02',
    title: 'Engine setup & live PDF probes',
    tag: 'COMPILERS',
    summary: 'Checks your system for TeX Live, MacTeX, or MiKTeX—or installs a private compiler inside Vezquill and verifies pdfLaTeX, XeLaTeX, and LuaLaTeX by compiling real test PDFs.',
    points: [
      'Private MiKTeX recommended on Windows x64',
      'Compact TinyTeX or full offline TeX Live options',
      'Live test-PDF probe verifies every engine',
    ],
  },
  {
    id: 'dashboard',
    step: '03',
    title: 'Your local dark dashboard',
    tag: 'LIBRARY · 127.0.0.1',
    summary: 'Browse archival Page-1 previews, organize folders, check 3/3 engine status, manage all 5 maintenance tools, and run instant ZIP snapshots—all inside one quiet local hub.',
    points: [
      'Automatic 5-minute ZIP backups ON by default',
      '9 customizable workspace accent palettes locally',
      'Updates, diagnostics, Stop server & safe Uninstall',
    ],
  },
  {
    id: 'workbench',
    step: '04',
    title: 'Workbench, SyncTeX & error recovery',
    tag: 'SELF-HEALING',
    summary: 'Write LaTeX beside crisp PDF.js output with bidirectional SyncTeX jumping. When a .sty or font file is missing, Vezquill scans catalogs in batches of ten and auto-recovers cleanly.',
    points: [
      'Click PDF ↔ source line without losing scroll',
      'Unique CTAN matches auto-install after 10 seconds',
      'Ambiguous matches pause for user confirmation',
    ],
  },
  {
    id: 'ai',
    step: '05',
    title: 'Bounded AI assist & privacy gate',
    tag: 'OPTIONAL AI',
    summary: 'Connect local models (LM Studio, Ollama) for offline inference. Cloud APIs and Crawl4AI web research remain strictly opt-in behind an explicit source-sharing preview.',
    points: [
      'Ask mode explains; Edit mode proposes inline diffs',
      'Saved chat history survives upgrades and uninstalls',
      'Zero auto-upload across the 127.0.0.1 boundary',
    ],
  },
];

export const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'requirements',
    group: 'Getting started',
    title: 'System requirements & disk space',
    intro: 'Vezquill runs as a lightweight local Node.js server backed by ordinary files on your computer. Confirm your OS and storage before choosing a TeX compiler.',
    table: {
      head: ['Platform', 'Node.js requirement', 'Recommended compiler', 'Minimum free disk'],
      rows: [
        ['Windows 10 / 11 (x64)', 'Bundled private runtime option', 'Private MiKTeX', '~1.5 GB (MiKTeX) – 8 GB (Full TeX Live)'],
        ['macOS (Apple Silicon / Intel)', 'Bundled private runtime option', 'MacTeX or private TinyTeX', '~1.2 GB (TinyTeX) – 6 GB (MacTeX)'],
        ['Linux (x64 / arm64)', 'Node.js 22.13+ & npm', 'System TeX Live or TinyTeX', '~1.0 GB (TinyTeX) – 7 GB (Full TeX Live)'],
      ],
    },
    callout: {
      type: 'note',
      text: 'Your papers, citations, ZIP snapshots, and saved AI chat threads live outside the source bundle, so future upgrades and uninstalls never erase them.',
    },
  },
  {
    id: 'install',
    group: 'Getting started',
    title: 'Step-by-step installation',
    intro: 'Use the one-line command above for your detected OS, or download a platform ZIP archive from GitHub Releases and extract it to a writable folder you plan to keep.',
    steps: [
      'Run the one-line installer in PowerShell (Windows) or Terminal (macOS / Linux). Execution policy on Windows applies only to that single process.',
      'Setup checks the latest release, downloads the verified archive, inspects every file against the SHA-256 manifest, and blocks symlink / Zip Slip paths.',
      'If Node.js is absent or older than required, Setup offers an isolated private Node.js runtime without modifying any system Node or Git install.',
      'Choose Install (prepare for later) or Install and run (verify compilers and launch immediately on http://127.0.0.1:2303).',
    ],
    paths: [
      ['Windows', 'C:\\Users\\<you>\\AppData\\Local\\Vezquill\\source'],
      ['macOS', '~/Library/Application Support/Vezquill'],
      ['Linux', '~/.local/share/vezquill'],
    ],
    callout: {
      type: 'tip',
      text: 'Manual ZIP route: extract the release archive, then run Vezquill Setup.cmd (Windows) or bash ./setup.sh (macOS / Linux).',
    },
  },
  {
    id: 'compilers',
    group: 'Getting started',
    title: 'Choosing & verifying a TeX compiler',
    intro: 'Detected does not automatically mean verified. Vezquill runs real test-PDF compilation probes for pdfLaTeX, XeLaTeX, and LuaLaTeX before marking them ready.',
    table: {
      head: ['Distribution', 'Best for', 'On-demand packages', 'Offline readiness'],
      rows: [
        ['MiKTeX (Windows x64)', 'Recommended default on Windows', 'Yes — local catalog + fast installs', 'Grows as you compile'],
        ['TinyTeX', 'Compact macOS / Linux / Windows footprint', 'Yes — downloads needed styles', 'Core LaTeX built in'],
        ['Full TeX Live / MacTeX', 'Air-gapped or heavy research machines', 'Most CTAN packages preinstalled', 'Complete offline coverage'],
      ],
    },
    steps: [
      'Open the local Dashboard → click the 3/3 engine chip or Settings → TeX & Appearance.',
      'Select Verify engine to run a real minimal PDF probe, and Check welcome packages to confirm core styles compile cleanly.',
      'Using an existing custom install? Expand Install or repair a TeX distribution, paste your absolute bin directory (e.g. /Library/TeX/texbin), and click Save directory and check.',
    ],
  },
  {
    id: 'server',
    group: 'Getting started',
    title: 'Launching, notifications & stopping',
    intro: 'After installation finishes, Vezquill starts a detached background server bound strictly to loopback 127.0.0.1:2303—never exposed to your local network or the internet.',
    steps: [
      'Open Vezquill from your Desktop / Start Menu / macOS launcher shortcut. Your browser opens http://127.0.0.1:2303.',
      'Allow browser notifications on 127.0.0.1:2303 if you want alerts when long compiles finish or need package approval.',
      'When idle with no open browser tabs for 25 continuous minutes, the background daemon shuts down automatically to free memory.',
      'To stop immediately, click the Power (Stop server) icon in the Dashboard top bar between 3/3 and Settings to trigger the graceful 5-second shutdown.',
    ],
  },
  {
    id: 'first-paper',
    group: 'Writing',
    title: 'First paper & keyboard shortcuts',
    intro: 'Click + New paper inside the Dashboard dock (or Import ZIP to bring in an existing Overleaf project). Every action works with keyboard shortcuts:',
    table: {
      head: ['Shortcut (Win / Linux)', 'macOS', 'Action'],
      rows: [
        ['Ctrl + Enter', '⌘ + Enter', 'Compile active paper and refresh PDF preview'],
        ['Ctrl + K', '⌘ + K', 'Open Workspace Navigator (Files, Outline, AI Chats)'],
        ['Ctrl + F', '⌘ + F', 'Find & Replace with one-click clear buttons'],
        ['Ctrl + Shift + F', '⌘ + Shift + F', 'Format LaTeX source indentation cleanly'],
        ['Alt + Shift + Z', '⌥ + Shift + Z', 'Toggle Zen writing mode with optional word goal'],
        ['Ctrl + Click PDF', '⌘ + Click PDF', 'SyncTeX jump directly to matching source line'],
        ['Esc', 'Esc', 'Dismiss active modal, popover, or menu'],
      ],
    },
  },
  {
    id: 'editor-qol',
    group: 'Writing',
    title: 'Multi-file tabs, math preview & table paste',
    intro: 'Configure each writing helper to Auto, On-demand, or Off inside Settings → Editor:',
    steps: [
      'Multi-file tabs: open .tex, .bib, .sty, and chapter files side by side with active outline jumping.',
      'Inline KaTeX math preview: hover or place your cursor inside an equation to inspect rendered math without recompiling the whole document.',
      'Smart table paste: copy cells directly from Excel, Google Sheets, CSV, or HTML and paste straight into LaTeX tabular or booktabs syntax.',
      'Offline English spellcheck: highlights prose typos using a bundled dictionary while automatically skipping LaTeX commands and math spans.',
      'Quick-AI pill & Problems panel: select text for a focused inline prompt, or click Fix with Assist directly on any compiler error.',
    ],
  },
  {
    id: 'finder',
    group: 'Writing',
    title: 'Documents Finder & folders',
    intro: 'Manage all papers inside the unified Documents modal (top-right Documents button or dock folder icon):',
    steps: [
      'Default List view or Grid view with single-click select, double-click open, and Ctrl/⌘ multi-select.',
      'Create nested folders, customize accent tags with the HEX / RGB / HSL color picker, and toggle Folders on top.',
      'Use inline Move to dropdowns, Favorites, Archived, and full Recycle bin restoration for both papers and folders.',
      'All modified timestamps share a single consistent date format (e.g. Dec 27, 2026) across every view.',
    ],
  },
  {
    id: 'packages',
    group: 'Compilation',
    title: 'Missing package recovery & diagnostics',
    intro: 'Vezquill scans every declared \\usepackage and missing font encoding file in batches of ten before failing a build.',
    steps: [
      'Unique CTAN / MiKTeX / TeX Live match: starts a visible 10-second auto-install countdown so you can cancel if desired.',
      'Multiple candidate packages: pauses cleanly and lets you pick the exact package explicitly.',
      'Diagnostics show SyncTeX, BibTeX, and Biber availability alongside resolved binary paths and recent compile timings.',
      'Disable auto-install anytime under Settings → TeX & Appearance if you prefer strictly manual approval.',
    ],
  },
  {
    id: 'synctex',
    group: 'Compilation',
    title: 'SyncTeX bidirectional PDF navigation',
    intro: 'Vezquill compiles with SyncTeX coordinate maps enabled so navigating long theses stays effortless.',
    steps: [
      'Ensure you have not added -synctex=0 to custom build flags.',
      'Ctrl/⌘ + Click any paragraph, theorem, or equation in the PDF preview to focus the exact source line.',
      'Use Editor only / Split view / PDF only and custom zoom percentage popovers without losing your scroll position.',
    ],
  },
  {
    id: 'backups',
    group: 'Protection',
    title: 'Scheduled ZIP backups & snapshots',
    intro: 'Automatic ZIP backups are enabled by default and save every 5 minutes locally without overwriting manual archives.',
    steps: [
      'Open Tools in the Dashboard dock to check backup status, toggle scheduled backups on/off, or click Snapshot now for an immediate archive.',
      'Restore accidentally deleted drafts from Recycle bin (retained safely for 30 days) or re-import any saved .zip snapshot.',
      'Before major upgrades or uninstalls, Vezquill flushes pending writes and keeps your personal papers directory intact.',
    ],
  },
  {
    id: 'ai-assist',
    group: 'AI & privacy',
    title: 'Vezquill Assist & local AI models',
    intro: 'AI assistance is completely optional. Connect an on-device server for offline privacy or configure an API key explicitly.',
    steps: [
      'Local models: start LM Studio or Ollama on your computer. Vezquill discovers available models automatically inside Assist Settings and remembers your choice.',
      'Ask vs Edit source: Ask mode explains concepts; Edit mode proposes focused inline diffs for review before changing your file.',
      'Saved vs Temporary: toggle each chat thread individually. Saved threads persist in your OS app-data chat-history folder outside source/projects—surviving upgrades, reinstalls, and paper deletions.',
      'Two-pane AI Chat History modal: filter by This paper / All papers, search, filter provider, pin, rename inline, copy individual messages, or resume older threads.',
    ],
    callout: {
      type: 'important',
      text: 'Cloud AI providers receive only the source snippet you approve. Check the live source-sharing preview inside Assist Settings anytime.',
    },
  },
  {
    id: 'crawl4ai',
    group: 'AI & privacy',
    title: 'Optional Crawl4AI web research',
    intro: 'Fresh web research is off by default and explicitly toggled per prompt when you want current paper or documentation lookups.',
    steps: [
      'Open Assist Settings → Web research to launch the OS-aware graphical Crawl4AI setup guide.',
      'Choose either the isolated private AppData Python/uv/Chromium runtime or the official Crawl4AI Docker container (/health + /md).',
      'Tokens generate only after readiness checks pass, with reveal/copy controls. Note that Docker installs live at OS level and are not removed by Vezquill uninstall.',
    ],
  },
  {
    id: 'settings-menus',
    group: 'Customization',
    title: 'Global Settings, accents & right-click menus',
    intro: 'Press Settings inside the Dashboard top bar or Tools popover to customize all 5 unified tabs live:',
    steps: [
      'TeX & Appearance: switch between all 9 dynamic workspace accents (amber, slate, cyan, emerald, crimson, violet, blue, sage, rose), default engine, custom SVG cursor, and package recovery.',
      'AI & History / Editor / Backups: manage chat history persistence, streaming timeout (10 min default), spellcheck, table paste, and snapshot interval.',
      'Right-click controls: native browser context menus are replaced with themed keyboard-navigable menus across 7 configurable zones.',
    ],
  },
  {
    id: 'updates-uninstall',
    group: 'Protection',
    title: 'Updates, repair & safe uninstall',
    intro: 'Vezquill checks numbered builds even inside the same release version (e.g., v2.0.10 Build 6) and protects your data during every update or removal.',
    steps: [
      'Updates: open Tools → Updates & repair. Dashboard self-updates display a live progress card with a 90-second refresh countdown and reconnect automatically after restart.',
      'Uninstall: click Tools → Uninstall Vezquill to launch the visible removal terminal. After you confirm stopping the server, a 15-second tab countdown gives you time to copy the manual fallback command.',
      'Confirm permanent removal by typing exact uppercase DELETE (lowercase is rejected to prevent accidents).',
      'Manual fallback command: node scripts/maintenance/removal-menu.cjs from your install folder.',
    ],
    callout: {
      type: 'note',
      text: 'Your saved papers and local AI chat history remain preserved across updates, reinstalls, and uninstalls unless you explicitly choose to delete them.',
    },
  },
];

export const FAQS: FaqItem[] = [
  // Install
  { q: 'PowerShell blocks the Windows installer or shows an execution-policy error', cat: 'Install', a: 'Use the exact one-line command from the Install dialog or User Guide. Its -ExecutionPolicy Bypass flag applies only to that single PowerShell process and does not change your permanent Windows security policy.' },
  { q: 'Windows long-path (MAX_PATH) or interrupted ZIP extraction', cat: 'Install', a: 'Upgrade to v2.0.8 or newer and re-run the bootstrap command—extraction handles long nested node_modules paths and resumes interrupted setups automatically without erasing saved papers.' },
  { q: 'Where does Vezquill install on macOS, and how do I open it again?', cat: 'Install', a: 'Standard macOS installs keep the launcher, papers, saved AI chats, and private tools together under ~/Applications/Vezquill/. If macOS prompts about an unidentified launcher script, open it through right-click → Open or run bash ./setup.sh from Terminal.' },
  { q: 'What are the Linux prerequisites if there is no private Node option?', cat: 'Install', a: 'Linux requires Node.js 22.13 or later with npm and glibc (x64 or ARM64). Install Node via your package manager or nvm, extract the Linux archive to a writable folder, and run bash ./setup.sh.' },

  // Engines
  { q: 'TeX engine shows Unavailable after installation', cat: 'Engines', a: 'Open Settings → TeX & Appearance (or click the 3/3 engine chip) and run Check engines. If TeX Live, MacTeX, or MiKTeX is in a custom directory, paste the absolute bin path (/Library/TeX/texbin on macOS or C:\\texlive\\2026\\bin\\windows on Windows) and click Save directory and check.' },
  { q: 'Detected vs Verified — why does setup compile a test PDF?', cat: 'Engines', a: 'A compiler binary sitting on PATH can still fail due to missing format files or permissions. Vezquill compiles a real minimal test PDF (and checks welcome packages) so you know pdfLaTeX, XeLaTeX, and LuaLaTeX genuinely work before you start writing.' },
  { q: 'When should I switch between pdfLaTeX, XeLaTeX, and LuaLaTeX?', cat: 'Engines', a: 'Use pdfLaTeX for standard papers and fastest compiles. Choose XeLaTeX for system OpenType/TrueType fonts (fontspec) and multilingual Unicode scripts. Choose LuaLaTeX for advanced Lua scripting, microtype features, and very large TikZ/PGF plots.' },
  { q: 'MiKTeX vs TinyTeX vs Full TeX Live — which should I pick?', cat: 'Engines', a: 'On Windows x64, private MiKTeX is recommended (~1.5 GB initial, installs missing styles on demand). TinyTeX is the lightest option on macOS and Linux (~1.0–1.2 GB). Choose Full TeX Live or MacTeX (~6–8 GB) if you work offline frequently and want most CTAN packages preinstalled.' },

  // Packages
  { q: 'Compilation fails on a missing .sty or font encoding file (like 8r.enc)', cat: 'Packages', a: 'Vezquill scans declared styles in your preamble in batches of ten and recognizes wrapped font metric and encoding errors such as 8r.enc. Unique matches start a 10-second auto-install countdown with Install now and Cancel countdown controls.' },
  { q: 'Why did package recovery pause instead of installing automatically?', cat: 'Packages', a: 'When multiple packages match a filename, or when a filename is absent from the local catalog, Vezquill pauses so you choose explicitly. On online TeX Live searches, Vezquill also warns you if GPG is missing and repository signatures cannot be verified.' },
  { q: 'Can I turn off automatic package installation?', cat: 'Packages', a: 'Yes. Open Settings → TeX Engines & Appearance → Packages & notifications and disable automatic installation so every download requires manual approval. Only compile trusted LaTeX documents.' },

  // Compilation
  { q: 'Why does the website Live Demo fail on tikz-cd or pgfplots?', cat: 'Compilation', a: 'The public website demo runs inside a lightweight browser TeXLive worker with core packages only and a 12,000-character / 5-page limit. Install Vezquill locally to install full CTAN packages and compile natively with zero demo caps.' },
  { q: 'SyncTeX click jumps to the wrong line or does nothing', cat: 'Compilation', a: 'Make sure synctex is listed as detected in Tools → Diagnostics & storage, and remove any -synctex=0 flag from custom compile options. Recompile once to regenerate a fresh .synctex.gz coordinate map.' },
  { q: 'Why are -shell-escape or raw file-I/O commands restricted?', cat: 'Compilation', a: 'For safety, Vezquill compiles without -shell-escape and restricts dangerous TeX primitives, execution time, and output size. While this is not an OS-level sandbox, it guards against accidental unsafe commands inside downloaded papers.' },
  { q: 'Citations or bibliography show [?] instead of numbers', cat: 'Compilation', a: 'Confirm BibTeX or Biber is detected under Engine diagnostics, check that your .bib filename matches \\bibliography{...} or \\addbibresource{...}, and recompile so the bibliography pass runs after LaTeX resolves citation keys.' },

  // Workspace
  { q: 'Local port 2303 is already in use or the browser cannot connect', cat: 'Workspace', a: 'An earlier Vezquill session may still be running in the background. Click the Power (Stop server) icon in the Dashboard top bar for a graceful 5-second shutdown, or wait for automatic idle shutdown after 25 continuous minutes with no open browser tabs.' },
  { q: 'Browser notifications are blocked during background compiles', cat: 'Workspace', a: 'The Dashboard displays a browser notification permission guide on 127.0.0.1:2303 until allowed. Open your browser site permissions for 127.0.0.1:2303 and set Notifications to Allow. In-app status banners still show even if OS notifications are turned off.' },
  { q: 'Why do I see a "Made for larger screens" message on my phone?', cat: 'Workspace', a: 'Vezquill binds strictly to local desktop loopback (127.0.0.1:2303) and is designed for keyboard and split-pane desktop/tablet screens. The phone notice keeps accidental narrow views clean, while the public website Live Demo works comfortably on mobile.' },

  // AI & Web
  { q: 'LM Studio or Ollama models do not appear in Vezquill Assist', cat: 'AI & Web', a: 'Start your local server first (LM Studio default port 1234 or Ollama port 11434), ensure loopback access is enabled, and reopen Assist Settings. Vezquill lists both running and installed Ollama models, prefers a running model, and cancels discovery cleanly when the panel closes.' },
  { q: 'AI replies time out or stop midway — do I lose the text?', cat: 'AI & Web', a: 'No. Assist separates waiting for the first token from active generation timeouts, restores per-provider saved timeouts when switching models, and keeps any partial generated text if a reply is interrupted.' },
  { q: 'What is the difference between Ask, Edit source, and Web research?', cat: 'AI & Web', a: 'Ask answers questions without modifying your file. Edit source proposes focused inline diffs you review before applying (clicking Compile accepts pending edits by design). Web research calls your local Crawl4AI bridge only when toggled on explicitly.' },
  { q: 'Where is local AI chat history stored, and how do I use Temporary chats?', cat: 'AI & Web', a: 'Saved threads live in your personal OS app-data chat-history folder outside source/projects, so upgrades and uninstalls never erase them. Switch individual threads between Saved and Temporary right inside the composer, or turn off Save chat history globally in Settings → AI & History.' },
  { q: 'Crawl4AI Docker setup asks for WSL on Windows or stays offline', cat: 'AI & Web', a: 'On Windows, Docker Desktop requires WSL 2 before running containers. Run wsl --install in an elevated terminal, reboot, start Docker Desktop, and return to Assist Settings → Web research. Remember: Docker lives at OS level and is not removed by Vezquill uninstall.' },

  // Data & Backups
  { q: 'Does updating or uninstalling delete my papers or saved AI chats?', cat: 'Data & Backups', a: 'No. Your papers directory and saved AI chat-history folder sit outside the application source bundle and stay intact across updates, reinstalls, and uninstalls unless you explicitly choose permanent deletion.' },
  { q: 'How do automatic ZIP backups and Recycle bin recovery work?', cat: 'Data & Backups', a: 'Automatic ZIP backups are enabled by default and save every 5 minutes locally without overwriting manual archives. Click Snapshot now under Tools for an instant backup. Deleted papers move safely to Recycle bin and can be restored or re-imported from any .zip snapshot.' },
  { q: 'Can I use Vezquill completely offline?', cat: 'Data & Backups', a: 'Yes for editing, compilation (once your packages and fonts are installed), SyncTeX, offline English spellcheck, ZIP backups, and local AI (LM Studio or Ollama). Internet is used only for update checks, CTAN/MiKTeX/TeX Live downloads, DOI lookups, Git remotes, cloud AI, and Crawl4AI web research.' },

  // Updates & Removal
  { q: 'Why does the updater show a new build inside the same version number?', cat: 'Updates & Removal', a: 'Minor fixes ship as numbered builds inside the same release version (for example, v2.0.10 Build 6). The updater compares both version and build number, offers only SHA-256 verified platform archives, and checks that the downloaded archive matches its published build number.' },
  { q: 'Self-update finished — why is Refresh guarded for 90 seconds?', cat: 'Updates & Removal', a: 'Rebuilding the production Next.js bundle typically takes 45–120 seconds. Your Dashboard polls every 1.5 seconds and reloads automatically once the restarted server responds; the manual Refresh button unlocks after 90 seconds as a fallback.' },
  { q: 'How do I uninstall Vezquill cleanly (or manually if needed)?', cat: 'Updates & Removal', a: 'Open Tools → Uninstall Vezquill to launch the visible removal terminal and keep its completion summary on screen for 5 seconds. For manual removal, run node scripts/maintenance/removal-menu.cjs from your install folder and type exact uppercase DELETE to confirm.' },
];

export const ISSUE_TEMPLATES: Record<'bug' | 'feature' | 'security', IssueTemplateMeta> = {
  bug: {
    id: 'bug',
    label: 'Bug report',
    templateFile: 'bug_report.yml',
    titlePrefix: '[Bug] ',
    url: 'https://github.com/helloSayanDeb/latex-editor/issues/new?template=bug_report.yml',
    notice: 'Public issue. Remove credentials, private documents and personal paths before posting.',
  },
  feature: {
    id: 'feature',
    label: 'Feature request',
    templateFile: 'feature_request.yml',
    titlePrefix: '[Feature] ',
    url: 'https://github.com/helloSayanDeb/latex-editor/issues/new?template=feature_request.yml',
    notice: 'Suggest an improvement to a writing, review or setup workflow. Use a fictional example for private work.',
  },
  security: {
    id: 'security',
    label: 'Security contact',
    templateFile: 'contact.yml',
    titlePrefix: 'Request for a private security contact',
    url: 'https://github.com/helloSayanDeb/latex-editor/issues/new?template=contact.yml',
    notice: 'This issue is public. Leave the title unchanged and do not include technical details, links or attachments.',
  },
};

export const VERSION_OPTIONS = [
  'v2.0.10 · Build 6',
  'v2.0.10 · Build 5',
  'v2.0.10 · Build 4',
  'v2.0.10 · Build 3',
  'v2.0.10 · Build 2',
  'v2.0.10 · Build 1',
  'v2.0.9',
  'v2.0.8',
  'v2.0.7',
  'v2.0.6',
  'v2.0.5',
  'v2.0.4',
  'v2.0.3',
  'Public website',
  'Other / custom commit',
];

export const USAGE_OPTIONS = [
  'Terminal installer',
  'Release archive',
  'Git clone or source ZIP',
  'Public website',
  'Other',
];

export const ENGINE_OPTIONS = [
  'MiKTeX · pdflatex',
  'MiKTeX · xelatex',
  'MiKTeX · lualatex',
  'TinyTeX · pdflatex',
  'TinyTeX · xelatex',
  'TinyTeX · lualatex',
  'TeX Live / MacTeX · pdflatex',
  'TeX Live / MacTeX · xelatex',
  'TeX Live / MacTeX · lualatex',
  'Not applicable / Other',
];

export const CHANGELOG_RELEASES: ChangelogRelease[] = [
  {
    version: 'v2.0.10 · Build 6',
    date: 'Dec 27, 2026',
    badge: 'Latest',
    items: [
      'Redesigns the public website with a scroll-morphing Liquid Glass header, interactive Live Demo with browser TeXLive + PDF.js preview, 5-scene local architecture showcase, 14-section User Guide, searchable FAQs with server-rendered open GitHub issues, and dedicated legal pages (/license, /privacy, /terms).',
      'Redesigns the local Dashboard with real compiled PDF Page-1 thumbnail previews, scoped paper caps, floating dock Tools popover with dedicated Liquid Glass maintenance modals, and Finder polish.',
      'Adds shared FLIP sliding-pill motion primitives, live-tinted custom SVG cursors (with system cursor toggle in Settings), and strict desktop right-click protection across public and local surfaces.',
    ],
  },
  {
    version: 'v2.0.10 · Build 5',
    date: 'Dec 26–27, 2026',
    badge: 'Released',
    items: [
      'Checks all declared LaTeX styles in the main preamble in batches of ten and recommends private MiKTeX on Windows x64 (f7b777d).',
      'Guides local dashboard users through browser notification permission on port 2303 (8e73740).',
      'Broadens dependency recovery, detects missing font encodings such as 8r.enc, distinguishes multiple matches from missing catalog entries, and shortens the package countdown to 10 seconds (a4d3eb2, df3363b).',
      'Stabilizes local AI discovery (reports running + installed Ollama models, cancels discovery on close), remembers valid selections, distinguishes first-reply wait from generation timeouts, and preserves partial text (a4d3eb2).',
    ],
  },
  {
    version: 'v2.0.10 · Build 4',
    date: 'Dec 26, 2026',
    badge: 'Released',
    items: [
      'Runs TinyTeX and TeX Live file probes in parallel with a bundled 122-filename index for faster first-use searches (f9311bf).',
      'Recognizes freshly written Windows catalogs across filesystem and JS clock precision (9e92fe9).',
      'Updates parse5 to 8.1.1 (GHSA-wp8c-jm64-5g84), surfaces missing-GPG warnings on online searches, keeps the uninstall summary visible for 5 seconds, and verifies Windows recovery and removal (fae2837).',
    ],
  },
  {
    version: 'v2.0.10 · Build 3',
    date: 'Dec 26, 2026',
    badge: 'Released',
    items: [
      'Caches recent local TeX catalogs, batches unresolved filenames into one search, triggers recovery on wrapped font metric errors, streams installs, and adds timed compile countdown controls with background notifications (630ec95).',
      'Stop server attempts to close the current tab after five seconds where supported by the browser (630ec95).',
    ],
  },
  {
    version: 'v2.0.10 · Build 2',
    date: 'Dec 26, 2026',
    badge: 'Released',
    items: [
      'Adds numbered release build comparison inside the same version tag and verifies each archive matches its published build number (9bbc319).',
    ],
  },
  {
    version: 'v2.0.10 · Build 1',
    date: 'Dec 21, 2026',
    badge: 'Released',
    items: [
      'Adds contributor guides and .github/ISSUE_TEMPLATE/ forms, renames workspace docs, and retires hosted Windows/macOS CI installer tests (8f72ed3, d5aa414).',
      'Removes the Vezquill mirror dependency in favor of official private compiler setups—MiKTeX portable installer on Windows, plus TinyTeX and TeX Live (8e355c2, 3646c8c).',
      'Keeps managed macOS installs inside ~/Applications/Vezquill/ with Finder and dashboard uninstall access (974ac14).',
      'Ships SHA-256 verified dashboard updates, chat-import conflict preservation, slow MiKTeX download recovery, and Windows uninstall handoff/cleanup (c7cb375, c5b68b3).',
    ],
  },
  {
    version: 'v2.0.9',
    date: 'Dec 20–21, 2026',
    badge: 'Released',
    items: [
      'Adds resumable setup, startup verification, workspace safeguards, macOS launcher, LaTeX paste protection, and refreshed QA results (ac74054–3ebd25e).',
      'Separates developer tests and tooling from platform-specific Windows, macOS, and Linux distribution archives (41979ba, 8e63cca).',
      'Unifies uninstall choices and explicit permanent-removal confirmation across Windows, macOS, and Linux (ffdb007).',
    ],
  },
  {
    version: 'v2.0.8',
    date: 'Dec 17–19, 2026',
    badge: 'Released',
    items: [
      'Comprehensive security hardening pass (SEC-01..SEC-32) and clean Vezquill rebranding across scripts and UI (a9d26a1).',
      'Fixes Windows long-path (MAX_PATH) ZIP extraction and interrupted bootstrap recovery (c27bffb).',
    ],
  },
  {
    version: 'v2.0.7',
    date: 'Dec 16–17, 2026',
    badge: 'Released',
    items: [
      'Refines Crawl4AI Web research, Finder views, Assist layout, and workspace UX (85bccbc).',
      'Sets fixed Assist width to 20.5% (320–360px) and fixes update progress card margin (609c89d, 81f78c2).',
    ],
  },
  {
    version: 'v2.0.6',
    date: 'Dec 15–16, 2026',
    badge: 'Released',
    items: [
      'Adds persistent local AI chat history outside source/projects, Strict Desktop context menus, unified Global Settings, and the Editor QoL suite (e2e1121).',
      'Hardens AI system prompts, fixes OS chat-history storage, and ships Desktop Finder Documents UI, 1-line Assist header, and graphical Crawl4AI setup (7c3ce08, de9493a).',
      'Adds live self-update progress card, visibility reconnect, and cleans Vercel traces (9f3771a).',
    ],
  },
  {
    version: 'v2.0.5',
    date: 'Dec 14–15, 2026',
    badge: 'Released',
    items: [
      'Ships shared workspace controls, Document Manager with Recycle bin, Finder folders, accent-aware editor, and same-tab dashboard navigation (2225219–523cef0).',
      'Adds Undici AI timeout bypass, Find & Replace clear buttons with dynamic >=1000-match padding, Paper Review overflow fix, SyncTeX sourceFile compatibility, and hardened port probes (e662c22–d2b9650).',
      'Introduces Clack ConPTY CLI TUI with single hero banner, calm TeX check, detached background launcher, Defender-clean engine picker, safe modified-settings uninstall, and same-version main fix updates (5602f77–3629d5a).',
    ],
  },
  {
    version: 'v2.0.4',
    date: 'Dec 14, 2026',
    badge: 'Released',
    items: [
      'Recovers interrupted updates and saves, adds dashboard update checks and repair, verified release updates, and workbench web guides (33731b1, 3fc2f29).',
      'Improves PDF navigation, grouped package recovery, privacy controls, scheduled ZIP backups, DOI citations, and academic writing tools (d800c4e–9c16072).',
    ],
  },
  {
    version: 'v2.0.3',
    date: 'Dec 12–13, 2026',
    badge: 'Released',
    items: [
      'Renames Lemmata to Vezquill (af700a5), adds workspace locks and audit logging, verifies local presence, retries verified MiKTeX downloads, and automates missing-TeX lookups (af700a5–34508df).',
      'Refreshes workspace design, explains storage privacy, compiles editable LaTeX demos in the browser, ships Apple Silicon/Intel macOS launchers and mobile demo, removes background localhost checks, and adds rollback-safe managed reinstalls (00494fa–634f59e).',
    ],
  },
  {
    version: 'Lemmata milestone',
    date: 'Oct 29 – Dec 11, 2026',
    badge: 'Archive',
    items: [
      'Ships Lemmata local workspace (7bec197): retires Electron desktop installers (removes electron-builder.yml, desktop/, and .exe/.dmg release workflow), introduces bootstrap.ps1/.sh, adds scripts/crawl4ai-bridge.py, Instrument Sans & Pretendard local fonts, and Paper Review guide.',
      'Simplifies README installation docs (ab0d034, 30c0404) and modernizes the public landing page showcase on Vercel with OS detection and CSRF/Sec-Fetch-Site proxy boundary fixes (bd92682–049beaa).',
      'Upgrades setup with recorded uninstall ledger, MiKTeX portable lockfiles, concurrent paper save protection, interrupted save recovery, and conflict-safe reinstalls (a982d12–55d408e).',
    ],
  },
  {
    version: 'v2.0.2 · TeXStudio Local',
    date: 'Oct 11, 2026',
    badge: 'Archive',
    items: [
      'Adds PNG/JPEG/WebP image references in TeX Sage with metadata stripping and local vision capability badges (bfe6bcf).',
      'Sets Ask with No source as default, adds explicit source-sharing preview, encrypted API keys with random salt/IV, loopback session tokens, src/proxy.ts (replacing middleware.ts), and bounded compiler execution policy (bfe6bcf).',
    ],
  },
  {
    version: 'v2.0.0 – v2.0.1 · TeXStudio Local',
    date: 'Oct 11, 2026',
    badge: 'Archive',
    items: [
      'Migrates from Express/HTML to Next.js 16.4.0 + React 19.3.0 (d7662e2) with refined PDF preview, TeX Sage AI editing, KaTeX, nspell English spellcheck, Git route, SyncTeX, and ZIP export; fixes 3s AI settings toast (fb1ba51).',
      'Adds Electron desktop installers via electron-builder.yml (196efa3): Windows NSIS .exe, macOS Intel/Apple Silicon .dmg, desktop-release.yml CI, and one-command install.ps1/.sh.',
      'Includes project and snapshot APIs in fresh checkouts (2b0eb4b), documents verified desktop releases (b79f91e), and deletes obsolete v1 Express files (-6,118 lines, 0b3b255).',
    ],
  },
  {
    version: 'v1.0.0 · TeXStudio Local (Initial Git commit)',
    date: 'Oct 3, 2026',
    badge: 'Initial',
    items: [
      'First repository commit (8cbbf1f, package.json v1.0.0): standalone Express 4 local server (server.js), 5,060-line public/index.html workstation, CodeMirror 6 editor bundled with esbuild, PDF.js preview, archiver ZIP export, setup.ps1/.sh, smoke tests, and MIT license.',
      'Pre-repository local drafts created before Oct 3, 2026 are outside Git history and are not included here.',
    ],
  },
];

export const LEGAL_DOCS: Record<'license' | 'privacy' | 'terms', LegalDoc> = {
  license: {
    title: 'MIT License',
    meta: 'Copyright (c) 2026 Vezquill Contributors',
    body: `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`,
  },
  privacy: {
    title: 'Privacy Policy',
    meta: 'Local-first architecture · Last updated Dec 27, 2026',
    body: `Vezquill runs strictly on your own computer (default 127.0.0.1:2303). Papers, compiled PDFs, ZIP snapshots, and saved AI chat threads are stored as ordinary local files under your personal user directory—we operate no cloud account system, no telemetry collectors, and no document analytics.

External network requests occur only when you explicitly invoke them: checking GitHub Releases for updates, searching/installing TeX packages from CTAN/MiKTeX/TeX Live catalogs, looking up DOIs, pushing/pulling Git remotes, running Crawl4AI web research, or calling a cloud AI provider you configure.

The public showcase website runs an offline browser demo in your tab and displays open GitHub issues when you visit the FAQs page.`,
  },
  terms: {
    title: 'Terms of Use',
    meta: 'Open-source local software · Last updated Dec 27, 2026',
    body: `Vezquill is provided as free, open-source software under the MIT License. You retain full ownership and copyright over every LaTeX source file, bibliography, figure, PDF, and research note you create.

Because local compilation invokes native TeX executables and optional package managers on your machine, you are responsible for keeping backups of critical work (automatic 5-minute ZIP snapshots are enabled by default) and reviewing any AI-generated text, equations, or edits before publishing.

Third-party tools such as TeX Live, MiKTeX, TinyTeX, PDF.js, KaTeX, and optional AI providers remain subject to their respective licenses and terms.`,
  },
};
