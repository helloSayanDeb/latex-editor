'use client';
import { ModalWindowControls } from './ModalWindowControls';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Upload, Check, AlertTriangle } from 'lucide-react';
import { unpackTemplate } from '@/lib/journal-template';
import type { PreflightItem } from '@/lib/submission-preflight';
import { useBackdropDismiss, usePanelFocus } from './usePanelFocus';
import { useAppDialog } from '../AppDialog';
import { Dropdown } from '../Dropdown';
export function JournalTemplates({ files, mainFile, engine, onClose, onImport, onJump }: { files: Record<string,string>; mainFile: string; engine: string; onClose:()=>void; onImport:(id:string)=>Promise<void>; onJump:(file:string,line:number)=>void }) {
  const reduced = useReducedMotion();
  const [imported,setImported] = useState<Record<string,string>|null>(null), [skipped,setSkipped] = useState<string[]>([]), [name,setName] = useState('Journal template'), [main,setMain] = useState(mainFile), [pickedFileName, setPickedFileName] = useState('');
  const [required,setRequired] = useState(''), [items,setItems] = useState<PreflightItem[]|null>(null), [busy,setBusy] = useState(false), [error,setError] = useState(''), [confirming,setConfirming] = useState(false);
  const [compiler,setCompiler]=useState(engine);
  const [profile,setProfile]=useState('');
  const { choose, dialog, isOpen: dialogOpen } = useAppDialog();
  const dirty = Boolean(imported !== null || main !== mainFile || compiler !== engine || required.trim() !== '' || profile.trim() !== '');
  const createImportedProject = async (): Promise<boolean> => {
    if (!imported || !name.trim()) return false;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, engine: compiler, mainFile: main, files: imported }) });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error);
      await onImport(value.id);
      onClose();
      return true;
    } catch (problem) {
      setError((problem as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const attemptClose = async () => {
    if (busy || confirming || dialogOpen) return;
    if (!dirty) {
      onClose();
      return;
    }
    setConfirming(true);
    try {
      const canCreate = Boolean(imported && name.trim());
      const choice = await choose({
        title: 'Discard template changes?',
        message: 'You have unsaved template or preflight edits. Save or discard them before closing?',
        choices: [
          { id: 'cancel', label: 'Keep editing', variant: 'secondary' },
          { id: 'discard', label: 'Discard', variant: 'danger' },
          ...(canCreate ? [{ id: 'save', label: 'Create project & close', variant: 'primary' as const }] : []),
        ],
      });
      if (choice === 'discard') onClose();
      else if (choice === 'save') await createImportedProject();
    } finally {
      setConfirming(false);
    }
  };
  const panel = usePanelFocus(true, () => { void attemptClose(); }, busy || confirming || dialogOpen);
  const backdropDismiss = useBackdropDismiss(() => { void attemptClose(); }, busy || confirming || dialogOpen);
  const [profiles,setProfiles]=useState<Record<string,{main:string;engine:string;required:string}>>(()=>{
    try { return JSON.parse(localStorage.getItem('vezquill-journal-presets')||'{}') || {}; } catch {return {};}
  });
  const source = imported || files;
  function saveProfile(remove=false){
    const key=profile.trim();
    if(!key)return;
    const next={...profiles,[key]:{main,engine:compiler,required}};
    if(remove)delete next[key];
    try {
      localStorage.setItem('vezquill-journal-presets',JSON.stringify(next));
      setProfiles(next); setError('');
      if(remove)setProfile('');
    } catch {setError('This browser could not save the preset.');}
  }
  function applyProfile(key:string){
    const preset=profiles[key];
    if(!preset)return;
    setProfile(key);setItems(null);setRequired(preset.required);setCompiler(preset.engine);
    if(Object.hasOwn(source,preset.main)){setMain(preset.main);setError('');}
    else setError('Select a main file. This template does not include '+preset.main);
  }
  async function inspect() { setBusy(true); setError(''); try { const response = await fetch('/api/templates/preflight',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({files:source,mainFile:main,required:required.split(/\r?\n/).map(item=>item.trim()).filter(Boolean)})}); const value = await response.json(); if (!response.ok) throw new Error(value.error); setItems(value.items); } catch (problem) { setError((problem as Error).message); } finally { setBusy(false); } }
  return createPortal(<div className="visual-backdrop" {...backdropDismiss}><motion.section className="journal-panel" role="dialog" aria-modal="true" aria-labelledby="journal-title" initial={reduced?false:{opacity:0,y:14,scale:.985}} animate={{opacity:1,y:0,scale:1}} ref={panel}>{dialog}<div className="vq-win-chrome"><ModalWindowControls onClose={()=>{void attemptClose();}} closeLabel="Close journal templates" disabled={busy} /></div><header><div className="vq-modal-head-leading"><div><span className="studio-eyebrow">TEMPLATE / SUBMISSION STUDIO</span><h2 id="journal-title">Prepare the next submission</h2><p>Import a journal ZIP from a source you trust. Compiling it runs its TeX instructions on your computer.</p></div></div></header>
    <div className="journal-columns"><div className="journal-controls"><label htmlFor="journal-zip-input" className="journal-upload vq-file-drop"><Upload size={22}/><strong>Bring your journal template</strong><span>ZIP · UTF-8 sources · up to 20 MB</span><span className="vq-file-picker-btn" aria-hidden="true">Choose ZIP archive</span><span className="vq-file-picker-meta">{pickedFileName || 'No archive selected'}</span><input id="journal-zip-input" name="journalZip" className="sr-only" aria-label="Journal template ZIP" type="file" accept=".zip,application/zip" disabled={busy} onChange={async event=>{const file=event.target.files?.[0];if(!file)return;setError('');setBusy(true);try{if(file.size>20*1024*1024)throw new Error('Choose a ZIP smaller than 20 MB.');const value=unpackTemplate(new Uint8Array(await file.arrayBuffer()));setImported(value.files);setSkipped(value.skipped);setPickedFileName(file.name);setMain(Object.keys(value.files).find(name=>/(^|\/)main\.tex$/.test(name))||Object.keys(value.files).find(name=>name.endsWith('.tex')&&value.files[name].includes('\\documentclass'))||Object.keys(value.files).find(name=>name.endsWith('.tex'))!);setItems(null);setName(file.name.replace(/\.zip$/i,''));}catch(problem){setError((problem as Error).message);}finally{setBusy(false);event.target.value='';}}}/></label>
    {imported&&<><p>Overleaf ZIP compatibility / {Object.keys(imported).filter(n=>n.endsWith('.tex')).length} TeX sources, {Object.keys(imported).filter(n=>n.endsWith('.bib')).length} bibliographies. {Object.values(imported).some(text=>text.includes('\\write18')||text.includes('{minted}'))?'Shell-dependent content detected. Review before compiling.':''} Confirm the main file and run submission preflight for missing assets and packages.</p><label htmlFor="journal-project-name">New project name<input id="journal-project-name" name="journalProjectName" className="input-dark" maxLength={100} value={name} onChange={event=>setName(event.target.value)}/></label><p>{Object.keys(imported).length} supported files ready. The existing project is preserved.</p>{skipped.length>0&&<details><summary>{skipped.length} unsupported files excluded</summary><pre>{skipped.join('\n')}</pre></details>}<button type="button" className="btn-secondary" disabled={busy} onClick={()=>{setImported(null);setPickedFileName('');setMain(mainFile);setItems(null);}}>Use current project instead</button></>}
    <details><summary>Journal presets</summary>
      <p>Save the main file, compiler and checklist in this browser. Manuscript contents are excluded.</p>
      {Object.keys(profiles).map(key=><button key={key} type="button" className="btn-secondary" onClick={()=>applyProfile(key)}>{key}</button>)}
      <label htmlFor="journal-preset-name">Preset name<input id="journal-preset-name" name="presetName" className="input-dark" maxLength={64} value={profile} onChange={e=>setProfile(e.target.value)}/></label>
      <button type="button" className="btn-secondary" disabled={!profile.trim()} onClick={()=>saveProfile()}>{Object.hasOwn(profiles,profile.trim())?'Update preset':'Save preset'}</button>
      {Object.hasOwn(profiles,profile.trim())&&<button type="button" className="btn-secondary" onClick={()=>saveProfile(true)}>Delete preset</button>}
    </details>
    <Dropdown label="Compiler for new project" value={compiler} options={['pdflatex','xelatex','lualatex'].map(value=>({value,label:value}))} onChange={setCompiler}/>
    <Dropdown label="Main source file" value={main} disabled={busy} options={Object.keys(source).filter(file=>file.endsWith('.tex')).map(file=>({value:file,label:file}))} onChange={value=>{setMain(value);setItems(null);}}/>
    <label htmlFor="journal-required-files">Required submission files <small>(one relative path per line)</small><textarea id="journal-required-files" name="requiredFiles" className="input-dark" rows={3} placeholder={'cover-letter.tex\nreferences.bib\nfigures/result.png'} value={required} onChange={event=>{setRequired(event.target.value);setItems(null);}}/></label>
    <button className="btn-secondary" disabled={busy} onClick={inspect}>{busy?'Working…':'Run submission preflight'}</button>
    {imported&&<button className="btn-primary" disabled={busy||!name.trim()} onClick={()=>{void createImportedProject();}}>Create project from template</button>}
    </div><div className="journal-results" aria-live="polite">{error&&<p role="alert" className="workspace-error">{error}</p>}{items?<><div className="journal-summary"><span>{items.filter(item=>item.state==='missing').length} missing</span><span>{items.filter(item=>item.state==='manual').length} to verify</span><span>{items.filter(item=>item.state==='available').length} available</span></div>{items.map((item,index)=><article key={index} data-state={item.state}><div>{item.state==='available'?<Check size={15}/>:<AlertTriangle size={15}/>}<strong>{item.name}</strong><small>{item.kind} · {item.state}</small></div><p>{item.detail}</p>{!imported&&item.file&&item.line&&<button className="btn-secondary" onClick={()=>{onJump(item.file!,item.line!);onClose();}}>{item.file}:{item.line} · Show source</button>}</article>)}{!items.length&&<p>No static dependencies were found.</p>}</>:<div className="journal-empty"><Check size={32}/><h3>A deliberate final check.</h3><p>Inspect class and package availability, referenced files, font declarations and your submission checklist.</p><p>Publisher ZIPs can contain custom packages. Review imported source before compiling.</p></div>}</div></div><footer>Preflight is a static check. Dynamic paths, journal rules and font shaping need manual review and a successful compile. No packages are installed automatically.</footer></motion.section></div>,document.body);
}
