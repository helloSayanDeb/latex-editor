import {version,vezquillBuild} from '../../package.json';
export const currentRelease='v'+version+' \u00b7 Build '+vezquillBuild;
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
  changes?: string;
  badge: 'Latest' | 'Released' | 'Archive' | 'Initial';
  items: string[];
}

export interface LegalDoc {
  title: string;
  meta: string;
  body: string;
}

export function detectClientOs(): OSKey | 'Android' | 'iOS' {
  if (typeof navigator === 'undefined') return 'windows';
  try {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    const ua = `${nav.userAgentData?.platform || ''} ${navigator.platform || ''} ${navigator.userAgent || ''}`.toLowerCase();
    if (/android|silk\//.test(ua)) return 'Android';
    if (/iphone|ipad|ipod/.test(ua) || (ua.includes('mac') && navigator.maxTouchPoints > 1)) return 'iOS';
    if (ua.includes('mac') || ua.includes('darwin')) return 'macos';
    if (ua.includes('linux')) return 'linux';
    return 'windows';
  } catch {
    return 'windows';
  }
}

export function detectEnvSummary(os: ReturnType<typeof detectClientOs> = detectClientOs()): string {
  const osLabel = os === 'Android' || os === 'iOS' ? os : os === 'macos' ? 'macOS' : os === 'windows' ? 'Windows 10/11' : 'Linux';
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
    cmd: 'curl -fsSL https://raw.githubusercontent.com/helloSayanDeb/latex-editor/main/bootstrap.sh | bash',
    note: 'Checks /Library/TeX/texbin (MacTeX) or installs private TinyTeX inside your Vezquill application folder.',
    zipLabel: 'Download macOS archive',
    zipHint: 'Extract and run bash ./setup.sh. Native on Apple Silicon and Intel.',
  },
  linux: {
    label: 'Linux',
    shell: 'Bash',
    cmd: 'curl -fsSL https://raw.githubusercontent.com/helloSayanDeb/latex-editor/main/bootstrap.sh | bash',
    note: 'Requires Node.js 22.13+ and npm. Uses system TeX Live or private TinyTeX; binds strictly to 127.0.0.1:2303.',
    zipLabel: 'Download Linux archive',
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
    cmd: 'curl -fsSL https://raw.githubusercontent.com/helloSayanDeb/latex-editor/main/bootstrap.sh | bash',
    dest: '~/Applications/Vezquill',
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
    cmd: 'curl -fsSL https://raw.githubusercontent.com/helloSayanDeb/latex-editor/main/bootstrap.sh | bash',
    dest: '~/.local/share/Vezquill',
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
    summary: 'Connect local models (LM Studio, Ollama) for offline inference, or cloud APIs (OpenRouter, Gemini, OpenAI, Anthropic) with per-provider encrypted profiles. Local Web Research Hub and cloud native search remain strictly opt-in behind explicit privacy controls.',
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
      head: ['Platform', 'Node.js requirement', 'Recommended compiler', 'Estimated disk use'],
      rows: [
        ['Windows 10 / 11 (x64)', 'Private runtime download', 'Private MiKTeX', '~1.5 GB (MiKTeX) – 8 GB (Full TeX Live)'],
        ['Windows ARM64', 'Node.js with npm', 'Portable TeX Live under x64 emulation', 'Varies by profile'],
        ['macOS (Apple Silicon / Intel)', 'Private runtime download', 'MacTeX or private TinyTeX', '~1.2 GB (TinyTeX) – 6 GB (MacTeX)'],
        ['Linux (x64 / arm64)', 'Node.js 22.13+ & npm', 'System TeX Live or TinyTeX', '~1.0 GB (TinyTeX) – 7 GB (Full TeX Live)'],
      ],
    },
    callout: {
      type: 'note',
      text: 'Expect about 3 GB of total disk space for a full initial setup (app, TeX compiler, and optional Local Web Research Hub — measured at ~2.6 GB on Windows with portable MiKTeX + Web Hub, or ~1.7 GB without the Web Hub). Disk usage may increase over time as you add TeX packages, projects, PDFs, and saved chats. Back up important papers before maintenance. Remove everything permanently deletes local work, including saved conversations.',
    },
  },
  {
    id: 'install',
    group: 'Getting started',
    title: 'Step-by-step installation',
    intro: 'Select your desktop platform above. The terminal installer uses the default paths below. For a manual installation, keep the extracted folder in a writable location.',
    steps: [
      'Run the one-line installer in PowerShell (Windows) or Terminal (macOS / Linux). Execution policy on Windows applies only to that single process.',
      'The terminal installer downloads and verifies the platform release before extraction.',
      'Windows and macOS can download a private Node.js runtime. Linux requires Node.js 22.13 or later with npm and glibc.',
      'Choose Install (prepare for later) or Install and run (verify compilers and launch immediately on http://127.0.0.1:2303).',
    ],
    paths: [
      ['Windows', 'C:\\Users\\<you>\\AppData\\Local\\Vezquill\\source'],
      ['macOS', '~/Applications/Vezquill'],
      ['Linux', '~/.local/share/Vezquill'],
    ],
    callout: {
      type: 'tip',
      text: 'Extract the entire platform archive, including hidden files. Open Vezquill Setup.cmd on Windows or run bash ./setup.sh from the extracted folder on macOS or Linux.',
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
        ['Minimal TeX Live', 'Smaller initial setup', 'Yes, via tlmgr', 'Install dependencies before traveling'],
        ['Full TeX Live', 'Frequent offline work', 'Most packages included', 'Test custom fonts and templates first'],
      ],
    },
    steps: [
      'Open the engine panel on the dashboard and run Check engines. The count reflects available engines.',
      'Select Verify engine to run a real minimal PDF probe, and Check welcome packages to confirm core styles compile cleanly.',
      'Using an existing custom install? Expand Install or repair a TeX distribution, paste your absolute bin directory (e.g. /Library/TeX/texbin), and click Save directory and check.',
    ],
  },
  {
    id: 'server',
    group: 'Getting started',
    title: 'Launching, notifications & stopping',
    intro: 'Launch Vezquill on the computer where it was installed. Open http://127.0.0.1:2303/ on that computer.',
    steps: [
      'Open Vezquill from your Desktop / Start Menu / macOS launcher shortcut. Your browser opens http://127.0.0.1:2303.',
      'Allow browser notifications on 127.0.0.1:2303 if you want alerts when long compiles finish or need package approval.',
      'The Windows background launcher can stop the server after 25 minutes without open tabs.',
      'Save your work in every tab and choose Stop server. After five seconds Vezquill tries to close its own tab. If your browser keeps it open, close it manually.',
    ],
  },
  {
    id: 'first-paper',
    group: 'Writing',
    title: 'First paper & keyboard shortcuts',
    intro: 'Choose New paper on the dashboard or Import ZIP for an existing project. These shortcuts work in the editor.',
    table: {
      head: ['Shortcut (Win / Linux)', 'macOS', 'Action'],
      rows: [
        ['Ctrl + Enter', '⌘ + Enter', 'Compile active paper and refresh PDF preview'],
        ['Ctrl + K', '⌘ + K', 'Open the command palette'],
        ['Ctrl + P', 'Command + P', 'Find a project file'],
        ['Ctrl + Shift + S', 'Command + Shift + S', 'Search across the project'],
        ['Ctrl + Shift + M', 'Command + Shift + M', 'Toggle Problems'],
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
    intro: 'Adjust writing helpers in Settings under Editor & Productivity.',
    steps: [
      'Multi-file tabs: open .tex, .bib, .sty, and chapter files side by side with active outline jumping.',
      'Inline KaTeX math preview: hover or place your cursor inside an equation to inspect rendered math without recompiling the whole document.',
      'Paste spreadsheet cells to see a table suggestion. Choose standard rules or booktabs. Undo restores the original paste. LaTeX source stays unchanged.',
      'Offline English spellcheck: highlights prose typos using a bundled dictionary while automatically skipping LaTeX commands and math spans.',
      'Quick-AI pill & Problems panel: select text for a focused inline prompt, or click Fix with Assist directly on any compiler error.',
    ],
  },
  {
    id: 'finder',
    group: 'Writing',
    title: 'Documents Finder & folders',
    intro: 'Open Documents to browse the library. Dashboard searches carry over when you open more results.',
    steps: [
      'Default List view or Grid view with single-click select, double-click open, and Ctrl/⌘ multi-select.',
      'Create nested folders, customize accent tags with the HEX / RGB / HSL color picker, and toggle Folders on top.',
      'Use inline Move to dropdowns, Favorites, Archived, and full Recycle bin restoration for both papers and folders.',
      'Columns shows details below the preview. Gallery shows them on the left. Scroll the first page to inspect it or click it for Quick Look.',
      'Press Space on a selected paper for Quick Look. Compile the full paper to replace the sample cover. Chapter builds leave the full preview intact.',
    ],
  },
  {
    id: 'packages',
    group: 'Compilation',
    title: 'Missing package recovery & diagnostics',
    intro: 'When compilation reports missing files, Vezquill checks declared styles in the main preamble in batches of ten. The log can also reveal missing font metrics and encodings.',
    steps: [
      'Unique CTAN / MiKTeX / TeX Live match: starts a visible 10-second auto-install countdown so you can cancel if desired.',
      'Multiple candidate packages: pauses cleanly and lets you pick the exact package explicitly.',
      'After installation Vezquill checks the files and retries compilation. If a file has no match, look in the original template for custom classes and styles.',
      'For manual approval, turn off automatic installation under Settings > TeX Engines & Appearance > Packages & notifications.',
    ],
  },
  {
    id: 'synctex',
    group: 'Compilation',
    title: 'SyncTeX bidirectional PDF navigation',
    intro: 'Vezquill compiles with SyncTeX coordinate maps enabled so navigating long theses stays effortless.',
    steps: [
      'Select a source line and run Show source line in PDF from the command palette. Recompile if the navigation map was cleared or replaced.',
      'Ctrl/⌘ + Click any paragraph, theorem, or equation in the PDF preview to focus the exact source line.',
      'Use Editor only / Split view / PDF only and custom zoom percentage popovers without losing your scroll position.',
    ],
  },
  {
    id: 'backups',
    group: 'Protection',
    title: 'Scheduled ZIP backups & snapshots',
    intro: 'Snapshots keep earlier revisions on the project drive. Scheduled ZIP exports are optional and require a destination folder.',
    steps: [
      'Choose a snapshot interval in Settings > Backups & Storage. Use snapshot history to recover an earlier revision.',
      'In Tools, enable ZIP Backups and choose a separate folder in a supported browser. The first backup runs immediately. Keep the tab open and check the schedule after a reload.',
      'Scheduled ZIPs include saved sources and assets for active and archived papers. They exclude reviews, history and deleted papers. Use Import ZIP for an export or Documents > Recycle bin for a discarded paper.',
    ],
  },
  {
    id: 'ai-assist',
    group: 'AI & privacy',
    title: 'Vezquill Assist, AI Settings & local models',
    intro: 'AI assistance is completely optional. Connect an on-device server (LM Studio or Ollama) for offline local inference or configure a cloud API key explicitly.',
    steps: [
      'Grouped AI Settings: Settings → AI Assistant & History organizes preferences into Provider & Models, Generation, Source & Context, Web Research, Performance, Writing, and Privacy & Storage, with advanced options collapsed so you can start writing immediately.',
      'Local inference vs cloud costs: LM Studio and Ollama run locally on your machine with no API key or token fees. Google Gemini and OpenAI bill your API account per token; larger context and Web Research increase usage. Managed runtime installation and hardware model downloads are deferred to a later phase.',
      'Scope overrides & model limits: per-message composer controls (Ask / Write / Edit, source context chips, Web research, Saved / Temp) override only the active turn or session without silently altering your saved Global Settings defaults. Vision image uploads require verified vision support; conservative context fallbacks apply when model limits are unknown.',
      'Saved vs Temporary conversations: Saved conversations persist locally in your personal OS chat-history folder outside the app and project workspaces (surviving updates, repairs, and uninstalls unless removed); Temporary threads stay in browser tab memory only.',
    ],
    callout: {
      type: 'important',
      text: 'Check the sharing preview before sending. Cloud providers receive your prompt and any included context, source or reference images. External Web Research sends queries externally even when using a local model.',
    },
  },
  {
    id: 'local-web-hub',
    group: 'AI & privacy',
    title: 'All-in-One Local Web Research Hub (no Docker)',
    intro: 'Web research is off by default and split cleanly by provider: local models (LM Studio / Ollama) use the Local Web Research Hub, while cloud models (OpenRouter, Gemini, OpenAI, Anthropic) use their built-in native API search.',
    steps: [
      'Open Settings → AI Assistant & History → Local Web Research Hub setup (visible when the Local card is active) for one-click install on Windows, macOS, and Linux — no Docker, WSL, or manual terminal setup required.',
      'The Hub runs a fast hybrid query router to hit targeted free keyless sources simultaneously (Wikipedia, Wikidata, OpenAlex, arXiv, Crossref, PubMed, Europe PMC, Open Library, GDELT News, Google News RSS, Hacker News, and Stack Exchange) alongside Crawl4AI full-page Markdown reading and a 10-minute in-memory fetch cache.',
      'For website-specific data, paste explicit public HTTPS links inside Assist or Paper Review — separate multiple links with commas or new lines (up to 50 links). Optional Advanced fields let you supply your own Brave key or Tavily key for the current session.',
      'Linux note: Vezquill checks for system-wide Chromium first (/usr/bin/chromium, chromium-browser, google-chrome). If none is found and OS shared libraries like libnss3 are missing for Playwright Chromium, the Hub displays a copyable sudo command — run it once in your terminal and click Start Hub.',
    ],
  },
  {
    id: 'settings-menus',
    group: 'Customization',
    title: 'Global Settings, migration & recovery',
    intro: 'Open Settings on the dashboard and search by section name.',
    steps: [
      'TeX & Appearance: switch between all 9 dynamic workspace accents (amber, slate, cyan, emerald, crimson, violet, blue, sage, rose), default engine, custom SVG cursor, and package recovery.',
      'AI preference migration & recovery: older saved preferences migrate safely while keeping your model selection, accent palette, existing chats, and layout. Use Privacy & Storage → Recovery & preference reset to restore default AI settings safely anytime.',
      'Editor & Productivity covers writing helpers. Backups & Storage controls snapshots and preview cleanup. Right-click controls replace native menus across 7 configurable zones.',
    ],
  },
  {
    id: 'updates-uninstall',
    group: 'Protection',
    title: 'Updates, repair & safe uninstall',
    intro: 'Save open edits and back up important work before maintenance. Two installations can have the same version but different build numbers.',
    steps: [
      'Updates: open Tools → Updates & repair. Dashboard self-updates display a live progress card with a 90-second refresh countdown and reconnect automatically after restart.',
      'Uninstall: click Tools → Uninstall Vezquill to launch the visible removal terminal. After you confirm stopping the server, a 15-second tab countdown gives you time to copy the manual fallback command.',
      'Confirm permanent removal by typing exact uppercase DELETE (lowercase is rejected to prevent accidents).',
      'If no terminal opens, stop the server and run Vezquill Setup.cmd on Windows or bash ./setup.sh --uninstall on macOS or Linux from the installation folder.',
    ],
    callout: {
      type: 'note',
      text: 'Choose Uninstall selectively to pick which papers, saved chats, settings, app files, shortcuts, caches, and private tools to remove or keep. On a standard managed installation, Remove everything permanently deletes the entire managed folder (including modified or added files inside it), private tools, settings, papers, recycle bin, snapshots, reviews, and saved chats. Cancel leaves the installation unchanged.',
    },
  },
];

export const FAQS: FaqItem[] = [
  // Install
  { q: 'PowerShell blocks the Windows installer or shows an execution-policy error', cat: 'Install', a: 'Check the exact message. If Windows Security reports a threat, stop and review Protection history. For a managed computer, ask your administrator about approved installation options.' },
  { q: 'Windows long-path (MAX_PATH) or interrupted ZIP extraction', cat: 'Install', a: 'Rerun the installer after an interruption. For manual extraction, use a short writable path and extract the entire archive. Back up existing papers before changing folders.' },
  { q: 'Where does Vezquill install on macOS, and how do I open it again?', cat: 'Install', a: 'Open Vezquill from Spotlight or ~/Applications/Vezquill/Vezquill.app. A manual installation stays in the folder where you extracted it.' },
  { q: 'What are the Linux prerequisites if there is no private Node option?', cat: 'Install', a: 'Linux requires Node.js 22.13 or later with npm and glibc (x64 or ARM64). Install Node via your package manager or nvm, extract the Linux archive to a writable folder, and run bash ./setup.sh.' },
  { q: 'How much disk space does Vezquill need?', cat: 'Install', a: 'Plan for about 3 GB of disk space for a full initial setup including the app, a starter TeX engine, and the optional Local Web Research Hub (~2.6 GB measured on Windows with portable MiKTeX + Web Hub, or ~1.7 GB without the Web Hub). Space usage can grow over time as extra TeX packages, projects, compiled PDFs, and saved chats accumulate.' },

  // Engines
  { q: 'TeX engine shows Unavailable after installation', cat: 'Engines', a: 'Open Settings → TeX & Appearance (or click the 3/3 engine chip) and run Check engines. If TeX Live, MacTeX, or MiKTeX is in a custom directory, paste the absolute bin path (/Library/TeX/texbin on macOS or C:\\texlive\\2026\\bin\\windows on Windows) and click Save directory and check.' },
  { q: 'Detected vs Verified — why does setup compile a test PDF?', cat: 'Engines', a: 'A compiler binary sitting on PATH can still fail due to missing format files or permissions. Vezquill compiles a real minimal test PDF (and checks welcome packages) so you know pdfLaTeX, XeLaTeX, and LuaLaTeX genuinely work before you start writing.' },
  { q: 'When should I switch between pdfLaTeX, XeLaTeX, and LuaLaTeX?', cat: 'Engines', a: 'Follow the template instructions first. Start with pdfLaTeX for conventional articles. Use XeLaTeX or LuaLaTeX for fontspec and system fonts. Compilation speed depends on hardware, content and required passes.' },
  { q: 'MiKTeX vs TinyTeX vs Full TeX Live — which should I pick?', cat: 'Engines', a: 'Choose private MiKTeX on Windows x64 or TinyTeX for a small setup on supported desktops. Windows ARM64 offers TeX Live under x64 emulation. Full TeX Live includes many packages for offline work. Compile once online to check fonts and dependencies.' },

  // Packages
  { q: 'Why is a TinyTeX or TeX Live search slow?', cat: 'Packages', a: 'Vezquill checks local mappings first. Other files may require a repository search, especially on first use. If the manager reports a different TeX Live year, use a matching repository or upgrade the distribution.' },
  { q: 'Compilation fails on a missing .sty or font encoding file (like 8r.enc)', cat: 'Packages', a: 'Vezquill scans declared styles in your preamble in batches of ten and recognizes wrapped font metric and encoding errors such as 8r.enc. Unique matches start a 10-second auto-install countdown with Install now and Cancel countdown controls.' },
  { q: 'Why did package recovery pause instead of installing automatically?', cat: 'Packages', a: 'When multiple packages match a filename, or when a filename is absent from the local catalog, Vezquill pauses so you choose explicitly. On online TeX Live searches, Vezquill also warns you if GPG is missing and repository signatures cannot be verified.' },
  { q: 'Can I turn off automatic package installation?', cat: 'Packages', a: 'Yes. Open Settings → TeX Engines & Appearance → Packages & notifications and disable automatic installation so every download requires manual approval. Only compile trusted LaTeX documents.' },

  // Compilation
  { q: 'Why does the website Live Demo fail on tikz-cd or pgfplots?', cat: 'Compilation', a: 'The browser demo has a limited package set, a 12,000-character limit and a five-page limit. Download the source and open it in the desktop workspace for additional packages.' },
  { q: 'SyncTeX click jumps to the wrong line or does nothing', cat: 'Compilation', a: 'Compile the full paper again, then Ctrl-click or Command-click the PDF. Clearing caches or compiling in another tab can replace the navigation map. Check diagnostics for SyncTeX availability.' },
  { q: 'Why are -shell-escape or raw file-I/O commands restricted?', cat: 'Compilation', a: 'For safety, Vezquill compiles without -shell-escape and restricts dangerous TeX primitives, execution time, and output size. While this is not an OS-level sandbox, it guards against accidental unsafe commands inside downloaded papers.' },
  { q: 'Citations or bibliography show [?] instead of numbers', cat: 'Compilation', a: 'Confirm BibTeX or Biber is detected under Engine diagnostics, check that your .bib filename matches \\bibliography{...} or \\addbibresource{...}, and recompile so the bibliography pass runs after LaTeX resolves citation keys.' },

  // Workspace
  { q: 'Why is the cover different from my PDF?', cat: 'Workspace', a: 'A new paper uses a sample cover. Compile the full document to capture its first page. A chapter preview will not replace the full cover. If the cached PDF was cleared, recompile to use Quick Look.' },
  { q: 'How do I browse papers without opening the editor?', cat: 'Workspace', a: 'Open Documents and select a paper. Use Columns or Gallery to scroll the preview and inspect file details. Press Space for Quick Look or double-click to open the editor.' },
  { q: 'Local port 2303 is already in use or the browser cannot connect', cat: 'Workspace', a: 'Open http://127.0.0.1:2303/ on the same computer. If your dashboard appears, use that session or save your work and choose Stop server before relaunching. If a different app appears, check which program owns the port.' },
  { q: 'Browser notifications are blocked during background compiles', cat: 'Workspace', a: 'The Dashboard displays a browser notification permission guide on 127.0.0.1:2303 until allowed. Open your browser site permissions for 127.0.0.1:2303 and set Notifications to Allow. In-app status banners still show even if OS notifications are turned off.' },
  { q: 'Why do I see a "Made for larger screens" message on my phone?', cat: 'Workspace', a: 'The desktop app requires Windows, macOS or Linux. Android phones and tablets, iPhones and iPads can use the public demo. A narrow desktop window may also show a warning. Widen it to see both panes.' },

  // AI & Web
  { q: 'LM Studio or Ollama models do not appear in Vezquill Assist', cat: 'AI & Web', a: 'Start LM Studio or Ollama and open Assist settings. Check the endpoint and selected model. Assist keeps a valid previous selection, otherwise prefers a loaded model. An installed model may still need time to load.' },
  { q: 'AI replies time out or stop midway — do I lose the text?', cat: 'AI & Web', a: 'No. Assist separates waiting for the first token from active generation timeouts, restores per-provider saved timeouts when switching models, and keeps any partial generated text if a reply is interrupted.' },
  { q: 'What is the difference between Ask, Edit source, and Web research?', cat: 'AI & Web', a: 'Ask answers questions without modifying your file. Edit source proposes focused inline diffs you review before applying (clicking Compile accepts pending edits by design). Web research uses the All-in-One Local Web Hub (free keyless APIs + Crawl4AI) for LM Studio/Ollama, and native built-in API search for OpenRouter, Gemini, OpenAI, and Anthropic.' },
  { q: 'Where is local AI chat history stored, and how do I use Temporary chats?', cat: 'AI & Web', a: 'Saved conversations live in a local chat-history folder. Choose Temporary for an unsaved thread or change the default in Settings > AI Assistant & History. Remove everything deletes saved conversations.' },
  { q: 'Does Local Web Research Hub require Docker or manual setup?', cat: 'AI & Web', a: 'No — Docker, WSL, and manual terminal setups have been removed. Windows and macOS install automatically with one click inside Settings > AI Assistant & History > Local Web Hub setup. On Linux, Vezquill uses system-wide Chromium if installed; otherwise it prints a one-line sudo command only if shared libraries like libnss3 are missing. For website-specific facts, paste up to 50 HTTPS URLs separated by commas or new lines.' },
  { q: 'What happened to /vezquill? Why is the editor at /vezquill/workbench?', cat: 'Workspace', a: 'The Dashboard is served at / (local) and /vezquill, while the LaTeX Workbench permanently moved to /vezquill/workbench?project=<id> with no redirect from the old path.' },

  // Data & Backups
  { q: 'Does updating or uninstalling delete my papers or saved AI chats?', cat: 'Data & Backups', a: 'Managed updates preserve papers, settings, and saved chats. Uninstall selectively lets you choose whether to keep or remove papers, saved chats, settings, app files, shortcuts, caches, and private tools. Remove everything permanently deletes the entire managed installation folder (including modified or added files inside it) plus papers, archived and recycled work, snapshots, reviews, and saved chats. Back up important data separately first.' },
  { q: 'How do automatic ZIP backups and Recycle bin recovery work?', cat: 'Data & Backups', a: 'Local snapshots and ZIP exports are separate. Enable ZIP Backups in Tools and choose a destination. Keep the tab open. Use Download ZIP for a single paper. Restore discarded papers from Documents > Recycle bin before emptying it.' },
  { q: 'Can I use Vezquill completely offline?', cat: 'Data & Backups', a: 'Yes for editing, compilation (once your packages and fonts are installed), SyncTeX, offline English spellcheck, ZIP backups, and local AI (LM Studio or Ollama). Internet is used only for update checks, CTAN/MiKTeX/TeX Live downloads, DOI lookups, Git remotes, cloud AI, and opt-in Local Web Research Hub lookups.' },

  // Updates & Removal
  { q: 'Why does the updater show a new build inside the same version number?', cat: 'Updates & Removal', a: 'Minor fixes ship as numbered builds inside the same release version (for example, v2.0.10 Build 6). The updater compares both version and build number, offers only SHA-256 verified platform archives, and checks that the downloaded archive matches its published build number.' },
  { q: 'Self-update finished — why is Refresh guarded for 90 seconds?', cat: 'Updates & Removal', a: 'Rebuilding the production Next.js bundle typically takes 45–120 seconds. Your Dashboard polls every 1.5 seconds and reloads automatically once the restarted server responds; the manual Refresh button unlocks after 90 seconds as a fallback.' },
  { q: 'How do I uninstall Vezquill cleanly (or manually if needed)?', cat: 'Updates & Removal', a: 'Choose Uninstall Vezquill in the dashboard. If no setup window appears, copy the fallback command before the tab closes. Run it after the server stops. Choose Uninstall selectively to pick what to keep or remove, or Remove everything to permanently wipe a standard managed installation. Deleting personal data or running Remove everything requires uppercase DELETE.' },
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
  currentRelease,
  'v2.0.11 · Build 13',
  'v2.0.11 · Build 12',
  'v2.0.11 · Build 11',
  'v2.0.11 · Build 10',
  'v2.0.11 · Build 9',
  'v2.0.11 · Build 8',
  'v2.0.11 · Build 7',
  'v2.0.11 · Build 6',
  'v2.0.11 · Build 5',
  'v2.0.11 · Build 4',
  'v2.0.11 · Build 3',
  'v2.0.11 · Build 2',
  'v2.0.11 · Build 1',
  'v2.0.10 · Build 8',
  "v2.0.10 \u00b7 Build 7",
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
    version: currentRelease,
    date: 'Jan 2, 2027',
    badge: 'Latest',
    items: [
      'Applied the "Enable Web Research by default for new chats" (defaultWebResearch) preference on Assist mount and New chat while preserving manual per-chat toggles across unrelated settings saves.',
      'Cleaned up Local Web Research Hub setup logs: stripped ANSI escape codes from streamed output and checked the crawl4ai-doctor binary directly before falling back to a clean import verification message.',
      'Reduced background /api/crawl4ai and /api/system polling from 15s to 30s (with a 10s dedupe window on focus/visibility events; explicit Hub actions still refresh immediately).',
      'Pruned temporary npm-cache contents right after the production build finishes inside setup-wizard.cjs (keeping the tracked directory owned for clean uninstalls, ~132 MB reclaimed on fresh installs).',
      'Documented the ~3 GB full initial disk footprint (app + TeX engine + optional Local Web Research Hub, growing over time with packages/projects/chats) in the Guide and FAQs.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 26',
    date: 'Jan 2, 2027',
    badge: 'Released',
    items: [
      'Gave the unified macOS top window control bar (.vq-win-chrome) generous concentric top/left padding (44px min-height, 14px 18px desktop; 38px min-height, 12px 16px mobile) with matching top border-radius across flush negative-margin popovers, and rolled Row 1 out to Paper review, Dashboard popovers (TeX Engines, Accent, Tools & Maintenance), English spelling, Additional shortcuts / Replace across project, Workspace status details, and Assist context options.',
      'Audited all 20 live popups to exact 1px border-only alignment: fixed inset chrome and focus ring on Welcome to Vezquill, fixed -3px margin overhang on Paper tools and Additional shortcuts, removed stale 4px margin-top drift (47px to 44px) and autoFocus ring on Project Snapshots, and focused Dashboard popover containers instead of the red Close dot.',
      'Removed the redundant Close dot from Vezquill Assist and the x close button from Explorer; added a tap-outside dim backdrop (.explorer-backdrop) on mobile (<=760px) to dismiss Explorer just like Assist.',
      'Removed the floating .assist-code-top-glass overlay rectangle and top scroll padding on the Assist chat viewport so the sticky LATEX code header sticks flush at top: 0 right beneath the Assist divider with zero stray dark strip, zero curved-border seam, and a clean rounded-to-flat transition.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 25',
    date: 'Jan 2, 2027',
    badge: 'Released',
    items: [
      'Upgraded the sticky LATEX code header frosted glass to match the floating dashboard header recipe (rgba(19,20,26,0.68), saturate(1.8) blur(26px), specular top inset border), removed Backdrop Root traps on Assist message bubbles, and moved the above-header blur veil into a viewport-level .assist-code-top-glass overlay scoped strictly to the code box width whenever its header enters the top 28px scroll edge.',
      'Unified macOS top window control bars (.vq-win-chrome) across 23 modals, sheets, drawers, and Documents Finder (red Close dot + gradient green/yellow Maximize/Minimize pill on a dedicated top bar above the header title across desktop, tablet, and mobile).',
      'Persisted last successful compiled PDF and source SHA-256 hash inside projects/<id>/.preview_cache/ (25 MB cap, excluded from Git/ZIP/snapshots, cleared on snapshot restore); reload restores the cached PDF cleanly when source matches or shows a single-line amber "Last successful PDF" pill when stale (source changed, failed, preflight stopped, or cancelled), and Dashboard cards mark outdated thumbnails as "Previous preview".',
      'Fixed stale Local model when navigating Dashboard to Workbench and starting a New chat (resyncs vezquill_ai_config), deleted orphan files/CSS/fonts (landing.css, OrbitalHero.tsx, MobileWelcome.css, Pretendard 2.06 MB, Instrument Sans 194 KB, dead CSS rules/tokens/keyframes, pycache), and standardized :root UI font stack on Inter.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 24',
    date: 'Jan 2, 2027',
    badge: 'Released',
    items: [
      'Fixed sticky LATEX code header corner detection (accounting for the 1px parent border so top corners stay rounded at rest and flatten only when scrolled), removed the top-divider veil strip, added frosted-glass blur directly on the code header and a 22px ::before veil covering the space above it when stuck, and widened assistant bubbles containing code blocks so LATEX labels never clip.',
      'Added symmetrical 8px left/right gutter spacing on the inline AI review card (Vezquill Assist · proposed change) so its left border no longer touches the CodeMirror gutter divider.',
      'Fixed currency dollar signs in Assist Markdown (e.g. $330 million ... $12 billion) being misparsed as inline KaTeX math by remark-math while preserving genuine LaTeX math expressions.',
      'Fixed Research coverage reporting so intentionally omitted non-content sections (Contents, References, External links, See also, Notes, Sources) are excluded from the denominator and counted separately (e.g. 100% across 15/15 sections · 6 ref/nav skipped instead of a misleading 39% warning).',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 23',
    date: 'Jan 2, 2027',
    badge: 'Released',
    items: [
      'Fixed the sticky LATEX code header in Assist so its top corners flatten to square when scrolled into the code body, and added a frosted-glass blur strip over the top scroll edge so scrolled lines softly blur above the header.',
      'Fixed the inline AI review card (Vezquill Assist · proposed change) losing its rounded bottom borders (added overflow clipping and matching bottom radius) and fixed Accept, Reject, and footer label fonts inheriting CodeMirror monospace instead of the UI font.',
      'Auto-closed the Problems popup once compilation succeeds (even if harmless Overfull \\hbox warnings remain), prevented duplicate /api/compile requests when manually compiling after an edit, and auto-inserted \\usepackage{url} or \\usepackage[hidelinks]{hyperref} when Write mode inserts \\url{} or \\href{} into a document missing those packages.',
      'Widened Dropdown menus with option descriptions (minWidth 280px, maxHeight 460px) so all 6 Thinking / reasoning effort options fit cleanly without clipping or scrolling.',
      'Improved Fix with Assist reliability and polish: attached the failing source line right alongside each compiler error in diagnostics so smaller local models see the exact undefined command, condensed verification compile errors to concise summaries, cleared stale verification banners and Save Proposal buttons after Accept/Reject, removed the duplicate "done" SSE frame, and skipped non-content/duplicate Wikipedia sections (Contents, References, External links, See also, Notes, Sources) during deep chunking unless requested.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 22',
    date: 'Jan 1, 2027',
    badge: 'Released',
    items: [
      'Fixed Write mode "Review & replace document" wiping the LaTeX preamble on body-only output (now injects body snippets inside existing \\begin{document}...\\end{document}, or wraps them in a minimal compilable article preamble), and fixed Assist falsely showing "Local Web Hub setup" with a blinking amber dot when the local Crawl4AI bridge is already running and healthy (plus auto-reads the managed loopback token server-side).',
      'Removed optional external SearXNG configuration (keeping Brave and Tavily), trimmed Local Web Hub disk footprint by passing --no-cache to uv pip install, auto-deleting uv-cache after setup (~1.02 GB saved), and installing Playwright with --only-shell (~687 MB saved, with fallback to standard Chromium).',
      'Prevented "LaTeX article" output-format phrases from triggering Stack Exchange coding noise, added query-relevance filtering on Stack Exchange/Hacker News results, truncated long URL tooltips cleanly to one crisp line (max 64 chars) inside the 999px pill, raised Dropdown maxHeight (280px → 380px) so the 6th reasoning option is not clipped, preserved TimeoutError instead of reporting "Generation stopped." in long research runs, removed duplicate "connecting" SSE events, fixed stale "Stop generation" tooltip reuse on the Send button, and made the sticky LATEX code block header solid opaque.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 21',
    date: 'Jan 1, 2027',
    badge: 'Released',
    items: [
      'Added a server-detected Thinking / reasoning effort selector (Off / Fast default, Low, Medium, High, Extra High, Auto) under Settings → AI → Generation. Reads capabilities.reasoning from LM Studio (/api/v1/models) and capabilities: ["thinking"] from Ollama (/api/show), displays the server-reported capability hint, passes provider-native parameters across LM Studio, Ollama, OpenAI, OpenRouter, Gemini, and Anthropic with safe HTTP 400 fallback, and prevents Qwen 3.5 runaway thinking timeouts.',
      'Upgraded the hybrid query router to deterministically union breaking_news when recency or year terms (2025, 2026, recent, latest, etc.) appear so Google News RSS is never dropped, and cleaned verbose LLM-generated queries down to up to 6 core keywords (stripping filler like "biography", "citations", and "classic").',
      'Lowered GDELT timeout from 3.5 s to 1.8 s (Google News RSS runs independently in parallel at 9.0 s) and bumped Step 1 query router max_tokens from 140 to 256.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 20',
    date: 'Jan 1, 2027',
    badge: 'Released',
    items: [
      'Rebuilt the Local Web Research Hub modal as a native top-layer <dialog> (showModal()) with fresh .local-web-hub-* classes so it can never be hidden behind Global Settings or any other backdrop, and rendered its Remove Hub confirmation dialog cleanly inside.',
      'Redesigned window controls across every dialog, drawer, popover, and Documents Finder: clean 14px glossy red Close dot (no × glyph on hover) plus a sliding 38px×14px green/yellow Maximize–Minimize pill on expandable panels (50% green / 10%+10% gradient / 30% yellow when minimized with "Maximize" hover tooltip; reverses to 30% green / 10%+10% gradient / 50% yellow when maximized with "Minimize" hover tooltip, no inner glyph). Unified concentric macOS top-left corner placement across all tall, eyebrow, and single-line headers, and moved all remaining right-side Close buttons to the left.',
      'Tightened pill tooltip padding to 7px 14px (centered, fit-content, 999px pill radius with text-wrap: balance removed to eliminate extra horizontal dead space), removed 11+ KB of obsolete .crawl-guide-* CSS, and sped up LM Studio/Ollama Step 1 query routing (reasoning_effort: "none" + max_tokens: 140 with HTTP 400 fallback) from a 4.5s timeout to ~640ms real LLM routing (usedModelRouter: true).',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 19',
    date: 'Jan 1, 2027',
    badge: 'Released',
    items: [
      'Fixed the Local Web Research Hub popup sitting behind Global Settings (restored .crawl-guide-backdrop z-index 145 and .crawl-guide-header styling), and unified Finder-style window controls across 16 modals (Red Close + Green Expand/Restore on Settings, Local Web Hub, Paper Review, Visual Editor, Paper Tools, and Chat History; Red Close on smaller dialogs).',
      'Switched AI Settings to Hybrid auto-save (~250ms debounced for harmless preferences, zero Save/Discard popup on close) with an inline Save credentials button for API keys, endpoints, and master passwords, added missing id/name attributes across collapsed Advanced fields, widened pill tooltip padding (8px 20px, centered), polished LocalWebHubIcon, jumped Open Hub directly from the Assist popover, and deduplicated /api/ai/history Workbench boot fetches.',
      'Upgraded the deterministic research query cleaner (strips filler phrases and typos like "well reserched artcal" → "NVIDIA CEO"), added Wikidata core-entity extraction plus a 2-word retry fallback (fixes "Next.js 16 Turbopack migration"), lowered GDELT timeout to 3.5s, and added 5-minute negative caching so follow-up cache hits return in milliseconds.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 18',
    date: 'Dec 31, 2026',
    badge: 'Released',
    items: [
      'Redesigned AI Settings with side-by-side Local vs Cloud cards (Local/LM Studio active by default; Cloud defaults to OpenRouter with API keys hidden on Local), added dedicated OpenRouter (web plugin) and Anthropic Claude (native web_search) providers with per-provider encrypted profiles, and replaced raw JSON API errors with friendly chat error cards plus StatusBar toast notifications (401/402/404/429/529/context limits).',
      'Replaced manual Crawl4AI and Docker/WSL setup with a one-click All-in-One Local Web Research Hub featuring a hybrid local LLM query router, 12 free keyless sources (Wikipedia, Wikidata, OpenAlex, arXiv, Crossref, PubMed, Europe PMC, Open Library, GDELT, Google News RSS, Hacker News, Stack Exchange) queried simultaneously with Crawl4AI, a 10-minute in-memory fetch cache, Linux system-Chromium detection with copyable sudo deps fallback, comma/newline URL parsing up to 50 links, and optional Advanced external SearXNG/Brave/Tavily fields.',
      'Split the web toggle into distinct Local Web Hub vs Cloud Native Search icons (hiding local hub setup & blinking dot on Cloud providers), added lightweight output guardrails ([S#]/DOI citation check, \\write18/external \\input LaTeX warnings, prompt-leak/truncation detection) plus offline AI evals, and permanently moved the Workbench route to /vezquill/workbench (Dashboard at /vezquill, no redirect).',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 17',
    date: 'Dec 30, 2026',
    badge: 'Released',
    items: [
      'Mirrored the header Project pill with a floating circular Project & build settings button (desktop + mobile) and added extra left breathing room before the wordmark; narrow PDF panes keep chip logo, Δ, Dark paper, zoom +/-, Fit width/page, and Download visible while hiding the label text and zoom percentage.',
      'Restored mobile Finder green/yellow sidebar dots with a right-aligned opaque custom Dropdown, removed the mobile bulk-actions overflow menu, restored the centered Dashboard Preview anyway card with landscape/portrait guidance, and added skeleton loading cards inside .dash-content-slot.',
      'Compacted the Assist footer into a single row with the Message only pill inline between Web research and Saved/Temp, moved Preview source to share and Compiler repair pipeline into Global Settings → AI with single-row desktop FORMAT pills, removed ~23 KB of dead legacy inline settings code, and routed save toasts into the bottom StatusBar.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 14',
    date: 'Dec 29, 2026',
    badge: 'Released',
    items: [
      'Migrated Preview source to share and Compiler repair pipeline (Include compiler errors + Prepare focused repair) into the Assist context summary popover for full parity with Global Settings → AI.',
      'Compacted short-landscape (max-height: 500px, e.g. 667×375) Assist header, mode pills, web banner, and composer padding to recover vertical chat space while keeping Send reachable and Editor/PDF side-by-side.',
      'Enforced Build 14 release acceptance across the 192-case 4-provider browser matrix (48 distinct cases × lmstudio/ollama/gemini/openai), full code-block insertion actions, 100K multi-context research benchmarks (4K/8K/128K × 1/3/4 workers), long LaTeX compile/citation check, 12-viewport and Build 7 library sweeps, Lighthouse audits, and disposable upgrade/rollback/uninstall tests.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 13',
    date: 'Dec 29, 2026',
    badge: 'Released',
    items: [
      'Rejected HTTP >= 400 responses, soft 404s ("Page Not Found"), and login/challenge walls in both Crawl4AI bridge and review-service before assigning evidence IDs, while recording sanitized rejectionCounts, httpOutcomes, and DuckDuckGo anti-bot challenge diagnostics.',
      'Removed internal WEB_RESEARCH_STATUS prompt tokens and added out-of-fence marker sanitization across streaming, visible replies, Copy, Insert, and saved chat history so internal labels never leak into answers.',
      'Consolidated AI Settings into Global Settings → AI (with Current chat · Writing and research portal, single provider header badge, compact context summary button, single welcome, no Shuffle, and compact mobile code-block actions) while preserving active-chat Write overrides across unrelated saves.',
      'Retained authorized Edit ranges across editor focus loss, kept confirm-before-expand notices synchronized on cancellation, hardened endpoint-normalized memory-only credential handoff (preventing stale profile keys from resurrecting after clear/endpoint switch), and added firstAnswerMs/completionMs/reasoningChars stream metadata.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 12',
    date: 'Dec 29, 2026',
    badge: 'Released',
    items: [
      'Reorganized Settings → AI Assistant & History into 7 groups (Provider & Models, Generation, Source & Context, Web Research, Performance, Writing, and Privacy & Storage) with advanced controls collapsed by default and managed runtime installation deferred to a later phase.',
      'Filtered controls strictly by selected provider capability (no API key for local servers, no custom base URL for Gemini), masked credentials, and documented local inference, external web searches, saved vs temporary threads, scope overrides, model limits, and cloud token costs.',
      'Added safe legacy preference migration (preserving model choice, accent palette, chats, and layout), non-mutating per-message composer overrides, and a Privacy & Storage recovery/reset path.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 11',
    date: 'Dec 29, 2026',
    badge: 'Released',
    items: [
      'Replaced 10,000-character extraction and 4,500-character prompt cuts with bounded extraction (up to 250,000 chars), boilerplate stripping, formula/table preservation, section indexing with source offsets, and explicit partial-coverage reporting.',
      'Added model-aware context budgeting (reserving instructions, question, history, output, and safety margin; conservative defaults when unknown; skipping chunking when input fits) and semantic chunking with overlap.',
      'Added a shared bounded worker queue (Auto, Sequential 1, Balanced up to 3, Maximum up to 4) separate from user-job guards with pressure backoff, cloud budgets, recursive finding merge, expandable progress/failures/cancel UI, and keeping intermediate notes out of chat history.',
      'Added the long-document writing pipeline in Write options (outline, shared citation registry, duplicate reconciliation, and assembled LaTeX validation before preview).',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 10',
    date: 'Dec 29, 2026',
    badge: 'Released',
    items: [
      'Replaced raw prompt truncation in local web research with a deterministic query planner (src/lib/research-planner.ts) that strips writing directions, extracts entities/date ranges/intent, preserves explicit user searches, and never leaks full manuscripts or private chat history into queries.',
      'Added canonical URL deduplication, entity/domain relevance filtering, supporting passage extraction, primary-source preference for biography/company/software queries, and strict separation from unrelated arXiv/Crossref records on discovery failure.',
      'Added stable source IDs, provider/timestamp metadata, citation auditing (distinguishing retrieved vs cited IDs, flagging invalid IDs/URLs/unsupported claims, and marking insufficient evidence), reviewed BibTeX generation/validation, distinct external-search status feedback (unreachable bridge, search failure, empty, rejected irrelevant, partial coverage), and explicit external-search labels even during local inference.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 9',
    date: 'Dec 29, 2026',
    badge: 'Released',
    items: [
      'Added Write mode alongside Ask and Edit with collapsible output controls (article, paper, section, equation, diagram, report, slides, custom), body-only or full LaTeX scope, length, references, and separate BibTeX blocks without inventing citations when evidence is unavailable.',
      'Reordered the composer footer to Ask / Write / Edit, icon-only Web research globe (tooltip, pressed state, accessible name), and Saved / Temp, plus a clickable context sharing summary popover while keeping controls independent.',
      'Moved the quick-prompts sparkle inside the right edge of the composer input (hidden while typing or generating, restored when empty) with drawer-contained popover, Escape, outside-click, focus return, and arrow-key navigation.',
      'Replaced PromptCarousel fixed items with 48 curated prompts (sampling 4 distinct starters once per new chat with shuffle and image/diagnostics defaults) and added single-response follow-up suggestions parsed separately from visible prose, edit JSON, and code (never auto-sent, retaining last valid set or local fallback, persisted only with saved chats).',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 8',
    date: 'Dec 29, 2026',
    badge: 'Released',
    items: [
      'Added Automatic source sharing alongside No source, Selection, and Active document using a single context resolver across manual sends, retries, quick actions, and external prompts; Ask now works cleanly in a blank editor or without selection.',
      'Replaced the selection bar with removable context chips (filename + line count, recent chat with previous-share warning, compiler errors, image, provider, and external web research) where clearing a chip immediately updates the outgoing payload.',
      'Added sticky per-block code actions (Wrap, Copy code without fences/prose/reasoning, Insert, Replace selection, Append before \\end{document}, New file, Preview, Download, Insert & compile, and Replace document) with revision/range revalidation, undo preservation, and path/collision safeguards.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 7',
    date: 'Dec 29, 2026',
    badge: 'Released',
    items: [
      'Added release validation tooling (tools/release/validate.cjs and guarded-tag.cjs) checking package version/build, resolved tag commits, START-HERE revision/build, source manifests, checksums, GitHub digests, and (Build N) asset labels, with regression coverage against stale tags, missing labels, wrong builds, and downgrade attempts.',
      'Aligned Uninstall selectively and Remove everything explanations across the dashboard, maintenance modals, README, guide, and FAQs.',
      'Stabilized responsive layouts across phones, tablets, and laptops: dashboard dock clearance at 1280×720, balanced 1–2 paper grids, side-by-side Editor/PDF on 667×375 landscape phones, overflow-safe 320px PDF toolbar, single-line 360px Quick Look actions, larger mobile hit areas, simplified Finder mobile controls with a PanelLeft sidebar toggle and no duplicate Library heading, auto-scrolling Settings tabs, compact AI assistant footer, unified small-screen welcome screen, and improved secondary contrast with hidden scrollbars.',
      'Replaced identical static placeholder covers with deterministic project-named Sample preview artwork (superseded only by real compiled full-document previews), added -webkit-backdrop-filter to the three remaining backdrop rules, and eliminated the first-run welcome race in library browser tests.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 6',
    date: 'Dec 29, 2026',
    badge: 'Released',
    items: [
      'Refined dashboard tablet vs phone breakpoints: tablets (541px–860px, e.g. iPad Mini) now keep the full Documents pill and cap Search papers at 260px, while phones (<=540px) use the compact circle Documents icon and full-width Search.',
      'Redesigned the <=620px /vezquill header with Apple-aligned mirrored capsule geometry (18px outer radius, 14px left logo breathing room, full-width aligned project & search pills, and matching 128px right-column rows: Tools/History/Fullscreen + Assist mirroring Compile + Editor/Split/PDF), moved the Explorer toggle permanently beside main.tex across all devices (restoring the compact pill file chips), and inset the Problems popover inside the PDF pane with balanced left/right margins.',
      'Kept the Problems popover header on a single clean row below 480px by swapping "Compile details" to a compact icon button, kept Project Snapshots row actions (Compare, icon-only Restore, delete) side-by-side on row 1 on mobile, restored Explorer translucent glass opacity with seamless inner rounded corners, and added a matching left-to-right slide-in animation.',
      'Replaced mobile Finder (<600px) hamburger/duplicate × controls with macOS-style dots (Red = close, Green = open Library sidebar, Yellow = close Library sidebar), and kept Finder sidebar visible on 600px–960px tablets while hiding secondary Items/Size/Kind columns so Date and ⋯ actions never clip.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 5',
    date: 'Dec 28, 2026',
    badge: 'Released',
    items: [
      'Framed Zen focus mode cleanly inside Floating Glass Islands gutters instead of clipping rounded corners against viewport edges, fixed Problems popover header wrapping so Compile details stays neatly inside its pill, and wrapped Project Snapshots actions onto a clean second row on narrow phones.',
      'Made mobile Explorer and Vezquill Assist overlays mutually exclusive below 1040px so they never overlap, gave the mobile Explorer drawer an opaque obsidian glass surface with rounded clipping so Git no longer washes out over white PDF pages, and rearranged the compact <=620px workbench header to align Sidebar toggle under the logo, expand Search across the center, and place Compile beside the view switcher.',
      'Redesigned the mobile local dashboard header (compact circle Documents button right of Vezquill on row 1, scrollbar-free scope tabs on row 2), stretched the Recent papers search bar with Grid/List aligned flush right, and tightened the bottom floating dock to fit cleanly inside 360px screens.',
      'Cleaned up the mobile Finder (Documents) header (hiding the macOS capsule, adding a circle close button, right-aligning the view switcher), added top/bottom floating gap around the mobile Library drawer, stacked Columns and Gallery inspectors cleanly with readable typography, fixed the 220px vertical gap in mobile Settings rows, and moved Crawl4AI mobile Close to top-right with right-aligned Re-check.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 4',
    date: 'Dec 28, 2026',
    badge: 'Released',
    items: [
      'Fixed Crawl4AI uninstall/stop callback forwarding (onDisconnected now clears tokens and Web research immediately), added live removing/stopping progress indicators without stale 100% install banners, reverted unsaved session crawler values on Discard, unlocked Save AI Settings when LM Studio/Ollama is offline, replaced Generate with Rotate & restart bridge on the managed :8769 runtime (keeping Generate for custom/Docker endpoints), and clarified 401 token-mismatch errors.',
      'Web research for local models now extracts public HTTPS links pasted directly inside the chat message (merging with Assistant settings URLs up to 20) and skips non-HTTPS/private links with a security note, falling back to web search only when no URLs are provided.',
      'Turned Packages & notifications options into full clickable toggle cards with mutual exclusion, added vertical breathing room in Crawl4AI manual setup instructions, and made the outer workbench topbar and status bar flush when Floating glass islands is turned off.',
      'Added a uniform open gap between stacked Editor and PDF islands at narrow widths, converted the bottom status bar to a crisp single-line pill with a floating details popover (Ln/Col, words, engine, build status, Zen), kept a compact dashboard back link visible at 375px, prevented clipped header dropdown menus on mobile, improved mobile Settings/Snapshot/Explorer spacing, and moved Finder’s mobile sidebar behind a left hamburger slide-over drawer.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 3',
    date: 'Dec 28, 2026',
    badge: 'Released',
    items: [
      'Promoted detached Floating Glass Islands as the new default /vezquill workbench layout: rounded translucent glass panels for Explorer, Editor, PDF preview, and Assist with uniform 10px gutters, floating pill topbar and status dock, open-gutter glowing resizer handle, and unclipped floating popovers.',
      'Added a live "Floating glass islands" toggle under Settings → TeX Engines & Appearance → Appearance so you can switch back to the classic flush non-island workbench layout anytime (persisted per browser and synced across tabs).',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 2',
    date: 'Dec 28, 2026',
    badge: 'Released',
    items: [
      'Rounded all five local dashboard maintenance modals (Updates & repair, Backups & packages, Diagnostics & storage, Storage & privacy, Uninstall Vezquill) with 999px pill buttons, inputs, dropdown triggers, and stacked update status cards.',
      'Refined the public website scrolled mobile drawer into a floating Liquid Glass card with a tighter 10px gap below the scrolled pill header, morphing two-bar menu icon, smooth open/close spring animation, and staggered row reveals.',
      'Prevented the split-view PDF toolbar page counter from crowding the ZoomOut button and documented public Crawl4AI /health probe behavior.',
      'Updated library browser tests for the Finder small-grid default.',
    ],
  },
  {
    version: 'v2.0.11 \u00b7 Build 1',
    date: 'Dec 28, 2026',
    badge: 'Released',
    items: [
      'Major Liquid Glass UI revamp across the /vezquill workbench, local dashboard, and public website with restored real frosted backdrop-filter blur across Chromium/Turbopack builds.',
      'Unified all four workbench pane headers (Explorer, Editor, PDF preview, Assist) to an exact 46px hairline, moved Toggle fullscreen to the topbar, shortened docked Assist header text, and added responsive layouts down to 320px.',
      'Eliminated floating popover overlaps (English spelling, Quick-AI pill, Find & Replace, PDF zoom) via coordinated mutual dismissal and z-index layering, equalized spelling arrow pills, and suppressed false positives for LaTeX table/figure options.',
      'Refreshed Explorer spacing, borderless file rows, Git pill buttons, AI Chat History, Assistant settings, MissingPackages, Paper tools, Build settings (Inter tabular steppers), Vezquill Setup, and Crawl4AI Setup Guide (manual steps collapsed by default and smoothly scrollable).',
      'Fixed Crawl4AI private runtime uninstall (missing confirm flag), stale parent state after stop/remove, Windows case-insensitive installation-record checks, direct-server setup acknowledgement, bot-challenge filtering, and Web Research system prompt clarity.',
      'Upgraded public website accessibility, Agentic Browsing (region role on compiled PDF), color contrast across inactive/meta labels, GPU-composited progress bars, off-screen animation pausing, preload hints, cacheable public CSP, COOP headers, and modern browserslist targets.',
    ],
  },
  {
    version: 'v2.0.10 · Build 8',
    date: 'Dec 28, 2026',
    badge: 'Released',
    items: [
      'Browse papers in Columns or Gallery. Gallery shows the main file, compiler, size and modification time beside a scrollable first page. Columns puts those details below the page.',
      'Press Space to open Quick Look for a full PDF. Chapter builds leave the dashboard cover intact. Failed thumbnail uploads retry, and papers without a preview use a sample cover.',
      'New libraries start with Research, Lectures and Journals folders. Search carries into Documents, and folder colors and context menus stay within the window.',
      'Settings has a section filter. Keyboard navigation reaches dock panels, short screens can scroll the Tools menu, and compact PDF controls keep extra actions in reach.',
      'Updated accent cursors in Documents and the workbench. Stop and uninstall screens show separate countdowns for closing the current tab.',
      'The website preloads navigation destinations. The live demo can hide its project sidebar, and mobile installation prompts direct readers to a desktop computer.',
    ],
  },
  {
    version: 'v2.0.10 \u00b7 Build 7',
    date: 'Dec 27, 2026',
    badge: 'Released',
    changes: 'compare/8a9823ca6be4241cbde456165ae42ac3ee087e2b...eff9a1d3c4316fa4811b3f7facb7163dc548dcd2',
    items: [
      'Improved contrast on primary actions and made search focus easier to see across the dashboard and Documents.',
      'Adjusted the background illustration, Settings panels and confirmation dialogs for more legible text.',
      'Kept desktop navigation visible at intermediate widths and corrected the live demo split between source and PDF.',
    ],
  },
  {
    version: 'v2.0.10 \u00b7 Build 6',
    date: 'Dec 27, 2026',
    badge: 'Released',
    changes: 'compare/f7b777de8631c319ec83f848ebd660084bd63121...8a9823ca6be4241cbde456165ae42ac3ee087e2b',
    items: [
      'Rebuilt the website around an editable LaTeX demo, an illustrated walkthrough, a user guide and searchable FAQs.',
      'Recent papers show first-page PDF thumbnails. The dashboard dock groups engine checks, backups, storage and maintenance tools.',
      'Added animated selection indicators and accent-colored cursors. Settings can switch back to system cursors.',
      'The uninstall screen waits 15 seconds before trying to close the tab. Mistyped permanent removal confirmations can be retried.',
    ],
  },
  {
    version: 'v2.0.10 \u00b7 Build 5',
    date: 'Dec 26-27, 2026',
    badge: 'Released',
    changes: 'compare/9e92fe96ac99234767921060b1608184c533068b...f7b777de8631c319ec83f848ebd660084bd63121',
    items: [
      'Checks every declared style in the main preamble in batches of ten. Windows x64 setup recommends private MiKTeX.',
      'Recognizes missing font encodings such as 8r.enc. The package dialog distinguishes multiple matches from missing catalog entries and counts down for ten seconds before eligible installs.',
      'The local dashboard explains how to enable background alerts for compilation and package choices.',
      'Assist remembers available models, favors loaded models when possible and cancels discovery when closed. Separate timeouts cover the first reply and later generation, preserving partial answers.',
    ],
  },
  {
    version: 'v2.0.10 \u00b7 Build 4',
    date: 'Dec 26, 2026',
    badge: 'Released',
    changes: 'compare/630ec9576be8f629d7bedd1cff981fba6e9548f7...9e92fe96ac99234767921060b1608184c533068b',
    items: [
      'TinyTeX and TeX Live check files in parallel and consult a bundled index of 122 common filenames before contacting a repository.',
      'Fixed a timestamp comparison that could cause Windows to reject a newly cached catalog.',
      'Package searches report missing GPG verification. Updated the parse5 HTML parser to 8.1.1.',
      'Added a five-second completion summary to the Windows uninstall flow.',
    ],
  },
  {
    version: 'v2.0.10 \u00b7 Build 3',
    date: 'Dec 26, 2026',
    badge: 'Released',
    changes: 'compare/9bbc319ebe6e6537f7db9887f7fe947bf5429e6e...630ec9576be8f629d7bedd1cff981fba6e9548f7',
    items: [
      'Combined unresolved filenames into one TeX Live search and cached recent catalog results. Recovery also recognizes font metric errors split across log lines.',
      'The package dialog streams installation progress and offers a countdown, immediate installation or cancellation. Ambiguous matches pause for a choice.',
      'Background alerts report completed builds, failures and package decisions. Stop server waits five seconds before asking the browser to close the current tab.',
    ],
  },
  {
    version: 'v2.0.10 \u00b7 Build 2',
    date: 'Dec 26, 2026',
    badge: 'Released',
    changes: 'compare/c5b68b304e3f8705c7b4fa80a581a7fac48a42f3...9bbc319ebe6e6537f7db9887f7fe947bf5429e6e',
    items: [
      'The dashboard compares numbered builds within the same version. A newer build can appear as an update even when both versions read 2.0.10.',
      'The updater checks the platform archive against its checksum and the advertised build number before switching installations.',
    ],
  },
  {
    version: 'v2.0.10 \u00b7 Build 1',
    date: 'Dec 21, 2026',
    badge: 'Released',
    changes: 'compare/ffdb00794dd927cba7a2d947c3671521d05eb7b8...c5b68b304e3f8705c7b4fa80a581a7fac48a42f3',
    items: [
      'Managed compiler setup uses official sources for portable MiKTeX, TinyTeX and TeX Live. Slow MiKTeX downloads get more time to finish.',
      'Managed Mac installations keep tools and application files together under ~/Applications/Vezquill. Uninstall is available through Finder and the dashboard.',
      'Dashboard updates require a verified platform release. Reinstallation preserves existing papers and keeps conflicting chat histories separate.',
      'Improved the Windows uninstall terminal handoff, shortcut removal and cleanup of owned folders.',
    ],
  },
  {
    version: 'v2.0.9',
    date: 'Dec 20-21, 2026',
    badge: 'Released',
    changes: 'compare/c27bffb5fff435dc75f03117e27bf0bb128ecef8...ffdb00794dd927cba7a2d947c3671521d05eb7b8',
    items: [
      'Windows setup can resume partial Node.js downloads and recover missing setup files. The launcher checks recorded files before startup.',
      'Managed updates test the replacement server on a temporary local port and restore the previous build if startup fails.',
      'Added a Mac launcher for Finder and Spotlight. Platform downloads omit developer tests and installers for other operating systems.',
      'Uninstall offers to keep work, remove everything or cancel. Permanent deletion requires typing DELETE.',
      'Pasted LaTeX stays intact. Spreadsheet data can become a table with standard rules or booktabs, and Undo restores the original paste.',
    ],
  },
  {
    version: 'v2.0.8',
    date: 'Dec 17-19, 2026',
    badge: 'Released',
    changes: 'compare/81f78c247a7e250d5cc45eb9c91f2e5cf05177d6...c27bffb5fff435dc75f03117e27bf0bb128ecef8',
    items: [
      'Windows setup handles longer ZIP paths and can resume after an interrupted bootstrap.',
      'Added archive checks, compiler directory validation and limits on reading workspace data. Maintenance tools check process identity before acting.',
      'Updated installer and application branding.',
    ],
  },
  {
    version: 'v2.0.7',
    date: 'Dec 16-17, 2026',
    badge: 'Released',
    changes: 'compare/9f3771a9b56088f7eb7cdcd4f6657d2aa1c2c8b0...81f78c247a7e250d5cc45eb9c91f2e5cf05177d6',
    items: [
      'Crawl4AI can check whether the local research bridge is ready and generate a token for setup.',
      'Documents gained folder color controls in HEX, RGB and HSL, a folders-first toggle and an updated Move to menu.',
      'The editor remembers split proportions during a server session. PDF zoom supports custom percentages, and paired environment tags can be renamed together.',
      'Adjusted the Assist panel width and separated engine checks from general Settings.',
    ],
  },
  {
    version: 'v2.0.6',
    date: 'Dec 15-16, 2026',
    badge: 'Released',
    changes: 'compare/3629d5a9b745af5c23f690054d390934b08ad140...9f3771a9b56088f7eb7cdcd4f6657d2aa1c2c8b0',
    items: [
      'Assist saves conversations locally outside paper folders. The setup guide explains how to connect Crawl4AI for optional web research.',
      'Added shared Settings, desktop context menus and a Finder-style Documents window.',
      'Dashboard updates show progress and reconnect when the browser tab becomes visible again.',
    ],
  },
  {
    version: 'v2.0.5',
    date: 'Dec 14-15, 2026',
    badge: 'Released',
    changes: 'compare/9c1607242f726ce5d21041da5e361180cd319d0b...3629d5a9b745af5c23f690054d390934b08ad140',
    items: [
      'Organize papers in folders, drag them between locations, restore deleted projects or empty the recycle bin. Duplicate names use numbered copies.',
      'Added readable diagnostics, shared controls and accent-aware editor styling. The editor logo returns to the dashboard in the same tab.',
      'Assist streams local replies. Find and Replace handles narrow panes and large result counts, and review notes stay inside their panel.',
      'Package recovery shows search, installation and verification steps. Corrected source navigation for SyncTeX results.',
      'Reworked the terminal installer, background launch, port checks and restart after maintenance. Uninstall preserves modified settings.',
    ],
  },
  {
    version: 'v2.0.4',
    date: 'Dec 14, 2026',
    badge: 'Released',
    changes: 'compare/f827b1c6e3994e485ed5b7149aa1d558843b6264...9c1607242f726ce5d21041da5e361180cd319d0b',
    items: [
      'The website demo shares a draft across Write, Build and Refine. PDF controls respect page dimensions, and the public site stopped checking localhost in the background.',
      'Added dashboard update checks and repair. Managed reinstall stages new files separately and recovers interrupted updates.',
      'Organize projects with tags, favorites and archives. Schedule ZIP backups while the tab remains open and recover papers from the recycle bin.',
      'Added DOI imports, bibliography checks and submission tools. SyncTeX connects source locations with the PDF, and related missing packages can be installed together.',
    ],
  },
  {
    version: 'v2.0.3',
    date: 'Dec 12-13, 2026',
    badge: 'Released',
    changes: 'compare/55d408ec23af9b4e5ab6e52b8e0fec079afc9999...f827b1c6e3994e485ed5b7149aa1d558843b6264',
    items: [
      'Introduced the Vezquill name and local dashboard with recent papers, compiler status and storage privacy information.',
      'The public website gained an editable browser LaTeX example and PDF preview.',
      'Setup retries interrupted MiKTeX downloads and reuses verified archives. The editor looks up missing files and can refresh the MiKTeX catalog.',
      'Prepared separate platform downloads and Mac launchers for Apple Silicon and Intel.',
    ],
  },
  {
    version: 'Lemmata milestone',
    date: 'Oct 29 - Dec 11, 2026',
    badge: 'Archive',
    changes: 'compare/bfe6bcfd15eede361653d6a911bcd4a476e76d56...55d408ec23af9b4e5ab6e52b8e0fec079afc9999',
    items: [
      'Moved from Electron installers to a local browser workspace with terminal setup. Added a local research bridge and Paper Review guidance.',
      'Separated the public website from local project APIs and added platform-specific setup instructions.',
      'Recorded installed tools for removal, protected concurrent saves and recovered interrupted writes. Conflicting edits can be kept as copies.',
    ],
  },
  {
    version: 'v2.0.2 \u00b7 TeXStudio Local',
    date: 'Oct 11, 2026',
    badge: 'Archive',
    changes: 'compare/2b0eb4b4e2385ea9f37529bd54990d6198556900...bfe6bcfd15eede361653d6a911bcd4a476e76d56',
    items: [
      'Added PNG, JPEG and WebP references to the assistant, with metadata removal and vision capability indicators.',
      'Source sharing defaults to no document text. A preview shows the proposed selection before sending. Added local session checks and encrypted API key storage.',
    ],
  },
  {
    version: 'v2.0.1 \u00b7 TeXStudio Local',
    date: 'Oct 11, 2026',
    badge: 'Archive',
    changes: 'compare/196efa3ed858951677a7dd0aeadcac413309c692...2b0eb4b4e2385ea9f37529bd54990d6198556900',
    items: [
      'Restored the project and snapshot APIs missing from fresh checkouts and added desktop release verification.',
    ],
  },
  {
    version: 'v2.0.0 \u00b7 TeXStudio Local',
    date: 'Oct 11, 2026',
    badge: 'Archive',
    changes: 'compare/8cbbf1f915adceed50ab4129ae2f1bc109c3c83a...196efa3ed858951677a7dd0aeadcac413309c692',
    items: [
      'Moved the editor to Next.js and React. Added source-to-PDF navigation, English spellchecking, Git integration and AI editing.',
      'Introduced Windows and Mac desktop installers and one-command setup.',
    ],
  },
  {
    version: 'v1.0.0 \u00b7 TeXStudio Local',
    date: 'Oct 3, 2026',
    badge: 'Initial',
    changes: 'commit/8cbbf1f915adceed50ab4129ae2f1bc109c3c83a',
    items: [
      'The first local workstation combined a CodeMirror editor, a local Express server, PDF.js preview and ZIP export.',
      'Included Windows and Unix setup scripts, smoke tests and an MIT license.',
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
