'use client';
import {useEffect,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
import { FileCode2, RefreshCw } from 'lucide-react';
import { buildSampleCoverDataUrl } from '@/lib/sample-cover';
const Viewer=dynamic(()=>import('./preview/PDFViewer').then(m=>m.PDFViewer),{ssr:false});
export function QuickLook({id,name,close,open}:{id:string,name:string,close:()=>void,open?:()=>void}){
 const [error,setError]=useState(''),[retry,again]=useState(0),[legacy,setLegacy]=useState(false),[missing,setMissing]=useState(false);
 const ref=useRef<HTMLDialogElement>(null);
 const [pdf,set]=useState<Blob|null|false>(null);
 useEffect(()=>{
   const controller=new AbortController();
   ref.current?.showModal();
   fetch('/api/projects/'+encodeURIComponent(id)+'/thumbnail?preview=full',{signal:controller.signal})
    .then(async r=>{
      if(!r.ok){
        if(r.status===404){if(!controller.signal.aborted)setMissing(true);throw Error('No cached PDF yet. Compile the full paper to preview it here.');}
        throw Error(r.status===413?'This PDF exceeds the 100 MB preview limit. Open the editor instead.':'Could not read the cached PDF.');
      }
      const blob=await r.blob();
      if(!controller.signal.aborted){setMissing(false);setLegacy(r.headers.get('X-Preview-Type')==='legacy');set(blob)}
    }).catch(e=>{if(!controller.signal.aborted){setError(e instanceof TypeError?'Unable to reach the local server.':e.message);set(false)}});
   return ()=>controller.abort()
 },[id,retry]);
 return <dialog ref={ref} className="vq-look" aria-label="Quick Look" onCancel={close} onKeyDown={e=>{e.stopPropagation();if(e.key===' '&&e.target===ref.current)close()}}>
 <div className="vq-win-chrome">
   <button type="button" className="vq-win-dot is-close" aria-label="Close Quick Look" title="Close Quick Look" onClick={close} />
 </div>
 <header className="vq-look-head">
   <div className="vq-modal-head-leading" style={{flex:'1 1 auto',minWidth:0}}>
     <strong title={name}>{name}{legacy?' (older preview)':''}</strong>
   </div>
   <div className="vq-look-actions">
     {open&&<button type="button" className="doc-btn doc-btn-primary vq-look-open" onClick={open}>Open editor</button>}
   </div>
 </header>
 {pdf?<Viewer pdfBlob={pdf} isCompiling={false}/>:(
   <div className="vq-look-empty">
     {pdf===null?<p>Loading preview...</p>:(
       <>
         {/* eslint-disable-next-line @next/next/no-img-element */}
         <img className="vq-look-sample" src={buildSampleCoverDataUrl(id, name, missing ? 'No cached PDF' : 'Sample preview')} alt={`${name} sample preview`} />
         <p>{error}</p>
         <div className="vq-look-empty-actions">
           {open&&<button type="button" className="doc-btn doc-btn-primary" onClick={open}><FileCode2 size={15}/> Open editor to compile</button>}
           <button type="button" className="doc-btn" onClick={()=>{set(null);setMissing(false);again(n=>n+1)}}><RefreshCw size={14}/> Retry</button>
         </div>
       </>
     )}
   </div>
 )}
 </dialog>
}
