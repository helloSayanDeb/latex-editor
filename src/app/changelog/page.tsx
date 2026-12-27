import type { Metadata } from 'next';
import { SiteChrome } from '@/components/site/SiteChrome';
import { currentRelease, CHANGELOG_RELEASES } from '@/lib/site-data';

export const metadata: Metadata = {
  title: 'Changelog — Vezquill',
  description:
    'Vezquill release history through '+currentRelease,
};

export default function ChangelogPage() {
  return (
    <SiteChrome activeRoute="changelog">
      <main className="sub-page">
        <div className="sub-narrow">
          <div className="sec-eyebrow">
            <span className="accent-sq" />
            <span className="dot-label">Release history</span>
          </div>
          <h1 className="sub-h1">Changelog.</h1>
          <p className="sub-lead">
            Release history through {currentRelease}.
          </p>
          <div style={{ borderTop: '0.5px solid var(--line)' }}>
            {CHANGELOG_RELEASES.map((rel) => (
              <div key={rel.version} className="cl-row">
                <div>
                  <div style={{ fontSize: '14.5px', fontWeight: 600 }}>
                    {rel.version}
                  </div>
                  <div
                    className="mono-meta"
                    style={{ color: 'var(--ink-3)', marginTop: '4px' }}
                  >
                    {rel.date}
                  </div>
                  <span className="cl-badge">{rel.badge}</span>
                  {rel.changes && <a href={'https://github.com/helloSayanDeb/latex-editor/' + rel.changes}
                    aria-label={'View changes for ' + rel.version}
                    style={{display:'block',width:'fit-content',fontSize:13,marginTop:10,color:'var(--accent)'}}>
                    View changes
                  </a>}
                </div>
                <ul className="cl-list">
                  {rel.items.map((item, idx) => (
                    <li key={idx}>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </main>
    </SiteChrome>
  );
}
