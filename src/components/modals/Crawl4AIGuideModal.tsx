'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Play,
  RefreshCw,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useAppDialog } from '@/components/AppDialog';
import type { Crawl4AIProgressEvent, Crawl4AIStatus } from '@/lib/crawl4ai-manager';
import { ingestCrawl4AIStatus, refreshCrawl4AIStatus, updateCrawl4AIStatusOptimistic } from '@/lib/live-status';
import { useBackdropDismiss, usePanelFocus } from './usePanelFocus';

export type HostOS = 'win32' | 'darwin' | 'linux';

export const DOCKER_CRAWL4AI_RESUME_KEY = 'vezquill-docker-crawl4ai-resume';

export interface Crawl4AIGuideModalProps {
  open: boolean;
  onClose: () => void;
  onConfigured?: (config: { endpoint: string; token: string; mode: 'local' | 'docker' }) => void;
  onDisconnected?: (info: { action: 'stop-bridge' | 'uninstall-local' }) => void;
}

function detectBrowserOS(): HostOS {
  if (typeof navigator === 'undefined') return 'win32';
  const raw = `${navigator.platform || ''} ${navigator.userAgent || ''}`.toLowerCase();
  if (raw.includes('mac')) return 'darwin';
  if (raw.includes('linux')) return 'linux';
  return 'win32';
}

