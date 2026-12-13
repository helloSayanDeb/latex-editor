import Link from 'next/link';
export const metadata={title:'Release history | Vezquill'};
export default function Page(){
  return <main className="guide-page">
    <nav><Link href="/">Vezquill</Link><Link href="/guide">Guide</Link><Link href="/troubleshooting">Troubleshooting</Link><Link href="/changes">Changelog</Link></nav>
    <h1>Release history</h1>
    <h2>2.0.4 · Source changes</h2><p>Project save recovery, automatic snapshots, improved bibliography suggestions, journal presets, workspace tabs and dashboard maintenance. Check published downloads below for availability.</p>
<h2>2.0.3</h2><p>Platform archives for Windows, macOS and Linux, local workspace setup and a browser LaTeX demo.</p><p><a href="https://github.com/helloSayanDeb/latex-editor/releases">Published releases and checksums</a></p>
  </main>;
}
