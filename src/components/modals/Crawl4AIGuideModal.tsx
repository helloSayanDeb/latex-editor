'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  Loader2,
  Play,
  RefreshCw,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useAppDialog } from '@/components/AppDialog';
import type { Crawl4AIProgressEvent, Crawl4AIStatus } from '@/lib/crawl4ai-manager';
import { ingestCrawl4AIStatus, refreshCrawl4AIStatus, updateCrawl4AIStatusOptimistic } from '@/lib/live-status';
import { useBackdropDismiss, usePanelFocus } from './usePanelFocus';
import { ModalWindowControls } from './ModalWindowControls';

export type HostOS = 'win32' | 'darwin' | 'linux';

export interface Crawl4AIGuideModalProps {
  open: boolean;
  onClose: () => void;
  onConfigured?: (config: { endpoint: string; token: string; mode: 'local' }) => void;
  onDisconnected?: (info: { action: 'stop-bridge' | 'uninstall-local' }) => void;
}

function formatMB(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const HUB_STAGES = ['Runtime', 'Web Hub', 'Chromium', 'Bridge'];

const BUILTIN_SOURCES = [
  'Wikipedia',
  'Wikidata',
  'OpenAlex',
  'arXiv',
  'Crossref',
  'PubMed',
  'Europe PMC',
  'Open Library',
  'GDELT News',
  'Google News RSS',
  'Hacker News',
  'Stack Exchange',
];

export function Crawl4AIGuideModal({ open, onClose, onConfigured, onDisconnected }: Crawl4AIGuideModalProps) {
  if (!open || typeof document === 'undefined') return null;
  return (
    <LocalWebHubContent
      onClose={onClose}
      onConfigured={onConfigured}
      onDisconnected={onDisconnected}
    />
  );
}

function LocalWebHubContent({
  onClose,
  onConfigured,
  onDisconnected,
}: Omit<Crawl4AIGuideModalProps, 'open'>) {
  const { ask } = useAppDialog();
  const [status, setStatus] = useState<Crawl4AIStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{
    stage: string;
    stepIndex: number;
    totalSteps: number;
    percent: number;
    downloadedBytes?: number;
    totalBytes?: number;
    message: string;
  } | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [linuxDepsCmd, setLinuxDepsCmd] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const panelRef = usePanelFocus<HTMLElement>(true, () => {
    if (!busy) onClose();
  }, busy);
  const backdropDismiss = useBackdropDismiss(() => {
    if (!busy) onClose();
  }, busy);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/crawl4ai', { cache: 'no-store' });
      const data = (await res.json()) as { ok?: boolean; error?: string } & Partial<Crawl4AIStatus>;
      if (res.ok && data.ok) {
        setStatus(data as Crawl4AIStatus);
        ingestCrawl4AIStatus(data);
        if (data.linux?.installDepsCommand) setLinuxDepsCmd(data.linux.installDepsCommand);
      } else {
        setErrorMsg(data.error || 'Could not check Local Web Hub status.');
      }
    } catch {
      setErrorMsg('Could not reach Vezquill server to inspect Local Web Hub.');
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/crawl4ai', { cache: 'no-store' })
      .then(async res => {
        const data = (await res.json()) as { ok?: boolean; error?: string } & Partial<Crawl4AIStatus>;
        if (cancelled) return;
        if (res.ok && data.ok) {
          setStatus(data as Crawl4AIStatus);
          ingestCrawl4AIStatus(data);
          if (data.linux?.installDepsCommand) setLinuxDepsCmd(data.linux.installDepsCommand);
        } else {
          setErrorMsg(data.error || 'Could not check Local Web Hub status.');
        }
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('Could not reach Vezquill server to inspect Local Web Hub.');
      })
      .finally(() => {
        if (!cancelled) setLoadingStatus(false);
      });
    return () => {
      cancelled = true;
      abortRef.current?.abort();
    };
  }, []);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch { /* Clipboard denied. */ }
  };

  const runInstall = async () => {
    setBusy(true);
    setErrorMsg('');
    setLogs([]);
    setProgress({
      stage: 'runtime',
      stepIndex: 0,
      totalSteps: 4,
      percent: 4,
      message: 'Preparing one-click Local Web Research Hub…',
    });
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch('/api/crawl4ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'install-local' }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Failed to start Local Web Hub installation.');
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';
        for (const frame of frames) {
          const line = frame.trim();
          if (!line.startsWith('data:')) continue;
          const ev = JSON.parse(line.slice(5).trim()) as Crawl4AIProgressEvent;
          if (ev.type === 'progress') {
            setProgress({
              stage: ev.stage,
              stepIndex: ev.stepIndex,
              totalSteps: ev.totalSteps,
              percent: ev.percent,
              downloadedBytes: ev.downloadedBytes,
              totalBytes: ev.totalBytes,
              message: ev.message,
            });
          } else if (ev.type === 'log') {
            setLogs(prev => [...prev.slice(-80), ev.line]);
          } else if (ev.type === 'error') {
            setErrorMsg(ev.message);
            if (ev.command) setLinuxDepsCmd(ev.command);
          } else if (ev.type === 'done') {
            updateCrawl4AIStatusOptimistic({
              privateInstalled: true,
              bridgeRunning: true,
              bridgeHealthy: true,
            });
            void refreshCrawl4AIStatus({ force: true });
            onConfigured?.({
              endpoint: ev.result.endpoint,
              token: ev.result.token || '',
              mode: 'local',
            });
            void fetchStatus();
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMsg((err as Error).message || 'Local Web Hub installation failed.');
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const runBridgeAction = async (action: 'start-bridge' | 'stop-bridge' | 'uninstall-local') => {
    if (action === 'uninstall-local') {
      const confirmed = await ask({
        title: 'Remove Local Web Research Hub?',
        message: 'Deletes the private Crawl4AI runtime folder inside Vezquill data. Free API lookups still work.',
        confirmLabel: 'Remove Hub',
        cancelLabel: 'Cancel',
      });
      if (!confirmed) return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/crawl4ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'uninstall-local' ? { action, confirm: true } : { action }),
      });
      const data = (await res.json()) as { ok?: boolean; endpoint?: string; token?: string; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || `Failed to run ${action}.`);
      if (action === 'start-bridge') {
        updateCrawl4AIStatusOptimistic({ privateInstalled: true, bridgeRunning: true, bridgeHealthy: true });
        void refreshCrawl4AIStatus({ force: true });
        onConfigured?.({ endpoint: data.endpoint || 'http://127.0.0.1:8769', token: data.token || '', mode: 'local' });
      } else {
        updateCrawl4AIStatusOptimistic(
          action === 'uninstall-local'
            ? { privateInstalled: false, bridgeRunning: false, bridgeHealthy: false }
            : { bridgeRunning: false, bridgeHealthy: false }
        );
        void refreshCrawl4AIStatus({ force: true });
        onDisconnected?.({ action });
      }
      await fetchStatus();
    } catch (err) {
      setErrorMsg((err as Error).message || 'Operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const installed = Boolean(status?.privateInstall?.installed);
  const running = Boolean(status?.bridge?.running || status?.bridge?.healthy);
  const activeStep = progress?.stepIndex ?? -1;

  return createPortal(
    <div
      className="modal-backdrop crawl-guide-backdrop"
      role="presentation"
      onPointerDown={backdropDismiss.onPointerDown}
      onClick={backdropDismiss.onClick}
    >
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="local-web-hub-title"
        className={`modal-panel crawl-guide-modal${expanded ? ' is-modal-expanded' : ''}`}
      >
        <header className="modal-head crawl-guide-header">
          <div className="crawl-guide-header-leading">
            <ModalWindowControls
              onClose={() => { if (!busy) onClose(); }}
              closeLabel="Close Local Web Research Hub"
              expandable
              expanded={expanded}
              onToggleExpand={() => setExpanded(v => !v)}
              disabled={busy}
            />
            <div className="crawl-guide-title">
              <Globe size={18} aria-hidden="true" />
              <div>
                <h2 id="local-web-hub-title">Local Web Research Hub</h2>
                <p>One-click web research for local models (LM Studio &amp; Ollama) — no Docker or manual commands.</p>
              </div>
            </div>
          </div>
        </header>

        <div className="crawl-guide-body">
          <div className="crawl-guide-card">
            <div className="crawl-guide-status-row">
              <div>
                <strong>
                  {loadingStatus
                    ? 'Checking Local Web Hub…'
                    : running
                    ? 'Bridge ready (127.0.0.1:8769)'
                    : installed
                    ? 'Installed (bridge stopped)'
                    : 'Not installed yet'}
                </strong>
                <p>
                  {running
                    ? 'Free keyless APIs run automatically alongside Crawl4AI full-page reading.'
                    : 'Free keyless APIs work right away; install the Hub to read full websites, PDFs, and explicit links cleanly.'}
                </p>
              </div>
              <button
                type="button"
                className="btn-secondary"
                disabled={busy || loadingStatus}
                onClick={() => void fetchStatus()}
              >
                <RefreshCw size={13} className={loadingStatus ? 'animate-spin' : ''} aria-hidden="true" />
                Refresh
              </button>
            </div>

            <div className="crawl-guide-sources" aria-label="Built-in free keyless sources">
              {BUILTIN_SOURCES.map(src => (
                <span key={src} className="crawl-guide-source-pill">{src}</span>
              ))}
            </div>

            <div className="crawl-guide-tip" role="note">
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>
                <strong>Tip for website-specific data:</strong> Paste explicit public HTTPS links inside Assist or
                Paper Review — separate multiple links with <strong>commas or new lines</strong> (up to <strong>50</strong> links).
              </span>
            </div>

            {status?.platform === 'linux' && status.linux?.systemChromiumPath && (
              <div className="crawl-guide-tip" role="status">
                <CheckCircle2 size={14} aria-hidden="true" />
                <span>Using system-wide Linux Chromium at <code>{status.linux.systemChromiumPath}</code>.</span>
              </div>
            )}

            {(linuxDepsCmd || status?.linux?.missingLibs) && (
              <div className="crawl-guide-warning" role="alert">
                <AlertTriangle size={15} aria-hidden="true" />
                <div className="crawl-guide-warning-body">
                  <strong>Linux Chromium libraries required</strong>
                  <p>
                    Install Chromium&apos;s OS shared libraries (like <code>libnss3</code> and <code>libgbm1</code>), then
                    click <strong>Start Hub</strong>.
                  </p>
                  {linuxDepsCmd && (
                    <div className="crawl-guide-block">
                      <div className="crawl-guide-block-head">
                        <span><Terminal size={12} aria-hidden="true" /> Run once in terminal</span>
                        <button type="button" className="btn-secondary crawl-guide-copy" onClick={() => void handleCopy(linuxDepsCmd)}>
                          {copiedCmd ? <Check size={13} /> : <Copy size={13} />}
                          {copiedCmd ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <pre><code>{linuxDepsCmd}</code></pre>
                    </div>
                  )}
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="crawl-guide-error" role="alert">
                <AlertTriangle size={14} aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            {progress && (
              <div className="crawl-guide-progress">
                <div className="crawl-guide-stages">
                  {HUB_STAGES.map((label, idx) => (
                    <span
                      key={label}
                      className={`crawl-guide-stage${idx < activeStep ? ' is-done' : idx === activeStep ? ' is-active' : ''}`}
                    >
                      {label}
                    </span>
                  ))}
                </div>
                <div className="crawl-guide-bar" role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}>
                  <span style={{ width: `${Math.min(100, Math.max(2, progress.percent))}%` }} />
                </div>
                <div className="crawl-guide-progress-meta">
                  <span>{progress.message}</span>
                  <span>
                    {progress.totalBytes
                      ? `${formatMB(progress.downloadedBytes)} / ${formatMB(progress.totalBytes)}`
                      : `${progress.percent}%`}
                  </span>
                </div>
              </div>
            )}

            <div className="crawl-guide-actions">
              {!installed && (
                <button type="button" className="btn-primary" disabled={busy} onClick={() => void runInstall()}>
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                  {busy ? 'Installing Hub…' : 'Install & Start Local Hub'}
                </button>
              )}
              {installed && !running && (
                <button type="button" className="btn-primary" disabled={busy} onClick={() => void runBridgeAction('start-bridge')}>
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                  Start Hub
                </button>
              )}
              {running && (
                <button type="button" className="btn-secondary" disabled={busy} onClick={() => void runBridgeAction('stop-bridge')}>
                  <Square size={13} />
                  Stop Hub
                </button>
              )}
              {installed && (
                <button type="button" className="btn-secondary" disabled={busy} onClick={() => void runBridgeAction('uninstall-local')}>
                  <Trash2 size={13} />
                  Remove
                </button>
              )}
              {busy && (
                <button type="button" className="btn-secondary" onClick={() => abortRef.current?.abort()}>
                  Cancel
                </button>
              )}
            </div>

            {logs.length > 0 && (
              <details className="crawl-guide-logs">
                <summary>Setup log ({logs.length} lines)</summary>
                <pre>{logs.join('\n')}</pre>
              </details>
            )}
          </div>
        </div>
      </section>
    </div>,
    document.body
  );
}
