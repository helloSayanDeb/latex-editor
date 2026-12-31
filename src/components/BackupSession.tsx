'use client';
import {Dropdown} from './Dropdown';
import {ContextMenuProvider} from './ContextMenuProvider';
import {TooltipProvider} from './TooltipProvider';
import {usePathname} from 'next/navigation';
import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
export async function read(url:string,body?:object){
  const r=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||'Unable to load library.');
  return data;
}
export async function archive(id:string){
  const {project}=await read('/api/projects/'+encodeURIComponent(id));
  const r=await fetch('/api/export-zip',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({files:project.files,projectName:project.metadata.name})});
  if(!r.ok)throw Error('Could not export '+project.metadata.name);
  return r.blob();
}
type Schedule={
  dir:FileSystemDirectoryHandle|null;
  setDir:(d:FileSystemDirectoryHandle|null)=>void;
  minutes:number;
  setMinutes:(n:number)=>void;
  status:string;
  setStatus:(message:string)=>void;
  backup:(folder:FileSystemDirectoryHandle)=>Promise<void>;
  stopHeartbeat:()=>void;
};
const ScheduleContext=createContext<Schedule|null>(null);
const HEARTBEAT_INTERVAL_MS=45_000;

function getOrCreateTabId():string{
  try{
    const existing=sessionStorage.getItem('vezquill-tab-id')||'';
    if(/^[a-zA-Z0-9_-]{8,128}$/.test(existing))return existing;
    const next=typeof crypto.randomUUID==='function'
      ?crypto.randomUUID()
      :`${Date.now().toString(36)}-${Math.random().toString(36).slice(2,14)}`;
    sessionStorage.setItem('vezquill-tab-id',next);
    return next;
  }catch{
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2,14)}`;
  }
}

export function useServerSession(){
  const ctx=useContext(ScheduleContext);
  return {
    stopHeartbeat:ctx?.stopHeartbeat??(()=>{
      if(typeof window!=='undefined')window.dispatchEvent(new Event('vezquill:server-stopped'));
    }),
  };
}

export function useBackupSchedule(){
  const ctx=useContext(ScheduleContext);
  if(!ctx)throw new Error('useBackupSchedule must be used inside BackupSession');
  const {dir,setDir,minutes,setMinutes,status,setStatus,backup}=ctx;
  return {dir,setDir,minutes,setMinutes,status,setStatus,backup};
}

export function BackupSession({children}:{children:ReactNode}){
  const pathname=usePathname();
  const [dir,setDir]=useState<FileSystemDirectoryHandle|null>(null);
  const [minutes,setMinutes]=useState(60);
  const [status,setStatus]=useState('');
  const [serverStopped,setServerStopped]=useState(false);
  const active=useRef(false);
  const stopHeartbeat=useCallback(()=>{
    setServerStopped(true);
    if(typeof window!=='undefined')window.dispatchEvent(new Event('vezquill:server-stopped'));
  },[]);
  useEffect(()=>{
    const onStop=()=>setServerStopped(true);
    window.addEventListener('vezquill:server-stopped',onStop);
    return ()=>window.removeEventListener('vezquill:server-stopped',onStop);
  },[]);
  async function backup(folder:FileSystemDirectoryHandle){
    if(active.current)return;
    active.current=true;
    try{
      const {projects}=await read('/api/projects');
      const out=await folder.getDirectoryHandle('Vezquill-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+crypto.randomUUID().slice(0,6),{create:true});
      for(const [i,p] of projects.entries()){
        setStatus('Writing '+(i+1)+' of '+projects.length+' saved papers...');
        const data=await archive(p.id);
        const file=await out.getFileHandle(p.id+'.zip',{create:true});
        const stream=await file.createWritable();
        await data.stream().pipeTo(stream);
      }
      setStatus('Saved '+projects.length+' source ZIPs to '+out.name+' at '+new Date().toLocaleTimeString());
    }catch(e){setStatus('Backup incomplete. '+(e as Error).message);}
    finally{active.current=false;}
  }
  useEffect(()=>{
    if(!dir)return;
    const timer=setInterval(()=>void backup(dir),minutes*60000);
    return ()=>clearInterval(timer);
  },[dir,minutes]);
  useEffect(()=>{
    if(serverStopped)return;
    const host=window.location.hostname;
    const isLocalHost=host==='localhost'||host==='127.0.0.1'||host==='[::1]';
    const isShowcase=new URLSearchParams(window.location.search).has('showcase');
    const isWorkstation=pathname==='/vezquill'||pathname==='/vezquill/workbench'||(pathname==='/'&&!isShowcase);
    if(!isLocalHost||!isWorkstation)return;

    const clientId=getOrCreateTabId();
    let disposed=false;
    let started=false;
    let byeSent=false;
    let lastBeatAt=0;
    let timer:ReturnType<typeof setInterval>|null=null;
    let fallbackTimer:ReturnType<typeof setTimeout>|null=null;

    const sendHeartbeat=async()=>{
      if(disposed)return;
      lastBeatAt=Date.now();
      try{
        await fetch('/api/system',{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({action:'heartbeat',clientId}),
          keepalive:true,
        });
      }catch{/* Ignore transient errors if server stopped. */}
    };

    const startLoop=()=>{
      if(disposed||started)return;
      started=true;
      if(fallbackTimer){clearTimeout(fallbackTimer);fallbackTimer=null;}
      void sendHeartbeat();
      timer=setInterval(()=>{void sendHeartbeat();},HEARTBEAT_INTERVAL_MS);
    };

    const sendBye=()=>{
      if(disposed||byeSent||!started)return;
      byeSent=true;
      try{
        if(typeof navigator.sendBeacon==='function'){
          const payload=new Blob([JSON.stringify({action:'bye',clientId})],{type:'application/json'});
          if(navigator.sendBeacon('/api/system',payload))return;
        }
        void fetch('/api/system',{
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({action:'bye',clientId}),
          keepalive:true,
        });
      }catch{/* Ignore unload network errors. */}
    };

    const onSystemReady=()=>startLoop();
    const onVisibilityChange=()=>{
      if(!disposed&&started&&document.visibilityState==='visible'&&Date.now()-lastBeatAt>=15_000){
        void sendHeartbeat();
      }
    };
    const onPageShow=()=>{
      if(!disposed&&byeSent){
        byeSent=false;
        if(started)void sendHeartbeat();
      }
    };

    window.addEventListener('vezquill:system-ready',onSystemReady,{once:true});
    document.addEventListener('visibilitychange',onVisibilityChange);
    window.addEventListener('pagehide',sendBye);
    window.addEventListener('beforeunload',sendBye);
    window.addEventListener('pageshow',onPageShow);
    fallbackTimer=setTimeout(startLoop,2500);

    return ()=>{
      disposed=true;
      window.removeEventListener('vezquill:system-ready',onSystemReady);
      document.removeEventListener('visibilitychange',onVisibilityChange);
      window.removeEventListener('pagehide',sendBye);
      window.removeEventListener('beforeunload',sendBye);
      window.removeEventListener('pageshow',onPageShow);
      if(timer)clearInterval(timer);
      if(fallbackTimer)clearTimeout(fallbackTimer);
    };
  },[pathname,serverStopped]);
  return <ScheduleContext.Provider value={{dir,setDir,minutes,setMinutes,status,setStatus,backup,stopHeartbeat}}><ContextMenuProvider>{children}<TooltipProvider /></ContextMenuProvider></ScheduleContext.Provider>;
}
export function Backups(){
  const {dir,setDir,minutes,setMinutes,status,setStatus,backup}=useContext(ScheduleContext)!;
  return <details className="library-backup"><summary>Scheduled ZIP backups</summary>
    <p>Keep this tab open. The schedule continues in the editor until you reload or close the tab. Saves an immediate copy of all saved projects, including archived papers, then repeats while this tab is running. Each ZIP includes source and assets. History, reviews and deleted papers are excluded. Choose a separate folder outside your projects.</p>
    <div className="control-row"><Dropdown label="Backup frequency" value={String(minutes)} onChange={v=>setMinutes(Number(v))} options={[15,30,60,240,1440].map(n=>({value:String(n),label:"Every "+n+" minutes"}))}/>
    {dir?<><button className="btn-secondary" onClick={()=>void backup(dir)}>Back up now</button><button className="btn-secondary" onClick={()=>setDir(null)}>Stop schedule</button><p>Active in {dir.name}</p></>:<button className="btn-secondary" onClick={async()=>{
      const picker=(window as Window & {showDirectoryPicker?:(options:{mode:string})=>Promise<FileSystemDirectoryHandle>}).showDirectoryPicker;
      if(!picker)return setStatus('This browser cannot write to a chosen folder. Use Download ZIP or open this dashboard in desktop Chrome or Edge.');
      try{const folder=await picker.call(window,{mode:'readwrite'});setDir(folder);await backup(folder);}
      catch(e){if((e as Error).name!=='AbortError')setStatus((e as Error).message);}
    }}>Choose folder and start</button>}</div>
    <p role="status">{status}</p>
  </details>;
}
