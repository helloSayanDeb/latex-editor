'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Copy, Loader2, RefreshCw } from 'lucide-react';
import { Dropdown } from './Dropdown';
import { Backups } from './BackupSession';
import { Diagnostics, ReleaseNotes, type DiagnosticData } from './DashboardReports';
import { MissingPackages } from './modals/MissingPackages';
import { useBackdropDismiss, usePanelFocus } from './modals/usePanelFocus';
import { useAppDialog } from './AppDialog';
import { checkStyles } from '@/lib/package-preflight';
import type { ProjectMetadata } from '@/lib/project-store';
import { version, vezquillBuild } from '../../package.json';

export type MaintenanceModalKind = 'updates' | 'backups' | 'diagnostics' | 'privacy' | 'uninstall';

export type DashboardSystem = {
  managed: boolean;
  canStopServer?: boolean;
  idleShutdown?: boolean;
  engines: Record<string, boolean>;
  settings: {
    previewDays?: number;
    backupMinutes?: number;
    defaultEngine?: ProjectMetadata['engine'];
  };
  runId: string;
  canOpenUninstaller: boolean;
  platform: string;
  uninstallCommand: string | null;
  lastUpdateError?: string | null;
};

export type RebuildNotice = {
  installation: string;
  initialRunId: string;
  startedAt: number;
  label: string;
};

export interface DashboardModalsProps {
  activeModal: MaintenanceModalKind | null;
  onClose: () => void;
  system: DashboardSystem | null;
  papers: ProjectMetadata[];
  stopHeartbeat: () => void;
  refreshSystem: () => Promise<DashboardSystem | null>;
  onOpenEngineCheck: () => void;
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
  rebuildNotice?: RebuildNotice | null;
  rebuildElapsedSec?: number;
  rebuildManualStatus?: string;
  rebuildReloading?: boolean;
  onStartRebuild?: (notice: RebuildNotice) => void;
  onManualRefreshCheck?: () => Promise<void>;
  onUninstallRequested?: () => void;
}

async function modalApi(url: string, body?: object) {
  const response = await fetch(
    url,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store' }
  );
  const data = await response.json();
  if (!response.ok || !data.ok) {
    throw new Error(data.error || 'Request failed. Reload the dashboard.');
  }
  return data;
}

function subscribeNetwork(change: () => void) {
  window.addEventListener('online', change);
  window.addEventListener('offline', change);
  return () => {
    window.removeEventListener('online', change);
    window.removeEventListener('offline', change);
  };
}

