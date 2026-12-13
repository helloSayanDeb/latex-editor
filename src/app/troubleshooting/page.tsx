import Link from 'next/link';
export const metadata={title:'Troubleshooting | Vezquill'};
export default function Page(){
  return <main className="guide-page">
    <nav><Link href="/">Vezquill</Link><Link href="/guide">Guide</Link><Link href="/troubleshooting">Troubleshooting</Link><Link href="/changes">Changelog</Link></nav>
    <h1>Troubleshooting</h1>
    <h2>Workspace unavailable</h2><p>Start Vezquill from its launcher. Use the address printed in the terminal. If the port is occupied, close the previous instance before retrying.</p>
<h2>No PDF</h2><p>Choose Check engines on the local dashboard. Verify an engine, then recompile. Inspect Problems for the first reported source error.</p>
<h2>Package missing</h2><p>Choose Find packages. Refresh the catalog if needed. If there is no match, check the template for custom style or class files and add them to your project.</p>
<h2>Update interrupted</h2><p>Start setup again to recover the managed build. Preserve any modified source files and make a separate project backup before retrying. Use Diagnostics and storage to export a report.</p>
  </main>;
}
