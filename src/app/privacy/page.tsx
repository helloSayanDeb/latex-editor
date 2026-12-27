import type { Metadata } from 'next';
import { SiteChrome } from '@/components/site/SiteChrome';
import { LEGAL_DOCS } from '@/lib/site-data';

export const metadata: Metadata = {
  title: 'Privacy Policy — Vezquill',
  description:
    'Local-first privacy policy for Vezquill and its public showcase website.',
};

export default function PrivacyPage() {
  const doc = LEGAL_DOCS.privacy;
  return (
    <SiteChrome activeRoute="privacy">
      <main className="sub-page">
        <div className="sub-narrow">
          <div className="sec-eyebrow">
            <span className="accent-sq" />
            <span className="dot-label">Legal</span>
          </div>
          <h1 className="sub-h1">{doc.title}</h1>
          <p
            className="mono-meta"
            style={{ color: 'var(--ink-3)', margin: '0 0 32px' }}
          >
            {doc.meta}
          </p>
          <div
            style={{
              borderTop: '0.5px solid var(--line)',
              paddingTop: '28px',
              fontSize: '15px',
              lineHeight: 1.75,
              color: 'var(--ink-2)',
              whiteSpace: 'pre-line',
            }}
          >
            {doc.body}
          </div>
        </div>
      </main>
    </SiteChrome>
  );
}
