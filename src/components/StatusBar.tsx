'use client';

import React, { useMemo } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  FileCode,
  ShieldCheck,
  Focus,
} from 'lucide-react';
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
    <footer className="w-full flex items-center justify-between px-3 text-[11px] select-none z-20">
      {/* Left side: File and Cursor */}
      <div className="flex items-center gap-3 min-w-0">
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
        <div className="flex items-center gap-1.5 text-slate-300 min-w-0">
          <FileCode size={12} className="text-emerald-400" />
          <span className="font-medium truncate">{activeFile}</span>
          {isModified ? (
            <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: 'var(--vq-warn, #efb96f)' }} title="Unsaved changes" />
          ) : (
            <span className="text-[10px] text-slate-500">Saved</span>
          )}
        </div>

        <div className="h-3 w-px bg-white/10 status-secondary-meta" />

        <div className="font-mono text-slate-300 whitespace-nowrap status-secondary-meta">
          Ln {cursorLine}, Col {cursorCol}
        </div>

        {words !== null && (
          <>
            <div className="h-3 w-px bg-white/10" />
            {onOpenWordCount ? (
              <button
                type="button"
                className="status-word-count"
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
                className="status-word-count"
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

        <div className="h-3 w-px bg-white/10 hidden sm:block status-secondary-meta" />

        <div className="font-mono text-slate-400 hidden sm:block whitespace-nowrap status-secondary-meta">
          Engine: <span className="text-slate-200">{engine}</span>
        </div>
      </div>

      {/* Right side: Compilation Status, Zen & Security */}
      <div className="flex items-center gap-2.5 flex-shrink-0">
        {compileStatus === 'compiling' ? (
          <div className="flex items-center gap-1 text-emerald-400 font-semibold animate-pulse">
            <RefreshCw size={11} className="animate-spin" />
            <span>Typesetting...</span>
          </div>
        ) : compileStatus === 'success' ? (
          <div className="flex items-center gap-1 text-slate-300 font-medium">
            <CheckCircle2 size={11} className="text-emerald-400" />
            <span title={compilerBanner}>Compiled with {compiledEngine || engine}{compiledEngine && compiledEngine !== engine ? ' · recompile to use selected engine' : ''}</span>
            {compileDurationMs ? (
              <span className="text-[10px] text-slate-400 font-mono">
                ({(compileDurationMs / 1000).toFixed(2)}s)
              </span>
            ) : null}
          </div>
        ) : compileStatus === 'error' ? (
          <button
            type="button"
            onClick={onOpenLog}
            className="flex items-center gap-1 text-rose-400 font-medium hover:underline cursor-pointer"
            title={errorMessage || 'Click to inspect compilation log'}
          >
            <AlertCircle size={11} />
            <span>Compilation failed (View log)</span>
          </button>
        ) : null}

        <div className="h-3 w-px bg-white/10 hidden md:block" />

        <div className="flex items-center gap-1 text-slate-400 hidden md:flex" title="Local compilation with restricted commands; not an OS sandbox">
          <ShieldCheck size={11} className="text-slate-400" />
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
            <Focus size={12} />
            <span>{zenMode ? 'Exit Zen' : 'Zen'}</span>
          </button>
        )}
      </div>
    </footer>
  );
};
