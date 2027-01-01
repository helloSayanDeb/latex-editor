'use client';
import {safeExternalUrl} from '@/lib/security';


import { useRef } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {Download} from 'lucide-react';
import { useNativeDialogBackdropDismiss } from './modals/usePanelFocus';

export function ReleaseNotes({notes,version}:{notes:string;version:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const backdropDismiss=useNativeDialogBackdropDismiss(()=>dialog.current?.close());
  return <>
    <button className="btn-secondary" onClick={()=>dialog.current?.showModal()}>Release notes</button>
    <dialog ref={dialog} className="release-sheet" aria-labelledby="release-title"
      {...backdropDismiss}>
      <div className="vq-win-chrome">
        <button type="button" className="vq-win-dot is-close" aria-label="Close release notes" title="Close" onClick={()=>dialog.current?.close()} />
      </div>
      <div className="report-title">
        <div className="vq-modal-head-leading">
          <h2 id="release-title">Vezquill {version}</h2>
        </div>
      </div>
      <article tabIndex={0}>
        <Markdown remarkPlugins={[remarkGfm]} skipHtml components={{
          img:()=>null,
          a:({href,children})=>safeExternalUrl(href)&&href?.startsWith('https://')?<a href={href} target="_blank" rel="noopener noreferrer">{children}</a>:<span>{children}</span>,
          table:({children})=><div className="release-table"><table>{children}</table></div>
        }}>{notes}</Markdown>
      </article>
    </dialog>
  </>;
}

export type DiagnosticData={
  version:string; platform:string; engines:Record<string,boolean>;
  workspace:number; tools:number; free:number; measured:string;
};
export function Diagnostics({data}:{data:DiagnosticData}){
  const storage=[
    ['Workspace and papers',data.workspace],['Tools and caches',data.tools],['Free disk space',data.free]
  ] as const;
  const detected=Object.values(data.engines).some(Boolean);
  return <section className="diagnostic-report" aria-label="Diagnostic results">
    <div className="report-title"><h3>Workspace report</h3><small>Checked {new Date(data.measured).toLocaleTimeString()}</small></div>
    <div className="report-grid">{storage.map(([name,size])=>
      <div key={name}><small>{name}</small><strong>{size>=2**30?(size/2**30).toFixed(1)+' GiB':(size/2**20).toFixed(1)+' MiB'}</strong></div>
    )}</div>
    <h4>Local storage breakdown</h4>
    <div className="storage-meter" aria-hidden="true"><span style={{width:100*data.workspace/Math.max(1,data.workspace+data.tools)+'%'}}/></div>
    <small>Workspace and papers · Tools and caches</small>
    <h4>Compilers</h4>
    {Object.entries(data.engines).map(([engine,ready])=><div key={engine} className="engine-line">
      <code>{engine}</code><span className={ready?'detected':''}>{ready?'Detected':'Not found'}</span>
    </div>)}
    <p>{detected?'Choose Check engines to test PDF compilation.':'Open Check engines to choose a TeX installation. Editing works without a compiler.'}</p>
    <a className="action-link" download="vezquill-diagnostics.json" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(data,null,2))}><Download size={15}/> Export technical report (JSON)</a>
  </section>;
}
