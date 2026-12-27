'use client';
import {useEffect,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
const Viewer=dynamic(()=>import('./preview/PDFViewer').then(m=>m.PDFViewer),{ssr:false});
export function QuickLook({id,name,close,open}:{id:string,name:string,close:()=>void,open?:()=>void}){
 const [error,setError]=useState(''),[retry,again]=useState(0),[legacy,setLegacy]=useState(false);
 const ref=useRef<HTMLDialogElement>(null);
 const [pdf,set]=useState<Blob|null|false>(null);
 useEffect(()=>{
   const controller=new AbortController();
   ref.current?.showModal();
   fetch('/api/projects/'+encodeURIComponent(id)+'/thumbnail?preview=full',{signal:controller.signal})
    .then(async r=>{
      if(!r.ok)throw Error(r.status===404?'No cached PDF. Compile the full paper first.':r.status===413?'This PDF exceeds the 100 MB preview limit. Open the editor instead.':'Could not read the cached PDF.');
      const blob=await r.blob();
      if(!controller.signal.aborted){setLegacy(r.headers.get('X-Preview-Type')==='legacy');set(blob)}
    }).catch(e=>{if(!controller.signal.aborted){setError(e instanceof TypeError?'Unable to reach the local server.':e.message);set(false)}});
   return ()=>controller.abort()
 },[id,retry]);
 return <dialog ref={ref} className="vq-look" aria-label="Quick Look" onCancel={close} onKeyDown={e=>{e.stopPropagation();if(e.key===' '&&e.target===ref.current)close()}}>
 <header><strong>{name}{legacy?' (older preview, possibly a chapter)':''}</strong>{open&&<button onClick={open}>Open editor</button>}<button onClick={close}>Close</button></header>
 {pdf?<Viewer pdfBlob={pdf} isCompiling={false}/>:<p>{pdf===null?'Loading preview...':<>{error} <button onClick={()=>{set(null);again(n=>n+1)}}>Retry</button></>}</p>}</dialog>
}