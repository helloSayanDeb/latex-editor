'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  FileCode,
  ShieldCheck,
  Focus,
  ChevronUp,
} from 'lucide-react';
import { useOutsideDismiss } from './Dropdown';
import { countLatex } from '@/lib/latex-text';
import './editor/EditorQoL.css';

interface StatusBarProps {
  activeFile: string;
  isModified: boolean;
  cursorLine: number;
  cursorCol: number;
  engine: string;
  compiledEngine?: string;
  compilerBanner?: string;
  compileStatus: 'idle' | 'compiling' | 'success' | 'error';
  compileDurationMs?: number;
  errorMessage?: string;
  onOpenLog?: () => void;
  snapshotCount?: number;
  problemCount?: number;
  problemsOpen?: boolean;
  onOpenProblems?: () => void;
  activeSource?: string;
  wordGoal?: number;
  onOpenWordCount?: () => void;
  zenMode?: boolean;
  onToggleZenMode?: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  activeFile,
  isModified,
  cursorLine,
  cursorCol,
  engine,
  compiledEngine,
  compilerBanner,
  compileStatus,
  compileDurationMs,
  errorMessage,
  onOpenLog,
  problemCount = 0,
  problemsOpen = false,
  onOpenProblems,
  activeSource,
  wordGoal,
  onOpenWordCount,
  zenMode = false,
  onToggleZenMode,
}) => {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [statusToast, setStatusToast] = useState<{ id: number; text: string } | null>(null);
  const detailsRef = useOutsideDismiss<HTMLDivElement>(detailsOpen, () => setDetailsOpen(false));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onToast = (ev: Event) => {
      const detail = (ev as CustomEvent<{ text?: string }>).detail;
      const text = typeof detail?.text === 'string' ? detail.text.trim() : '';
      if (!text) return;
      setStatusToast({ id: Date.now(), text });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setStatusToast(null), 3200);
    };
    window.addEventListener('vezquill:status-toast', onToast);
    return () => {
      window.removeEventListener('vezquill:status-toast', onToast);
      if (timer) clearTimeout(timer);
    };
  }, []);
  const words = useMemo(
    () => (typeof activeSource === 'string' ? countLatex(activeSource).words : null),
    [activeSource]
  );

  const hasGoal = typeof wordGoal === 'number' && Number.isFinite(wordGoal) && wordGoal > 0;
  const wordLabel =
    words === null
      ? ''
      : hasGoal
      ? `${words.toLocaleString('en-US')} / ${wordGoal!.toLocaleString('en-US')} words`
      : `${words.toLocaleString('en-US')} ${words === 1 ? 'word' : 'words'}`;
  const progressPct =
    words !== null && hasGoal ? Math.min(100, Math.round((words / wordGoal!) * 100)) : 0;

  return (
    <footer className={`w-full flex items-center justify-between px-3 text-[11px] select-none z-20 vq-status-bar${statusToast ? ' has-status-toast' : ''}`}>
      {/* Left side: File and Cursor */}
      <div className="vq-status-left flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenProblems}
          aria-expanded={problemsOpen}
          aria-label={`Problems: ${problemCount}`}
          className="status-problems"
        >
          <AlertCircle size={12} />
          <span>{problemCount} {problemCount === 1 ? 'problem' : 'problems'}</span>
        </button>
        <div className="vq-status-file flex items-center gap-1.5 text-slate-300 min-w-0">
          <FileCode size={12} className="text-emerald-400 shrink-0" />
          <span className="font-medium truncate">{activeFile}</span>
          {isModified ? (
            <span className="w-2 h-2 rounded-full animate-pulse shrink-0" style={{ background: 'var(--vq-warn, #efb96f)' }} title="Unsaved changes" />
          ) : (
            <span className="text-[10px] text-slate-500 status-desktop-meta">Saved</span>
          )}
        </div>

        <div className="h-3 w-px bg-white/10 status-desktop-meta" />

        <div className="font-mono text-slate-300 whitespace-nowrap status-desktop-meta">
          Ln {cursorLine}, Col {cursorCol}
        </div>

        {words !== null && (
          <>
            <div className="h-3 w-px bg-white/10 status-desktop-meta" />
            {onOpenWordCount ? (
              <button
                type="button"
                className="status-word-count status-desktop-meta"
                onClick={onOpenWordCount}
                aria-label={hasGoal ? `Word count: ${wordLabel} (${progressPct}% of target)` : `Word count: ${wordLabel}`}
                title="View word and equation count"
              >
                <span>{wordLabel}</span>
                {hasGoal && (
                  <span className="status-word-goal-track" aria-hidden="true">
                    <span className="status-word-goal-fill" style={{ width: `${progressPct}%` }} />
                  </span>
                )}
              </button>
            ) : (
              <span
                className="status-word-count status-desktop-meta"
                aria-label={hasGoal ? `Word count: ${wordLabel} (${progressPct}% of target)` : `Word count: ${wordLabel}`}
              >
                <span>{wordLabel}</span>
                {hasGoal && (
                  <span className="status-word-goal-track" aria-hidden="true">
                    <span className="status-word-goal-fill" style={{ width: `${progressPct}%` }} />
                  </span>
                )}
              </span>
            )}
          </>
        )}

        <div className="h-3 w-px bg-white/10 status-wide-meta" />

        <div className="font-mono text-slate-400 whitespace-nowrap status-wide-meta">
          Engine: <span className="text-slate-200">{engine}</span>
        </div>
      </div>

      {/* Center: Slide-up status toast (desktop empty middle / mobile brief bottom overlay) */}
      {statusToast && (
        <div key={statusToast.id} className="vq-status-toast" role="status" aria-live="polite">
          <Check size={12} aria-hidden="true" />
          <span>{statusToast.text}</span>
        </div>
      )}

      {/* Right side: Compilation Status, Zen, Details Toggle & Security */}
      <div className="vq-status-right flex items-center gap-2 flex-shrink-0">
        {compileStatus === 'compiling' ? (
          <div className="flex items-center gap-1 text-emerald-400 font-semibold animate-pulse whitespace-nowrap">
            <RefreshCw size={11} className="animate-spin shrink-0" />
            <span className="status-compile-label">Typesetting...</span>
          </div>
        ) : compileStatus === 'success' ? (
          <div className="flex items-center gap-1 text-slate-300 font-medium whitespace-nowrap">
            <CheckCircle2 size={11} className="text-emerald-400 shrink-0" />
            <span className="status-compile-label" title={compilerBanner}>
              Compiled with {compiledEngine || engine}{compiledEngine && compiledEngine !== engine ? ' · recompile to use selected engine' : ''}
            </span>
            {compileDurationMs ? (
              <span className="text-[10px] text-slate-400 font-mono whitespace-nowrap">
                ({(compileDurationMs / 1000).toFixed(2)}s)
              </span>
            ) : null}
          </div>
        ) : compileStatus === 'error' ? (
          <button
            type="button"
            onClick={onOpenLog}
            className="flex items-center gap-1 text-rose-400 font-medium hover:underline cursor-pointer whitespace-nowrap"
            title={errorMessage || 'Click to inspect compilation log'}
          >
            <AlertCircle size={11} className="shrink-0" />
            <span className="status-compile-label">Compilation failed (View log)</span>
            <span className="status-compile-short">Failed</span>
          </button>
        ) : null}

        <div className="h-3 w-px bg-white/10 status-wide-meta" />

        <div className="flex items-center gap-1 text-slate-400 whitespace-nowrap status-wide-meta" title="Local compilation with restricted commands; not an OS sandbox">
          <ShieldCheck size={11} className="text-slate-400 shrink-0" />
          <span>Local compilation</span>
        </div>

        {onToggleZenMode && (
          <button
            type="button"
            className="status-zen-toggle"
            aria-pressed={zenMode}
            onClick={onToggleZenMode}
            title="Toggle Zen mode (Alt+Shift+Z)"
          >
            <Focus size={12} className="shrink-0" />
            <span className="status-zen-label">{zenMode ? 'Exit Zen' : 'Zen'}</span>
          </button>
        )}

        <div className="status-details-wrap" ref={detailsRef}>
          <button
            type="button"
            className="status-details-btn"
            aria-label="Status details"
            aria-expanded={detailsOpen}
            title="Show cursor, word count, engine, and compile details"
            onClick={() => setDetailsOpen(v => !v)}
          >
            <ChevronUp size={13} className={detailsOpen ? 'is-open' : ''} />
          </button>

          {detailsOpen && (
            <div className="status-details-popover" role="dialog" aria-label="Workspace status details">
              <div className="vq-win-chrome">
                <button
                  type="button"
                  className="vq-win-dot is-close"
                  aria-label="Close status details"
                  title="Close"
                  onClick={() => setDetailsOpen(false)}
                />
              </div>
              <div className="status-details-head">
                <div className="vq-modal-head-leading">
                  <strong>Workspace status</strong>
                </div>
              </div>
              <dl className="status-details-grid">
                <dt>File</dt>
                <dd>{activeFile} · {isModified ? 'Unsaved' : 'Saved'}</dd>
                <dt>Cursor</dt>
                <dd>Ln {cursorLine}, Col {cursorCol}</dd>
                {words !== null && (
                  <>
                    <dt>Words</dt>
                    <dd>
                      {onOpenWordCount ? (
                        <button
                          type="button"
                          className="status-details-link"
                          onClick={() => {
                            setDetailsOpen(false);
                            onOpenWordCount();
                          }}
                        >
                          {wordLabel}{hasGoal ? ` (${progressPct}%)` : ''}
                        </button>
                      ) : (
                        wordLabel
                      )}
                    </dd>
                  </>
                )}
                <dt>Engine</dt>
                <dd className="font-mono">{engine}</dd>
                <dt>Build</dt>
                <dd>
                  {compileStatus === 'compiling'
                    ? 'Typesetting…'
                    : compileStatus === 'success'
                    ? `Compiled with ${compiledEngine || engine}${compileDurationMs ? ` (${(compileDurationMs / 1000).toFixed(2)}s)` : ''}`
                    : compileStatus === 'error'
                    ? (
                      <button
                        type="button"
                        className="status-details-link is-error"
                        onClick={() => {
                          setDetailsOpen(false);
                          onOpenLog?.();
                        }}
                      >
                        Compilation failed (View log)
                      </button>
                    )
                    : 'Not compiled yet'}
                </dd>
                <dt>Security</dt>
                <dd>Local compilation (restricted commands)</dd>
              </dl>
              {onToggleZenMode && (
                <button
                  type="button"
                  className="btn-secondary status-details-zen"
                  onClick={() => {
                    onToggleZenMode();
                    setDetailsOpen(false);
                  }}
                >
                  <Focus size={13} />
                  <span>{zenMode ? 'Exit Zen mode' : 'Enter Zen mode'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </footer>
  );
};
