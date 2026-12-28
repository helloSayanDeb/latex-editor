'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { WorkspaceDemo, type DemoStage } from '@/components/WorkspaceDemo';
import { ArchitectureShowcase } from '@/components/site/ArchitectureShowcase';
import { SiteChrome, VezquillMark } from '@/components/site/SiteChrome';

function rangeSteps(n: number): number[] {
  return Array.from({ length: n + 1 }, (_, i) => i / n);
}

function HeroField() {
  const svgRef = useRef<SVGSVGElement>(null);
  const clipRef = useRef<SVGCircleElement>(null);
  const glowRef = useRef<SVGCircleElement>(null);
  const ringRef = useRef<SVGGElement>(null);
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin: '120px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const { ribs, secs, edges, ticks } = useMemo(() => {
    const proj = (u: number, v: number): string => {
      const x = 190 + u * 710 + v * 130;
      const w = Math.sin(u * Math.PI * 2.2 - 1.2 + v * 1.55);
      const y =
        248 +
        v * 72 -
        w * (46 + 26 * Math.cos(v * Math.PI)) -
        54 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
      return `${x.toFixed(1)} ${y.toFixed(1)}`;
    };

    const ribD = rangeSteps(34)
      .map((v) => 'M' + rangeSteps(80).map((u) => proj(u, v)).join('L'))
      .join('');
    const secD = rangeSteps(30)
      .map((u) => 'M' + rangeSteps(30).map((v) => proj(u, v)).join('L'))
      .join('');
    const edgeD =
      'M' +
      rangeSteps(80)
        .map((u) => proj(u, 0))
        .join('L') +
      'M' +
      rangeSteps(80)
        .map((u) => proj(u, 1))
        .join('L') +
      'M' +
      rangeSteps(30)
        .map((v) => proj(0, v))
        .join('L') +
      'M' +
      rangeSteps(30)
        .map((v) => proj(1, v))
        .join('L');
    const tickD = rangeSteps(64)
      .map((_, i) => `M${110 + i * 15.6} 44v${i % 8 === 0 ? 11 : 4}`)
      .join('');

    return { ribs: ribD, secs: secD, edges: edgeD, ticks: tickD };
  }, []);

  const placeLens = (x: number, y: number) => {
    clipRef.current?.setAttribute('cx', String(x));
    clipRef.current?.setAttribute('cy', String(y));
    glowRef.current?.setAttribute('cx', String(x));
    glowRef.current?.setAttribute('cy', String(y));
    ringRef.current?.setAttribute('transform', `translate(${x} ${y})`);
  };

  return (
    <svg
      ref={svgRef}
      data-inview={inView}
      className="hero-field-svg"
      data-lens-svg
      viewBox="0 0 1220 420"
      fill="none"
      aria-hidden="true"
      onPointerMove={(e) => {
        if (e.pointerType === 'touch') return;
        const m = e.currentTarget.getScreenCTM();
        if (!m) return;
        const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
          m.inverse()
        );
        placeLens(
          Math.max(160, Math.min(1060, p.x)),
          Math.max(96, Math.min(324, p.y))
        );
      }}
      onPointerLeave={() => placeLens(610, 212)}
    >
      <defs>
        <clipPath id="hf-lens">
          <circle ref={clipRef} cx="610" cy="212" r="84" />
        </clipPath>
        <radialGradient id="hf-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#efb96f" stopOpacity="0.24" />
          <stop offset="100%" stopColor="#efb96f" stopOpacity="0" />
        </radialGradient>
        <g id="hf-mesh">
          <path d={ribs} strokeWidth="0.82" />
          <path d={secs} strokeWidth="0.6" opacity="0.45" />
          <path d={edges} strokeWidth="1.35" />
        </g>
      </defs>
      <g stroke="rgba(245,245,247,0.12)" strokeWidth="0.75">
        <path d="M60 44H1160M60 376H1160M110 28V394M1110 28V394" />
        <path d={ticks} />
        <line
          x1="60"
          y1="212"
          x2="1160"
          y2="212"
          strokeDasharray="3 7"
        />
        <line
          x1="610"
          y1="28"
          x2="610"
          y2="394"
          strokeDasharray="3 7"
        />
      </g>
      <g className="hf-breathe">
        <use href="#hf-mesh" stroke="rgba(239,185,111,0.34)" />
        <use href="#hf-mesh" stroke="rgba(245,245,247,0.18)" opacity="0.6" />
        <g clipPath="url(#hf-lens)">
          <circle
            ref={glowRef}
            cx="610"
            cy="212"
            r="84"
            fill="url(#hf-glow)"
          />
          <use href="#hf-mesh" stroke="#efb96f" opacity="0.98" />
        </g>
      </g>
      <g ref={ringRef} transform="translate(610 212)" stroke="#efb96f">
        <circle r="84" strokeWidth="1.15" opacity="0.9" />
        <circle
          r="92"
          strokeWidth="0.6"
          strokeDasharray="2 7"
          opacity="0.5"
        />
        <path
          d="M-12 0H12M0-12V12M0-98v18M0 80v18M-98 0h18M80 0h18"
          strokeWidth="0.95"
        />
      </g>
      <g
        fill="rgba(245,245,247,0.46)"
        fontSize="10.5"
        letterSpacing="1.8"
        fontFamily="ui-monospace, Consolas, monospace"
      >
        <text x="110" y="34">
          FIG. 01 / PARAMETRIC FIELD
        </text>
        <text x="1110" y="34" textAnchor="end">
          z = sin(πu)·cos(πv)
        </text>
        <text x="110" y="396">
          LOCAL · 127.0.0.1:2303
        </text>
        <text x="1110" y="396" textAnchor="end">
          pdflatex · xelatex · lualatex
        </text>
      </g>
    </svg>
  );
}

