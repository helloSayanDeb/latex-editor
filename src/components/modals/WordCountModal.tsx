'use client';

import React, { useEffect, useState } from 'react';
import { BarChart3, FileText, Sigma, Image as ImageIcon, Table } from 'lucide-react';
import { useBackdropDismiss, usePanelFocus } from './usePanelFocus';

interface WordCountModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentText: string;
}

interface Stats {
  words: number;
  characters: number;
  mathFormulas: number;
  figures: number;
  tables: number;
}

export const WordCountModal: React.FC<WordCountModalProps> = ({
  isOpen,
  onClose,
  documentText,
}) => {
  const [stats, setStats] = useState<Stats | null>(null);
  const [counted,setCounted]=useState<string|null>(null);
  const loading=counted!==documentText;
  const panelRef = usePanelFocus<HTMLDivElement>(isOpen, onClose);
  const backdropDismiss = useBackdropDismiss(onClose);

  useEffect(() => {
    if (!isOpen) return;

    let active = true;

    fetch('/api/wordcount', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: documentText }),
    })
      .then(res => res.json())
      .then(data => {
        if (active) {
          setStats(data);
          setCounted(documentText);
        }
      })
      .catch(() => {
        if (active) setCounted(documentText);
      });

    return () => {
      active = false;
    };
  }, [isOpen, documentText]);

  if (!isOpen) return null;

  return (
    <div className="vq-modal-backdrop select-none" {...backdropDismiss}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Academic Document Statistics"
        className="vq-modal-sheet flex flex-col w-full max-w-md overflow-hidden"
      >
        <div className="vq-win-chrome">
          <button
            type="button"
            onClick={onClose}
            className="vq-win-dot is-close"
            aria-label="Close document statistics"
            title="Close"
          />
        </div>
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="vq-modal-head-leading">
            <div className="flex items-center gap-2.5">
              <div className="vq-modal-icon-badge">
                <BarChart3 size={16} />
              </div>
              <h2 className="text-sm font-bold text-white">Academic Document Statistics</h2>
            </div>
          </div>
        </div>

        <div className="p-5 flex flex-col gap-3">
          {loading ? (
            <div className="py-8 text-center text-xs text-slate-400 animate-pulse">
              Analyzing LaTeX document tokens...
            </div>
          ) : stats ? (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="vq-stat-card is-accent">
                <FileText size={17} />
                <div>
                  <div className="text-lg font-bold text-white font-mono">{stats.words}</div>
                  <div className="text-[11px] text-slate-400">Total Words</div>
                </div>
              </div>

              <div className="vq-stat-card">
                <Sigma size={17} />
                <div>
                  <div className="text-lg font-bold text-white font-mono">{stats.mathFormulas}</div>
                  <div className="text-[11px] text-slate-400">Math Equations</div>
                </div>
              </div>

              <div className="vq-stat-card">
                <ImageIcon size={17} />
                <div>
                  <div className="text-lg font-bold text-white font-mono">{stats.figures}</div>
                  <div className="text-[11px] text-slate-400">Figures</div>
                </div>
              </div>

              <div className="vq-stat-card">
                <Table size={17} />
                <div>
                  <div className="text-lg font-bold text-white font-mono">{stats.tables}</div>
                  <div className="text-[11px] text-slate-400">Tables</div>
                </div>
              </div>

              <div className="col-span-2 vq-stat-card justify-between text-xs">
                <span className="text-slate-400">Characters (no spaces)</span>
                <span className="font-mono font-bold text-white">{stats.characters}</span>
              </div>
            </div>
          ) : null}
        </div>

        <div className="px-5 py-3.5 border-t border-white/10 flex justify-end">
          <button type="button" onClick={onClose} className="btn-primary text-xs">
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
