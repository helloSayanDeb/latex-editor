import Link from 'next/link';
export const metadata={title:'Release history | Vezquill'};
export default function Page(){
  return <main className="guide-page">
    <nav><Link href="/">Vezquill</Link><Link href="/guide">Guide</Link><Link href="/troubleshooting">Troubleshooting</Link><Link href="/changes">Changelog</Link></nav>
    <h1>Release history</h1>
    <h2>2.0.6 · AI chat history, Strict Desktop menus, Global Settings &amp; Editor QoL</h2>
    <p>Persist local and cloud Vezquill Assist conversations in your personal OS app-data chat-history folder outside source and projects so uninstalls, upgrades, and paper deletions never erase threads, with Saved/Temporary toggles, + New chat, auto-titling/auto-restore, and a two-pane AI Chat History modal (This paper / All papers, search, provider filters, pin, inline rename, per-message copy, and resume). Suppress native browser context menus across all routes with themed Strict Desktop right-click menus across seven configurable zones and keyboard navigation. Consolidate TeX Engines &amp; Appearance, AI Assistant &amp; History, Editor &amp; Productivity, Right-Click Controls, and Backups &amp; Storage into a unified Global Settings modal with live preference synchronization. Add the Editor QoL suite with Auto/On-demand/Off controls: live inline KaTeX math preview, multi-file editor tabs, spreadsheet/CSV/HTML table paste to LaTeX tabular/booktabs, Zen writing mode (Alt+Shift+Z) with optional per-paper word goals, floating Quick-AI selection pill, one-click Problems &quot;Fix with Assist&quot;, and Workspace Navigator (Ctrl+K) Outline and AI Chats tabs.</p>
    <p><a href="https://github.com/helloSayanDeb/latex-editor/releases/tag/v2.0.6">Download Vezquill 2.0.6</a></p>
    <h2>2.0.5 · Documents, Finder folders &amp; streaming Assist</h2>
    <p>Organize papers and Finder-style folders in list and grid views with right-click menus, folder colors, full Recycle bin folder/paper recovery, live-streaming AI responses with configurable timeout (10-minute default) and Stop/Retry, automatic server restart after updates, managed ZIP installation with toolchain reuse, a Clack-styled CLI across bootstrap/setup/uninstall with pre-flight modified-settings protection, headless Desktop launcher with heartbeat-aware 25-minute idle auto-shutdown and Web UI Stop server controls, a redesigned package recovery progress card, single-click clear buttons in Find &amp; Replace, and overflow-safe Paper Review &amp; Persistent Notes inputs.</p>
    <p><a href="https://github.com/helloSayanDeb/latex-editor/releases/tag/v2.0.5">Download Vezquill 2.0.5</a></p>
    <h2>2.0.4 · Project library and paper tools</h2>
    <p>Organize papers with folders and tags, restore deleted projects and schedule ZIP backups. Check references, import BibTeX by DOI and update managed installations from the dashboard.</p>
    <p><a href="https://github.com/helloSayanDeb/latex-editor/releases/tag/v2.0.4">Download Vezquill 2.0.4 and read the release notes</a></p>
    <h2>2.0.3</h2><p>Platform archives for Windows, macOS and Linux, local workspace setup and a browser LaTeX demo.</p><p><a href="https://github.com/helloSayanDeb/latex-editor/releases">Published releases and checksums</a></p>
  </main>;
}
