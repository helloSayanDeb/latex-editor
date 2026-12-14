'use client';
import {Dropdown} from './Dropdown';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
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
type Schedule={dir:FileSystemDirectoryHandle|null;setDir:(d:FileSystemDirectoryHandle|null)=>void;minutes:number;setMinutes:(n:number)=>void;status:string;setStatus:(message:string)=>void;backup:(folder:FileSystemDirectoryHandle)=>Promise<void>};
const ScheduleContext=createContext<Schedule|null>(null);
export function BackupSession({children}:{children:ReactNode}){
  const [dir,setDir]=useState<FileSystemDirectoryHandle|null>(null);
  const [minutes,setMinutes]=useState(60);
  const [status,setStatus]=useState('');
  const active=useRef(false);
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
  return <ScheduleContext.Provider value={{dir,setDir,minutes,setMinutes,status,setStatus,backup}}>{children}</ScheduleContext.Provider>;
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
