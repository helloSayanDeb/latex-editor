'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Check, Copy, Download, ExternalLink } from 'lucide-react';
import { FluidPillTrack } from '@/components/FluidPill';
import {
  detectClientOs,
  INSTALL_COMMANDS,
  type OSKey,
} from '@/lib/site-data';

export type OperatingSystem = OSKey;

export interface SetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  mobile?: boolean;
}

const OS_KEYS: OSKey[] = ['windows', 'macos', 'linux'];
const noopSubscribe = () => () => {};

export function SetupModal({
  isOpen,
  onClose,
  mobile = false,
}: SetupModalProps) {
  const detectedOs = useSyncExternalStore(
    noopSubscribe,
    detectClientOs,
    (): OSKey => 'windows'
  );
  const mobileDevice = detectedOs === 'Android' || detectedOs === 'iOS';
  const [osOverride, setOsOverride] = useState<OSKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [manualCopy, setManualCopy] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLElement>(null);
  const activeOs = osOverride ?? (mobileDevice ? 'windows' : detectedOs);

  const handleClose = () => {
    setCopied(false);
    setManualCopy(false);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement;
    dialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        const items = Array.from(
          dialogRef.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled), a[href]'
          ) || []
        ).filter((item) => item.tabIndex >= 0 && item.getClientRects().length);
        const edge = e.shiftKey ? items[0] : items.at(-1);
        if (edge && document.activeElement === edge) {
          e.preventDefault();
          (e.shiftKey ? items.at(-1) : items[0])?.focus();
        }
      }
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  if (!isOpen) return null;

  const info = INSTALL_COMMANDS[activeOs];

  const handleCopy = async () => {
    setCopied(false);
    setManualCopy(false);
    try {
      await navigator.clipboard.writeText(info.cmd);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      if (codeRef.current) {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(codeRef.current);
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      setManualCopy(true);
    }
  };

  return (
    <div
      className="site-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        ref={dialogRef}
        className="site-modal-sheet setup-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="setup-modal-title"
      >
        <div className="vq-win-chrome">
          <button
            type="button"
            className="vq-win-dot is-close"
            aria-label="Close setup modal"
            title="Close"
            onClick={handleClose}
          />
        </div>
        <div className="site-modal-head">
          <div className="vq-modal-head-leading">
            <div>
              <h2 id="setup-modal-title">{mobileDevice ? "Desktop required" : "Install Vezquill"}</h2>
              <p>
                {mobileDevice ? "Vezquill cannot be installed on this phone or tablet." : mobile
                  ? 'Run Vezquill locally on Windows, macOS, or Linux.'
                  : 'One-command setup with private TeX engine detection.'}
              </p>
            </div>
          </div>
        </div>

        <div className="site-modal-body">{mobileDevice ? <div className="desktop-note"><strong>Continue on a computer</strong><p>Open this website on a Windows, Mac or Linux computer to install Vezquill. You can still try the live demo here.</p></div> : <>
          <FluidPillTrack
            id="setup-os"
            activeKey={activeOs}
            pillStyle="underline"
            className="os-tabs"
            role="tablist"
            ariaLabel="Target Operating System"
            onKeyDown={(event) => {
              const idx = OS_KEYS.indexOf(activeOs);
              const next =
                event.key === 'ArrowRight'
                  ? (idx + 1) % OS_KEYS.length
                  : event.key === 'ArrowLeft'
                  ? (idx + OS_KEYS.length - 1) % OS_KEYS.length
                  : event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                  ? OS_KEYS.length - 1
                  : -1;
              if (next < 0) return;
              event.preventDefault();
              const nextOs = OS_KEYS[next];
              setOsOverride(nextOs);
              setCopied(false);
              setManualCopy(false);
              const buttons =
                event.currentTarget.querySelectorAll<HTMLButtonElement>(
                  '[role="tab"]'
                );
              buttons[next]?.focus();
            }}
          >
            {OS_KEYS.map((key) => {
              const item = INSTALL_COMMANDS[key];
              const selected = activeOs === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  tabIndex={selected ? 0 : -1}
                  aria-selected={selected}
                  className="os-tab"
                  onClick={() => {
                    setOsOverride(key);
                    setCopied(false);
                    setManualCopy(false);
                  }}
                >
                  {item.label}
                  {!mobile && detectedOs === key ? ' · Detected' : ''}
                </button>
              );
            })}
          </FluidPillTrack>

          <div className="cmd-panel">
            <code ref={codeRef} className="cmd-code">
              {info.cmd}
            </code>
            <button
              type="button"
              className="btn-pill btn-accent btn-sm"
              onClick={handleCopy}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          {manualCopy && (
            <p
              role="status"
              style={{
                fontSize: '12px',
                color: 'var(--accent-text)',
                margin: '8px 0 0',
              }}
            >
              Clipboard access unavailable. Copy the selected command manually.
            </p>
          )}

          <p
            style={{
              fontSize: '13px',
              color: 'var(--ink-2)',
              lineHeight: 1.58,
              margin: '12px 0 18px',
            }}
          >
            {info.note}
          </p>

          <div
            style={{
              borderTop: '0.5px solid var(--line-soft)',
              paddingTop: '14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <strong style={{ fontSize: '13.5px', display: 'block' }}>
                {info.zipLabel}
              </strong>
              <div style={{ fontSize: '12px', color: 'var(--ink-3)' }}>
                {info.zipHint}
              </div>
            </div>
            <a
              className="btn-pill btn-ghost btn-sm"
              href="https://github.com/helloSayanDeb/latex-editor/releases/latest"
              target="_blank"
              rel="noopener noreferrer"
            >
              <Download size={14} />
              <span>Releases</span>
              <ExternalLink size={12} />
            </a>
          </div>
        </>}</div>

        <div className="site-modal-foot">
          <span className="mono-meta" style={{ color: 'var(--ink-4)' }}>
            {mobileDevice ? "Desktop app" : "127.0.0.1:2303"} · MIT
          </span>
          <button
            type="button"
            className="btn-pill btn-white btn-sm"
            onClick={handleClose}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
