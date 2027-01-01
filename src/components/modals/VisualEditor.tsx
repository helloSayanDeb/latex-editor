'use client';
import NextImage from 'next/image';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Minus, Eye, Code2 } from 'lucide-react';
import katex from 'katex';
import { Dropdown } from '../Dropdown';
import { useAppDialog } from '../AppDialog';
import { useBackdropDismiss } from './usePanelFocus';
import { ModalWindowControls } from './ModalWindowControls';
import { environmentAt, parseTabular, splitCells, tableLatex, matrixLatex, parseFigure, figureLatex, type FigureOptions, type Region } from '@/lib/visual-latex';
export type VisualTarget = { kind: 'equation' | 'table' | 'figure'; source: string; cursor: number; file: string; project: string; files: Record<string,string> };
export function VisualEditor({ target, onClose, onApply }: { target: VisualTarget; onClose: () => void; onApply: (from: number, to: number, code: string) => void }) {
  useEffect(() => { const previous = document.activeElement as HTMLElement | null; return () => { if (previous?.isConnected) previous.focus(); }; }, []);
  const initial = useMemo<{ region: Region | null; error: string; cells?: string[][]; columns?: string; booktabs?: boolean; figure?: FigureOptions }>(() => {
    const names = target.kind === 'table' ? ['tabular'] : target.kind === 'figure' ? ['figure'] : ['pmatrix','bmatrix','Bmatrix','vmatrix','Vmatrix','matrix','equation','equation*','align','align*'];
    const region = environmentAt(target.source, target.cursor, names);
    try {
      if (target.kind === 'table' && region) return { region, ...parseTabular(region.text), error: '' };
      if (target.kind === 'figure' && region) return { region, figure: parseFigure(region.text), error: '' };
      if (target.kind === 'equation' && region && /matrix$/.test(region.environment)) { const cells = splitCells(region.text.replace(/^\\begin\{[^}]+\}|\\end\{[^}]+\}$/g, '')); matrixLatex(cells, region.environment); return { region, cells, error: '' }; }
      return { region, error: '' };
    } catch (problem) { return { region, error: (problem as Error).message }; }
  }, [target]);
  const initialCells = useMemo(() => (initial.cells?.length ? initial.cells : [['a','b'],['c','d']]), [initial.cells]);
  const initialColumns = initial.columns || 'cc';
  const initialBooktabs = initial.booktabs || false;
  const initialMatrix = initial.region?.environment.includes('matrix') ?? true;
  const initialEnvironment = initial.region?.environment.includes('matrix') ? initial.region.environment : 'pmatrix';
  const initialEquation = initial.region && !initial.region.environment.includes('matrix') ? initial.region.text.replace(/^\\begin\{[^}]+\}|\\end\{[^}]+\}$/g, '').trim() : 'E = mc^2';
  const initialFigure = useMemo<FigureOptions>(() => initial.figure || { path: Object.keys(target.files).find(file => /\.(png|jpg|jpeg|pdf)$/i.test(file)) || '', width: 80, caption: '', label: '', placement: 'htbp' }, [initial.figure, target.files]);
  const [cells, setCells] = useState<string[][]>(initialCells);
  const [columns, setColumns] = useState(initialColumns);
  const [booktabs, setBooktabs] = useState(initialBooktabs);
  const [matrix, setMatrix] = useState(initialMatrix);
  const [environment, setEnvironment] = useState(initialEnvironment);
  const [equation, setEquation] = useState(initialEquation);
  const [figure, setFigure] = useState<FigureOptions>(initialFigure);
  const [error, setError] = useState(initial.error);
  const [confirming, setConfirming] = useState(false);
  const { choose, dialog, isOpen: dialogOpen } = useAppDialog();
  const dirty = useMemo(() => (
    JSON.stringify(cells) !== JSON.stringify(initialCells) ||
    columns !== initialColumns ||
    booktabs !== initialBooktabs ||
    matrix !== initialMatrix ||
    environment !== initialEnvironment ||
    equation !== initialEquation ||
    JSON.stringify(figure) !== JSON.stringify(initialFigure)
  ), [cells, initialCells, columns, initialColumns, booktabs, initialBooktabs, matrix, initialMatrix, environment, initialEnvironment, equation, initialEquation, figure, initialFigure]);
  const generated = useMemo(() => {
    try {
      if (target.kind === 'table') return { code: tableLatex(cells, columns, booktabs), error: '' };
      if (target.kind === 'figure') return { code: figureLatex(figure), error: '' };
      return { code: matrix ? matrixLatex(cells, environment) : `\\begin{${initial.region && /^(align|equation)/.test(initial.region.environment) ? initial.region.environment : 'equation'}}\n${equation}\n\\end{${initial.region && /^(align|equation)/.test(initial.region.environment) ? initial.region.environment : 'equation'}}`, error: '' };
    } catch (problem) { return { code: '', error: (problem as Error).message }; }
  }, [cells, columns, booktabs, target.kind, figure, matrix, environment, equation, initial.region]);
  const math = matrix ? matrixLatex(cells, environment) : equation;
  let preview = ''; try { preview = katex.renderToString(math, { displayMode: true, throwOnError: false, trust: false, maxExpand: 500, maxSize: 10 }); } catch { /* LaTeX source remains visible. */ }
  const changeSize = (rows: number, cols: number) => { if (rows < 1 || rows > (target.kind === 'table' ? 30 : 12) || cols < 1 || cols > 12) return; if (cols !== cells[0].length) setColumns(columns.replace(/[| ]/g, '').slice(0,cols).padEnd(cols,'c')); setCells(Array.from({ length: rows }, (_,r) => Array.from({ length: cols }, (_,c) => cells[r]?.[c] || ''))); };
  const canApply = !Boolean(initial.error || generated.error) && Boolean(generated.code);
  const attemptClose = async () => {
    if (confirming || dialogOpen) return;
    if (!dirty) { onClose(); return; }
    setConfirming(true);
    try {
      const choice = await choose({
        title: 'Discard visual edits?',
        message: 'You have unapplied edits in the Visual Studio. Apply or discard them before closing?',
        choices: [
          { id: 'cancel', label: 'Keep editing', variant: 'secondary' },
          { id: 'discard', label: 'Discard', variant: 'danger' },
          ...(canApply ? [{ id: 'save', label: initial.region ? 'Apply & close' : 'Insert & close', variant: 'primary' as const }] : []),
        ],
      });
      if (choice === 'discard') onClose();
      else if (choice === 'save') {
        try { onApply(initial.region?.from ?? target.cursor, initial.region?.to ?? target.cursor, generated.code); }
        catch (problem) { setError((problem as Error).message); }
      }
    } finally {
      setConfirming(false);
    }
  };
  const [expanded, setExpanded] = useState(false);
  const backdropDismiss = useBackdropDismiss(() => { void attemptClose(); }, confirming || dialogOpen);
  return createPortal(<div className="visual-backdrop" {...backdropDismiss}><section className={`visual-editor${expanded ? ' is-modal-expanded' : ''}`} role="dialog" aria-modal="true" aria-labelledby="visual-title" onKeyDown={event => {
    if (confirming || dialogOpen || (event.target as HTMLElement).closest('dialog')) { event.stopPropagation(); return; }
    if (event.key === 'Escape') { event.stopPropagation(); void attemptClose(); }
    if (event.key === 'Tab') { const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled)')].filter(item => item.tabIndex >= 0 && item.getClientRects().length); if (!controls.length) return; if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); } else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); } }
  }}>
    {dialog}
    <div className="vq-win-chrome"><ModalWindowControls onClose={() => { void attemptClose(); }} closeLabel="Close visual editor" expandable expanded={expanded} onToggleExpand={() => setExpanded(v => !v)} /></div>
    <header><div className="vq-modal-head-leading"><div><span className="studio-eyebrow">VISUAL STUDIO · {target.file}</span><h2 id="visual-title">{initial.region ? 'Edit' : 'Create'} {target.kind === 'equation' ? 'equation or matrix' : target.kind}</h2></div></div></header>
    <div className="visual-columns"><div className="visual-controls">
      {initial.error ? <p role="alert" className="workspace-error">{initial.error} Nothing will be replaced.</p> : <>
      {target.kind === 'equation' && <><div className="layout-switch"><button aria-pressed={!matrix} onClick={() => setMatrix(false)}>Equation</button><button aria-pressed={matrix} onClick={() => setMatrix(true)}>Matrix</button></div>{!matrix && <><label>LaTeX expression<textarea className="input-dark" rows={5} value={equation} onChange={event => setEquation(event.target.value)}/></label><div className="formula-parts">{[['Fraction','\\frac{a}{b}'],['Root','\\sqrt{x}'],['Sum','\\sum_{i=1}^{n} x_i'],['Integral','\\int_a^b f(x)\\,dx']].map(([label,code]) => <button className="btn-secondary" key={label} onClick={() => setEquation(value => value + ' ' + code)}>{label}</button>)}</div></>}</>}
      {(target.kind === 'table' || (target.kind === 'equation' && matrix)) && <><div className="grid-size-controls"><span>{cells.length} rows × {cells[0].length} columns</span><button className="btn-icon" aria-label="Add row" onClick={() => changeSize(cells.length + 1, cells[0].length)}><Plus size={14}/></button><button className="btn-icon" aria-label="Remove row" onClick={() => changeSize(cells.length - 1, cells[0].length)}><Minus size={14}/></button><button className="btn-secondary" onClick={() => changeSize(cells.length, cells[0].length + 1)}>+ Column</button><button className="btn-secondary" onClick={() => changeSize(cells.length, cells[0].length - 1)}>− Column</button></div><div className="visual-cell-grid" style={{ gridTemplateColumns: `repeat(${cells[0].length}, minmax(60px,1fr))` }}>{cells.flatMap((row,r) => row.map((value,c) => <input key={`${r}/${c}`} className="input-dark" aria-label={`Row ${r+1} column ${c+1}`} value={value} onChange={event => setCells(previous => previous.map((line,i) => i === r ? line.map((cell,j) => j === c ? event.target.value : cell) : line))}/>))}</div><p>Cells contain LaTeX. Use \&amp; for a literal ampersand.</p>{target.kind === 'table' ? <><label>Column alignment (l, c, r; optional |)<input className="input-dark" value={columns} onChange={event => setColumns(event.target.value)}/></label><button className="btn-secondary" aria-pressed={booktabs} onClick={() => setBooktabs(value => !value)}>Booktabs rules: {booktabs ? 'on' : 'off'}</button></> : <Dropdown label="Matrix delimiters" value={environment} options={['pmatrix','bmatrix','Bmatrix','vmatrix','Vmatrix','matrix'].map(value => ({ value, label: value }))} onChange={setEnvironment}/>}</>}
      {target.kind === 'figure' && <><Dropdown label="Project image" value={figure.path} options={Object.keys(target.files).filter(file => /\.(png|jpg|jpeg|pdf)$/i.test(file)).map(value => ({ value, label: value }))} onChange={path => setFigure(value => ({ ...value, path }))}/><label>Image path<input className="input-dark" value={figure.path} onChange={event => setFigure(value => ({ ...value, path: event.target.value }))}/></label><label>Width · {figure.natural ? 'natural image size' : figure.width + '%'}<input aria-label="Figure width" type="range" min={10} max={100} value={figure.width} onChange={event => setFigure(value => ({ ...value, width: Number(event.target.value), natural: false }))}/></label><label>Caption (plain text)<input className="input-dark" value={figure.caption} onChange={event => setFigure(value => ({ ...value, caption: event.target.value }))}/></label><label>Label<input className="input-dark" value={figure.label} onChange={event => setFigure(value => ({ ...value, label: event.target.value }))}/></label><label>Placement (blank keeps class default)<input className="input-dark" value={figure.placement} onChange={event => setFigure(value => ({ ...value, placement: event.target.value }))}/></label></>}
      </>}{(error || generated.error) && <p role="alert">{error || generated.error}</p>}
    </div><div className="visual-preview"><h3><Eye size={15}/>Preview</h3>{target.kind === 'equation' ? <div className="math-preview" dangerouslySetInnerHTML={{ __html: preview }}/> : target.kind === 'table' ? <div className="table-preview"><table><tbody>{cells.map((row,r) => <tr key={r}>{row.map((cell,c) => <td key={c}>{cell}</td>)}</tr>)}</tbody></table></div> : <div className="figure-preview">{target.files[figure.path]?.startsWith('data:image/') ? <NextImage unoptimized width={0} height={0} alt="Figure preview" src={target.files[figure.path]} style={{ height:'auto', width: figure.natural ? 'auto' : `${figure.width}%`, maxWidth: '100%' }}/> : <p>Image/PDF preview is unavailable. The path and LaTeX remain editable.</p>}<p>{figure.caption}</p></div>}<h3><Code2 size={15}/>Generated LaTeX</h3><pre>{generated.code}</pre><p>Requires {target.kind === 'figure' ? 'graphicx' : target.kind === 'table' && booktabs ? 'booktabs' : 'amsmath for matrix environments'}. Changes are one undoable source edit.</p></div></div>
    <footer><span>{initial.region ? 'Replaces the structure at your cursor; surrounding source is preserved.' : 'Inserts at your cursor.'}</span><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={Boolean(initial.error || generated.error) || !generated.code} onClick={() => { try { onApply(initial.region?.from ?? target.cursor, initial.region?.to ?? target.cursor, generated.code); } catch (problem) { setError((problem as Error).message); } }}>{initial.region ? 'Apply changes' : 'Insert LaTeX'}</button></footer>
  </section></div>, document.body);
}