export function formatElapsedSeconds(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function RebuildProgressCard({
  elapsedSec,
  manualStatus,
  reloading,
  idleShutdown,
  onManualRefreshCheck,
}: {
  elapsedSec: number;
  manualStatus: string;
  reloading: boolean;
  idleShutdown?: boolean;
  onManualRefreshCheck: () => void;
}) {
  const stageText = reloading
    ? 'Restart detected — reloading Vezquill…'
    : elapsedSec < 12
    ? 'Stopping server and downloading update archive…'
    : elapsedSec < 45
    ? 'Installing dependencies and building production bundle…'
    : 'Finalizing production build and restarting Vezquill…';
  const refreshUnlocked = reloading || elapsedSec >= 90;
  const refreshWaitRemaining = Math.max(0, 90 - elapsedSec);

  return (
    <div className="dashboard-update-progress" role="status" aria-live="polite">
      <div className="dashboard-update-progress-head">
        <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        <strong>{reloading ? 'Restarted — refreshing Vezquill…' : 'Rebuilding Vezquill in the background'}</strong>
        <span className="dashboard-update-elapsed">Elapsed {formatElapsedSeconds(elapsedSec)} · ~45–120s typical</span>
      </div>
      <div className="dashboard-update-meter" aria-hidden="true">
        <div className="dashboard-update-meter-bar" />
      </div>
      <p className="dashboard-update-stage">{stageText}</p>
      <p className="dashboard-update-hint">
        {idleShutdown
          ? 'Keep this tab open — do not close Vezquill or run Setup manually while rebuilding. This page checks every 1.5s and reloads automatically after restart.'
          : 'Keep this tab and the setup terminal open. This page checks every 1.5s and reloads automatically after restart.'}
      </p>
      <div className="dashboard-update-actions">
        <button
          type="button"
          className="btn-secondary"
          disabled={reloading || !refreshUnlocked}
          title={
            refreshUnlocked
              ? 'Check now and reload Vezquill'
              : `Manual refresh unlocks after 90s (${formatElapsedSeconds(refreshWaitRemaining)} remaining)`
          }
          onClick={onManualRefreshCheck}
        >
          <RefreshCw size={14} aria-hidden="true" />{' '}
          {reloading
            ? 'Reloading…'
            : refreshUnlocked
            ? 'Refresh now'
            : `Refresh in ${formatElapsedSeconds(refreshWaitRemaining)}`}
        </button>
        {manualStatus && <small>{manualStatus}</small>}
      </div>
    </div>
  );
}

const MODAL_META: Record<MaintenanceModalKind, { title: string; subtitle: string; narrow?: boolean }> = {
  updates: {
    title: 'Updates & repair',
    subtitle: `Installed v${version} · Build ${vezquillBuild}`,
  },
  backups: {
    title: 'Backups & packages',
    subtitle: 'Scheduled local ZIP snapshots and TeX package lookup.',
  },
  diagnostics: {
    title: 'Diagnostics & storage',
    subtitle: 'Inspect TeX binary detection, workspace disk usage, and technical reports.',
  },
  privacy: {
    title: 'Storage & privacy',
    subtitle: 'BitLocker check, preview cache retention, and local-only boundaries.',
  },
  uninstall: {
    title: 'Uninstall Vezquill',
    subtitle: 'Papers and AI chat history remain preserved unless you confirm removal.',
    narrow: true,
  },
};

export function DashboardModals({
  activeModal,
  onClose,
  system,
  papers,
  stopHeartbeat,
  refreshSystem,
  onOpenEngineCheck,
  onFeedback,
  onError,
  rebuildNotice: liftedNotice,
  rebuildElapsedSec: liftedElapsedSec,
  rebuildManualStatus: liftedManualStatus,
  rebuildReloading: liftedReloading,
  onStartRebuild,
  onManualRefreshCheck,
  onUninstallRequested,
}: DashboardModalsProps) {
  const online = useSyncExternalStore(
    subscribeNetwork,
    () => navigator.onLine,
    () => false
  );
  const { ask, dialog, isOpen: dialogOpen } = useAppDialog();

  // Updates & repair state (falls back to internal polling if parent didn't lift state)
  const [lastChecked, setLastChecked] = useState('');
  useEffect(() => {
    queueMicrotask(() => {
      try {
        setLastChecked(localStorage.getItem('vezquill-checked') || '');
      } catch {
        // Ignore storage read errors.
      }
    });
  }, []);
  const [localNotice, setLocalNotice] = useState<RebuildNotice | null>(null);
  const [localElapsedSec, setLocalElapsedSec] = useState(0);
  const [localManualStatus, setLocalManualStatus] = useState('');
  const [localReloading, setLocalReloading] = useState(false);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateResult, setUpdateResult] = useState<{
    available: string;
    availableBuild?: number;
    newer: boolean;
    differentBuild?: boolean;
    mainUpdate?: boolean;
    mainAheadBy?: number;
    installable?: boolean;
    notes?: string;
  } | null>(null);
  const [updateError, setUpdateError] = useState('');

  const notice = liftedNotice !== undefined ? liftedNotice : localNotice;
  const elapsedSec = liftedElapsedSec !== undefined ? liftedElapsedSec : localElapsedSec;
  const manualStatus = liftedManualStatus !== undefined ? liftedManualStatus : localManualStatus;
  const reloading = liftedReloading !== undefined ? liftedReloading : localReloading;

  useEffect(() => {
    if (liftedNotice !== undefined || !localNotice) return;
    const activeNotice = localNotice;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const until = Date.now() + 30 * 60_000;
    const elapsedTimer = setInterval(() => {
      setLocalElapsedSec(Math.floor((Date.now() - activeNotice.startedAt) / 1000));
    }, 1000);

    async function probeOnce(fromUserClick = false) {
      if (controller.signal.aborted) return false;
      try {
        const page = await fetch('/', {
          method: 'HEAD',
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(3500)]),
        });
        const inst = page.headers.get('x-vezquill-installation');
        const nextRun = page.headers.get('x-vezquill-run');
        if (page.ok && inst === activeNotice.installation && nextRun && nextRun !== activeNotice.initialRunId) {
          setLocalReloading(true);
          setLocalManualStatus('Update complete — reloading Vezquill now…');
          window.location.reload();
          return true;
        }
        if (fromUserClick) {
          setLocalManualStatus(
            page.ok
              ? 'Server is still shutting down for rebuild — waiting for the new build to start…'
              : 'Server is still restarting — retrying automatically…'
          );
        }
      } catch {
        if (fromUserClick) {
          setLocalManualStatus('Still rebuilding Vezquill in the background — the new server is not up yet.');
        }
      }
      return false;
    }

    async function reconnect() {
      if (controller.signal.aborted) return;
      if (Date.now() > until) {
        setLocalNotice(null);
        setUpdateError(
          'Reconnect timed out after 30 minutes. Check the server status or restart Vezquill from your Desktop shortcut.'
        );
        setUpdateBusy(false);
        return;
      }
      const reloaded = await probeOnce(false);
      if (reloaded) return;
      if (!controller.signal.aborted) timer = setTimeout(reconnect, 1500);
    }

    const onResumeVisible = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void probeOnce(false);
      }
    };
    window.addEventListener('focus', onResumeVisible);
    document.addEventListener('visibilitychange', onResumeVisible);
    timer = setTimeout(reconnect, 1500);
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearInterval(elapsedTimer);
      window.removeEventListener('focus', onResumeVisible);
      document.removeEventListener('visibilitychange', onResumeVisible);
    };
  }, [liftedNotice, localNotice]);

  async function localManualRefreshCheck() {
    if (!localNotice || localReloading) return;
    setLocalManualStatus('Checking whether the rebuilt server is ready…');
    try {
      const page = await fetch('/', {
        method: 'HEAD',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(3500),
      });
      const inst = page.headers.get('x-vezquill-installation');
      const nextRun = page.headers.get('x-vezquill-run');
      if (page.ok && inst === localNotice.installation && nextRun && nextRun !== localNotice.initialRunId) {
        setLocalReloading(true);
        setLocalManualStatus('Update complete — reloading Vezquill now…');
        window.location.reload();
        return;
      }
      setLocalManualStatus('Still rebuilding or restarting — please keep this tab open.');
    } catch {
      setLocalManualStatus(
        `Still rebuilding (${formatElapsedSeconds(localElapsedSec)} elapsed) — usually takes 45–120 seconds.`
      );
    }
  }

  async function checkUpdates() {
    if (!navigator.onLine || updateBusy) return;
    setUpdateBusy(true);
    setUpdateError('');
    setUpdateResult(null);
    try {
      const data = await modalApi('/api/updates', {});
      setUpdateResult(data);
      const now = new Date().toLocaleString();
      setLastChecked(now);
      try {
        localStorage.setItem('vezquill-checked', now);
      } catch {
        // Ignore storage write errors.
      }
    } catch (problem) {
      setUpdateError((problem as Error).message);
    } finally {
      setUpdateBusy(false);
    }
  }

  async function maintain(target: string | null) {
    const releaseName = 'v' + target + (updateResult?.availableBuild ? ' Build ' + updateResult.availableBuild : '');
    const actionLabel = target ? 'install ' + releaseName : 'rebuild this installation';
    const keepCopy = system?.idleShutdown
      ? 'Keep this tab open — rebuilding typically takes 45–120 seconds, and Vezquill will restart and reload automatically.'
      : 'Keep this tab and the terminal open — rebuilding typically takes 45–120 seconds, and Vezquill will restart automatically.';
    if (!system?.managed || updateBusy) return;
    const confirmed = await ask({
      title: target ? `Install ${releaseName}?` : 'Repair installation?',
      message: `Save your work in every tab first. Stop Vezquill and ${actionLabel}? ${keepCopy}`,
      confirmLabel: target ? 'Install & restart' : 'Repair & restart',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!confirmed) return;
    setUpdateBusy(true);
    setUpdateError('');
    try {
      const response = await fetch('/', {
        method: 'HEAD',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      const installation = response.headers.get('x-vezquill-installation');
      const currentRun = response.headers.get('x-vezquill-run') || system.runId;
      if (!response.ok || !installation) {
        throw Error('Cannot identify this installation. Reload and try again.');
      }
      await modalApi('/api/system', {
        action: 'maintenance',
        runId: system.runId,
        confirmStop: true,
        version: target,
      });
      stopHeartbeat();
      const nextNotice: RebuildNotice = {
        installation,
        initialRunId: currentRun,
        startedAt: Date.now(),
        label: actionLabel,
      };
      if (onStartRebuild) {
        onStartRebuild(nextNotice);
      } else {
        setLocalManualStatus('');
        setLocalElapsedSec(0);
        setLocalReloading(false);
        setLocalNotice(nextNotice);
      }
    } catch (e) {
      setUpdateError((e as Error).message);
      setUpdateBusy(false);
    }
  }

  // Backups & packages state
  const [support, setSupport] = useState('');
  const [missing, setMissing] = useState<string[]>([]);
  const [packageStatus, setPackageStatus] = useState('');
  const packageEngine = system?.settings.defaultEngine || 'pdflatex';
  const files = support
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(name => (name.includes('.') ? name : name + '.sty'));

  async function checkPackages() {
    if (!files.length) return;
    setPackageStatus('Checking...');
    try {
      const absent = await checkStyles([...new Set(files)], async batch =>
        (await modalApi('/api/packages', { action: 'check', engine: packageEngine, files: batch })).missing
      );
      setMissing(absent);
      setPackageStatus(absent.length ? '' : 'All requested files are available.');
    } catch (e) {
      setPackageStatus((e as Error).message);
    }
  }

  // Diagnostics & storage state
  const [diagnostics, setDiagnostics] = useState<DiagnosticData | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const [scanError, setScanError] = useState('');

  async function diagnose() {
    setMeasuring(true);
    setScanError('');
    setDiagnostics(null);
    try {
      const health = await modalApi('/api/system');
      await refreshSystem();
      const { workspace, tools, free } = await modalApi('/api/system', { action: 'storage' });
      setDiagnostics({
        version,
        platform: health.platform,
        engines: health.engines,
        workspace,
        tools,
        free,
        measured: new Date().toISOString(),
      });
    } catch (e) {
      setScanError((e as Error).message);
    } finally {
      setMeasuring(false);
    }
  }

  // Storage & privacy BitLocker probe
  const [protection, setProtection] = useState('Checking…');
  const [privacyBusy, setPrivacyBusy] = useState(false);
  useEffect(() => {
    if (activeModal !== 'privacy' || system?.platform !== 'win32') return;
    let alive = true;
    queueMicrotask(() => {
      if (alive) setProtection('Checking…');
    });
    modalApi('/api/system', { action: 'drive-protection' })
      .then(({ protection: value }) => {
        if (!alive) return;
        setProtection(
          value === 'on'
            ? 'On'
            : value === 'off'
            ? 'Off'
            : 'Unknown — Windows could not confirm protection. Check drive encryption in Windows Settings.'
        );
      })
      .catch(() => {
        if (alive) setProtection('Unknown');
      });
    return () => {
      alive = false;
    };
  }, [activeModal, system?.platform]);

  async function runUninstall() {
    if (!system?.canOpenUninstaller) return;
    const answer = await ask({
      title: 'Stop Vezquill and open the uninstaller?',
      message:
        'Save your work in all editor tabs first. The server will stop and setup will open so you can choose Uninstall selectively, Remove everything, or Cancel.',
      confirmLabel: 'Stop and open uninstaller',
    });
    if (!answer) return;
    try {
      await modalApi('/api/system', {
        action: 'open-uninstaller',
        runId: system.runId,
        confirmStop: true,
      });
      stopHeartbeat();
      onClose();
      onUninstallRequested?.();
    } catch (problem) {
      onError((problem as Error).message);
    }
  }

  // Prevent accidentally dismissing Updates & repair while rebuild polling is active
  const closeLocked =
    dialogOpen ||
    missing.length > 0 ||
    measuring ||
    privacyBusy ||
    (activeModal === 'updates' && (updateBusy || notice !== null));

  const safeClose = useCallback(() => {
    if (closeLocked) return;
    onClose();
  }, [closeLocked, onClose]);

  const panelRef = usePanelFocus<HTMLElement>(Boolean(activeModal), safeClose, closeLocked);
  const backdropDismiss = useBackdropDismiss(safeClose, closeLocked);

  if (!activeModal && missing.length === 0) return null;

  const meta = activeModal ? MODAL_META[activeModal] : null;
  const command = system?.uninstallCommand;

  return (
    <>
      {activeModal && meta && (
        <div className="modal-backdrop" {...backdropDismiss}>
          <section
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={meta.title}
            className={`modal-sheet${meta.narrow ? ' narrow' : ''}`}
          >
            <div className="vq-win-chrome">
              <button
                type="button"
                className="vq-win-dot is-close"
                aria-label={`Close ${meta.title}`}
                title={`Close ${meta.title}`}
                disabled={closeLocked}
                onClick={safeClose}
              />
            </div>
            <div className="modal-head">
              <div className="vq-modal-head-leading">
                <div>
                  <h2>{meta.title}</h2>
                  <p>{meta.subtitle}</p>
                </div>
              </div>
            </div>

            <div className="modal-body">
              {activeModal === 'updates' && (
                <div className="maint-stack">
                  {system?.lastUpdateError && (
                    <p className="maint-alert" role="alert">
                      Last update attempt failed (previous build kept running): {system.lastUpdateError}
                    </p>
                  )}

                  {notice ? (
                    <RebuildProgressCard
                      elapsedSec={elapsedSec}
                      manualStatus={manualStatus}
                      reloading={reloading}
                      idleShutdown={system?.idleShutdown}
                      onManualRefreshCheck={() => {
                        if (onManualRefreshCheck) void onManualRefreshCheck();
                        else void localManualRefreshCheck();
                      }}
                    />
                  ) : (
                    <div className="dashboard-updates" aria-live="polite">
                      <div className="maint-card">
                        <div className="maint-card-info">
                          <div className="maint-card-title">
                            Installed v{version} · Build {vezquillBuild}
                          </div>
                          <div className="maint-card-meta">
                            {!online
                              ? 'Offline — connect to check releases.'
                              : lastChecked
                              ? `Last checked ${lastChecked}`
                              : 'Checks GitHub releases only when you ask.'}
                          </div>
                        </div>
                        <div className="maint-card-actions">
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={!online || updateBusy}
                            onClick={() => void checkUpdates()}
                          >
                            {updateBusy ? 'Checking…' : 'Check for updates'}
                          </button>
                          {system?.managed && (
                            <button
                              type="button"
                              className="btn-secondary"
                              disabled={!online || updateBusy}
                              onClick={() => void maintain(null)}
                              title="Rebuild the current files without downloading a release"
                            >
                              Repair installation
                            </button>
                          )}
                        </div>
                      </div>

                      {online && updateError && (
                        <p className="maint-alert" role="alert">
                          {updateError}
                        </p>
                      )}

                      {online && !updateError && updateResult && (
                        <div className="maint-card is-stack">
                          <div className="maint-card-row">
                            <div className="maint-card-info">
                              <div className="maint-card-title">
                                <span>
                                  Latest release v{updateResult.available} · Build {updateResult.availableBuild ?? 1}
                                </span>
                                <span
                                  className={`maint-badge${
                                    updateResult.newer || updateResult.differentBuild
                                      ? updateResult.installable
                                        ? ' is-accent'
                                        : ' is-warn'
                                      : ''
                                  }`}
                                >
                                  {(updateResult.newer || updateResult.differentBuild) && !updateResult.installable
                                    ? 'Manual download'
                                    : updateResult.newer
                                    ? 'Update available'
                                    : updateResult.differentBuild
                                    ? 'New fixes available'
                                    : 'Up to date'}
                                </span>
                              </div>
                            </div>
                            <div className="maint-card-actions">
                              {!updateResult.newer &&
                                updateResult.installable === true &&
                                updateResult.differentBuild &&
                                system?.managed && (
                                  <button
                                    type="button"
                                    className="btn-accent"
                                    disabled={updateBusy}
                                    onClick={() => void maintain(updateResult.available)}
                                  >
                                    Install latest fixes
                                  </button>
                                )}
                              {updateResult.newer && updateResult.installable === true && system?.managed && (
                                <button
                                  type="button"
                                  className="btn-accent"
                                  disabled={updateBusy}
                                  onClick={() => void maintain(updateResult.available)}
                                >
                                  Update now
                                </button>
                              )}
                              {!updateResult.newer && updateResult.mainUpdate && (
                                <a
                                  className="maint-link-pill"
                                  href="https://github.com/helloSayanDeb/latex-editor/commits/main"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Unreleased commits ↗
                                </a>
                              )}
                              {updateResult.newer && (
                                <a
                                  className="maint-link-pill"
                                  href="https://github.com/helloSayanDeb/latex-editor/releases/latest"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  View release ↗
                                </a>
                              )}
                            </div>
                          </div>
                          {updateResult.notes && (
                            <ReleaseNotes notes={updateResult.notes} version={updateResult.available} />
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {activeModal === 'backups' && (
                <div className="maint-stack">
                  <Backups />
                  <div className="maint-divider" />
                  <p className="maint-copy">
                    Automatic snapshots share the project drive. Export a ZIP from the editor for an independent backup.
                  </p>
                  <Dropdown
                    label="Snapshot interval"
                    value={String(system?.settings.backupMinutes || 5)}
                    disabled={!system}
                    onChange={v =>
                      void modalApi('/api/system', { action: 'configure', backupMinutes: Number(v) })
                        .then(() => refreshSystem())
                        .catch((e: Error) => onError(e.message))
                    }
                    options={[1, 5, 15, 30].map(n => ({ value: String(n), label: n + ' min' }))}
                  />
                  {papers.length > 0 && (
                    <div className="maint-links">
                      {papers.map(p => (
                        <Link
                          key={p.id}
                          className="action-link"
                          href={'/vezquill/workbench?tool=history&project=' + encodeURIComponent(p.id)}
                          onClick={safeClose}
                        >
                          Snapshot history / {p.name}
                        </Link>
                      ))}
                    </div>
                  )}
                  <div className="maint-divider" />
                  <h3 className="maint-subtitle">Manage packages / {packageEngine}</h3>
                  <p className="maint-copy">
                    Enter style names or filenames separated by commas or spaces. Missing files trigger a catalog search
                    that may use the internet. Installation requires approval.
                  </p>
                  <div className="control-row">
                    <label>
                      Support files{' '}
                      <input
                        className="input-dark"
                        placeholder="geometry, booktabs.sty"
                        value={support}
                        onChange={e => {
                          setSupport(e.target.value);
                          setPackageStatus('');
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={!files.length || packageStatus === 'Checking...'}
                      onClick={() => void checkPackages()}
                    >
                      Find packages
                    </button>
                  </div>
                  {packageStatus && <p role="status">{packageStatus}</p>}
                  <div>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        safeClose();
                        onOpenEngineCheck();
                      }}
                    >
                      Engine and package checks
                    </button>
                  </div>
                </div>
              )}

              {activeModal === 'diagnostics' && (
                <div className="maint-stack">
                  <p className="maint-copy">
                    Refresh compiler detection and measure workspace files. To verify PDF compilation, choose Check
                    engines.
                  </p>
                  <div>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={measuring}
                      onClick={() => void diagnose()}
                    >
                      Run diagnostics
                    </button>
                  </div>
                  {measuring && (
                    <div className="scan-pending" role="status">
                      Checking compilers and storage…
                    </div>
                  )}
                  {scanError && (
                    <p className="maint-alert" role="alert">
                      {scanError}
                    </p>
                  )}
                  {diagnostics && <Diagnostics data={diagnostics} />}
                </div>
              )}

              {activeModal === 'privacy' && (
                <div className="maint-stack">
                  {system?.platform === 'win32' && (
                    <p className="maint-status-pill" role="status">
                      Project drive · BitLocker protection · {protection}
                    </p>
                  )}
                  <div className="control-row">
                    <Dropdown
                      label="Clear PDF and SyncTeX caches on dashboard visits"
                      disabled={!system || privacyBusy}
                      value={String(system?.settings.previewDays || 0)}
                      onChange={v =>
                        void modalApi('/api/system', { action: 'configure', previewDays: Number(v) })
                          .then(() => refreshSystem())
                          .catch((e: Error) => onError(e.message))
                      }
                      options={[0, 1, 7, 30].map(n => ({
                        value: String(n),
                        label: n ? 'After ' + n + (n === 1 ? ' day' : ' days') : 'Keep until cleared',
                      }))}
                    />
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={privacyBusy}
                      onClick={async () => {
                        const confirmed = await ask({
                          title: 'Clear preview caches?',
                          message:
                            'Clear recorded preview caches? Recompile to restore PDF navigation. Source files and snapshots are kept.',
                          confirmLabel: 'Clear caches',
                          cancelLabel: 'Cancel',
                          tone: 'danger',
                        });
                        if (!confirmed) return;
                        setPrivacyBusy(true);
                        try {
                          const result = await modalApi('/api/system', {
                            action: 'purge-previews',
                            confirm: true,
                          });
                          onFeedback('Cleared ' + result.removed + ' preview caches.');
                        } catch (e) {
                          onError((e as Error).message);
                        } finally {
                          setPrivacyBusy(false);
                        }
                      }}
                    >
                      Clear preview caches
                    </button>
                  </div>
                  <div className="maint-notes">
                    <p>
                      Package searches may contact a TeX repository. Update checks contact GitHub only on request. Both
                      are optional.
                    </p>
                    <p>
                      Papers, snapshots and reviews are saved as ordinary files in the local projects folder. Vezquill
                      does not encrypt them. Anyone with access to those files can read them.
                    </p>
                    <p>
                      Drive encryption protects stored files while the drive is locked. It does not prevent access from
                      an unlocked session. The browser connects over local HTTP without end-to-end encryption.
                    </p>
                    <p>
                      Compilation runs locally. Cloud AI requests send the selected content to your provider. Uninstall
                      keeps your projects by default.
                    </p>
                  </div>
                </div>
              )}

              {activeModal === 'uninstall' && (
                <div className="maint-stack">
                  <p className="maint-copy">
                    Save your work first. Choose <strong>Uninstall selectively</strong> in the setup window to decide
                    which papers, saved AI chats, settings, app files, shortcuts, caches, and private tools to remove or
                    keep. On a standard managed installation, <strong>Remove everything</strong> requires typing{' '}
                    <code>DELETE</code> and permanently erases the entire managed installation folder (including
                    modified or added files inside it), private tools, settings, papers, recycle bin, snapshots,
                    reviews, and saved chats. After you confirm stopping the server, a 15-second countdown will give
                    you time to copy the manual command before this tab closes.
                  </p>
                  {system?.canOpenUninstaller && (
                    <div>
                      <button
                        type="button"
                        className="btn-danger"
                        onClick={() => void runUninstall()}
                      >
                        {system.platform === 'darwin' ? 'Open Mac uninstaller' : 'Open Windows uninstaller'}
                      </button>
                    </div>
                  )}
                  <p className="maint-copy">
                    {system?.idleShutdown || system?.canStopServer
                      ? 'For manual removal, click Stop server first, then run this in '
                      : 'For manual removal, stop the server with Ctrl+C in the Vezquill terminal, then run this in '}
                    {system?.platform === 'win32' ? 'PowerShell' : 'Terminal'}.
                  </p>
                  {command && (
                    <div className="uninstall-area">
                      <div className="cmd-wrap">
                        <code>{command}</code>
                      </div>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ marginTop: 10 }}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(command);
                            onFeedback('Copied');
                          } catch {
                            onFeedback('Select the command and copy it manually.');
                          }
                        }}
                      >
                        <Copy size={14} /> Copy command
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="modal-foot">
              <span className="maint-foot-note">
                {activeModal === 'updates' && notice
                  ? 'Rebuild in progress — keep this tab open.'
                  : '127.0.0.1 · Local workspace maintenance'}
              </span>
              <button type="button" className="btn-accent" disabled={closeLocked} onClick={safeClose}>
                Done
              </button>
            </div>
          </section>
        </div>
      )}

      {missing.length > 0 && (
        <MissingPackages
          dashboard
          files={missing}
          engine={packageEngine}
          onClose={() => setMissing([])}
          onUpload={() => {}}
          onInstalled={items => {
            setMissing([]);
            setPackageStatus('Verified ' + items.join(', '));
          }}
        />
      )}
      {dialog}
    </>
  );
}
