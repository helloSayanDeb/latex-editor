'use client';

import { useRef, useState, useSyncExternalStore } from 'react';
import { Check, Copy } from 'lucide-react';
import { FluidPillTrack } from '@/components/FluidPill';
import { SiteChrome } from '@/components/site/SiteChrome';
import {
  detectClientOs,
  GUIDE_SECTIONS,
  INSTALL_COMMANDS,
  type OSKey,
} from '@/lib/site-data';

const OS_KEYS: OSKey[] = ['windows', 'macos', 'linux'];
const noopSubscribe = () => () => {};

function subscribeResize(cb: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('resize', cb, { passive: true });
  return () => window.removeEventListener('resize', cb);
}

function getDesktopSnapshot(): boolean {
  return typeof window === 'undefined' ? true : window.innerWidth > 900;
}

export function GuideClient() {
  const detectedOs = useSyncExternalStore(
    noopSubscribe,
    detectClientOs,
    (): OSKey => 'windows'
  );
  const isDesktop = useSyncExternalStore(
    subscribeResize,
    getDesktopSnapshot,
    () => true
  );
  const mobileDevice = detectedOs === 'Android' || detectedOs === 'iOS';
  const [osOverride, setOsOverride] = useState<OSKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [tocOverride, setTocOverride] = useState<boolean | null>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);

  const osKey = osOverride ?? (mobileDevice ? 'windows' : detectedOs);
  const tocOpen = isDesktop ? true : (tocOverride ?? false);

  const info = INSTALL_COMMANDS[osKey];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(info.cmd);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <SiteChrome activeRoute="guide">
      <main className="sub-page">
        <div className="sub-inner">
          <div className="sec-eyebrow">
            <span className="accent-sq" />
            <span className="dot-label">Documentation handbook</span>
          </div>
          <h1 className="sub-h1">Everything you need to run Vezquill.</h1>
          <p className="sub-lead">
            Complete step-by-step manual covering installation, compilers, editor
            shortcuts, backups, local and cloud AI models, Local Web Hub, updates, and safe
            removal.
          </p>

          {mobileDevice && <p className="desktop-note">Installation is unavailable on phones and tablets. Use a Windows, Mac or Linux computer. Choose a desktop platform below to preview its instructions.</p>}
          <FluidPillTrack
            id="guide-os"
            activeKey={osKey}
            pillStyle="underline"
            className="os-tabs"
            role="group"
            ariaLabel="Select operating system"
          >
            {OS_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                className="os-tab"
                aria-pressed={osKey === key}
                onClick={() => {
                  setOsOverride(key);
                  setCopied(false);
                }}
              >
                {INSTALL_COMMANDS[key].label}
              </button>
            ))}
          </FluidPillTrack>

          <div className="cmd-panel" style={{ marginBottom: '10px' }}>
            <code className="cmd-code">{info.cmd}</code>
            <button
              type="button"
              className="btn-pill btn-white btn-sm"
              onClick={handleCopy}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <p
            style={{
              margin: '0 0 42px',
              fontSize: '13px',
              color: 'var(--ink-3)',
            }}
          >
            {info.note}
          </p>

          <div className="guide-grid">
            <details
              ref={detailsRef}
              className="guide-toc-details"
              open={tocOpen}
              onToggle={(e) => setTocOverride(e.currentTarget.open)}
            >
              <summary className="guide-toc-summary">
                Contents ({GUIDE_SECTIONS.length})
              </summary>
              <nav className="guide-toc" aria-label="Table of contents">
                <div
                  className="mono-meta guide-toc-head"
                  style={{ color: 'var(--ink-4)', marginBottom: '4px' }}
                >
                  Contents ({GUIDE_SECTIONS.length})
                </div>
                {GUIDE_SECTIONS.map((section, idx) => (
                  <a
                    key={section.id}
                    className="toc-link"
                    href={`#g-${section.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      if (window.innerWidth <= 900) {
                        setTocOverride(false);
                      }
                      document
                        .getElementById(`g-${section.id}`)
                        ?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        });
                    }}
                  >
                    {String(idx + 1).padStart(2, '0')} · {section.title}
                  </a>
                ))}
              </nav>
            </details>

            <div className="guide-main">
              {GUIDE_SECTIONS.map((section) => (
                <section
                  key={section.id}
                  className="guide-section"
                  id={`g-${section.id}`}
                >
                  <span className="guide-group-tag mono-meta">
                    {section.group}
                  </span>
                  <h2>{section.title}</h2>
                  <p>{section.intro}</p>

                  {section.table && (
                    <div className="guide-table-wrap">
                      <table className="guide-table">
                        <thead>
                          <tr>
                            {section.table.head.map((h) => (
                              <th key={h}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {section.table.rows.map((row, rIdx) => (
                            <tr key={rIdx}>
                              {row.map((cell, cIdx) => (
                                <td key={cIdx}>{cell}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {section.steps && (
                    <ol className="guide-steps">
                      {section.steps.map((step, sIdx) => (
                        <li key={sIdx}>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  )}

                  {section.paths && (
                    <div className="guide-paths">
                      {section.paths.map(([osLabel, pathValue]) => (
                        <div key={osLabel} className="guide-path-row">
                          <span
                            className="mono-meta"
                            style={{ color: 'var(--ink-3)' }}
                          >
                            {osLabel}
                          </span>
                          <code>{pathValue}</code>
                        </div>
                      ))}
                    </div>
                  )}

                  {section.callout && (
                    <div className="guide-callout">
                      <strong>{section.callout.type}</strong>
                      {section.callout.text}
                    </div>
                  )}
                </section>
              ))}
            </div>
          </div>
        </div>
      </main>
    </SiteChrome>
  );
}