function formatMB(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildCommands(os: HostOS) {
  const tokenCmd =
    os === 'win32'
      ? 'python -c "import secrets; print(secrets.token_urlsafe(24))"'
      : `python3 -c 'import secrets; print(secrets.token_urlsafe(24))'`;

  const pySetupCmd =
    os === 'win32'
      ? `python -m venv .venv-crawl4ai\n.\\.venv-crawl4ai\\Scripts\\Activate.ps1\npip install -U crawl4ai\ncrawl4ai-setup\ncrawl4ai-doctor`
      : `python3 -m venv .venv-crawl4ai\nsource .venv-crawl4ai/bin/activate\npip install -U crawl4ai\ncrawl4ai-setup\ncrawl4ai-doctor`;

  const pyRunCmd =
    os === 'win32'
      ? `$env:VEZQUILL_CRAWL_TOKEN="<paste-your-24+-char-token>"\npython scripts/crawl4ai-bridge.py --port 8769`
      : `export VEZQUILL_CRAWL_TOKEN="<paste-your-24+-char-token>"\npython3 scripts/crawl4ai-bridge.py --port 8769`;

  const dockerRunCmd =
    os === 'win32'
      ? `$env:CRAWL4AI_API_TOKEN="<paste-your-24+-char-token>"\ndocker run -d -p 127.0.0.1:11235:11235 --name vezquill-crawl4ai --shm-size=1g -e CRAWL4AI_API_TOKEN unclecode/crawl4ai:0.9.6@sha256:4603d7c4d69769673dfa1214fa9abbcac2a874d4d9af07d784782af528b65c68`
      : `export CRAWL4AI_API_TOKEN="<paste-your-24+-char-token>"\ndocker run -d -p 127.0.0.1:11235:11235 --name vezquill-crawl4ai --shm-size=1g -e CRAWL4AI_API_TOKEN unclecode/crawl4ai:0.9.6@sha256:4603d7c4d69769673dfa1214fa9abbcac2a874d4d9af07d784782af528b65c68`;

  const dockerInstallCmd =
    os === 'win32'
      ? 'winget install -e --id Docker.DockerDesktop'
      : os === 'darwin'
      ? 'brew install --cask docker'
      : 'https://docs.docker.com/engine/install/';

  const wslCmd = `wsl --install --no-distribution\nwsl --update`;

  return { tokenCmd, pySetupCmd, pyRunCmd, dockerRunCmd, dockerInstallCmd, wslCmd };
}

function CopySnippet({
  id,
  label,
  code,
  copiedId,
  onCopy,
}: {
  id: string;
  label: string;
  code: string;
  copiedId: string | null;
  onCopy: (id: string, text: string) => void;
}) {
  const copied = copiedId === id;
  return (
    <div className="crawl-guide-block">
      <div className="crawl-guide-block-head">
        <span>{label}</span>
        <button
          type="button"
          className="btn-secondary crawl-guide-copy"
          onClick={() => onCopy(id, code)}
        >
          {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

const LOCAL_STAGES = ['Runtime', 'Crawl4AI', 'Chromium', 'Bridge'];
const DOCKER_STAGES = ['Engine', 'Pull Image', 'Container', 'Health'];

export function Crawl4AIGuideModal({ open, onClose, onConfigured, onDisconnected }: Crawl4AIGuideModalProps) {
  if (!open || typeof document === 'undefined') return null;
  return (
    <Crawl4AIGuideContent
      onClose={onClose}
      onConfigured={onConfigured}
      onDisconnected={onDisconnected}
    />
  );
}

function readResumeFlag(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(DOCKER_CRAWL4AI_RESUME_KEY) === '1';
  } catch {
    return false;
  }
}

function Crawl4AIGuideContent({
  onClose,
  onConfigured,
  onDisconnected,
}: Omit<Crawl4AIGuideModalProps, 'open'>) {
  const [tab, setTab] = useState<'python' | 'docker'>('python');
  const [os, setOs] = useState<HostOS>(detectBrowserOS);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [status, setStatus] = useState<Crawl4AIStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [lastCheckedLabel, setLastCheckedLabel] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [activeAction, setActiveAction] = useState<'install-local' | 'start-docker' | 'install-docker' | 'stop-bridge' | 'start-bridge' | 'uninstall-local' | null>(null);
  const [progress, setProgress] = useState<{
    stepIndex: number;
    percent: number;
    downloadedBytes?: number;
    totalBytes?: number;
    message: string;
  } | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [logsExpanded, setLogsExpanded] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [showWslCard, setShowWslCard] = useState(false);
  const [resumePending, setResumePending] = useState(readResumeFlag);

  const abortRef = useRef<AbortController | null>(null);
  const { ask, choose, dialog, isOpen: dialogOpen } = useAppDialog();

  const handleClose = useCallback(() => {
    if (actionBusy) return;
    onClose();
  }, [actionBusy, onClose]);

  const panelRef = usePanelFocus<HTMLElement>(true, handleClose, actionBusy || dialogOpen);
  const backdropDismiss = useBackdropDismiss(handleClose, actionBusy || dialogOpen);

  const fetchAndApplyStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/crawl4ai', { cache: 'no-store' });
      const data = (await res.json()) as { ok?: boolean } & Partial<Crawl4AIStatus>;
      if (res.ok && data.ok && data.privateInstall && data.docker && data.bridge && data.wsl) {
        setStatus(data as Crawl4AIStatus);
        ingestCrawl4AIStatus(data);
        if (data.platform === 'win32' || data.platform === 'darwin' || data.platform === 'linux') {
          setOs(data.platform);
        }
      }
    } catch {
      // Optional status inspection unavailable in static showcase mode.
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    await fetchAndApplyStatus();
    setLastCheckedLabel(`Checked ${new Date().toLocaleTimeString()}`);
  }, [fetchAndApplyStatus]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/crawl4ai', { cache: 'no-store' });
        const data = (await res.json()) as { ok?: boolean } & Partial<Crawl4AIStatus>;
        if (!active) return;
        if (res.ok && data.ok && data.privateInstall && data.docker && data.bridge && data.wsl) {
          setStatus(data as Crawl4AIStatus);
          ingestCrawl4AIStatus(data);
          if (data.platform === 'win32' || data.platform === 'darwin' || data.platform === 'linux') {
            setOs(data.platform);
          }
        }
      } catch {
        // Optional status inspection unavailable in static showcase mode.
      }
    })();
    return () => {
      active = false;
      abortRef.current?.abort();
    };
  }, []);

  const copyCode = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(prev => (prev === id ? null : prev)), 2000);
    } catch {
      // Clipboard unavailable.
    }
  };

  const runStreamAction = async (action: 'install-local' | 'start-docker' | 'install-docker') => {
    if (actionBusy) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setActionBusy(true);
    setActiveAction(action);
    setActionError('');
    setActionSuccess('');
    setLogs([]);
    setProgress({
      stepIndex: 0,
      percent: 2,
      message:
        action === 'install-local'
          ? 'Preparing private AppData installation…'
          : action === 'install-docker'
          ? 'Preparing Docker Desktop setup…'
          : 'Starting Docker & pulling Crawl4AI image…',
    });

    try {
      const res = await fetch('/api/crawl4ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Setup request failed (${res.status}).`);
      }
      if (!res.body) throw new Error('Setup response did not return a progress stream.');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) continue;
          let ev: Crawl4AIProgressEvent;
          try {
            ev = JSON.parse(jsonStr) as Crawl4AIProgressEvent;
          } catch {
            continue;
          }
          if (ev.type === 'progress') {
            setProgress({
              stepIndex: ev.stepIndex,
              percent: ev.percent,
              downloadedBytes: ev.downloadedBytes,
              totalBytes: ev.totalBytes,
              message: ev.message,
            });
          } else if (ev.type === 'log') {
            setLogs(prev => [...prev.slice(-119), ev.line]);
          } else if (ev.type === 'done') {
            setActionSuccess(ev.result.message);
            setProgress({
              stepIndex: 3,
              percent: 100,
              message: ev.result.message,
            });
            if (ev.result.mode === 'docker') {
              try {
                localStorage.removeItem(DOCKER_CRAWL4AI_RESUME_KEY);
                setResumePending(false);
              } catch { /* Ignore storage unavailability. */ }
            }
            if (ev.result.endpoint && ev.result.token) {
              onConfigured?.({
                endpoint: ev.result.endpoint,
                token: ev.result.token,
                mode: ev.result.mode,
              });
            }
          } else if (ev.type === 'error') {
            if (ev.code === 'REBOOT_REQUIRED') {
              try {
                localStorage.setItem(DOCKER_CRAWL4AI_RESUME_KEY, '1');
                setResumePending(true);
              } catch { /* Ignore storage unavailability. */ }
              await ask({
                title: 'Restart required before starting Docker',
                message:
                  'Docker Desktop finished installing OS virtualization features (WSL2 / Hyper-V) and requires a Windows restart before Docker Engine can start.\n\nIf you have not installed WSL2 yet, run "wsl --install" in an elevated PowerShell before rebooting. After restarting Windows, open Vezquill and click "Resume Container Setup".',
                confirmLabel: 'Got it',
                cancelLabel: 'Close',
              });
              setActionError(ev.message);
            } else {
              setActionError(ev.message);
            }
          }
        }
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setActionError('Setup cancelled.');
      } else {
        setActionError((err as Error).message || 'Crawl4AI setup failed.');
      }
    } finally {
      setActionBusy(false);
      setActiveAction(null);
      void refreshStatus();
    }
  };

  const handleInstallDockerClick = async () => {
    const choice = await choose({
      title: 'Docker Desktop installs at the OS level',
      message:
        'Unlike private Node.js, MiKTeX, or Private Local Crawl4AI, Docker Desktop is a system-wide VM/WSL2 installation (~500 MB+, requires Admin UAC permission and may require a Windows reboot). It lives outside Vezquill AppData and will NOT be removed by Vezquill Uninstall.',
      choices: [
        { id: 'local', label: 'Switch to Private Local (AppData)', variant: 'primary' },
        { id: 'docker', label: 'Install Docker & Set Up Container', variant: 'secondary' },
        { id: 'cancel', label: 'Cancel', variant: 'secondary' },
      ],
    });
    if (choice === 'local') {
      setTab('python');
      void runStreamAction('install-local');
    } else if (choice === 'docker') {
      if (os === 'win32' && (!status?.wsl.available || status?.wsl.needsInstall)) {
        setShowWslCard(true);
      }
      void runStreamAction('install-docker');
    }
  };

  const handleBridgeAction = async (bridgeAction: 'start-bridge' | 'stop-bridge' | 'uninstall-local') => {
    if (bridgeAction === 'uninstall-local') {
      const ok = await ask({
        title: 'Remove Private Crawl4AI?',
        message: 'Remove Vezquill’s private Python 3.12, venv, Crawl4AI, and Chromium runtime from AppData?',
        confirmLabel: 'Remove',
        cancelLabel: 'Cancel',
        tone: 'danger',
      });
      if (!ok) return;
    }
    setActionBusy(true);
    setActiveAction(bridgeAction);
    setProgress(null);
    setLogs([]);
    setActionError('');
    setActionSuccess('');
    try {
      const payload = bridgeAction === 'uninstall-local'
        ? { action: bridgeAction, confirm: true }
        : { action: bridgeAction };
      const res = await fetch('/api/crawl4ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; endpoint?: string; token?: string; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || 'Action failed.');
      if (bridgeAction === 'start-bridge' && data.endpoint && data.token) {
        updateCrawl4AIStatusOptimistic({ privateInstalled: true, bridgeRunning: true, bridgeHealthy: true });
        onConfigured?.({ endpoint: data.endpoint, token: data.token, mode: 'local' });
        setActionSuccess('Private Crawl4AI bridge started and connected.');
      } else if (bridgeAction === 'stop-bridge') {
        updateCrawl4AIStatusOptimistic({ bridgeRunning: false, bridgeHealthy: false });
        onDisconnected?.({ action: 'stop-bridge' });
        setActionSuccess('Private Crawl4AI bridge stopped.');
      } else {
        updateCrawl4AIStatusOptimistic({ privateInstalled: false, bridgeRunning: false, bridgeHealthy: false });
        onDisconnected?.({ action: 'uninstall-local' });
        setActionSuccess('Private Crawl4AI runtime removed cleanly.');
      }
      void refreshCrawl4AIStatus({ force: true });
    } catch (err) {
      const fallback = bridgeAction === 'uninstall-local'
        ? 'Removal did not complete — runtime is still installed.'
        : 'Could not update bridge state.';
      const raw = (err as Error).message || fallback;
      setActionError(bridgeAction === 'uninstall-local' && !/still installed/i.test(raw)
        ? `Removal did not complete — runtime is still installed. ${raw}`
        : raw);
    } finally {
      setActionBusy(false);
      setActiveAction(null);
      void refreshStatus();
    }
  };

  const cmds = buildCommands(os);
  const stages = activeAction === 'start-docker' || activeAction === 'install-docker' || tab === 'docker' ? DOCKER_STAGES : LOCAL_STAGES;

  return createPortal(
    <div className="global-settings-backdrop crawl-guide-backdrop" {...backdropDismiss}>
      <section
        ref={panelRef}
        className="crawl-guide-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="crawl4ai-guide-title"
        onKeyDown={e => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            if (!actionBusy) onClose();
          }
        }}
      >
        {dialog}
        <header className="crawl-guide-header">
          <div className="crawl-guide-title-wrap">
            <Terminal size={17} aria-hidden="true" />
            <div>
              <h2 id="crawl4ai-guide-title">Crawl4AI Setup Guide</h2>
              <p>Optional web-search &amp; page extraction runtime for Ollama / LM Studio</p>
            </div>
          </div>
          <div className="crawl-guide-header-actions">
            <div className="crawl-os-switch" role="group" aria-label="Target operating system">
              {(
                [
                  { id: 'win32', label: 'Windows' },
                  { id: 'darwin', label: 'macOS' },
                  { id: 'linux', label: 'Linux' },
                ] as const
              ).map(item => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={os === item.id}
                  onClick={() => setOs(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn-icon"
              disabled={actionBusy}
              onClick={handleClose}
              aria-label="Close Crawl4AI setup guide"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        <div className="crawl-guide-body">
          <div className="crawl-guide-top-row">
            <div className="crawl-guide-tabs" role="tablist" aria-label="Crawl4AI setup method">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'python'}
                className={`crawl-guide-tab ${tab === 'python' ? 'active' : ''}`}
                onClick={() => setTab('python')}
              >
                System Python (venv)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'docker'}
                className={`crawl-guide-tab ${tab === 'docker' ? 'active' : ''}`}
                onClick={() => setTab('docker')}
              >
                Docker Container
              </button>
            </div>

            <div className="flex items-center gap-2">
              {lastCheckedLabel && (
                <span className="text-[11px] text-slate-400" role="status">
                  {lastCheckedLabel}
                </span>
              )}
              <button
                type="button"
                className="btn-secondary crawl-guide-copy"
                disabled={statusLoading || actionBusy}
                onClick={() => void refreshStatus()}
              >
                <RefreshCw size={12} className={statusLoading ? 'animate-spin' : ''} aria-hidden="true" />
                {statusLoading ? 'Checking…' : 'Re-check'}
              </button>
            </div>
          </div>

          <p className="crawl-guide-note">
            Vezquill never sends API keys or workspace files inside crawler requests. Once started, Vezquill saves the
            loopback endpoint &amp; bearer token automatically for your session (or encrypted under your master password).
          </p>

          {/* Interactive One-Click Setup Card */}
          {tab === 'python' ? (
            <div className="crawl-interactive-card">
              <div className="crawl-interactive-head">
                <div>
                  <strong>Private Local Runtime (AppData Isolated)</strong>
                  <p>
                    Downloads self-contained Python 3.12, <code>crawl4ai</code>, Chromium, and loopback bridge (
                    <code>127.0.0.1:8769</code>) strictly inside Vezquill&apos;s private toolchain directory — zero system
                    Python or admin changes, removed cleanly on uninstall.
                  </p>
                </div>
                <span
                  className="crawl-status-pill"
                  data-state={
                    status?.bridge.healthy
                      ? 'ready'
                      : status?.privateInstall.installed
                      ? 'installed'
                      : 'missing'
                  }
                >
                  {status?.bridge.healthy
                    ? 'Running & Healthy'
                    : status?.bridge.running
                    ? 'Bridge Running'
                    : status?.privateInstall.installed
                    ? 'Installed (Stopped)'
                    : 'Not Installed'}
                </span>
              </div>

              <div className="crawl-interactive-actions">
                {!status?.privateInstall.installed ? (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={actionBusy}
                    onClick={() => void runStreamAction('install-local')}
                  >
                    <Play size={13} aria-hidden="true" />
                    Install &amp; Start Privately
                  </button>
                ) : (
                  <>
                    {!status.bridge.running ? (
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={actionBusy}
                        onClick={() => void handleBridgeAction('start-bridge')}
                      >
                        <Play size={13} aria-hidden="true" />
                        Start Local Bridge
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={actionBusy}
                        onClick={() => void handleBridgeAction('stop-bridge')}
                      >
                        <Square size={12} aria-hidden="true" />
                        Stop Bridge
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={actionBusy}
                      onClick={() => void runStreamAction('install-local')}
                    >
                      Repair / Reinstall
                    </button>
                    <button
                      type="button"
                      className="gs-danger-btn"
                      disabled={actionBusy}
                      onClick={() => void handleBridgeAction('uninstall-local')}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                      Remove
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="crawl-interactive-card">
              <div className="crawl-interactive-head">
                <div>
                  <strong>Official Crawl4AI Docker Container (:11235)</strong>
                  <p>
                    Connects directly to <code>unclecode/crawl4ai:0.9.6@sha256:4603d7c4d69769673dfa1214fa9abbcac2a874d4d9af07d784782af528b65c68</code> REST API on loopback port{' '}
                    <code>11235</code>. Uses OS-level Docker Desktop / WSL2 (outside AppData).
                  </p>
                </div>
                <div className="crawl-status-badges">
                  {os === 'win32' && (
                    <span className="crawl-status-pill" data-state={status?.wsl.available ? 'ready' : 'warn'}>
                      {status?.wsl.available ? 'WSL2 Ready' : 'WSL2 Setup Needed'}
                    </span>
                  )}
                  <span
                    className="crawl-status-pill"
                    data-state={
                      status?.docker.healthy
                        ? 'ready'
                        : status?.docker.running
                        ? 'installed'
                        : status?.docker.installed
                        ? 'warn'
                        : 'missing'
                    }
                  >
                    {status?.docker.healthy
                      ? 'Container Healthy'
                      : status?.docker.running
                      ? 'Docker Running'
                      : status?.docker.installed
                      ? 'Docker Stopped'
                      : 'Docker Not Found'}
                  </span>
                </div>
              </div>

              <div className="crawl-interactive-actions">
                {resumePending && (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={actionBusy}
                    onClick={() => void runStreamAction('start-docker')}
                  >
                    <Play size={13} aria-hidden="true" />
                    Resume Container Setup
                  </button>
                )}
                {status?.docker.running ? (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={actionBusy}
                    onClick={() => void runStreamAction('start-docker')}
                  >
                    <Play size={13} aria-hidden="true" />
                    {status.docker.containerRunning ? 'Re-create & Connect Container' : 'Pull & Start Crawl4AI Container'}
                  </button>
                ) : status?.docker.installed ? (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={actionBusy}
                    onClick={() => void runStreamAction('start-docker')}
                  >
                    <Play size={13} aria-hidden="true" />
                    Start Docker &amp; Spin Up Crawl4AI
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={actionBusy}
                    onClick={() => void handleInstallDockerClick()}
                  >
                    <Play size={13} aria-hidden="true" />
                    Download &amp; Set Up Docker
                  </button>
                )}

                {os === 'win32' && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setShowWslCard(v => !v)}
                  >
                    {showWslCard ? 'Hide WSL2 instructions' : 'WSL2 setup instructions'}
                  </button>
                )}
              </div>

              {(showWslCard || (os === 'win32' && status?.wsl.needsInstall)) && (
                <div className="crawl-wsl-card" role="note">
                  <div className="crawl-wsl-head">
                    <AlertTriangle size={14} aria-hidden="true" />
                    <strong>Windows WSL2 Prerequisite (for Docker Desktop)</strong>
                  </div>
                  <p>
                    Docker Desktop requires WSL2 and Virtual Machine Platform. Open an <strong>Administrator PowerShell</strong>{' '}
                    and run these commands in parallel, then restart Windows if prompted:
                  </p>
                  <CopySnippet
                    id="wsl-cmd"
                    label="Administrator PowerShell — Enable WSL2"
                    code={cmds.wslCmd}
                    copiedId={copiedId}
                    onCopy={(id, code) => void copyCode(id, code)}
                  />
                </div>
              )}
            </div>
          )}

          {/* Active lifecycle banner for Start / Stop / Remove */}
          {actionBusy && (activeAction === 'uninstall-local' || activeAction === 'stop-bridge' || activeAction === 'start-bridge') && (
            <div className="crawl-progress-box" role="status" aria-live="polite">
              <div className="crawl-meter-head">
                <span className="flex items-center gap-2">
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  {activeAction === 'uninstall-local'
                    ? 'Removing private Crawl4AI runtime (Python, venv, Chromium, and bridge)…'
                    : activeAction === 'stop-bridge'
                    ? 'Stopping private Crawl4AI bridge…'
                    : 'Starting private Crawl4AI bridge…'}
                </span>
                <strong>Working…</strong>
              </div>
              <div className="crawl-meter-track" aria-hidden="true">
                <div className="crawl-meter-fill is-indeterminate" />
              </div>
            </div>
          )}

          {/* Graphical Download / Setup Pipeline & Progress Bar */}
          {(activeAction === 'install-local' || activeAction === 'start-docker' || activeAction === 'install-docker' || progress) && (
            <div className="crawl-progress-box" aria-live="polite">
              <div className="crawl-steps-row">
                {stages.map((label, idx) => {
                  const done = progress ? (progress.percent >= 100 || idx < progress.stepIndex) : false;
                  const active = actionBusy && progress?.stepIndex === idx && progress.percent < 100;
                  return (
                    <div
                      key={label}
                      className={`crawl-step-chip ${done ? 'done' : active ? 'active' : ''}`}
                    >
                      {done ? (
                        <CheckCircle2 size={13} aria-hidden="true" />
                      ) : active ? (
                        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <span className="crawl-step-num">{idx + 1}</span>
                      )}
                      <span>{label}</span>
                    </div>
                  );
                })}
              </div>

              <div className="crawl-meter-head">
                <span>{progress?.message}</span>
                <strong>
                  {progress?.downloadedBytes && progress?.totalBytes
                    ? `${formatMB(progress.downloadedBytes)} / ${formatMB(progress.totalBytes)} (${progress.percent}%)`
                    : `${progress?.percent ?? 0}%`}
                </strong>
              </div>
              <div className="crawl-meter-track" role="progressbar" aria-valuenow={progress?.percent ?? 0} aria-valuemin={0} aria-valuemax={100}>
                <div
                  className="crawl-meter-fill"
                  style={{ width: `${Math.max(2, Math.min(100, progress?.percent ?? 0))}%` }}
                />
              </div>

              <div className="crawl-progress-foot">
                <button
                  type="button"
                  className="btn-secondary crawl-guide-copy"
                  onClick={() => setLogsExpanded(v => !v)}
                >
                  {logsExpanded ? 'Hide live log' : `Show live log (${logs.length})`}
                </button>
                {actionBusy && (
                  <button
                    type="button"
                    className="btn-secondary crawl-guide-copy"
                    onClick={() => abortRef.current?.abort()}
                  >
                    Cancel setup
                  </button>
                )}
              </div>

              {logsExpanded && (
                <pre className="crawl-live-log">
                  <code>{logs.length ? logs.join('\n') : 'Waiting for command output…'}</code>
                </pre>
              )}
            </div>
          )}

          {actionError && (
            <div className="crawl-feedback-error" role="alert">
              {actionError}
            </div>
          )}
          {actionSuccess && (
            <div className="crawl-feedback-success" role="status">
              {actionSuccess}
            </div>
          )}

          {/* OS-Specific Manual Alternative Commands (collapsed by default) */}
          <details className="crawl-manual-details">
            <summary className="crawl-manual-summary">
              Manual / Alternative Setup (skip if using the one-click runtime above)
            </summary>
            <div className="crawl-manual-body">
              {tab === 'python' ? (
                <>
                  <p className="crawl-guide-note">
                    Use these commands only if you want to install Crawl4AI into your own system Python environment instead of Vezquill&apos;s isolated AppData runtime.
                  </p>
                  <CopySnippet
                    id="token"
                    label={`1. Generate a strong random token (${os === 'win32' ? 'Windows PowerShell' : os === 'darwin' ? 'macOS Terminal' : 'Linux Shell'})`}
                    code={cmds.tokenCmd}
                    copiedId={copiedId}
                    onCopy={(id, code) => void copyCode(id, code)}
                  />
                  <CopySnippet
                    id="py-install"
                    label="2. Create virtual environment & install Crawl4AI (official flow)"
                    code={cmds.pySetupCmd}
                    copiedId={copiedId}
                    onCopy={(id, code) => void copyCode(id, code)}
                  />
                  <CopySnippet
                    id="py-run"
                    label="3. Start Vezquill’s SSRF-pinned bridge manually (optional)"
                    code={cmds.pyRunCmd}
                    copiedId={copiedId}
                    onCopy={(id, code) => void copyCode(id, code)}
                  />
                </>
              ) : (
                <>
                  <p className="crawl-guide-note">
                    Use these commands only if you want to install Docker and run the official container manually outside the button above.
                  </p>
                  {cmds.dockerInstallCmd.startsWith('https://') ? (
                    <div className="crawl-guide-block">
                      <div className="crawl-guide-block-head">
                        <span>1. Install Docker (Linux)</span>
                      </div>
                      <a href={cmds.dockerInstallCmd} target="_blank" rel="noopener noreferrer">
                        Open official Docker Engine installation guide
                      </a>
                    </div>
                  ) : (
                    <CopySnippet
                      id="docker-install"
                      label={`1. Install Docker (${os === 'win32' ? 'winget · Windows' : os === 'darwin' ? 'Homebrew · macOS' : 'Linux'})`}
                      code={cmds.dockerInstallCmd}
                      copiedId={copiedId}
                      onCopy={(id, code) => void copyCode(id, code)}
                    />
                  )}
                  <CopySnippet
                    id="docker-run"
                    label={`2. Run official Crawl4AI container (${os === 'win32' ? 'PowerShell' : os === 'darwin' ? 'macOS Terminal' : 'Linux Shell'})`}
                    code={cmds.dockerRunCmd}
                    copiedId={copiedId}
                    onCopy={(id, code) => void copyCode(id, code)}
                  />
                </>
              )}
            </div>
          </details>

          <p className="crawl-guide-note">
            Security defaults: loopback-only binding, bearer token required, public HTTPS (port 443) origins only, SSRF IPv4
            checks, and no automatic execution of fetched text.
          </p>
        </div>

        <footer className="crawl-guide-footer">
          <button type="button" className="btn-primary" disabled={actionBusy} onClick={handleClose}>
            Done
          </button>
        </footer>
      </section>
    </div>,
    document.body
  );
}
