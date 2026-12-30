'use client';

import Link from 'next/link';
import { Mascot } from './Mascot';
import React, { useEffect, useState } from 'react';
import {
  Play,
  Download,
  FolderOpen,
  Plus,
  Table,
  Sigma,
  BarChart3,
  History,
  RotateCcw,
  Check,
  ChevronDown,
  Layers,
  FileText,
  RefreshCw,
  Cpu,
  Trash2,
  Search,
  SlidersHorizontal,
  Power,
  Settings,
  Columns2,
  FileCode2,
  Maximize2,
  Minimize2,
  BookCheck,
} from 'lucide-react';
import { Logo } from './Logo';
import { useOutsideDismiss } from './Dropdown';
import { ingestSystemStatus, startLiveStatusPolling, subscribeLiveStatus } from '@/lib/live-status';
import { FluidPillTrack } from './FluidPill';
import type { ProjectMetadata } from '@/lib/project-store';
import './editor/EditorQoL.css';

interface NavbarProps {
  onDashboard: () => Promise<void>;
  currentProject: ProjectMetadata | null;
  projects: ProjectMetadata[];
  onSelectProject: (id: string) => void;
  onNewProject: () => void;
  onDeleteProject: (project: ProjectMetadata) => void;
  engine: 'pdflatex' | 'xelatex' | 'lualatex';
  onChangeEngine: (engine: 'pdflatex' | 'xelatex' | 'lualatex') => void;
  onOpenVezquillSetup: () => void;
  onOpenBuildSettings: () => void;
  onOpenCommands: () => void;
  onCompile: () => void;
  isCompiling: boolean;
  onOpenTemplates: () => void;
  onOpenPaperTools: () => void;
  onOpenJournal: () => void;
  onOpenTableGen: () => void;
  onOpenVisualEditor: (kind: 'equation' | 'table' | 'figure') => void;
  onOpenSymbols: () => void;
  onOpenWordCount: () => void;
  onExportZip: () => void;
  onOpenSnapshots: () => void;
  onOpenAI: () => void;
  aiOpen: boolean;
  onResetDefault: () => void;
  canStopServer?: boolean;
  onStopServer?: () => Promise<void> | void;
  onOpenGlobalSettings?: () => void;
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  layout?: 'split' | 'editor' | 'pdf';
  onChangeLayout?: (mode: 'split' | 'editor' | 'pdf') => void;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  autoCompileActive?: boolean;
  autoCompilePaused?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentProject,
  projects,
  onSelectProject,
  onNewProject,
  onDeleteProject,
  engine,
  onChangeEngine,
  onOpenVezquillSetup,
  onOpenBuildSettings,
  onOpenCommands,
  onDashboard,
  onCompile,
  isCompiling,
  onOpenTemplates,
  onOpenJournal,
  onOpenPaperTools,
  onOpenTableGen,
  onOpenVisualEditor,
  onOpenSymbols,
  onOpenWordCount,
  onExportZip,
  onOpenSnapshots,
  onOpenAI,
  aiOpen,
  onResetDefault,
  canStopServer = false,
  onStopServer,
  onOpenGlobalSettings,
  layout = 'split',
  onChangeLayout,
  fullscreen = false,
  onToggleFullscreen,
  autoCompileActive = false,
  autoCompilePaused = false,
}) => {
  const [searchHint, setSearchHint] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setSearchHint(value => (value + 1) % 3), 2800);
    return () => clearInterval(timer);
  }, []);
  const [projectDropdown, setProjectDropdown] = useState(false);
  const [engineDropdown, setEngineDropdown] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const projectMenu = useOutsideDismiss<HTMLDivElement>(projectDropdown, () => setProjectDropdown(false));
  const engineMenu = useOutsideDismiss<HTMLDivElement>(engineDropdown, () => setEngineDropdown(false));
  const toolsMenu = useOutsideDismiss<HTMLDetailsElement>(toolsOpen, element => {
    element?.removeAttribute('open');
    setToolsOpen(false);
  });
  const [engineVersions, setEngineVersions] = useState<Record<string, string | null> | null>(null);
  useEffect(() => {
    const unsub = subscribeLiveStatus(next => {
      if (next.system.checked) setEngineVersions(next.system.engineVersions);
    });
    const stopPoll = startLiveStatusPolling();
    return () => { unsub(); stopPoll(); };
  }, []);
  useEffect(() => {
    let active = true;
    fetch('/api/system', { cache: 'no-store' })
      .then(res => res.json())
      .then(data => {
        if (active && data.ok) {
          setEngineVersions(data.engineVersions);
          ingestSystemStatus(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [engineDropdown]);

  return (
    <div className="vq-topbar-wrap select-none">
      <header className="workspace-topbar">
        {/* Left: Wordmark & Project selector (Explorer toggle lives permanently beside EditorTabs) */}
        <div className="vq-nav-left">
          <Link
            className="dashboard-brand-link"
            href="/"
            aria-label="Open local dashboard"
            title="Return to dashboard"
            onNavigate={event => {
              event.preventDefault();
              void onDashboard();
            }}
          >
            <Logo size="sm" />
          </Link>

          <div className="vq-divider" aria-hidden="true" />

          {/* Project Dropdown fused with Project & build settings */}
          <div className="vq-project-split">
          <div className="relative" ref={projectMenu}>
            <button
              type="button"
              onClick={() => setProjectDropdown(!projectDropdown)}
              aria-expanded={projectDropdown}
              title={currentProject?.name || 'Default Project'}
              className="vq-project-trigger"
            >
              <FolderOpen size={13} />
              <span className="truncate">{currentProject?.name || 'Default Project'}</span>
              {autoCompileActive && (
                <span
                  className="vq-auto-dot"
                  title={autoCompilePaused ? 'Auto-compile paused' : 'Auto-compile enabled'}
                  aria-label={autoCompilePaused ? 'Auto-compile paused' : 'Auto-compile enabled'}
                />
              )}
              <ChevronDown size={12} />
            </button>

            {projectDropdown && (
              <div
                className="project-menu absolute top-full left-0 mt-2 w-56 rounded-xl p-1 shadow-2xl z-50 flex flex-col gap-0.5 text-xs"
              >
                <div className="tools-menu-group-label">Projects</div>

                {projects.map(p => (
                  <div className="project-menu-row" key={p.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectProject(p.id);
                        setProjectDropdown(false);
                      }}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                        p.id === currentProject?.id
                          ? 'bg-emerald-500/15 text-emerald-300 font-semibold'
                          : ''
                      }`}
                    >
                      <span className="truncate">{p.name}</span>
                      {p.id === currentProject?.id && <Check size={12} />}
                    </button>
                    <button
                      type="button"
                      className="project-delete"
                      disabled={p.id === 'default'}
                      aria-label={`Delete project ${p.name}`}
                      title={
                        p.id === 'default'
                          ? 'The default workspace is kept as your home project'
                          : `Delete project ${p.name}`
                      }
                      onClick={() => {
                        setProjectDropdown(false);
                        onDeleteProject(p);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}

                <div className="tools-menu-divider" />

                <button
                  type="button"
                  onClick={() => {
                    setProjectDropdown(false);
                    onNewProject();
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg"
                >
                  <Plus size={13} className="text-emerald-400" />
                  <span>New Project</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className="vq-project-build-btn"
            onClick={onOpenBuildSettings}
            aria-label="Project & build settings"
            title="Build recipe, auto-compile and project name"
          >
            <SlidersHorizontal size={13} />
          </button>
          </div>
        </div>

        {/* Center: Search command pill + Compile & Engine group */}
        <div className="vq-nav-center">
          <button
            type="button"
            className="topbar-command"
            onClick={onOpenCommands}
            aria-label="Search commands and files"
            title="Search commands and files (Ctrl/Cmd + K or Ctrl/Cmd + Shift + P)"
          >
            <Search size={13} />
            <span className="search-mode-hint" key={searchHint}>
              {['Commands', 'Files', 'Project search'][searchHint]}
            </span>
            <kbd>⌘K</kbd>
          </button>

          <div className="compile-engine-group">
            <button
              type="button"
              onClick={onCompile}
              className="btn-primary"
              aria-label={isCompiling ? 'Cancel compilation' : 'Compile document'}
              title={isCompiling ? 'Cancel compilation' : 'Compile document (Ctrl + Enter)'}
            >
              {isCompiling ? (
                <RefreshCw size={13} className="animate-spin" />
              ) : (
                <Play size={12} fill="currentColor" />
              )}
            </button>

            <div className="relative" ref={engineMenu}>
              <button
                type="button"
                onClick={() => setEngineDropdown(!engineDropdown)}
                aria-expanded={engineDropdown}
                aria-label={`Compiler: ${engine}`}
                title={engineVersions?.[engine] || 'Select a LaTeX compiler'}
              >
                <Cpu size={12} />
                <span>{engine}</span>
                <ChevronDown size={11} />
              </button>

              {engineDropdown && (
                <div
                  className="vq-engine-menu absolute top-full left-0 mt-2 rounded-xl p-1 shadow-2xl z-50 flex flex-col gap-0.5 text-xs"
                  style={{ width: 224 }}
                >
                  <div className="tools-menu-group-label">TeX Engine</div>
                  {(['pdflatex', 'xelatex', 'lualatex'] as const).map(eng => (
                    <button
                      type="button"
                      key={eng}
                      disabled={isCompiling || engineVersions?.[eng] === null}
                      title={
                        engineVersions?.[eng] ||
                        (engineVersions
                          ? 'Compiler unavailable on this server'
                          : 'Checking installed compilers')
                      }
                      onClick={() => {
                        onChangeEngine(eng);
                        setEngineDropdown(false);
                      }}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left font-mono transition-colors ${
                        eng === engine ? 'bg-emerald-500/15 text-emerald-300 font-bold' : ''
                      }`}
                    >
                      <span>{eng}</span>
                      <span
                        style={{
                          fontSize: 10,
                          color: engineVersions?.[eng] ? 'var(--accent-text)' : 'var(--text-muted)',
                        }}
                      >
                        {engineVersions
                          ? engineVersions[eng]
                            ? 'Installed'
                            : 'Unavailable'
                          : 'Checking…'}
                      </span>
                      {eng === engine && <Check size={12} />}
                    </button>
                  ))}
                  <div className="tools-menu-divider" />
                  <button
                    type="button"
                    className="btn-secondary justify-center text-xs"
                    onClick={() => {
                      setEngineDropdown(false);
                      onOpenVezquillSetup();
                    }}
                  >
                    Set up or repair TeX
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Layout FluidPillTrack + Templates + Tools + History + Assist */}
        <div className="navbar-actions">
          {onChangeLayout && (
            <FluidPillTrack
              id="workbench-layout-switch"
              activeKey={layout}
              accent
              className="layout-switch"
              role="group"
              ariaLabel="Workspace layout"
            >
              {(
                [
                  { mode: 'editor', label: 'Editor', aria: 'Editor only', icon: <FileCode2 size={13} /> },
                  { mode: 'split', label: 'Split', aria: 'Split view', icon: <Columns2 size={13} /> },
                  { mode: 'pdf', label: 'PDF', aria: 'PDF only', icon: <FileText size={13} /> },
                ] as const
              ).map(item => (
                <button
                  type="button"
                  key={item.mode}
                  aria-label={item.aria}
                  aria-pressed={layout === item.mode}
                  title={item.aria}
                  onClick={() => onChangeLayout(item.mode)}
                >
                  {item.icon}
                  <span className="vq-btn-label">{item.label}</span>
                </button>
              ))}
            </FluidPillTrack>
          )}

          <button
            type="button"
            onClick={onOpenTemplates}
            className="vq-nav-pill-btn vq-templates-btn"
            aria-label="Templates"
            title="Document Templates Wizard"
          >
            <Layers size={13} />
            <span className="vq-btn-label">Templates</span>
          </button>

          <div className="vq-mob-r1-actions">
            <div className="vq-mob-r1-capsule">
              <details
                className="tools-menu"
                ref={toolsMenu}
                onToggle={e => setToolsOpen(e.currentTarget.open)}
              >
                <summary aria-label="Tools" aria-expanded={toolsOpen} title="Tools & actions">
                  <span className="vq-tools-label">Tools</span>
                  <ChevronDown size={12} />
                </summary>
                <div
                  className="tools-menu-panel"
                  onClick={e => {
                    if ((e.target as HTMLElement).closest('button')) {
                      e.currentTarget.closest('details')?.removeAttribute('open');
                      setToolsOpen(false);
                    }
                  }}
                >
                  <div className="tools-menu-group-label">Project</div>
                  <button type="button" onClick={onOpenBuildSettings}>
                    <SlidersHorizontal size={14} />
                    <span>Project &amp; build settings</span>
                  </button>
                  {onOpenGlobalSettings && (
                    <button type="button" onClick={onOpenGlobalSettings}>
                      <Settings size={14} />
                      <span>Global settings</span>
                    </button>
                  )}
                  <button type="button" onClick={onOpenCommands}>
                    <Search size={14} />
                    <span>Commands &amp; project search</span>
                  </button>
                  <button type="button" onClick={onExportZip}>
                    <Download size={14} />
                    <span>Export project ZIP</span>
                  </button>

                  <div className="tools-menu-divider" />
                  <div className="tools-menu-group-label">Writing &amp; insert</div>
                  <button type="button" onClick={onOpenPaperTools}>
                    <BookCheck size={14} />
                    <span>Paper tools</span>
                  </button>
                  <button type="button" onClick={onOpenJournal}>
                    <FileText size={14} />
                    <span>Journal templates &amp; submission check</span>
                  </button>
                  <button type="button" onClick={onOpenTableGen}>
                    <Table size={14} />
                    <span>Table generator</span>
                  </button>
                  <button type="button" onClick={() => onOpenVisualEditor('equation')}>
                    <Sigma size={14} />
                    <span>Visual equation &amp; matrix editor</span>
                  </button>
                  <button type="button" onClick={() => onOpenVisualEditor('table')}>
                    <Table size={14} />
                    <span>Edit table at cursor</span>
                  </button>
                  <button type="button" onClick={() => onOpenVisualEditor('figure')}>
                    <FileText size={14} />
                    <span>Edit figure at cursor</span>
                  </button>
                  <button type="button" onClick={onOpenSymbols}>
                    <Sigma size={14} />
                    <span>Symbols &amp; circuits</span>
                  </button>
                  <button type="button" onClick={onOpenWordCount}>
                    <BarChart3 size={14} />
                    <span>Word &amp; equation count</span>
                  </button>

                  <div className="tools-menu-divider" />
                  <div className="tools-menu-group-label">System</div>
                  <button type="button" onClick={onOpenVezquillSetup}>
                    <Cpu size={14} />
                    <span>Vezquill setup &amp; engine checks</span>
                  </button>

                  <div className="tools-menu-divider" />
                  <div className="tools-menu-group-label">Caution</div>
                  <button type="button" className="is-danger" onClick={onResetDefault}>
                    <RotateCcw size={14} />
                    <span>Reset welcome document</span>
                  </button>
                  {canStopServer && onStopServer && (
                    <button type="button" className="is-danger" onClick={() => void onStopServer()}>
                      <Power size={14} />
                      <span>Stop server</span>
                    </button>
                  )}
                </div>
              </details>

              <button
                type="button"
                onClick={onOpenSnapshots}
                className="vq-nav-icon-btn vq-history-btn"
                title="Snapshots & Version Rollback"
                aria-label="Version history"
              >
                <History size={15} />
              </button>

              {onToggleFullscreen && (
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className="vq-nav-icon-btn vq-fullscreen-btn"
                  aria-label={fullscreen ? 'Exit fullscreen' : 'Toggle fullscreen'}
                  aria-pressed={fullscreen}
                  title={fullscreen ? 'Exit fullscreen' : 'Toggle fullscreen'}
                >
                  {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                </button>
              )}
            </div>

            {/* AI Assistant Button */}
            <button
              type="button"
              onClick={onOpenAI}
              aria-expanded={aiOpen}
              aria-controls="vezquill-assist-panel"
              aria-label="Vezquill Assist"
              title="Toggle Vezquill Assist"
              className="assistant-launch-button"
            >
              <Mascot size={22} />
              <span className="vq-btn-label">Vezquill Assist</span>
            </button>
          </div>
        </div>
      </header>
    </div>
  );
};
