'use client';
import { useEffect, useRef, useState } from 'react';
import { RefreshCw, CheckCircle2, AlertTriangle } from 'lucide-react';
import { AccentPicker } from '../AccentPicker';
import { Dropdown } from '../Dropdown';
import { useBackdropDismiss } from './usePanelFocus';
type Engine = 'pdflatex' | 'xelatex' | 'lualatex';
type System = { platform: string; engineVersions: Record<Engine, string | null>; enginePaths: Record<Engine, string | null>; engineProblems?: Record<Engine, string | null>; tools?: Record<string, boolean>; settings?: { binDirectory?: string } };
async function loadSystem(signal?: AbortSignal): Promise<System> {
  const response = await fetch('/api/system', { cache: 'no-store', signal });
  if (!response.ok) throw new Error('Could not check TeX. Reload Vezquill and try again.');
  return response.json();
}
export function VezquillSetup({
  engine,
  onChoose,
  onClose,
  embedded = false,
}: {
  engine: Engine;
  onChoose: (engine: Engine) => void;
  onClose: () => void;
  embedded?: boolean;
}) {
  const [system, setSystem] = useState<System | null>(null);
  const [selection, setSelected] = useState<Engine | null>(null);
  const selected = selection || engine;
  const [directory, setDirectory] = useState('');
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('Checking installed engines…');
  const [verified, setVerified] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const backdropDismiss = useBackdropDismiss(onClose, busy || embedded);
  useEffect(() => {
    if (!embedded) panelRef.current?.focus({ preventScroll: true });
  }, [embedded]);
  async function refresh() {
    setBusy(true); setVerified(false); setMessage('Checking installed engines…');
    try {
      const result = await loadSystem(); setSystem(result); setDirectory(result.settings?.binDirectory || ''); setMessage('Detected does not mean verified. Run a compilation check below.');
    } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
  }
  useEffect(() => {
    const controller = new AbortController();
    loadSystem(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setSystem(result); setDirectory(result.settings?.binDirectory || ''); setBusy(false);
      setMessage('Detected does not mean verified. Run a compilation check below.');
    }).catch(error => { if (!controller.signal.aborted) { setMessage(error.message); setBusy(false); } });
    return () => controller.abort();
  }, []);
  async function verify(probe: 'minimal' | 'welcome') {
    setBusy(true); setVerified(false); setMessage('Compiling a test document. First-time Vezquill setup can take longer…');
    try {
      const response = await fetch('/api/system', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'verify', engine: selected, probe }) });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.log || result.error || 'Verification failed.');
      setVerified(true); setMessage(`Verified ${selected}: ${result.compiler}`);
    } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
  }
  async function configure() {
    setBusy(true);
    try {
      const response = await fetch('/api/system', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'configure', binDirectory: directory }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error);
      await refresh();
    } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
  }
  const body = <>
    {!embedded && <AccentPicker />}
    <Dropdown label="Project engine" value={selected} disabled={busy} onChange={value => { setSelected(value as Engine); setVerified(false); }} options={(['pdflatex', 'xelatex', 'lualatex'] as Engine[]).map(value => ({ value, label: value, detail: system ? (system.engineVersions[value] || 'Not detected — set up TeX below') : 'Checking…' }))} />
    <p className="vezquill-setup-path">{system?.enginePaths[selected] || 'No executable found for this engine.'}</p>
    {system?.engineProblems?.[selected] && <pre className="vezquill-setup-path">{system.engineProblems[selected]}</pre>}
    {system?.tools && <p className="vezquill-setup-path">Navigation: SyncTeX {system.tools.synctex ? 'detected' : 'missing — install the SyncTeX tool for source/PDF jumps'}. Bibliography: BibTeX {system.tools.bibtex ? 'detected' : 'missing'}, Biber {system.tools.biber ? 'detected' : 'missing'}.</p>}
    <div className="vezquill-setup-actions"><button type="button" className="btn-secondary" disabled={busy} onClick={refresh}><RefreshCw size={14} />Check again</button><button type="button" className="btn-primary" disabled={busy || !system?.engineVersions[selected]} onClick={() => verify('minimal')}>Verify engine</button><button type="button" className="btn-secondary" disabled={busy || !system?.engineVersions[selected]} onClick={() => verify('welcome')}>Check welcome packages</button></div>
    <details><summary>Install or repair a TeX distribution</summary>
      <p>Run Vezquill Setup to install a private compiler or use a TeX distribution already on this computer. Setup offers portable TeX Live{system?.platform === 'win32' ? ' and other options on supported Windows systems' : ' and TinyTeX'}.</p>
      <p>When setup finishes, select Check again. Package downloads require internet access.</p>
      <label htmlFor="setup-tex-bin-dir">Custom TeX bin directory<input id="setup-tex-bin-dir" name="texBinDirectory" value={directory} onChange={event => setDirectory(event.target.value)} placeholder={system?.platform === 'darwin' ? '/Library/TeX/texbin' : 'Absolute directory containing the TeX executables'} disabled={busy} /></label><button type="button" className="btn-secondary" disabled={busy} onClick={configure}>Save directory and check</button>
    </details>
    <div className="vezquill-setup-result" role="status">{verified ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}<pre>{message}</pre></div>
    <footer>{!embedded && <button type="button" className="btn-secondary" onClick={onClose}>Continue editing only</button>}<button type="button" className="btn-primary" disabled={busy || !verified} onClick={() => { onChoose(selected); if (embedded) { setMessage(`Default TeX engine set to ${selected}.`); } else { onClose(); } }}>Use {selected}</button></footer>
  </>;

  if (embedded) {
    return <div className="vezquill-setup-embedded">{body}</div>;
  }

  return <div className="vezquill-setup-backdrop" {...backdropDismiss}><section ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="vezquill-setup-title" className="vezquill-setup-panel" onKeyDown={event => {
    if (event.key === 'Escape' && !busy) onClose();
    if (event.key === 'Tab') {
      const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), summary, a[href]')];
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  }}>
    <div className="vq-win-chrome"><button type="button" className="vq-win-dot is-close" aria-label="Close Vezquill setup" title="Close" onClick={onClose} /></div>
    <header><div className="vq-modal-head-leading"><div><h2 id="vezquill-setup-title">Welcome to Vezquill</h2><p>Choose and verify your project’s TeX engine.</p></div></div></header>
    {body}
  </section></div>;
}
