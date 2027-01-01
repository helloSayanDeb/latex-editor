'use client';
import {Dropdown} from '../Dropdown';

import { Checkbox } from '../Checkbox';
import { useAppDialog } from '../AppDialog';
import { useBackdropDismiss, usePanelFocus } from './usePanelFocus';
import { escapeLatexText } from '@/lib/latex-text';
import React, { useState } from 'react';
import { Table, Check, Plus } from 'lucide-react';

interface TableGeneratorProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertTable: (latexCode: string) => void;
}

export const TableGenerator: React.FC<TableGeneratorProps> = ({
  isOpen,
  onClose,
  onInsertTable,
}) => {
  const [cols, setCols] = useState(3);
  const [useBooktabs, setUseBooktabs] = useState(true);
  const [alignments, setAlignments] = useState<('l' | 'c' | 'r')[]>(['l', 'c', 'c']);
  const [tableData, setTableData] = useState<string[][]>([
    ['Metric', 'Baseline', 'Proposed'],
    ['Accuracy', '84.2%', '93.7%'],
    ['Latency (ms)', '42.1', '18.4'],
  ]);
  const [caption, setCaption] = useState('Experimental Performance Comparison');
  const [label, setLabel] = useState('tab:comparison');
  const [dirty, setDirty] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { choose, dialog, isOpen: dialogOpen } = useAppDialog();

  const updateCell = (r: number, c: number, val: string) => {
    const copy = tableData.map(row => [...row]);
    if (!copy[r]) copy[r] = [];
    copy[r][c] = val;
    setTableData(copy);
    setDirty(true);
  };

  const addRow = () => {
    setTableData(prev => [...prev, new Array(cols).fill('')]);
    setDirty(true);
  };

  const addCol = () => {
    setCols(c => c + 1);
    setAlignments(prev => [...prev, 'c']);
    setTableData(prev => prev.map(row => [...row, '']));
    setDirty(true);
  };

  const generateLatex = (): string => {
    const alignStr = alignments.slice(0, cols).join(' ');
    let code = `\\begin{table}[h]\n\\centering\n`;
    code += `\\caption{${escapeLatexText(caption)}}\n`;
    code += `\\label{${label.replace(/[^a-zA-Z0-9:._-]/g, '-')}}\n`;
    code += `\\begin{tabular}{${alignStr}}\n`;

    if (useBooktabs) {
      code += `\\toprule\n`;
    } else {
      code += `\\hline\n`;
    }

    tableData.forEach((row, rIdx) => {
      const rowSlice = row.slice(0, cols);
      const rowStr = rowSlice.map((cell) => (rIdx === 0 ? `\\textbf{${escapeLatexText(cell)}}` : escapeLatexText(cell))).join(' & ');
      code += `${rowStr} \\\\\n`;

      if (rIdx === 0) {
        if (useBooktabs) {
          code += `\\midrule\n`;
        } else {
          code += `\\hline\n`;
        }
      }
    });

    if (useBooktabs) {
      code += `\\bottomrule\n`;
    } else {
      code += `\\hline\n`;
    }

    code += `\\end{tabular}\n\\end{table}\n`;
    return code;
  };

  const handleInsert = () => {
    onInsertTable(generateLatex());
    setDirty(false);
    onClose();
  };

  const attemptClose = async () => {
    if (confirming || dialogOpen) return;
    if (!dirty) {
      onClose();
      return;
    }
    setConfirming(true);
    try {
      const choice = await choose({
        title: 'Discard table edits?',
        message: 'You edited the table generator without inserting it. Insert or discard before closing?',
        choices: [
          { id: 'cancel', label: 'Keep editing', variant: 'secondary' },
          { id: 'discard', label: 'Discard', variant: 'danger' },
          { id: 'save', label: 'Insert & close', variant: 'primary' },
        ],
      });
      if (choice === 'discard') {
        setDirty(false);
        onClose();
      } else if (choice === 'save') {
        handleInsert();
      }
    } finally {
      setConfirming(false);
    }
  };

  const panelRef = usePanelFocus<HTMLDivElement>(isOpen, () => { void attemptClose(); }, confirming || dialogOpen);
  const backdropDismiss = useBackdropDismiss(() => { void attemptClose(); }, confirming || dialogOpen);

  if (!isOpen) return null;

  return (
    <div className="vq-modal-backdrop select-none" {...backdropDismiss}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Visual Table Generator"
        className="vq-modal-sheet flex flex-col w-full max-w-2xl overflow-hidden"
        style={{ maxHeight: '90vh' }}
      >
        {dialog}
        <div className="vq-win-chrome">
          <button type="button" onClick={() => { void attemptClose(); }} className="vq-win-dot is-close" aria-label="Close table generator" title="Close" />
        </div>
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="vq-modal-head-leading">
            <div className="flex items-center gap-2.5">
              <div className="vq-modal-icon-badge">
                <Table size={16} />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">Visual Table Generator</h2>
                <p className="text-xs text-slate-400">Design academic booktabs & standard tables</p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-4 text-xs">
          {/* Controls */}
          <div className="flex items-center gap-4 flex-wrap">
            <Checkbox checked={useBooktabs} onChange={v => { setUseBooktabs(v); setDirty(true); }}>
              <span className="text-slate-300 font-semibold">Use Booktabs (\toprule, \midrule)</span>
            </Checkbox>

            <button type="button" onClick={addRow} className="btn-secondary text-xs">
              <Plus size={13} />
              <span>Add Row</span>
            </button>
            <button type="button" onClick={addCol} className="btn-secondary text-xs">
              <Plus size={13} />
              <span>Add Column</span>
            </button>
          </div>

          {/* Grid Editor */}
          <div className="overflow-x-auto rounded-xl border border-white/10 p-2 bg-black/30">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr>
                  {alignments.slice(0, cols).map((align, cIdx) => (
                    <th key={cIdx} className="p-1">
                      <Dropdown label={'Column '+(cIdx+1)} value={align}
                        options={[{value:'l',label:'Left'},{value:'c',label:'Center'},{value:'r',label:'Right'}]}
                        onChange={value=>{
                          const copy=[...alignments];
                          copy[cIdx]=value as 'l'|'c'|'r';
                          setAlignments(copy);
                          setDirty(true);
                        }}/>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tableData.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {new Array(cols).fill(0).map((_, cIdx) => (
                      <td key={cIdx} className="p-1">
                        <input
                          id={`table-cell-${rIdx}-${cIdx}`}
                          name={`cell_${rIdx}_${cIdx}`}
                          aria-label={`Row ${rIdx + 1}, Column ${cIdx + 1}`}
                          type="text"
                          value={row[cIdx] || ''}
                          onChange={e => updateCell(rIdx, cIdx, e.target.value)}
                          placeholder={rIdx === 0 ? `Header ${cIdx + 1}` : `Val`}
                          className={`input-dark w-full py-1 px-2 text-xs ${
                            rIdx === 0 ? 'font-bold text-emerald-400' : ''
                          }`}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label htmlFor="table-gen-caption" className="flex flex-col gap-1">
              <span className="text-slate-300 font-semibold">Table Caption</span>
              <input
                id="table-gen-caption"
                name="tableCaption"
                type="text"
                value={caption}
                onChange={e => { setCaption(e.target.value); setDirty(true); }}
                className="input-dark"
              />
            </label>
            <label htmlFor="table-gen-label" className="flex flex-col gap-1">
              <span className="text-slate-300 font-semibold">Label (for \ref)</span>
              <input
                id="table-gen-label"
                name="tableLabel"
                type="text"
                value={label}
                onChange={e => { setLabel(e.target.value); setDirty(true); }}
                className="input-dark font-mono text-[11px]"
              />
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-3 border-t border-white/10">
          <button type="button" onClick={() => { setDirty(false); onClose(); }} className="btn-secondary text-xs">
            Cancel
          </button>
          <button type="button" onClick={handleInsert} className="btn-primary text-xs">
            <Check size={14} />
            <span>Insert Table at Cursor</span>
          </button>
        </div>
      </div>
    </div>
  );
};
