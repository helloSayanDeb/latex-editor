'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Cpu,
  Folder,
  Lock,
  Play,
  Power,
  RotateCw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import { FluidPillTrack } from '@/components/FluidPill';
import { VezquillMark } from '@/components/site/SiteChrome';
import {
  ARCHITECTURE_STEPS,
  detectClientOs,
  OS_META,
  type ArchitectureStep,
  type OSKey,
} from '@/lib/site-data';

function OsIcon({ os }: { os: OSKey }) {
  if (os === 'windows') {
    return (
      <svg
        viewBox="0 0 16 16"
        width={11}
        height={11}
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M1 2.5 7.3 1.6v6H1zm7.2-1L15 .6v7H8.2zM1 8.4h6.3v6L1 13.5zm7.2 0H15v7l-6.8-1z" />
      </svg>
    );
  }
  if (os === 'macos') {
    return (
      <svg
        viewBox="0 0 16 16"
        width={11}
        height={11}
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M11.6 8.4c0-1.6 1.3-2.4 1.4-2.5-.8-1.1-2-1.3-2.4-1.3-1-.1-2 .6-2.5.6s-1.3-.6-2.2-.6c-1.1 0-2.1.6-2.7 1.6-1.2 2-.3 5 .8 6.6.6.8 1.2 1.6 2.1 1.6.8 0 1.2-.5 2.2-.5s1.3.5 2.2.5c.9 0 1.5-.8 2-1.6.6-.9.9-1.8.9-1.8s-1.8-.7-1.8-2.6zM9.8 3.6c.4-.5.7-1.3.6-2.1-.7 0-1.5.5-2 1-.4.5-.8 1.3-.7 2 .8.1 1.6-.4 2.1-.9z" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 16 16"
      width={11}
      height={11}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m3 12 3.5-3.5L3 5M8.5 12H13" />
    </svg>
  );
}

function ArchScene({
  id,
  tick,
  osKey,
}: {
  id: ArchitectureStep['id'];
  tick: number;
  osKey: OSKey;
}) {
  const os = OS_META[osKey];

  if (id === 'install') {
    const pct = Math.min(100, tick * 24 + 8);
    return (
      <div className="scene-win">
        <div className="scene-bar">
          <span className="scene-dots">
            <i />
            <i />
            <i />
          </span>
          <span className="scene-win-title">
            <OsIcon os={osKey} />
            {os.shellTitle}
          </span>
          <span>TLS 1.3</span>
        </div>
        <div className="scene-body">
          <div className="term-cmd">
            <span className="term-prompt">{os.prompt}</span>
            {os.cmd}
            {tick === 0 && <span className="term-caret" />}
          </div>
          <div
            className={`term-line ${tick >= 1 ? 'on' : ''}`}
            style={{ fontSize: '10px', color: 'var(--ink-3)' }}
          >
            ◆ Destination: {os.dest}
          </div>
          <div className={`term-line ${tick >= 2 ? 'on' : ''}`}>
            ◦ Downloading release v2.0.11 · Build 5
          </div>
          <div className={`term-line ok ${tick >= 3 ? 'on' : ''}`}>
            ◇ Verified SHA-256 manifest · Private Node ready
          </div>
          <div className={`term-line ok ${tick >= 4 ? 'on' : ''}`}>
            ◇ {os.shortcutNote} created
          </div>
          <div className="term-prog">
            <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, pct / 100))})` }} />
          </div>
        </div>
      </div>
    );
  }

  if (id === 'engines') {
    const statusFor = (idx: number): [string, string] =>
      tick >= idx + 2
        ? ['done', 'Verified ✓']
        : tick === idx + 1
        ? ['busy', 'Compiling PDF…']
        : ['idle', 'Detected'];
    const engines: [string, string][] = [
      ['pdflatex', 'Default · Fast'],
      ['xelatex', 'OpenType · Unicode'],
      ['lualatex', 'Lua · Microtype'],
    ];

    return (
      <div className="real-scene">
        <div className="rs-topbar">
          <span className="rs-brand">
            <VezquillMark size={13} mode="glyph" />
            <span>Vezquill</span>
            <span className="rs-local-tag">LOCAL</span>
          </span>
          <span className="scene-win-title">
            <Cpu size={9} />
            03 / System · TeX Engines
          </span>
          <span className="scene-win-title">
            <OsIcon os={osKey} />
            {os.engineHead}
          </span>
        </div>
        <div className="rs-setup-body">
          {engines.map(([name, desc], i) => {
            const [cls, label] = statusFor(i);
            return (
              <div
                key={name}
                className="eng-row"
                style={{ padding: '8px 11px' }}
              >
                <span
                  style={{
                    color: 'var(--ink)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '10px',
                  }}
                >
                  {name}
                </span>
                <span style={{ fontSize: '8.5px', color: 'var(--ink-4)' }}>
                  {desc}
                </span>
                <span className={`eng-badge ${cls}`}>{label}</span>
              </div>
            );
          })}
          <div className="eng-tools-row">
            <span className="eng-tool-ok">● SyncTeX</span>
            <span className="eng-tool-ok">● BibTeX</span>
            <span className="eng-tool-ok">● Biber</span>
            <span
              style={{
                marginLeft: 'auto',
                color: 'var(--ink-4)',
                fontFamily: 'var(--font-mono)',
                fontSize: '8px',
              }}
            >
              {os.binPath}
            </span>
          </div>
          <div className="rs-setup-btns">
            <span className="rs-btn-sm">↻ Check again</span>
            <span className="rs-btn-sm pri">
              {tick >= 4 ? '✓ Verified' : 'Verify engine'}
            </span>
            <span className="rs-btn-sm">Check welcome packages</span>
          </div>
        </div>
      </div>
    );
  }

  if (id === 'dashboard') {
    const lit = tick % 3;
    const bkp = tick >= 2;
    const papers = [
      {
        title: 'On the nature of ideas',
        plot: (
          <svg className="mini-plot" viewBox="0 0 60 18">
            <polyline
              points="4,12 16,5 28,11 40,4 56,13"
              stroke="#1b1d22"
              strokeWidth="0.9"
              fill="none"
            />
            <circle cx="16" cy="5" r="1.8" fill="#1b1d22" />
            <circle cx="40" cy="4" r="1.8" fill="#1b1d22" />
          </svg>
        ),
      },
      {
        title: 'Signals and systems',
        plot: (
          <svg className="mini-plot" viewBox="0 0 60 18">
            <path
              d="M4 9 Q10 1 16 9 T28 9 T40 9 T56 9"
              stroke="#1b1d22"
              strokeWidth="0.9"
              fill="none"
            />
          </svg>
        ),
      },
      {
        title: 'Orbital mechanics',
        plot: (
          <svg className="mini-plot" viewBox="0 0 60 18">
            <ellipse
              cx="30"
              cy="9"
              rx="22"
              ry="6"
              stroke="#1b1d22"
              strokeWidth="0.9"
              fill="none"
            />
            <circle cx="18" cy="9" r="2" fill="#1b1d22" />
          </svg>
        ),
      },
    ];

    return (
      <div className="real-scene">
        <div className="rs-dash-body">
          <svg
            className="rs-dash-bg-svg"
            viewBox="0 0 360 180"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M12 136 Q 90 18 180 100 T 348 80"
              stroke="var(--accent)"
              strokeWidth="1"
            />
            <path
              d="M12 146 Q 90 28 180 110 T 348 90"
              stroke="var(--accent)"
              strokeWidth="0.6"
              opacity="0.6"
            />
            <path
              d="M12 156 Q 90 38 180 120 T 348 100"
              stroke="var(--accent)"
              strokeWidth="0.5"
              opacity="0.4"
            />
            <circle
              cx="220"
              cy="96"
              r="28"
              stroke="var(--accent)"
              strokeWidth="0.7"
              opacity="0.7"
            />
          </svg>
          <div className="rs-dash-pill">
            <span className="rs-brand">
              <VezquillMark size={11} mode="glyph" />
              <span>VEZQUILL</span>
              <span className="rs-local-tag">LOCAL</span>
            </span>
            <span
              style={{
                display: 'inline-flex',
                gap: '8px',
                color: 'var(--ink-3)',
              }}
            >
              <b style={{ color: 'var(--accent-text)', fontWeight: 500 }}>
                Recent
              </b>
              <span>Favorites</span>
              <span>Archived</span>
            </span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <span style={{ color: 'var(--ok)' }}>● 3/3</span>
              <Power size={9} />
              <span
                style={{
                  background: 'var(--accent)',
                  color: '#0b0c0e',
                  padding: '2px 6px',
                  borderRadius: '999px',
                  fontWeight: 600,
                }}
              >
                Documents
              </span>
            </span>
          </div>
          <div
            style={{
              position: 'relative',
              zIndex: 2,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '0 2px',
            }}
          >
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              Recent papers
            </span>
            <span className="mini-pill">
              {bkp ? '● Backups ON · 5m' : '○ Snapshots…'}
            </span>
          </div>
          <div
            className="mini-papers"
            style={{ position: 'relative', zIndex: 2 }}
          >
            {papers.map((paper, i) => (
              <div
                key={paper.title}
                className={`mini-paper ${lit === i ? 'lit' : ''}`}
                style={{ padding: '10px 8px' }}
              >
                <b>{paper.title}</b>
                <i />
                <i className="eq" />
                {paper.plot}
                <i />
              </div>
            ))}
          </div>
          <div
            className="mini-dock"
            style={{ position: 'relative', zIndex: 2, marginTop: 'auto' }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px',
              }}
            >
              <Folder size={9} />
              Docs
            </span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px',
              }}
            >
              <Upload size={9} />
              Import
            </span>
            <span className="plus">+ New paper</span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px',
              }}
            >
              <Cpu size={9} />
              Engines
            </span>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px',
              }}
            >
              <SlidersHorizontal size={9} />
              Tools
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (id === 'workbench') {
    const beam = tick >= 1 && tick <= 4;
    const fixed = tick >= 4;
    const msg =
      tick < 2
        ? ['Missing tikz-cd.sty detected (batch of 10)', false]
        : tick < 4
        ? ['CTAN match found · Auto-install in 10s…', false]
        : ['Installed tikz-cd · Recompiled cleanly ✓', true];

    return (
      <div className="real-scene">
        <div className="rs-topbar">
          <span className="rs-brand">
            <VezquillMark size={12} mode="glyph" />
            <span>Vezquill</span>
            <span className="rs-local-tag">LOCAL</span>
          </span>
          <span className="rs-chip">Default Workspace ▾</span>
          <span className="rs-chip cmd">
            <span>Commands</span>
            <span>{os.compileKey.split(' ')[0]} P</span>
          </span>
          <span className="rs-play">
            <Play size={8} fill="currentColor" />
          </span>
          <span className="rs-chip">pdflatex ▾</span>
          <span className="rs-chip">Zen</span>
          <span className="rs-chip">Templates</span>
        </div>
        <div className="rs-subbar">
          <span>WORKSPACE · Default Workspace</span>
          <span className="rs-seg">
            <span>Editor only</span>
            <span className="on">Split view</span>
            <span>PDF only</span>
          </span>
        </div>
        <div className="rs-wb-body">
          <div className="rs-code">
            <div>
              <span className="ln">1</span>
              <span className="kw">\documentclass</span>
              {'{article}'}
            </div>
            <div>
              <span className="ln">2</span>
              <span className="kw">\usepackage</span>
              {'{amsmath}'}
            </div>
            <div className={beam ? 'hl-line' : ''}>
              <span className="ln">3</span>
              <span className="kw">\usepackage</span>
              {'{tikz-cd}'}
            </div>
            <div>
              <span className="ln">4</span>
              <span className="kw">\section</span>
              {'{Symmetry}'}
            </div>
            <div>
              <span className="ln">5</span>
              {'\\[ I = \\int_0^\\infty e^{-x^2} dx \\]'}
            </div>
            <div>
              <span className="ln">6</span>
              <span className="kw">\end</span>
              {'{document}'}
            </div>
          </div>
          <div className="rs-beam-col">
            <div className={`rs-beam ${beam ? 'on' : ''}`} />
          </div>
          <div className="rs-pdf-pane">
            <div className="rs-pdf-head">
              <span>PDF preview</span>
              <span>125%</span>
            </div>
            <div className="rs-pdf-stage">
              <div className="rs-paper">
                <h5>A Gaussian integral</h5>
                <p>
                  Squaring yields a radial integral over the first quadrant:
                </p>
                <div className={`rs-paper-eq ${beam ? 'lit' : ''}`}>
                  I = √π / 2
                </div>
              </div>
            </div>
          </div>
        </div>
        <div style={{ padding: '0 8px 6px', background: '#0c0d10' }}>
          <div
            className={`mini-recovery-toast ${msg[1] ? 'ok' : ''}`}
            style={{ margin: 0 }}
          >
            <span>{msg[0]}</span>
            <span>{fixed ? 'READY' : 'LIVE'}</span>
          </div>
        </div>
        <div className="rs-statusbar">
          <span>0 problems · main.tex Saved</span>
          <span>Ln 3, Col 1 · 121 words · pdflatex</span>
        </div>
      </div>
    );
  }

  const streamLines = [
    'Discovering local model…',
    'LM Studio ready · On-device.',
    'Proposal: tighten the polar Jacobian line in Eq. (1).',
    'Saved locally — nothing crossed 127.0.0.1.',
  ];
  const activeStream = streamLines[Math.min(3, Math.max(0, tick - 1))];

  return (
    <div className="real-scene">
      <div className="rs-topbar">
        <span className="rs-brand">
          <Sparkles size={11} />
          <span>Vezquill Assist</span>
          <span className="rs-assist-prov">LMSTUDIO</span>
        </span>
        <span className="rs-chip">+ New chat</span>
        <span className="scene-win-title">
          <Shield size={10} />
          127.0.0.1
        </span>
      </div>
      <div className="rs-assist-grid">
        <div className="rs-assist-panel">
          <div className="rs-assist-head">
            <span style={{ fontWeight: 600 }}>Writing &amp; LaTeX</span>
            <span
              style={{
                color: 'var(--ok)',
                fontFamily: 'var(--font-mono)',
                fontSize: '7px',
              }}
            >
              ● ON-DEVICE
            </span>
          </div>
          <div className="rs-assist-body">
            <div className="rs-msg-bot">
              Control source sharing in Assistant settings. I cannot inspect
              your computer or other projects.
            </div>
            <div className="rs-msg-user">Check Eq. (1) clarity</div>
            <div
              className="rs-msg-bot"
              style={{ border: '0.5px solid rgba(var(--accent-rgb), 0.3)' }}
            >
              {activeStream}
              {tick < 4 && <span className="term-caret" />}
            </div>
          </div>
          <div className="rs-assist-foot">
            <div className="rs-assist-modes">
              <span className="rs-mode-chip on">Ask</span>
              <span className="rs-mode-chip">Edit source</span>
              <span className="rs-mode-chip">Web research</span>
              <span className="rs-saved-tag">Saved</span>
            </div>
            <div className="rs-composer">
              <span>Ask Vezquill Assist…</span>
              <span className="rs-send">
                <Play size={8} fill="currentColor" />
              </span>
            </div>
          </div>
        </div>
        <div className="mini-wall">
          <i />
        </div>
        <div className="rs-gate">
          <Lock size={13} />
          <span style={{ color: 'var(--accent-text)', fontWeight: 600 }}>
            OPT-IN GATE
          </span>
          <span>
            Cloud API &amp;
            <br />
            Crawl4AI
            <br />
            explicit approval
          </span>
        </div>
      </div>
    </div>
  );
}

const noopSubscribe = () => () => {};

function subscribeReducedMotion(cb: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

function getReducedMotionSnapshot(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

export function ArchitectureShowcase() {
  const detectedOs = useSyncExternalStore(
    noopSubscribe,
    detectClientOs,
    (): OSKey => 'windows'
  );
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );
  const [archIdx, setArchIdx] = useState(0);
  const [tick, setTick] = useState(0);
  const [archInView, setArchInView] = useState(true);
  const sectionRef = useRef<HTMLElement>(null);
  const mobileDevice = detectedOs === 'Android' || detectedOs === 'iOS';
  const [osOverride, setOsOverride] = useState<OSKey | null>(null);
  const [replaySeed, setReplaySeed] = useState(0);

  const osKey = osOverride ?? (mobileDevice ? 'windows' : detectedOs);
  const effectiveTick = reducedMotion ? 4 : tick;

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(([entry]) => setArchInView(entry.isIntersecting), { rootMargin: '120px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (reducedMotion || !archInView) return;
    const id = window.setInterval(() => {
      setTick((prev) => (prev + 1) % 6);
    }, 1050);
    return () => window.clearInterval(id);
  }, [archIdx, osKey, replaySeed, reducedMotion, archInView]);

  const active = ARCHITECTURE_STEPS[archIdx];

  return (
    <section ref={sectionRef} id="architecture" className="band-black">
      <div className="band-inner">
        <div className="sec-head">
          <div>
            <div className="sec-eyebrow">
              <span className="accent-sq" />
              <span className="dot-label">02 / Architecture</span>
            </div>
            <h2 className="sec-h2">How Vezquill works locally.</h2>
          </div>
          <p className="sec-desc">
            Every stage—from SHA-256 verified install to automatic
            missing-package recovery and optional local AI—stays transparent and
            on your machine.
          </p>
        </div>

        {mobileDevice && <p className="desktop-note">Installation is unavailable on phones and tablets. Use a Windows, Mac or Linux computer. Choose a desktop platform below to preview its instructions.</p>}
          <div className="arch-layout">
          <div className="arch-steps" role="group" aria-label="Architecture steps">
            {ARCHITECTURE_STEPS.map((step, idx) => (
              <button
                key={step.id}
                type="button"
                className="arch-step"
                aria-pressed={archIdx === idx}
                onClick={() => {
                  setArchIdx(idx);
                  setTick(0);
                }}
              >
                <div className="arch-step-top">
                  <span className="arch-step-title">{step.title}</span>
                  <span
                    className="mono-meta"
                    style={{
                      color:
                        archIdx === idx ? 'var(--accent-text)' : 'var(--ink-4)',
                    }}
                  >
                    {step.step}
                  </span>
                </div>
                <p className="arch-step-desc">{step.summary}</p>
              </button>
            ))}
          </div>

          <div className="arch-stage">
            <div className="arch-stage-head">
              <span
                className="mono-meta"
                style={{ color: 'var(--accent-text)' }}
              >
                {active.step} · {active.tag}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FluidPillTrack
                  id="arch-os"
                  activeKey={osKey}
                  accent
                  className="arch-os-pills"
                  role="group"
                  ariaLabel="Operating system"
                >
                  {(['windows', 'macos', 'linux'] as OSKey[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      className="arch-os-btn"
                      aria-pressed={osKey === key}
                      onClick={() => {
                        setOsOverride(key);
                        setTick(0);
                      }}
                    >
                      <OsIcon os={key} />
                      <span>{OS_META[key].label}</span>
                    </button>
                  ))}
                </FluidPillTrack>
                <button
                  type="button"
                  className="arch-replay"
                  onClick={() => {
                    setTick(0);
                    setReplaySeed((n) => n + 1);
                  }}
                >
                  <RotateCw size={11} />
                  <span>Replay</span>
                </button>
              </div>
            </div>

            <ArchScene id={active.id} tick={effectiveTick} osKey={osKey} />

            <h3
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontSize: '19px',
                fontWeight: 600,
              }}
            >
              {active.title}
            </h3>
            <ul className="arch-points">
              {active.points.map((pt) => (
                <li key={pt}>{pt}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
