'use client';
import { ModalWindowControls } from './ModalWindowControls';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PACKAGE_BATCH_SIZE } from '@/lib/package-catalog';
import { Check, Download, PackageSearch, RefreshCw } from 'lucide-react';
import { notifyCompile } from '../CompileAlerts';
import { Dropdown } from '../Dropdown';
import { useBackdropDismiss } from './usePanelFocus';
const countdownSeconds = 10;
type Lookup = { present?:string[]; dependencies?:Record<string,string[]>; sizes?:Record<string,number>; token:string; distribution:string; matches:Record<string,string[]>; packages:string[]; note:string; command:string; packageArgumentPrefix?:string };
type BusyPhase = 'lookup' | 'refresh' | 'install';
type BusyState = { current?:number;total?:number;package?:string; phase: BusyPhase; message: string; startedAt: number; elapsed: number };
function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
type RecoveryProps = {files:string[];engine:string;timed?:boolean;dashboard?:boolean;onSkip?:()=>void;onClose:()=>void;onUpload:()=>void;onInstalled:(files:string[])=>void};

export function MissingPackages(props:RecoveryProps) {
  const [offset,setOffset]=useState(0);
  const verified=useRef(new Set<string>());
  const {files}=props;
  const batch=useMemo(()=>files.slice(offset,offset+PACKAGE_BATCH_SIZE),[files,offset]);
  const total=Math.ceil(files.length/PACKAGE_BATCH_SIZE);
  const number=offset/PACKAGE_BATCH_SIZE+1;
  // Each batch gets fresh lookup state, an independent ticket and its own countdown.
  // Lookup checks the disk again because earlier installs can supply later files.
  return <PackageBatch {...props} key={offset} files={batch} number={number} total={total}
    onSkip={props.onSkip && (()=>verified.current.size ? props.onInstalled([...verified.current]) : props.onSkip?.())}
    onInstalled={installed=>{
      for(const file of installed)verified.current.add(file);
      if(number<total)setOffset(offset+PACKAGE_BATCH_SIZE);
      else props.onInstalled([...verified.current]);
    }}/>;
}

