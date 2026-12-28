'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
} from 'lucide-react';
import { SetupModal } from '@/components/SetupModal';
import { PublicContextGuard } from '@/components/site/PublicContextGuard';
import '@/app/site.css';

export type PublicRouteKey =
  | 'home'
  | 'guide'
  | 'faqs'
  | 'changelog'
  | 'license'
  | 'privacy'
  | 'terms';

export function VezquillMark({
  size = 18,
  mode = 'glyph',
}: {
  size?: number;
  mode?: 'glyph' | 'tile';
}) {
  if (mode === 'glyph') {
    return (
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        aria-label="Vezquill"
      >
        <path
          d="M10 19l12 31 11-17.5C47.5 33.5 54 17.5 55 8 38 9 25 17 26 33l-3.2 6.5L16 19z"
          fill="#efb96f"
        />
      </svg>
    );
  }
  return (
    <svg
      className="vq-squircle"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-label="Vezquill"
    >
      <defs>
        <linearGradient id="vq-sqg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#25272e" />
          <stop offset="100%" stopColor="#0e0f12" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="15"
        fill="url(#vq-sqg)"
        stroke="rgba(255,255,255,0.18)"
        strokeWidth="1.2"
      />
      <path
        d="M13 21l11 29 10-16.5C47.5 34.5 53 19.5 54 11 38 12 26 19.5 27 34l-3 6-6-19z"
        fill="#efb96f"
      />
      <path
        d="M25.5 38.5q9-15 22-21.5"
        fill="none"
        stroke="#121418"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function rangeSteps(n: number): number[] {
  return Array.from({ length: n + 1 }, (_, i) => i / n);
}

function FooterLinework() {
  const svgRef = useRef<SVGSVGElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      const id = requestAnimationFrame(() => setInView(true));
      return () => cancelAnimationFrame(id);
    }
    const obs = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin: '120px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const { ribs, secs } = useMemo(() => {
    const proj = (u: number, v: number): string => {
      const x = 60 + u * 1140 + v * 170;
      const w = Math.sin(u * Math.PI * 2.4 - 1.1 + v * 1.9);
      const y =
        216 +
        v * 72 -
        w * (42 + 24 * Math.cos(v * Math.PI)) -
        38 * Math.sin(Math.PI * u);
      return `${x.toFixed(1)} ${y.toFixed(1)}`;
    };

    const ribPaths = rangeSteps(14).map((v, idx) => {
      const isAcc = v === 0 || v === 0.5 || v === 1;
      const d = `M${rangeSteps(48)
        .map((u) => proj(u, v))
        .join('L')}`;
      return {
        key: idx,
        cls: `fw-rib fw-rib-${Math.round(v * 14) % 3}`,
        d,
        stroke: isAcc ? '#efb96f' : 'rgba(245,245,247,0.28)',
        strokeWidth: isAcc ? 1.2 : 0.7,
      };
    });

    const secPaths = rangeSteps(12).map((u, idx) => ({
      key: idx,
      d: `M${rangeSteps(12)
        .map((v) => proj(u, v))
        .join('L')}`,
    }));

    return { ribs: ribPaths, secs: secPaths };
  }, []);

  return (
    <svg
      ref={svgRef}
      data-inview={inView}
      className="footer-study"
      viewBox="0 0 1440 340"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="fs-fade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#fff" stopOpacity="0" />
          <stop offset="14%" stopColor="#fff" stopOpacity="1" />
          <stop offset="86%" stopColor="#fff" stopOpacity="1" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="fs-mask">
          <rect width="1440" height="340" fill="url(#fs-fade)" />
        </mask>
      </defs>
      <g mask="url(#fs-mask)">
        <line
          x1="80"
          y1="274"
          x2="1360"
          y2="274"
          stroke="rgba(239,185,111,0.16)"
          strokeDasharray="3 8"
        />
        <g className="fw-drift">
          {secs.map((s) => (
            <path
              key={s.key}
              d={s.d}
              stroke="rgba(245,245,247,0.12)"
              strokeWidth={0.6}
              fill="none"
            />
          ))}
          {ribs.map((r) => (
            <path
              key={r.key}
              className={r.cls}
              d={r.d}
              stroke={r.stroke}
              strokeWidth={r.strokeWidth}
              fill="none"
            />
          ))}
        </g>
      </g>
    </svg>
  );
}

export interface SiteChromeProps {
  activeRoute: PublicRouteKey;
  children: ReactNode;
  setupOpen?: boolean;
  onSetupOpenChange?: (open: boolean) => void;
}

const noopSubscribe = () => () => {};

