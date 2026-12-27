import type { Metadata } from 'next';
import { SiteChrome } from '@/components/site/SiteChrome';
import { CHANGELOG_RELEASES } from '@/lib/site-data';

export const metadata: Metadata = {
  title: 'Changelog — Vezquill',
  description:
    'Verified release history from the initial v1.0.0 Express commit (8cbbf1f) through v2.0.10 · Build 6.',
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
            Verified directly from Git commits and release notes—from the
            initial v1.0.0 Express commit (8cbbf1f, Oct 3, 2026) through v2.0.10
            · Build 6 (Dec 27, 2026).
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