function PackageBatch({ files, engine, timed=false, onClose, onUpload, onInstalled, onSkip, dashboard=false,number,total }: RecoveryProps & {number:number;total:number}) {
  const [lookup,setLookup]=useState<Lookup|null>(null), [selected,setSelected]=useState<Record<string,string>>({});
  const [busyState,setBusyState]=useState<BusyState|null>(null),[error,setError]=useState('');
  const [deadline,setDeadline]=useState(0);
  const [seconds,setSeconds]=useState(countdownSeconds);
  const installing=useRef(false);
  const searchAbort=useRef<AbortController|null>(null);
  const unambiguous=lookup && files.every(file=>lookup.present?.includes(file)||lookup.matches[file]?.length===1);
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
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;searchAbort.current?.abort();};},[]);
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
  async function request(body:Record<string,unknown>, signal?:AbortSignal) {
    const response=await fetch('/api/packages',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(response.body&&response.headers.get('content-type')?.includes('application/x-ndjson')){
      const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending='';
      while(true){
        const {done,value}=await reader.read();
        if(done)throw Error('The connection closed before verification. Check the installed files before retrying.');
        const lines=(pending+value).split('\n');
        pending=lines.pop()||'';
        for(const line of lines){
          const event=JSON.parse(line);
          if(event.error)throw Error(event.error);
          if(event.result)return event.result;
          if(event.progress&&mounted.current)setBusyState(old=>old?{phase:old.phase,elapsed:old.elapsed,startedAt:old.startedAt,...event.progress}:old);
        }
      }
    }
    const result=await response.json();if(!response.ok)throw new Error(result.error||'Package operation failed.');return result;
  }
  const find = useCallback(async (refresh = false) => {
    setDeadline(0);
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
    const controller=new AbortController();
    searchAbort.current=controller;
    try {
      const search = (update: boolean): Promise<Lookup> =>
        request({action:'lookup', engine, files, refresh:update},controller.signal);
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
      if(controller.signal.aborted)return;
      if(files.every(file=>result.present?.includes(file))){
        installed.current(files);
        return;
      }
      setLookup(result);
      if(!dashboard){
        let enabled=false;
        try{enabled=timed && localStorage.getItem('vezquill-timed-install')!=='off' && localStorage.getItem('vezquill-manual-packages')!=='1';}catch{}
        if(enabled && files.every(file=>result.present?.includes(file)||result.matches[file]?.length===1) && navigator.onLine){
          setSeconds(countdownSeconds);
          setDeadline(Date.now()+countdownSeconds*1000);
        }else if(Object.values(result.matches).some(ids=>ids.length>1)){
          notifyCompile('Multiple packages match. Choose a package in the editor to resume compilation.');
        }else if(Object.values(result.matches).some(ids=>!ids.length)){
          notifyCompile('No package match for a required file. Review the missing files in the editor.');
        }else notifyCompile('Package approval needed. Open the editor to continue.');
      }
      setSelected(Object.fromEntries(Object.entries(result.matches).map(([file, ids]) =>
        [file, ids.length === 1 ? ids[0] : ''])));
    } catch (problem) {
      if (mounted.current) setError((problem as Error).message);
    } finally {
      if (mounted.current) setBusyState(null);
    }
  }, [engine, files, dashboard, timed]);

  useEffect(() => {
    try{if(localStorage.getItem('vezquill-manual-packages')==='1'&&!dashboard){
      const notice=window.setTimeout(()=>notifyCompile('Approve the package search in the editor.'),0);
      return ()=>window.clearTimeout(notice);
    }}catch{}
    const timer = window.setTimeout(() => void find(), 0);
    return () => window.clearTimeout(timer);
  }, [find,dashboard]);

  const packages=[...new Set(Object.values(selected).filter(Boolean))];
  const dependencies=[...new Set(packages.flatMap(id=>lookup?.dependencies?.[id]??[]))].filter(id=>!packages.includes(id));
  const size=packages.reduce((sum,id)=>sum+(lookup?.sizes?.[id]||0),0);
  async function install() {
    if(!lookup||!packages.length||isBusy||installing.current)return;
    setDeadline(0);
    if(!navigator.onLine){setError('Reconnect to download packages.');return;}
    installing.current=true;
    setBusyState({
      phase: 'install',
      message: 'Installing packages and their dependencies. This may take a few minutes…',
      startedAt: Date.now(),
      elapsed: 0,
    });
    setError('');
    try {
      await request({action:'install',token:lookup.token,packages,approved:true,stream:true});
      if(mounted.current)installed.current(files.filter(file=>lookup.present?.includes(file)||packages.includes(selected[file])));
    } catch(problem){
      if(mounted.current){
        setError('Packages requested: '+packages.join(', ')+'\n\n'+(problem as Error).message);
        setLookup(null);
      }
    } finally {
      installing.current=false;
      if(mounted.current)setBusyState(null);
    }
  }
  const timedInstall=useRef(install);
  useEffect(()=>{timedInstall.current=install;});
  useEffect(()=>{
    if(!deadline||isBusy||!unambiguous||!timed||dashboard)return;
    const timer=window.setInterval(()=>{
      const left=Math.ceil((deadline-Date.now())/1000);
      if(left>0){setSeconds(left);return;}
      window.clearInterval(timer);
      void timedInstall.current();
    },250);
    return ()=>window.clearInterval(timer);
  },[deadline,isBusy,unambiguous,timed,dashboard]);
  useEffect(()=>{
    if(error&&!dashboard)notifyCompile('Package recovery stopped. Check the editor for details.');
  },[error,dashboard]);
  const position=busyState?.current && busyState.total?Math.round(100*(busyState.current-1)/busyState.total):undefined;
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
      <div className="vq-win-chrome"><ModalWindowControls onClose={onClose} closeLabel="Close package installer" disabled={isBusy} /></div>
      <header><div className="vq-modal-head-leading"><div><PackageSearch size={23}/><h2 id="package-recovery-title">{dashboard?'Manage packages':'This document needs extra packages'}</h2></div></div></header>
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
          <div className="package-recovery-meter" role="progressbar" aria-valuenow={position} aria-label={busyState.message} aria-valuetext={busyState.message} aria-describedby="package-recovery-progress-status">
            {position===undefined?<><span className="package-recovery-meter-beam" aria-hidden="true"/>
            <span className="package-recovery-meter-glow" aria-hidden="true"/></>:<span style={{display:'block',height:'100%',width:position+'%',background:'var(--accent)'}}/>}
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
        {busyState?.phase==='lookup'&&<button className="btn-secondary" onClick={()=>{searchAbort.current?.abort();onClose();}}>Cancel search</button>}
        {total>1&&<p role="status">Package batch {number} of {total}</p>}
        <p>The compiler is installed. These LaTeX support files are missing:</p>
        <ul>{files.map(file=><li key={file}><code>{file}</code></li>)}</ul>
        <p>Vezquill searches the package catalog for <strong>{engine}</strong>. Lookup may contact the configured repository.</p>
        {deadline>0&&<p className="package-trust">Automatic installation starts in {seconds}s. Cancel to review these packages first.</p>}
        {lookup&&<><p>{lookup.distribution} · {lookup.note}</p>{!!lookup.present?.length&&<p>Already available: {lookup.present.join(', ')}</p>}{!!dependencies.length&&<p>Additional dependencies listed in the catalog: {dependencies.join(', ')}</p>}{Object.entries(lookup.matches).map(([file,options])=><div className="package-recovery-file" key={file}>
          {options.length?<Dropdown label={file} value={selected[file]||''} onChange={value=>setSelected(current=>({...current,[file]:value}))} options={options.map(id=>({value:id,label:id}))} placeholder="Choose the package to install" disabled={isBusy}/>:<p><code>{file}</code> has no catalog match. Check the spelling or upload the original file from your template, then compile again.</p>}
        </div>)}{packages.length>0&&<p className="package-recovery-command"><code>{lookup.command} {packages.map(id=>(lookup.packageArgumentPrefix??'')+id).join(' ')}</code><br/>{size>0&&packages.every(id=>lookup.sizes?.[id])&&<>Estimated archive size {(size/1024).toFixed(0)} KiB before dependencies. Download size may differ.<br/></>}The package manager may also install dependencies. {number<total?'The next batch will be checked after installation.':!dashboard&&'A successful install will recompile the current source.'}</p>}
        {!dashboard&&Object.values(lookup.matches).some(ids => !ids.length) && <button className="btn-secondary" disabled={isBusy} onClick={onUpload}>Add a project file</button>}
        {lookup.distribution==='MiKTeX'&&<button className="btn-secondary" disabled={isBusy} onClick={()=>void find(true)}>Refresh MiKTeX database and search again</button>}</>}
        {error&&<pre className="package-recovery-error" role="alert">{error}</pre>}
        <p className="package-recovery-hint">Internet access and writable distribution folders are needed. Administrator-only installations may require the vendor package manager. System fonts and project images may need separate installation or upload.</p>
      </div>
      <footer>{deadline>0&&!isBusy?<button className="btn-secondary" onClick={()=>setDeadline(0)}>Cancel countdown</button>:onSkip&&<button className="btn-secondary" disabled={isBusy} onClick={onSkip}>Compile without installing</button>}<button className="btn-secondary" disabled={isBusy} onClick={onClose}>{dashboard?'Back to dashboard':'Back to editor'}</button>{lookup && !lookup.packages.length ? null : lookup?<button className="btn-primary" disabled={isBusy||!packages.length||Object.entries(lookup.matches).some(([file,ids])=>ids.length>1&&!selected[file])} onClick={()=>void install()}><Download size={15}/>{deadline?'Install now':number<total?'Install & continue':dashboard?'Install packages':'Install packages & retry'}</button>:<button className="btn-primary" disabled={isBusy} onClick={()=>void find()}><PackageSearch size={15}/>{error?'Search again':'Find packages'}</button>}</footer>
    </div>
  </div>;
}
