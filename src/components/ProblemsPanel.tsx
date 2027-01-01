'use client';
import { useState } from 'react';
import { AlertCircle, AlertTriangle, FileText, Sparkles } from 'lucide-react';
import type { CompileDiagnostic } from '@/lib/compile-diagnostics';
import './editor/EditorQoL.css';

export function ProblemsPanel({
  items,
  stale,
  onJump,
  onClose,
  onLog,
  filter: selectedFilter,
  onFixWithAssist,
}: {
  filter?: 'all' | 'error' | 'warning';
  items: CompileDiagnostic[];
  stale: boolean;
  onJump: (file: string, line: number, column?: number) => void;
  onClose: () => void;
  onLog: () => void;
  onFixWithAssist?: (item: CompileDiagnostic) => void;
}) {
  const [choice,setChoice]=useState({initial:selectedFilter,value:selectedFilter || 'all' as const});
  if(choice.initial!==selectedFilter)setChoice({initial:selectedFilter,value:selectedFilter||'all'});
  const activeFilter=choice.value;
  const visible = activeFilter === 'all' ? items : items.filter(item => item.severity === activeFilter);
  return <section className="problems-panel" aria-label="Problems">
    <div className="vq-win-chrome"><button type="button" onClick={onClose} className="vq-win-dot is-close" aria-label="Close Problems" title="Close Problems" /></div>
    <header><div className="vq-modal-head-leading"><strong>Problems <span>{items.length}</span></strong></div><div className="problems-filters" role="group" aria-label="Problem filters">{(['all', 'error', 'warning'] as const).map(value => <button type="button" key={value} aria-pressed={activeFilter === value} onClick={() => setChoice({initial:selectedFilter,value})}>{value === 'all' ? 'All' : value === 'error' ? 'Errors' : 'Warnings'}</button>)}</div><button type="button" onClick={onLog} className="btn-secondary problems-details-btn" aria-label="Compile details" title="Compile details"><FileText size={13} className="problems-details-icon" aria-hidden="true" /><span className="problems-details-label">Compile details</span></button></header>
    {stale && <p className="problems-note">Source changed since compilation. Compiler locations may have moved; recompile for current results.</p>}
    <div className="problems-list">{!visible.length ? <p>No {activeFilter === 'all' ? 'problems to display. Compile your document to check it.' : `${activeFilter}s to display.`}</p> : visible.map((item, index) => {
      const located = Boolean(item.file && item.line);
      return <div key={`${item.file}/${item.line}/${index}`} className={`problem-row problem-${item.severity}`}>
        <button
          type="button"
          className="problem-row-jump"
          onClick={() => located && onJump(item.file!, item.line!, item.column)}
          disabled={!located}
          title={located ? 'Jump to source' : 'No project source location recorded'}
        >
          {item.severity === 'error' ? <AlertCircle size={15} /> : item.severity === 'warning' ? <AlertTriangle size={15} /> : <FileText size={15} />}
          <span>{item.message}</span>
          <small>{item.file}{item.line ? `:${item.line}` : ''}</small>
        </button>
        {item.severity === 'error' && onFixWithAssist && (
          <button
            type="button"
            className="problem-fix-assist"
            onClick={() => onFixWithAssist(item)}
          >
            <Sparkles size={11} className="inline mr-1" />Fix with Assist
          </button>
        )}
      </div>;
    })}</div>
  </section>;
}
