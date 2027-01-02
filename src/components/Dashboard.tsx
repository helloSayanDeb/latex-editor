'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Archive,
  ArrowRight,
  ChevronRight,
  Copy,
  Cpu,
  Folder,
  LayoutGrid,
  List,
  Plus,
  Power,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Star,
  Upload,
} from 'lucide-react';
import { ACCENT_PALETTES, RestoreAccent, applyAccent } from './AccentPicker';
import { useAppDialog } from './AppDialog';
import { useBackupSchedule, useServerSession } from './BackupSession';
import { NotificationGuide, StoppedTab } from './CompileAlerts';
import {
  DashboardModals,
  RebuildProgressCard,
  formatElapsedSeconds,
  type DashboardSystem,
  type MaintenanceModalKind,
  type RebuildNotice,
} from './DashboardModals';
import { FluidPillTrack } from './FluidPill';
import { PaperStudy } from './PaperStudy';
import { ProjectLibrary, type FinderTab, type Library, type Paper } from './ProjectLibrary';
import { GlobalSettingsModal } from './modals/GlobalSettingsModal';
import { buildSampleArtSvg } from '@/lib/sample-cover';
import { ingestSystemStatus, startLiveStatusPolling, subscribeLiveStatus } from '@/lib/live-status';
import type { ProjectMetadata } from '@/lib/project-store';
import { version, vezquillBuild } from '../../package.json';
import '@/app/dashboard.css';

type DashScope = 'recent' | 'favorites' | 'archived' | 'bin';
type DashLayout = 'grid' | 'list';
type PopoverKind = 'engines' | 'tools' | 'palette' | null;

const SCOPES: Array<{ id: DashScope; label: string; heading: string; finderTab: FinderTab }> = [
  { id: 'recent', label: 'Recent', heading: 'Recent papers', finderTab: 'Recent' },
  { id: 'favorites', label: 'Favorites', heading: 'Favorites', finderTab: 'Favorites' },
  { id: 'archived', label: 'Archived', heading: 'Archived', finderTab: 'Archived' },
  { id: 'bin', label: 'Recycle bin', heading: 'Recycle bin', finderTab: 'Recycle bin' },
];

const PREVIEW_CAPS: Record<DashScope, number> = {
  recent: 6,
  favorites: 5,
  archived: 5,
  bin: 5,
};

const SCOPE_TO_FINDER_TAB: Record<DashScope, FinderTab> = {
  recent: 'Recent',
  favorites: 'Favorites',
  archived: 'Archived',
  bin: 'Recycle bin',
};

const ENGINE_KEYS = ['pdflatex', 'xelatex', 'lualatex'] as const;
const ENGINE_LABELS: Record<(typeof ENGINE_KEYS)[number], string> = {
  pdflatex: 'pdfLaTeX',
  xelatex: 'XeLaTeX',
  lualatex: 'LuaLaTeX',
};

