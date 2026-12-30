'use client';

import { useEffect, useRef, useState } from 'react';

const preference = 'vezquill_mobile_continue';

function QuillMark({ size = 34 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <path
        d="M10 19l12 31 11-17.5C47.5 33.5 54 17.5 55 8 38 9 25 17 26 33l-3.2 6.5L16 19z"
        fill="var(--accent, #efb96f)"
      />
    </svg>
  );
}

export function MobileWelcome({
  title = 'Made for larger screens',
  description = 'Vezquill runs locally on your computer for split-pane LaTeX editing, PDF previews, and SyncTeX. Open this address on a desktop or tablet for the full workspace.',
  note = 'On a phone, rotate to landscape for better visibility — portrait also works with compact controls.',
  continueLabel = 'Preview anyway',
  onContinue,
}: {
  title?: string;
  description?: string;
  note?: string;
  continueLabel?: string;
  onContinue?: () => void;
} = {}) {
  const [show, setShow] = useState(false);
  const continueRef = useRef<HTMLButtonElement>(null);
  const sessionAccepted = useRef(false);
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 720px), (max-height: 500px) and (pointer: coarse)');
    const update = () => {
      let accepted = sessionAccepted.current;
      try { accepted = localStorage.getItem(preference) === 'true'; } catch { /* Session fallback. */ }
      setShow(mobile.matches && !accepted);
    };
    update();
    mobile.addEventListener('change', update);
    window.addEventListener('storage', update);
    return () => { mobile.removeEventListener('change', update); window.removeEventListener('storage', update); };
  }, []);
  useEffect(() => { if (show) continueRef.current?.focus(); }, [show]);
  if (!show) return null;
  return (
    <div
      className="mobile-guard is-visible"
      aria-modal="true"
      role="dialog"
      aria-labelledby="mobile-guard-title"
      onKeyDown={event => {
        if (event.key === 'Tab') {
          event.preventDefault();
          continueRef.current?.focus();
        }
      }}
    >
      <QuillMark size={34} />
      <span className="mobile-guard-chip">Desktop workspace</span>
      <h2 id="mobile-guard-title">{title}</h2>
      <p>{description}</p>
      <p>{note}</p>
      <p className="mono-meta" style={{ color: 'var(--ink-3)' }}>
        127.0.0.1 · Local only
      </p>
      <button
        ref={continueRef}
        type="button"
        className="btn-ghost"
        style={{ marginTop: 8 }}
        onClick={() => {
          try { localStorage.setItem(preference, 'true'); } catch { sessionAccepted.current = true; }
          setShow(false);
          onContinue?.();
        }}
      >
        {continueLabel}
      </button>
    </div>
  );
}
