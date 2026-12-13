import Link from 'next/link';
export const metadata={title:'Start writing with Vezquill | Vezquill'};
export default function Page(){
  return <main className="guide-page">
    <nav><Link href="/">Vezquill</Link><Link href="/guide">Guide</Link><Link href="/troubleshooting">Troubleshooting</Link><Link href="/changes">Changelog</Link></nav>
    <h1>Start writing with Vezquill</h1>
    <p>Download the <a href="https://github.com/helloSayanDeb/latex-editor/releases/latest">latest release</a> for your system. Extract the archive to a writable folder you plan to keep.</p>
<h2>Windows</h2><p>Open Vezquill Setup.cmd. Choose Install and run. On x64, choose private MiKTeX for on-demand packages. Setup can download its own Node runtime.</p>
<h2>macOS</h2><p>In Terminal, open the extracted folder and run <code>bash ./setup.sh</code>. Choose a private distribution or use your existing MacTeX installation.</p>
<h2>Linux</h2><p>Install Node.js 22.13 or newer and npm first. Run <code>bash ./setup.sh</code> from the extracted folder.</p>
<h2>Choose a compiler</h2><p>MiKTeX is a Windows x64 option with a local package catalog. TinyTeX is a compact TeX Live distribution. Full TeX Live needs substantially more disk space but includes many packages for offline use. Options depend on your system.</p>
<h2>First paper</h2><p>Keep the terminal open. Select New project on the local dashboard. Edit main.tex and compile with Ctrl or Cmd + Enter. Review any package downloads before approving. Export a ZIP to back up your source.</p>
  </main>;
}