async function api(url: string, body?: object) {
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

function QuillMark({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <path
        d="M10 19l12 31 11-17.5C47.5 33.5 54 17.5 55 8 38 9 25 17 26 33l-3.2 6.5L16 19z"
        fill="var(--accent, #efb96f)"
      />
    </svg>
  );
}

function formatShortDate(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function Dashboard() {
  const router = useRouter();
  const [papers, setPapers] = useState<ProjectMetadata[]>([]);
  const [library, setLibrary] = useState<Library | null>(null);
  const [system, setSystem] = useState<DashboardSystem | null>(null);
  const [scope, setScope] = useState<DashScope>('recent');
  const [layout, setLayout] = useState<DashLayout>('grid');
  const [search, setSearch] = useState('');
  const [popover, setPopover] = useState<PopoverKind>(null);
  const [activeModal, setActiveModal] = useState<MaintenanceModalKind | null>(null);
  const [finderOpen, setFinderOpen] = useState(false);
  const [finderSearch, setFinderSearch] = useState('');
  const [finderTab, setFinderTab] = useState<FinderTab>('All papers');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [engineCheckOpen, setEngineCheckOpen] = useState(false);
  const [allowMobile, setAllowMobile] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [stopped, setStopped] = useState(false);
  const [serverStopped, setServerStopped] = useState(false);

  const [stoppingServer, setStoppingServer] = useState(false);
  const [creating, setCreating] = useState(false);
  const [thumbErrors, setThumbErrors] = useState<Record<string, boolean>>({});
  const [selectedAccent, setSelectedAccent] = useState<string>(() => {
    if (typeof window === 'undefined') return 'amber';
    try {
      return localStorage.getItem('vezquill-accent') || 'amber';
    } catch {
      return 'amber';
    }
  });

  // Lifted rebuild polling state so 1.5s HEAD / polling never aborts on modal close
  const [rebuildNotice, setRebuildNotice] = useState<RebuildNotice | null>(null);
  const [rebuildElapsedSec, setRebuildElapsedSec] = useState(0);
  const [rebuildManualStatus, setRebuildManualStatus] = useState('');
  const [rebuildReloading, setRebuildReloading] = useState(false);

  const dockWrapRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLElement>(null);
  const dockPillRef = useRef<HTMLSpanElement>(null);

  const { stopHeartbeat } = useServerSession();
  const { dir, setDir, minutes: backupScheduleMinutes, backup } = useBackupSchedule();
  const { ask, dialog } = useAppDialog();

  const report = useCallback((problem: Error) => setError(problem.message), []);

  useEffect(() => {
    let active = true;
    try {
      if (localStorage.getItem('vezquill_mobile_continue') === 'true') {
        queueMicrotask(() => { if (active) setAllowMobile(true); });
      }
    } catch { /* Ignore storage restrictions. */ }
    const onAccentChanged = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      if (id) setSelectedAccent(id);
    };
    window.addEventListener('vezquill:accent-changed', onAccentChanged);
    return () => { active = false; window.removeEventListener('vezquill:accent-changed', onAccentChanged); };
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const refreshSystem = useCallback((): Promise<DashboardSystem | null> => {
    return api('/api/system')
      .then((data: DashboardSystem) => {
        setSystem(data);
        ingestSystemStatus(data);
        return data;
      })
      .catch((e: Error) => {
        setError(e.message);
        return null;
      })
      .finally(() => {
        window.dispatchEvent(new Event('vezquill:system-ready'));
      });
  }, []);

  useEffect(() => {
    const unsub = subscribeLiveStatus(next => {
      if (!next.system.checked) return;
      setSystem(prev => (prev ? { ...prev, engines: next.system.engines } : prev));
    });
    const stopPoll = startLiveStatusPolling();
    return () => { unsub(); stopPoll(); };
  }, []);

  useEffect(() => {
    void refreshSystem()
      .then(data => (data ? api('/api/system', { action: 'purge-previews' }) : null))
      .catch(report);
  }, [refreshSystem, report]);

  // Lifted 1.5s HEAD / auto-reconnect loop while rebuilding
  useEffect(() => {
    if (!rebuildNotice) return;
    const activeNotice = rebuildNotice;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const until = Date.now() + 30 * 60_000;
    const elapsedTimer = setInterval(() => {
      setRebuildElapsedSec(Math.floor((Date.now() - activeNotice.startedAt) / 1000));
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
          setRebuildReloading(true);
          setRebuildManualStatus('Update complete — reloading Vezquill now…');
          window.location.reload();
          return true;
        }
        if (fromUserClick) {
          setRebuildManualStatus(
            page.ok
              ? 'Server is still shutting down for rebuild — waiting for the new build to start…'
              : 'Server is still restarting — retrying automatically…'
          );
        }
      } catch {
        if (fromUserClick) {
          setRebuildManualStatus('Still rebuilding Vezquill in the background — the new server is not up yet.');
        }
      }
      return false;
    }

    async function reconnect() {
      if (controller.signal.aborted) return;
      if (Date.now() > until) {
        setRebuildNotice(null);
        setError(
          'Reconnect timed out after 30 minutes. Check the server status or restart Vezquill from your Desktop shortcut.'
        );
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
  }, [rebuildNotice]);

  const handleManualRefreshCheck = useCallback(async () => {
    if (!rebuildNotice || rebuildReloading) return;
    setRebuildManualStatus('Checking whether the rebuilt server is ready…');
    try {
      const page = await fetch('/', {
        method: 'HEAD',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(3500),
      });
      const inst = page.headers.get('x-vezquill-installation');
      const nextRun = page.headers.get('x-vezquill-run');
      if (page.ok && inst === rebuildNotice.installation && nextRun && nextRun !== rebuildNotice.initialRunId) {
        setRebuildReloading(true);
        setRebuildManualStatus('Update complete — reloading Vezquill now…');
        window.location.reload();
        return;
      }
      setRebuildManualStatus('Still rebuilding or restarting — please keep this tab open.');
    } catch {
      setRebuildManualStatus(
        `Still rebuilding (${formatElapsedSeconds(rebuildElapsedSec)} elapsed) — usually takes 45–120 seconds.`
      );
    }
  }, [rebuildNotice, rebuildReloading, rebuildElapsedSec]);

  // Dismiss open dock popovers on click outside or Escape
  useEffect(() => {
    if (!popover) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!dockWrapRef.current?.contains(event.target as Node)) {
        setPopover(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const trigger=dockWrapRef.current?.querySelector<HTMLButtonElement>('button[aria-expanded=true]');
      if(event.key==='Escape')trigger?.focus();
      const panel=dockWrapRef.current?.querySelector('.popover');
      if(event.key==='Tab' && panel){
        const items=Array.from(panel.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled)')).filter(x=>x.offsetWidth);
        if(items.length){event.preventDefault();const index=items.indexOf(document.activeElement as HTMLElement);items[index<0?0:(index+(event.shiftKey?-1:1)+items.length)%items.length].focus()}
      }
      if (event.key === 'Escape') {
        setPopover(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [popover]);

  const openFinder = useCallback((tab: FinderTab, filter='') => {
    setFinderSearch(filter);
    setPopover(null);
    setFinderTab(tab);
    setFinderOpen(true);
  }, []);

  const handleLibraryChange = useCallback((nextLib: Library) => {
    setLibrary(nextLib);
    setThumbErrors({});
  }, []);

  async function createProject(folder = '') {
    const name = await ask({
      title: 'New project',
      message: 'Choose a name for your local paper.',
      input: true,
      confirmLabel: 'Create project',
    });
    if (!name) return;
    setCreating(true);
    try {
      const { id } = await api('/api/projects', { name });
      if (folder) {
        await api('/api/library', {
          action: 'organize',
          id,
          settings: { folder, tags: [], archived: false, favorite: false },
        });
      }
      router.push('/vezquill/workbench?project=' + encodeURIComponent(id));
    } catch (problem) {
      report(problem as Error);
      setCreating(false);
    }
  }

  async function stopServer() {
    if (!system || (!system.managed && !system.canStopServer) || stoppingServer) return;
    const answer = await ask({
      title: 'Stop Vezquill server?',
      message:
        'Save your work in all editor tabs first. The local background server will stop cleanly. You can reopen Vezquill anytime from the Desktop icon.',
      confirmLabel: 'Stop server',
    });
    if (!answer) return;
    setStoppingServer(true);
    try {
      await api('/api/system', { action: 'shutdown', confirm: true, runId: system.runId });
      stopHeartbeat();
      setServerStopped(true);
    } catch (problem) {
      report(problem as Error);
      setStoppingServer(false);
    }
  }

  async function toggleFavorite(paper: Paper) {
    const current = library?.labels[paper.id] || {
      folder: '',
      tags: [],
      archived: false,
      favorite: false,
    };
    try {
      const nextLib = (await fetch('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: paper.id,
          action: 'organize',
          settings: { ...current, favorite: !current.favorite },
        }),
      }).then(async r => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Could not update paper.');
        return d;
      })) as Library;
      setLibrary(nextLib);
      setPapers(nextLib.projects);
    } catch (problem) {
      report(problem as Error);
    }
  }

  async function toggleZipBackups() {
    if (dir !== null) {
      setDir(null);
      setFeedback('ZIP backups paused');
      return;
    }
    const picker = (
      window as Window & {
        showDirectoryPicker?: (options: { mode: string }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;
    if (!picker) {
      setPopover(null);
      setActiveModal('backups');
      return;
    }
    try {
      const folder = await picker.call(window, { mode: 'readwrite' });
      setDir(folder);
      await backup(folder);
      setFeedback('ZIP backups enabled');
    } catch {
      setPopover(null);
      setActiveModal('backups');
    }
  }

  async function handleSnapshotNow() {
    if (dir !== null) {
      await backup(dir);
      setFeedback('ZIP snapshot saved locally');
      return;
    }
    setPopover(null);
    setActiveModal('backups');
  }

  const scopedAll = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list: Array<{ paper: Paper; folder: string; tags: string[]; favorite: boolean; archived: boolean; trashed: boolean }> = [];

    if (scope === 'bin') {
      const trash = library?.trash || [];
      for (const p of trash) {
        const meta = library?.trashLabels?.[p.id];
        const folder = meta?.folder || '';
        const tags = meta?.tags || [];
        if (q && ![p.name, folder, p.engine || '', ...tags].join(' ').toLowerCase().includes(q)) continue;
        list.push({ paper: p, folder, tags, favorite: false, archived: false, trashed: true });
      }
      list.sort((a, b) => (b.paper.updatedAt || '').localeCompare(a.paper.updatedAt || ''));
      return list;
    }

    const source = library?.projects || papers;
    for (const p of source) {
      const meta = library?.labels[p.id];
      const archived = Boolean(meta?.archived);
      const favorite = Boolean(meta?.favorite);
      const folder = meta?.folder || '';
      const tags = meta?.tags || [];

      if (scope === 'archived' && !archived) continue;
      if (scope === 'favorites' && (archived || !favorite)) continue;
      if (scope === 'recent' && archived) continue;
      if (q && ![p.name, folder, p.engine || '', ...tags].join(' ').toLowerCase().includes(q)) continue;
      list.push({ paper: p, folder, tags, favorite, archived, trashed: false });
    }
    list.sort((a, b) => (b.paper.updatedAt || '').localeCompare(a.paper.updatedAt || ''));
    return list;
  }, [library, papers, scope, search]);

  const cappedItems = useMemo(
    () => scopedAll.slice(0, PREVIEW_CAPS[scope]),
    [scopedAll, scope]
  );

  useEffect(()=>{
    try{if(localStorage.getItem('vq-layout')==='list') requestAnimationFrame(()=>setLayout('list'))}catch{}
  },[]);
  useEffect(()=>{
    if(!popover)return;
    dockWrapRef.current?.querySelector<HTMLElement>('.popover')?.focus({ preventScroll: true })
  },[popover]);
  useEffect(()=>{
    if(!activeModal)return;
    const trigger=dockWrapRef.current?.querySelector<HTMLButtonElement>('.dock-btn[aria-expanded]:last-of-type') ?? dockWrapRef.current?.querySelectorAll<HTMLButtonElement>('.dock-btn[aria-expanded]')[1];
    return ()=>{requestAnimationFrame(()=>{if(document.activeElement===document.body)trigger?.focus()})}
  },[activeModal]);
  const detectedEngines = useMemo(
    () => ENGINE_KEYS.filter(key => Boolean(system?.engines?.[key])).length,
    [system]
  );

  const activeScopeMeta = SCOPES.find(s => s.id === scope) || SCOPES[0];
  const activePalette = ACCENT_PALETTES.find(p => p.id === selectedAccent) || ACCENT_PALETTES[0];
  const command = system?.uninstallCommand;

  const manualUninstall = command && (
    <div className="uninstall-area">
      <code>{command}</code>
      <button
        type="button"
        className="btn-secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(command);
            setFeedback('Copied');
          } catch {
            setFeedback('Select the command and copy it manually.');
          }
        }}
      >
        <Copy size={14} /> Copy command
      </button>
    </div>
  );

  function renderPaperSheet(item: (typeof cappedItems)[number]) {
    const p = item.paper;
    let stale = Boolean((library as { previewStale?: Record<string, boolean> } | null)?.previewStale?.[p.id]);
    try { if (localStorage.getItem('vq-stale:' + p.id) === '1') stale = true; } catch {}
    const hasThumb = Boolean(library?.hasThumbnail?.[p.id]) && !thumbErrors[p.id];
    if (hasThumb) {
      return (
        <div className="paper-sheet has-thumb">{stale&&<small className="vq-stale">Previous preview</small>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="paper-thumb-img"
            src={'/api/projects/' + encodeURIComponent(p.id) + '/thumbnail'}
            alt={`${p.name} page 1 preview`}
            onError={() => setThumbErrors(prev => ({ ...prev, [p.id]: true }))}
          />
        </div>
      );
    }

    return (
      <div className="paper-sheet">
        <div className="paper-run">
          <span>{item.folder || 'Documents'}</span>
          <span>Sample preview</span>
        </div>
        <div className="paper-h">{p.name}</div>
        <div className="paper-auth">{p.mainFile || 'main.tex'} · {p.engine || 'pdflatex'}</div>
        <div
          className="cover-illustration"
          aria-label={`Sample preview artwork for ${p.name}`}
          style={{ backgroundImage: `url("${buildSampleArtSvg(p.id, p.name)}")` }}
        />
        <div className="paper-lines" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        {item.tags.length > 0 && (
          <div className="paper-tags-row">
            {item.tags.slice(0, 4).map(tag => (
              <span key={tag} className="paper-tag-pill">
                {tag}
              </span>
            ))}
          </div>
        )}
        <div className="paper-foot">
          <span>{formatShortDate(p.updatedAt)}</span>
          <span>{item.trashed ? 'Bin' : 'Not compiled'}</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`local-home${allowMobile ? ' allow-mobile' : ''}`}>
      <RestoreAccent />
      {feedback && (
        <div className="workspace-toast" role="status">
          {feedback}
        </div>
      )}

      {!stopped && !serverStopped && (
        <div
          className="mobile-guard"
          aria-modal="true"
          role="dialog"
          aria-label="Large screen recommended"
          onKeyDown={e => {
            if (e.key === 'Tab') {
              e.preventDefault();
              e.currentTarget.querySelector('button')?.focus();
            }
          }}
        >
          <QuillMark size={34} />
          <span className="mobile-guard-chip">Desktop workspace</span>
          <h2>Made for larger screens</h2>
          <p>
            Vezquill runs locally on your computer for split-pane LaTeX editing, PDF previews, and SyncTeX. Open this
            address on a desktop or tablet for the full workspace.
          </p>
          <p>
            On a phone, rotate to landscape for better visibility — portrait also works with compact controls.
          </p>
          <p className="mono-meta" style={{ color: 'var(--ink-3)' }}>
            127.0.0.1 · Local only
          </p>
          <button
            type="button"
            className="btn-ghost"
            style={{ marginTop: 8 }}
            onClick={() => {
              try { localStorage.setItem('vezquill_mobile_continue', 'true'); } catch { /* Session fallback. */ }
              setAllowMobile(true);
            }}
          >
            Preview anyway
          </button>
        </div>
      )}

      <div className="ambient-ruled-layer" aria-hidden="true">
        <PaperStudy showLabels={false} />
      </div>

      <div className="top-bar-wrap">
        <header className="top-bar">
          <button
            type="button"
            className="brand-btn"
            onClick={() => setFeedback(`Vezquill v${version} · Build ${vezquillBuild}`)}
          >
            <QuillMark size={18} />
            <span className="brand-text">Vezquill</span>
            <span className="brand-tag">Local</span>
          </button>

          {!stopped && !serverStopped && (
            <FluidPillTrack
              id="dash-scope"
              activeKey={scope}
              accent
              className="scope-bar"
              role="navigation"
              ariaLabel="Library scopes"
            >
              {SCOPES.map(s => (
                <button
                  key={s.id}
                  type="button"
                  className="scope-tab"
                  aria-current={scope === s.id ? 'true' : undefined}
                  onClick={() => setScope(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </FluidPillTrack>
          )}

          {!stopped && !serverStopped && (
            <div className="top-right">
              <button
                type="button"
                className="engine-chip"
                title={system ? 'TeX Engines' : error ? 'Server unavailable' : 'Checking TeX engines…'}
                aria-label={system ? `${detectedEngines}/3 TeX engines ready` : error ? 'Engines unavailable' : 'Checking TeX engines'}
                onClick={() => setEngineCheckOpen(true)}
              >
                <span hidden={!system} className={`status-dot${detectedEngines === 0 && system ? ' is-off' : ''}`} />
                <span style={{ fontVariantNumeric: 'tabular-nums', minWidth: '2.2ch', display: 'inline-block', textAlign: 'center' }}>
                  {system ? detectedEngines+'/3' : error ? '!' : '–/3'}
                </span>
              </button>
              <button
                type="button"
                className="icon-btn stop-btn"
                aria-label="Stop server"
                title="Stop server"
                disabled={stoppingServer || (system !== null && !system.managed && !system.canStopServer)}
                onClick={() => void stopServer()}
              >
                <Power size={15} />
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label="Settings"
                title="Settings"
                onClick={() => setSettingsOpen(true)}
              >
                <Settings size={15} />
              </button>
              <button
                type="button"
                className="btn-accent dash-docs-btn"
                aria-label="Documents"
                title="Documents"
                onClick={() => openFinder(SCOPE_TO_FINDER_TAB[scope])}
              >
                <Folder size={14} />
                <span className="dash-docs-label">Documents</span>
              </button>
            </div>
          )}
        </header>
      </div>

      {serverStopped ? (
        <main className="dash-stopped-wrap">
          <section className="server-stopped-card" role="status">
            <div className="stopped-kicker">
              <span className="accent-sq" />
              <span className="dot-label">Local server · Offline</span>
            </div>
            <h1>Vezquill server stopped</h1>
            <StoppedTab />
          </section>
        </main>
      ) : stopped ? (
        <main className="dash-stopped-wrap">
          <section className="server-stopped-card" role="status">
            <div className="stopped-kicker">
              <span className="accent-sq" />
              <span className="dot-label">Uninstall · Setup launched</span>
            </div>
            <h1>Uninstall requested</h1>
            <p>
              In the setup window, choose <strong>Uninstall selectively</strong> (to pick which papers, saved chats,
              settings, app files, shortcuts, caches, and private tools to remove or keep),{' '}
              <strong>Remove everything</strong> (on a standard installation, permanently deletes the entire managed
              folder including modified or added files inside it, plus private tools, settings, papers, recycle bin,
              snapshots, reviews, and saved chats) or <strong>Cancel</strong>. Permanent removal requires typing{' '}
              <code>DELETE</code>.
            </p>
            <p>
              If no window opens, run this command in {system?.platform === 'win32' ? 'PowerShell' : 'Terminal'} after
              the server stops. The command opens the menu. It does not confirm removal.
            </p>
            {manualUninstall}
            <StoppedTab
              seconds={15}
              afterText="Other browser tabs and the uninstall window stay open. If no window opened, copy the command above before closing this tab."
            />
          </section>
        </main>
      ) : (
        <>
          <NotificationGuide />

          <main className="dash-body">
            {system?.lastUpdateError && (
              <p className="dash-alert" role="alert">
                Last update attempt failed (previous build kept running): {system.lastUpdateError}
              </p>
            )}

            {error && (
              <p className="dash-alert" role="alert">
                {error}
              </p>
            )}

            {rebuildNotice && activeModal !== 'updates' && (
              <RebuildProgressCard
                elapsedSec={rebuildElapsedSec}
                manualStatus={rebuildManualStatus}
                reloading={rebuildReloading}
                idleShutdown={system?.idleShutdown}
                onManualRefreshCheck={() => void handleManualRefreshCheck()}
              />
            )}

            <div className="dash-head">
              <div>
                <div className="dash-kicker">
                  <span className="accent-sq" />
                  <span className="mono-meta dash-kicker-items">
                    <span>Local archive</span>
                    <span>v{version} · Build {vezquillBuild}</span>
                    <span>Backups {dir ? 'on' : 'paused'}</span>
                  </span>
                </div>
                <h1 className="dash-h1">{activeScopeMeta.heading}</h1>
              </div>

              <div className="dash-controls">
                <label className="search-box">
                  <Search size={14} aria-hidden="true" />
                  <input
                    type="search"
                    aria-label="Search dashboard papers"
                    placeholder="Search papers"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
                </label>

                <FluidPillTrack
                  id="dash-layout"
                  activeKey={layout}
                  accent
                  className="view-toggle"
                  role="group"
                  ariaLabel="Layout"
                >
                  <button
                    type="button"
                    aria-label="Grid"
                    aria-pressed={layout === 'grid'}
                    onClick={()=>{setLayout('grid');try{localStorage.setItem('vq-layout','grid')}catch{}}}
                  >
                    <LayoutGrid size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label="List"
                    aria-pressed={layout === 'list'}
                    onClick={()=>{setLayout('list');try{localStorage.setItem('vq-layout','list')}catch{}}}
                  >
                    <List size={14} />
                  </button>
                </FluidPillTrack>
              </div>
            </div>

            <div className="dash-content-slot">
            {!cappedItems.length ? (
              library === null && system === null ? (
                <div className="paper-grid" aria-busy="true" aria-label="Loading papers">
                  {[0, 1, 2].map(idx => (
                    <div key={idx} className="paper-skeleton-sheet" aria-hidden="true">
                      <span className="paper-skeleton-bar is-kicker" />
                      <span className="paper-skeleton-bar is-title" />
                      <span className="paper-skeleton-bar is-art" />
                      <span className="paper-skeleton-bar is-line" />
                      <span className="paper-skeleton-bar is-line is-short" />
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ padding: '72px 0', textAlign: 'center', color: 'var(--ink-3)', fontSize: 14 }}>
                  No papers in {activeScopeMeta.heading.toLowerCase()}.
                </div>
              )
            ) : layout === 'list' ? (
              <div className="paper-list">
                {cappedItems.map(item => {
                  const p = item.paper;
                  const sizeBytes = library?.projectSizes?.[p.id];
                  const sizeText =
                    !sizeBytes || sizeBytes <= 0
                      ? '—'
                      : sizeBytes < 1024
                      ? `${sizeBytes} B`
                      : sizeBytes < 1024 * 1024
                      ? `${Math.max(1, Math.round(sizeBytes / 1024))} KB`
                      : `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;

                  return (
                    <div key={p.id} className="paper-list-row">
                      {item.trashed ? (
                        <button
                          type="button"
                          className="paper-list-open"
                          onClick={() => openFinder('Recycle bin')}
                        >
                          <div style={{ fontWeight: 500 }}>{p.name}</div>
                          <div className="hide-mob" style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>
                            {item.folder || 'Recycle bin'} · {p.mainFile || 'main.tex'}
                          </div>
                        </button>
                      ) : (
                        <Link
                          className="paper-list-open"
                          href={'/vezquill/workbench?project=' + encodeURIComponent(p.id)}
                        >
                          <div style={{ fontWeight: 500 }}>{p.name}</div>
                          <div className="hide-mob" style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>
                            {item.folder || 'Documents'} · {p.mainFile || 'main.tex'}
                          </div>
                        </Link>
                      )}
                      <span className="hide-mob" style={{ fontSize: 12, color: 'var(--ink-2)' }}>
                        {p.engine || 'pdflatex'}
                      </span>
                      <span className="mono-meta" style={{ color: 'var(--ink-3)' }}>
                        {formatShortDate(p.updatedAt)}
                      </span>
                      <span className="hide-mob mono-meta" style={{ color: 'var(--ink-3)' }}>
                        {sizeText}
                      </span>
                      {!item.trashed ? (
                        <button
                          type="button"
                          className="fav-star"
                          aria-pressed={item.favorite}
                          aria-label={`Favorite ${p.name}`}
                          onClick={() => void toggleFavorite(p)}
                        >
                          <Star size={15} />
                        </button>
                      ) : (
                        <span />
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="paper-grid">
                {cappedItems.map(item => {
                  const p = item.paper;
                  return (
                    <article key={p.id} className="paper-tile">
                      {item.trashed ? (
                        <button
                          type="button"
                          className="paper-open-btn"
                          onClick={() => openFinder('Recycle bin')}
                        >
                          {renderPaperSheet(item)}
                        </button>
                      ) : (
                        <Link
                          className="paper-open-btn"
                          href={'/vezquill/workbench?project=' + encodeURIComponent(p.id)}
                        >
                          {renderPaperSheet(item)}
                        </Link>
                      )}

                      <div className="paper-meta">
                        <div>
                          <div className="paper-title">{p.name}</div>
                          <div className="paper-sub">
                            {formatShortDate(p.updatedAt)} · {p.engine || 'pdflatex'}
                            {item.folder ? ` · ${item.folder}` : ''}
                          </div>
                        </div>
                        {!item.trashed && (
                          <button
                            type="button"
                            className="fav-star"
                            aria-pressed={item.favorite}
                            aria-label={`Favorite ${p.name}`}
                            onClick={() => void toggleFavorite(p)}
                          >
                            <Star size={15} />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            </div>

            <div className="dash-scope-foot">
              <span className="mono-meta" style={{ color: 'var(--ink-3)' }}>
                Showing {cappedItems.length} of {scopedAll.length} in {activeScopeMeta.label}
              </span>
              <button
                type="button"
                className="dash-more-btn"
                onClick={() => openFinder(SCOPE_TO_FINDER_TAB[scope], search)}
              >
                <span>More in Documents</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </main>

          <div className="dock-wrap" ref={dockWrapRef}>
            {popover === 'engines' && (
              <div className="popover" role="dialog" aria-label="TeX engines" tabIndex={-1}>
                <div className="vq-win-chrome">
                  <button
                    type="button"
                    className="vq-win-dot is-close"
                    aria-label="Close engines popover"
                    title="Close"
                    onClick={() => setPopover(null)}
                  />
                </div>
                <div className="pop-head">
                  <div className="vq-modal-head-leading">
                    <strong>TeX Engines</strong>
                  </div>
                </div>
                {ENGINE_KEYS.map(key => {
                  const ready = Boolean(system?.engines?.[key]);
                  return (
                    <div key={key} className="pop-row">
                      <span>{ENGINE_LABELS[key]}</span>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 12,
                          color: 'var(--ink-2)',
                        }}
                      >
                        <span className={`status-dot${ready ? '' : ' is-off'}`} />
                        {system ? (ready ? 'Ready' : 'Unavailable') : 'Checking…'}
                      </span>
                    </div>
                  );
                })}
                <button
                  type="button"
                  className="pop-sub-btn"
                  onClick={() => {
                    setPopover(null);
                    setEngineCheckOpen(true);
                  }}
                >
                  <RefreshCw size={14} /> Check engines
                </button>
              </div>
            )}

            {popover === 'palette' && (
              <div className="popover" role="dialog" aria-label="Accent palettes" tabIndex={-1}>
                <div className="vq-win-chrome">
                  <button
                    type="button"
                    className="vq-win-dot is-close"
                    aria-label="Close palette popover"
                    title="Close"
                    onClick={() => setPopover(null)}
                  />
                </div>
                <div className="pop-head">
                  <div className="vq-modal-head-leading">
                    <strong>Accent · {activePalette.name}</strong>
                  </div>
                </div>
                <div className="palette-pop-grid">
                  {ACCENT_PALETTES.map(p => (
                    <button
                      key={p.id}
                      type="button"
                      className="palette-pop-btn"
                      aria-pressed={selectedAccent === p.id}
                      onClick={() => {
                        setSelectedAccent(p.id);
                        applyAccent(p.id);
                        try {
                          localStorage.setItem('vezquill-accent', p.id);
                        } catch {
                          // Ignore storage failure.
                        }
                      }}
                    >
                      <span className="swatch-dot" style={{ background: p.accent }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.id[0].toUpperCase() + p.id.slice(1)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {popover === 'tools' && (
              <div className="popover" role="dialog" aria-label="Tools and maintenance" tabIndex={-1}>
                <div className="vq-win-chrome">
                  <button
                    type="button"
                    className="vq-win-dot is-close"
                    aria-label="Close tools popover"
                    title="Close"
                    onClick={() => setPopover(null)}
                  />
                </div>
                <div className="pop-head">
                  <div className="vq-modal-head-leading">
                    <strong>Tools &amp; Maintenance</strong>
                  </div>
                </div>

                <div style={{ paddingBottom: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <div>
                      <div className="mono-meta" style={{ color: 'var(--accent-text)' }}>
                        ZIP Backups
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>
                        {dir
                          ? `Active in ${dir.name} · every ${backupScheduleMinutes} min`
                          : 'Automatic folder backups paused.'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="ios-switch"
                      role="switch"
                      aria-checked={dir !== null}
                      aria-label="ZIP Backups"
                      onClick={() => void toggleZipBackups()}
                    />
                  </div>
                  <button
                    type="button"
                    className="pop-sub-btn"
                    onClick={() => void handleSnapshotNow()}
                  >
                    <Archive size={14} /> Snapshot now
                  </button>
                </div>

                <div className="pop-section">
                  {(
                    [
                      {
                        id: 'updates' as const,
                        title: 'Updates & repair',
                        meta: rebuildNotice
                          ? 'Rebuilding Vezquill…'
                          : system?.lastUpdateError
                          ? 'Last update attempt failed'
                          : `v${version} · Build ${vezquillBuild}`,
                        danger: false,
                      },
                      {
                        id: 'backups' as const,
                        title: 'Backups & packages',
                        meta: `Every ${system?.settings.backupMinutes || 5} min · ${system?.settings.defaultEngine || 'pdflatex'}`,
                        danger: false,
                      },
                      {
                        id: 'diagnostics' as const,
                        title: 'Diagnostics & storage',
                        meta: 'Compilers & workspace footprint',
                        danger: false,
                      },
                      {
                        id: 'privacy' as const,
                        title: 'Storage & privacy',
                        meta: 'Local only · 127.0.0.1',
                        danger: false,
                      },
                      {
                        id: 'uninstall' as const,
                        title: 'Uninstall Vezquill',
                        meta: 'Safe removal options',
                        danger: true,
                      },
                    ]
                  ).map(item => (
                    <button
                      key={item.id}
                      type="button"
                      className={`pop-action-row${item.danger ? ' is-danger' : ''}`}
                      onClick={() => {
                        setPopover(null);
                        setActiveModal(item.id);
                      }}
                    >
                      <div>
                        <div className="title">{item.title}</div>
                        <div className="meta">{item.meta}</div>
                      </div>
                      <span style={{ color: 'var(--ink-4)' }}>
                        <ChevronRight size={14} />
                      </span>
                    </button>
                  ))}
                </div>

                <div className="pop-section" style={{ display: 'flex', gap: 8, paddingBottom: 2 }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => {
                      setPopover(null);
                      setSettingsOpen(true);
                    }}
                  >
                    <Settings size={14} /> Settings
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ flex: 1, justifyContent: 'center' }}
                    disabled={stoppingServer || (system !== null && !system.managed && !system.canStopServer)}
                    onClick={() => {
                      setPopover(null);
                      void stopServer();
                    }}
                  >
                    <Power size={14} /> Stop server
                  </button>
                </div>
              </div>
            )}

            <nav
              ref={dockRef}
              className="dock"
              aria-label="Workspace dock"
              onPointerLeave={() => {
                if (dockPillRef.current) dockPillRef.current.style.opacity = '0';
              }}
            >
              <span ref={dockPillRef} className="dock-glass-pill" aria-hidden="true" />
              <button
                type="button"
                className="dock-btn"
                aria-label="Documents"
                title="Documents"
                onPointerEnter={e => {
                  const pill = dockPillRef.current;
                  if (!pill) return;
                  pill.style.opacity = '1';
                  pill.style.width = `${e.currentTarget.offsetWidth}px`;
                  pill.style.transform = `translateX(${e.currentTarget.offsetLeft - 6}px)`;
                }}
                onClick={() => openFinder(SCOPE_TO_FINDER_TAB[scope])}
              >
                <Folder size={15} />
                <span>Documents</span>
              </button>
              <Link
                className="dock-btn"
                href="/vezquill/workbench?tool=import"
                aria-label="Import ZIP"
                title="Import ZIP"
                onPointerEnter={e => {
                  const pill = dockPillRef.current;
                  if (!pill) return;
                  pill.style.opacity = '1';
                  pill.style.width = `${e.currentTarget.offsetWidth}px`;
                  pill.style.transform = `translateX(${e.currentTarget.offsetLeft - 6}px)`;
                }}
              >
                <Upload size={15} />
                <span>Import ZIP</span>
              </Link>
              <button
                type="button"
                className="dock-btn primary"
                aria-label="New paper"
                title="New paper"
                disabled={creating}
                onClick={() => void createProject()}
              >
                <Plus size={15} />
                <span>New<span className="dock-new-suffix"> paper</span></span>
              </button>
              <button
                type="button"
                className="dock-btn"
                aria-label="Engines"
                title="Engines"
                aria-expanded={popover === 'engines'}
                onPointerEnter={e => {
                  const pill = dockPillRef.current;
                  if (!pill) return;
                  pill.style.opacity = '1';
                  pill.style.width = `${e.currentTarget.offsetWidth}px`;
                  pill.style.transform = `translateX(${e.currentTarget.offsetLeft - 6}px)`;
                }}
                onClick={() => setPopover(prev => (prev === 'engines' ? null : 'engines'))}
              >
                <Cpu size={15} />
                <span>Engines</span>
              </button>
              <button
                type="button"
                className="dock-btn"
                aria-label="Tools"
                title="Tools"
                aria-expanded={popover === 'tools'}
                onPointerEnter={e => {
                  const pill = dockPillRef.current;
                  if (!pill) return;
                  pill.style.opacity = '1';
                  pill.style.width = `${e.currentTarget.offsetWidth}px`;
                  pill.style.transform = `translateX(${e.currentTarget.offsetLeft - 6}px)`;
                }}
                onClick={() => setPopover(prev => (prev === 'tools' ? null : 'tools'))}
              >
                <SlidersHorizontal size={15} />
                <span>Tools</span>
              </button>
              <span className="dock-div" aria-hidden="true" />
              <button
                type="button"
                className="dock-dot-btn"
                aria-expanded={popover === 'palette'}
                aria-label="Switch accent palette"
                onClick={() => setPopover(prev => (prev === 'palette' ? null : 'palette'))}
              >
                <span className="swatch-dot" style={{ background: 'var(--accent, #efb96f)' }} />
              </button>
            </nav>
          </div>
        </>
      )}

      <ProjectLibrary
        papers={papers}
        setPapers={setPapers}
        onCreate={folder => void createProject(folder)}
        open={finderOpen}
        onOpenChange={setFinderOpen}
        initialTab={finderTab} initialQuery={finderSearch}
        hideLauncher
        externalLibrary={library}
        onLibraryChange={handleLibraryChange}
      />

      <DashboardModals
        activeModal={activeModal}
        onClose={() => setActiveModal(null)}
        system={system}
        papers={papers}
        stopHeartbeat={stopHeartbeat}
        refreshSystem={refreshSystem}
        onOpenEngineCheck={() => setEngineCheckOpen(true)}
        onFeedback={setFeedback}
        onError={setError}
        rebuildNotice={rebuildNotice}
        rebuildElapsedSec={rebuildElapsedSec}
        rebuildManualStatus={rebuildManualStatus}
        rebuildReloading={rebuildReloading}
        onStartRebuild={nextNotice => {
          setRebuildManualStatus('');
          setRebuildElapsedSec(0);
          setRebuildReloading(false);
          setRebuildNotice(nextNotice);
        }}
        onManualRefreshCheck={handleManualRefreshCheck}
        onUninstallRequested={() => setStopped(true)}
      />

      <GlobalSettingsModal
        open={settingsOpen || engineCheckOpen}
        initialTab="tex"
        engineCheckOnly={!settingsOpen && engineCheckOpen}
        onClose={() => {
          setSettingsOpen(false);
          setEngineCheckOpen(false);
          void refreshSystem();
        }}
        onEnginesSaved={() => {
          void refreshSystem();
        }}
        onStorageChanged={() => {
          void refreshSystem();
        }}
      />

      {dialog}
    </div>
  );
}