function getHomeHrefSnapshot(): string {
  if (typeof window === 'undefined') return '/';
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
    ? '/?showcase'
    : '/';
}

export function SiteChrome({
  activeRoute,
  children,
  setupOpen: controlledSetupOpen,
  onSetupOpenChange,
}: SiteChromeProps) {
  const [internalSetupOpen, setInternalSetupOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const homeHref = useSyncExternalStore(
    noopSubscribe,
    getHomeHrefSnapshot,
    () => '/'
  );

  const isSetupOpen =
    controlledSetupOpen !== undefined ? controlledSetupOpen : internalSetupOpen;

  const setSetupOpen = (next: boolean) => {
    if (onSetupOpenChange) {
      onSetupOpenChange(next);
    } else {
      setInternalSetupOpen(next);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => {
      setScrolled(window.scrollY > 56);
    };
    const onResize = () => {
      if (window.innerWidth > 900) setMobileOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    onScroll();
    onResize();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const scrollToSection = (id: string, e?: React.MouseEvent) => {
    setMobileOpen(false);
    if (activeRoute === 'home') {
      const el = document.getElementById(id);
      if (el) {
        e?.preventDefault();
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  const sectionHref = (id: string) =>
    activeRoute === 'home' ? `#${id}` : `${homeHref}#${id}`;

  return (
    <PublicContextGuard
      homeHref={homeHref}
      onOpenSetup={() => setSetupOpen(true)}
    >
      <div
        className={`site-header-wrap ${scrolled ? 'is-scrolled' : ''}`}
        id="hdr-wrap"
      >
        <header className="site-header">
          <Link
            href={homeHref}
            className="nav-brand"
            onClick={() => setMobileOpen(false)}
          >
            <VezquillMark size={18} mode="glyph" />
            <span>Vezquill</span>
          </Link>

          <nav className="nav-links" aria-label="Main">
            <Link
              className="nav-link"
              href={homeHref}
              aria-current={activeRoute === 'home' ? 'true' : undefined}
            >
              Home
            </Link>
            <Link
              className="nav-link"
              href={sectionHref('demo')}
              onClick={(e) => scrollToSection('demo', e)}
            >
              Live demo
            </Link>
            <Link
              className="nav-link"
              href={sectionHref('architecture')}
              onClick={(e) => scrollToSection('architecture', e)}
            >
              Architecture
            </Link>
            <Link
              className="nav-link"
              href="/guide"
              aria-current={activeRoute === 'guide' ? 'true' : undefined}
            >
              Guide
            </Link>
            <Link
              className="nav-link"
              href="/faqs"
              aria-current={activeRoute === 'faqs' ? 'true' : undefined}
            >
              FAQs
            </Link>
            <Link
              className="nav-link"
              href="/changelog"
              aria-current={activeRoute === 'changelog' ? 'true' : undefined}
            >
              Changelog
            </Link>
          </nav>

          <div className="nav-actions">
            <button
              type="button"
              className="btn-pill btn-white btn-sm"
              onClick={() => {
                setMobileOpen(false);
                setSetupOpen(true);
              }}
            >
              Install Vezquill
            </button>
            <button
              type="button"
              className={`icon-btn nav-burger ${mobileOpen ? 'is-open' : ''}`}
              aria-label="Menu"
              aria-expanded={mobileOpen}
              aria-controls="site-mob-drawer"
              onClick={() => setMobileOpen((prev) => !prev)}
            >
              <span className="burger-lines" aria-hidden="true">
                <i />
                <i />
              </span>
            </button>
          </div>
        </header>
      </div>

      <nav
        id="site-mob-drawer"
        aria-label="Mobile menu"
        aria-hidden={!mobileOpen}
        inert={!mobileOpen ? true : undefined}
        data-open={mobileOpen ? 'true' : 'false'}
        className={`mob-drawer ${scrolled ? 'is-scrolled' : ''}`}
      >
        <Link href={homeHref} onClick={() => setMobileOpen(false)}>
          <span>Home</span>
          <ChevronRight size={14} />
        </Link>
        <Link
          href={sectionHref('demo')}
          onClick={(e) => scrollToSection('demo', e)}
        >
          <span>Live demo</span>
          <ChevronRight size={14} />
        </Link>
        <Link
          href={sectionHref('architecture')}
          onClick={(e) => scrollToSection('architecture', e)}
        >
          <span>Architecture</span>
          <ChevronRight size={14} />
        </Link>
        <Link href="/guide" onClick={() => setMobileOpen(false)}>
          <span>Guide</span>
          <ChevronRight size={14} />
        </Link>
        <Link href="/faqs" onClick={() => setMobileOpen(false)}>
          <span>FAQs</span>
          <ChevronRight size={14} />
        </Link>
        <Link href="/changelog" onClick={() => setMobileOpen(false)}>
          <span>Changelog</span>
          <ChevronRight size={14} />
        </Link>
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            setSetupOpen(true);
          }}
        >
          <span>Install Vezquill</span>
          <ArrowUpRight size={14} />
        </button>
      </nav>

      {children}

      <section className="cta-band">
        <FooterLinework />
        <div className="cta-inner">
          <span className="dot-label" style={{ color: 'var(--ink-3)' }}>
            The next page is yours
          </span>
          <h2 className="cta-h2">Make room for your next paper.</h2>
          <p
            style={{
              margin: '0 auto 30px',
              maxWidth: '42ch',
              fontSize: '15.5px',
              color: 'var(--ink-2)',
            }}
          >
            Free, open-source under MIT, and built to keep your research files
            completely yours.
          </p>
          <button
            type="button"
            className="btn-pill btn-white"
            onClick={() => setSetupOpen(true)}
          >
            Install Vezquill <ArrowRight size={14} />
          </button>
        </div>
      </section>

      <div className="cta-wordmark" aria-hidden="true">
        <div className="cta-wordmark-big">VEZQUILL</div>
        <div
          className="mono-meta"
          style={{ color: 'var(--ink-4)', marginTop: '8px' }}
        >
          LOCAL LATEX / LIMITLESS IDEAS
        </div>
      </div>

      <footer className="site-footer">
        <div className="footer-grid">
          <div>
            <div
              className="dot-label"
              style={{
                fontSize: '15px',
                color: 'var(--ink)',
                marginBottom: '8px',
              }}
            >
              Vezquill
            </div>
            <p
              style={{
                margin: 0,
                fontSize: '12.5px',
                lineHeight: 1.55,
                color: 'var(--ink-2)',
                maxWidth: '26ch',
              }}
            >
              An open-source, local-first LaTeX workstation for serious writing.
            </p>
          </div>
          <div>
            <h3 className="footer-col-h">Product</h3>
            <div className="footer-list">
              <Link
                className="footer-link"
                href={sectionHref('demo')}
                onClick={(e) => scrollToSection('demo', e)}
              >
                Live demo
              </Link>
              <Link
                className="footer-link"
                href={sectionHref('architecture')}
                onClick={(e) => scrollToSection('architecture', e)}
              >
                Architecture
              </Link>
              <button
                type="button"
                className="footer-link"
                onClick={() => setSetupOpen(true)}
              >
                Install Vezquill
              </button>
            </div>
          </div>
          <div>
            <h3 className="footer-col-h">Documentation</h3>
            <div className="footer-list">
              <Link className="footer-link" href="/guide">
                User guide
              </Link>
              <Link className="footer-link" href="/faqs">
                FAQs
              </Link>
              <Link className="footer-link" href="/changelog">
                Changelog
              </Link>
            </div>
          </div>
          <div>
            <h3 className="footer-col-h">Project</h3>
            <div className="footer-list">
              <a
                className="footer-link"
                href="https://github.com/helloSayanDeb/latex-editor"
                target="_blank"
                rel="noopener noreferrer"
              >
                Source on GitHub ↗
              </a>
              <a
                className="footer-link"
                href="https://github.com/helloSayanDeb/latex-editor/releases"
                target="_blank"
                rel="noopener noreferrer"
              >
                Releases &amp; checksums ↗
              </a>
              <a
                className="footer-link"
                href="https://github.com/helloSayanDeb/latex-editor/issues/new"
                target="_blank"
                rel="noopener noreferrer"
              >
                Report an issue ↗
              </a>
            </div>
          </div>
          <div>
            <h3 className="footer-col-h">Legal</h3>
            <div className="footer-list">
              <Link className="footer-link" href="/license">
                MIT License
              </Link>
              <Link className="footer-link" href="/privacy">
                Privacy policy
              </Link>
              <Link className="footer-link" href="/terms">
                Terms of use
              </Link>
            </div>
          </div>
        </div>
        <div className="footer-bottom">
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '9px',
            }}
          >
            <span className="accent-sq" />
            Open-source MIT · 127.0.0.1
          </span>
          <button
            type="button"
            className="footer-link mono-meta"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            Back to top ↑
          </button>
        </div>
      </footer>

      <SetupModal isOpen={isSetupOpen} onClose={() => setSetupOpen(false)} />
    </PublicContextGuard>
  );
}
