'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, PackageSearch, RefreshCw, X } from 'lucide-react';
import { Dropdown } from '../Dropdown';
import { useBackdropDismiss } from './usePanelFocus';
type Lookup = { sizes?:Record<string,number>; token:string; distribution:string; matches:Record<string,string[]>; packages:string[]; note:string; command:string; packageArgumentPrefix?:string };
type BusyPhase = 'lookup' | 'refresh' | 'install';
type BusyState = { phase: BusyPhase; message: string; startedAt: number; elapsed: number };
function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
export function MissingPackages({ files, engine, onClose, onUpload, onInstalled, onSkip, dashboard=false }: {files:string[];engine:string;dashboard?:boolean;onSkip?:()=>void;onClose:()=>void;onUpload:()=>void;onInstalled:(files:string[])=>void}) {
  const [lookup,setLookup]=useState<Lookup|null>(null), [selected,setSelected]=useState<Record<string,string>>({});
  const [busyState,setBusyState]=useState<BusyState|null>(null),[error,setError]=useState('');
  const root=useRef<HTMLDivElement>(null);
  const progressRef=useRef<HTMLDivElement>(null);
  const mounted=useRef(false);
  const installed=useRef(onInstalled);
  const closeRef=useRef(onClose);
  const busyRef=useRef(false);
  const isBusy=Boolean(busyState);
  const backdropDismiss=useBackdropDismiss(onClose,isBusy);
  useEffect(()=>{busyRef.current=isBusy;},[isBusy]);
  useEffect(()=>{installed.current=onInstalled;},[onInstalled]);
  useEffect(()=>{closeRef.current=onClose;},[onClose]);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement|null;
    const initialTarget=root.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')||root.current;
    initialTarget?.focus();
    const key=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){
        if(event.defaultPrevented||root.current?.querySelector('.custom-select-menu,[aria-expanded="true"]'))return;
        if(!busyRef.current){event.preventDefault();closeRef.current();}
      }
      if(event.key==='Tab'){
        const list=Array.from(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled),[tabindex="0"]')||[]).filter(el=>el.getClientRects().length);
        if(!list.length){event.preventDefault();root.current?.focus({preventScroll:true});return;}
        const first=list[0],last=list.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&(document.activeElement===last||!root.current?.contains(document.activeElement))){event.preventDefault();first?.focus();}
      }
    };
    document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);previous?.focus();};
  },[]);
  useEffect(()=>{
    if(isBusy){
      if(!root.current?.contains(document.activeElement)||document.activeElement?.matches(':disabled')){
        root.current?.focus({preventScroll:true});
      }
      progressRef.current?.scrollIntoView({block:'nearest'});
      return;
    }
    if(document.activeElement===document.body||document.activeElement===root.current){
      (root.current?.querySelector<HTMLButtonElement>('footer .btn-primary:not(:disabled)')
        ||root.current?.querySelector<HTMLButtonElement>('footer button:not(:disabled)')
        ||root.current?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus();
    }
  },[isBusy]);
  const busyStartedAt=busyState?.startedAt;
  useEffect(()=>{
    if(!busyStartedAt)return;
    const timer=window.setInterval(()=>{
      setBusyState(current=>current?{...current,elapsed:Math.max(0,Math.floor((Date.now()-current.startedAt)/1000))}:null);
    },500);
    return()=>window.clearInterval(timer);
  },[busyStartedAt]);
  async function request(body:Record<string,unknown>) {
    const response=await fetch('/api/packages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const result=await response.json();if(!response.ok)throw new Error(result.error||'Package operation failed.');return result;
  }
  const find = useCallback(async (refresh = false) => {
    if(refresh&&!navigator.onLine){setError('Connect to the internet to refresh the package catalog.');return;}
    setBusyState({
      phase: refresh ? 'refresh' : 'lookup',
      message: refresh ? 'Refreshing package database...' : 'Searching for missing files...',
      startedAt: Date.now(),
      elapsed: 0,
    });
    setError('');
    setLookup(null);
    setSelected({});
    try {
      const search = (update: boolean): Promise<Lookup> =>
        request({action:'lookup', engine, files, refresh:update});
      let result = await search(refresh);
      if (navigator.onLine && !refresh && mounted.current && result.distribution === 'MiKTeX' &&
          Object.values(result.matches).some(ids => !ids.length)) {
        setBusyState(current => ({
          phase: 'refresh',
          message: 'Refreshing MiKTeX and searching again...',
          startedAt: current?.startedAt ?? Date.now(),
          elapsed: current?.elapsed ?? 0,
        }));
        try {
          result = await search(true);
        } catch (problem) {
          if (mounted.current) setError('Refresh failed. Showing local matches. ' + (problem as Error).message);
        }
      }
      if (!mounted.current) return;
      setLookup(result);
      setSelected(Object.fromEntries(Object.entries(result.matches).map(([file, ids]) =>
        [file, ids.length === 1 ? ids[0] : ''])));
    } catch (problem) {
      if (mounted.current) setError((problem as Error).message);
    } finally {
      if (mounted.current) setBusyState(null);
    }
  }, [engine, files]);

  useEffect(() => {
    try{if(localStorage.getItem('vezquill-manual-packages')==='1'&&!dashboard)return;}catch{}
    const timer = window.setTimeout(() => void find(), 0);
    return () => window.clearTimeout(timer);
  }, [find,dashboard]);

  const packages=[...new Set(Object.values(selected).filter(Boolean))];
  const size=packages.reduce((sum,id)=>sum+(lookup?.sizes?.[id]||0),0);
  async function install() {
    if(!lookup||!packages.length||isBusy)return;
    if(!navigator.onLine){setError('Reconnect to download packages.');return;}
    setBusyState({
      phase: 'install',
      message: 'Installing packages and their dependencies. This may take a few minutes…',
      startedAt: Date.now(),
      elapsed: 0,
    });
    setError('');
    try {
      await request({action:'install',token:lookup.token,packages,approved:true});
      if(mounted.current)installed.current(Object.keys(selected).filter(file=>packages.includes(selected[file])));
    } catch(problem){
      if(mounted.current){
        setError('Packages requested: '+packages.join(', ')+'\n\n'+(problem as Error).message);
        setLookup(null);
      }
    } finally {
      if(mounted.current)setBusyState(null);
    }
  }
  const phaseTitle = busyState?.phase === 'install'
    ? `Installing packages · ${lookup?.distribution || engine}`
    : busyState?.phase === 'refresh'
      ? `Refreshing catalog · ${lookup?.distribution || 'MiKTeX'}`
      : `Searching catalog · ${engine}`;
  const steps = busyState ? [
    {
      label: busyState.phase === 'refresh' ? 'Refresh database' : 'Search catalog',
      state: busyState.phase === 'install' ? 'done' : 'active',
    },
    {
      label: 'Download & install',
      state: busyState.phase === 'install' ? 'active' : 'pending',
    },
    {
      label: dashboard ? 'Verify' : 'Verify & compile',
      state: 'pending',
    },
  ] as const : [];
  return <div className="package-recovery-backdrop" {...backdropDismiss}>
    <div ref={root} tabIndex={-1} className="package-recovery glass-card" role="dialog" aria-modal="true" aria-labelledby="package-recovery-title" aria-busy={isBusy}>
      <header><div><PackageSearch size={23}/><h2 id="package-recovery-title">{dashboard?'Manage packages':'This document needs extra packages'}</h2></div><button className="btn-icon" aria-label="Close package installer" disabled={isBusy} onClick={onClose}><X size={18}/></button></header>
      <div className="package-recovery-body">
        {busyState&&<section ref={progressRef} className="package-recovery-progress-card" data-phase={busyState.phase} aria-label="Package operation progress">
          <div className="package-recovery-progress-head">
            <div className="package-recovery-progress-badge" aria-hidden="true">
              <svg viewBox="0 0 38 38" className="package-recovery-progress-ring" aria-hidden="true">
                <rect x="1" y="1" width="36" height="36" rx="9" className="package-recovery-progress-ring-track"/>
                <rect x="1" y="1" width="36" height="36" rx="9" pathLength={100} className="package-recovery-progress-ring-arc"/>
              </svg>
              {busyState.phase==='install'?<Download size={16}/>:busyState.phase==='refresh'?<RefreshCw size={16} className="package-recovery-spin"/>:<PackageSearch size={16}/>}
            </div>
            <div className="package-recovery-progress-copy">
              <span className="package-recovery-progress-eyebrow">{phaseTitle}</span>
              <p id="package-recovery-progress-status" role="status" aria-live="polite" className="package-recovery-progress">{busyState.message}</p>
            </div>
            <time className="package-recovery-elapsed" aria-label={`Elapsed time ${formatElapsed(busyState.elapsed)}`}>{formatElapsed(busyState.elapsed)}</time>
          </div>
          <div className="package-recovery-meter" role="progressbar" aria-label={busyState.message} aria-valuetext={busyState.message} aria-describedby="package-recovery-progress-status">
            <span className="package-recovery-meter-beam" aria-hidden="true"/>
            <span className="package-recovery-meter-glow" aria-hidden="true"/>
          </div>
          <div className="package-recovery-progress-foot">
            <ol className="package-recovery-steps" aria-hidden="true">
              {steps.map(step=><li key={step.label} data-state={step.state}>
                <span className="package-recovery-step-dot">{step.state==='done'&&<Check size={10}/>}</span>
                <span>{step.label}</span>
              </li>)}
            </ol>
            {busyState.phase==='install'&&packages.length>0?<div className="package-recovery-targets">
              {packages.map(id=><span key={id} className="package-recovery-target-pill"><code>{id}</code></span>)}
              {size>0&&packages.every(id=>lookup?.sizes?.[id])&&<small>~{(size/1024).toFixed(0)} KiB catalog</small>}
            </div>:<small className="package-recovery-progress-meta">{files.length} {files.length===1?'file':'files'} · {engine}</small>}
          </div>
        </section>}
        <p>The compiler is installed. These LaTeX support files are missing:</p>
        <ul>{files.map(file=><li key={file}><code>{file}</code></li>)}</ul>
        <p>Vezquill searches the package catalog for <strong>{engine}</strong>. Lookup may access its configured repository; installation only starts after you approve it.</p>
        {lookup&&<><p>{lookup.distribution} · {lookup.note}</p>{Object.entries(lookup.matches).map(([file,options])=><div className="package-recovery-file" key={file}>
          {options.length?<Dropdown label={file} value={selected[file]||''} onChange={value=>setSelected(current=>({...current,[file]:value}))} options={options.map(id=>({value:id,label:id}))} placeholder="Choose the package to install" disabled={isBusy}/>:<p><code>{file}</code> has no catalog match. Check the spelling or upload the original file from your template, then compile again.</p>}
        </div>)}{packages.length>0&&<p className="package-recovery-command"><code>{lookup.command} {packages.map(id=>(lookup.packageArgumentPrefix??'')+id).join(' ')}</code><br/>{size>0&&packages.every(id=>lookup.sizes?.[id])&&<>Catalog size {(size/1024).toFixed(0)} KiB before dependencies. Download size may differ.<br/></>}The package manager may also install dependencies. {!dashboard&&'A successful install will recompile the current source.'}</p>}
        {!dashboard&&Object.values(lookup.matches).some(ids => !ids.length) && <button className="btn-secondary" disabled={isBusy} onClick={onUpload}>Add a project file</button>}
        {lookup.distribution==='MiKTeX'&&<button className="btn-secondary" disabled={isBusy} onClick={()=>void find(true)}>Refresh MiKTeX database and search again</button>}</>}
        {error&&<pre className="package-recovery-error" role="alert">{error}</pre>}
        <p className="package-recovery-hint">Internet access and writable distribution folders are needed. Administrator-only installations may require the vendor package manager. Fonts and missing project images need separate installation or upload.</p>
      </div>
      <footer>{onSkip&&<button className="btn-secondary" disabled={isBusy} onClick={onSkip}>Compile without installing</button>}<button className="btn-secondary" disabled={isBusy} onClick={onClose}>{dashboard?'Back to dashboard':'Back to editor'}</button>{lookup && !lookup.packages.length ? null : lookup?<button className="btn-primary" disabled={isBusy||!packages.length} onClick={()=>void install()}><Download size={15}/>{dashboard?'Install packages':'Install packages & retry'}</button>:<button className="btn-primary" disabled={isBusy} onClick={()=>void find()}><PackageSearch size={15}/>{error?'Search again':'Find packages'}</button>}</footer>
    </div>
  </div>;
}