export default function Showcase() {
  const [demoStage, setDemoStage] = useState<DemoStage>('write');
  const [setupOpen, setSetupOpen] = useState(false);

  return (
    <SiteChrome
      activeRoute="home"
      setupOpen={setupOpen}
      onSetupOpenChange={setSetupOpen}
    >
      <main>
        <section className="hero" aria-label="Hero">
          <div className="hero-head">
            <VezquillMark size={56} mode="tile" />
            <div className="hero-label">Vezquill</div>
            <h1 className="hero-h1">
              Plain text in.
              <br />
              Print out.
            </h1>
            <p className="hero-sub">
              A local-first LaTeX workstation built for proofs, lemmas, and
              long-form research. Your source, TeX engines, and compiled PDFs
              stay on your own drive.
            </p>
            <div className="hero-ctas">
              <button
                type="button"
                className="btn-pill btn-white"
                onClick={() => setSetupOpen(true)}
              >
                Install Vezquill
              </button>
              <a
                className="link-chevron"
                href="#demo"
                onClick={(e) => {
                  const el = document.getElementById('demo');
                  if (el) {
                    e.preventDefault();
                    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }
                }}
              >
                <span>Try live demo</span>
                <ChevronRight size={14} />
              </a>
            </div>
          </div>
          <div className="hero-field-wrap">
            <HeroField />
          </div>
        </section>

        <section id="demo" className="band-dark">
          <div className="band-inner">
            <div className="sec-head">
              <div>
                <div className="sec-eyebrow">
                  <span className="accent-sq" />
                  <span className="dot-label">01 / Live demo</span>
                </div>
                <h2 className="sec-h2">Try LaTeX directly in your tab.</h2>
              </div>
              <p className="sec-desc">
                Runs with the lightweight browser TeXLive engine. Try the{' '}
                <strong>Missing pkg</strong> starter to see how unsupported
                styles trigger local install guidance.
              </p>
            </div>
            <WorkspaceDemo
              stage={demoStage}
              onStageChange={setDemoStage}
              install={() => setSetupOpen(true)}
            />
          </div>
        </section>

        <ArchitectureShowcase />
      </main>
    </SiteChrome>
  );
}
