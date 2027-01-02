import {Dropdown} from '../Dropdown';
import {Keyboard, Replace} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import type {WorkspaceCommand} from '../modals/WorkspaceNavigator';
import {useNativeDialogBackdropDismiss} from '../modals/usePanelFocus';
import {searchProject} from '@/lib/project-search';

type Props={
  files:Record<string,string>; commands:WorkspaceCommand[];
  mode:'replace'|'keys'|null; close:()=>void;
  apply:(files:Record<string,string>)=>void;
};

export function WorkbenchTools({files,commands,mode,close,apply}:Props){
  const [query,find]=useState('');
  const [replacement,replace]=useState('');
  const [bindings,setBindings]=useState<Record<string,string>>(()=>{
    try{return JSON.parse(localStorage.getItem('vezquill-keys')||'{}')||{};}catch{return {};}
  });
  const dlg=useRef<HTMLDialogElement>(null);
  const backdropDismiss=useNativeDialogBackdropDismiss(close);
  useEffect(()=>{
    const el=dlg.current;
    if(mode)el?.showModal();else el?.close();
  },[mode]);
  useEffect(()=>{
    const invoke=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||document.querySelector('dialog[open],[role="dialog"]')||event.isComposing)return;
      if(!event.altKey||!event.shiftKey||event.ctrlKey||event.metaKey)return;
      const command=commands.find(c=>bindings[c.id]===event.code);
      if(command&&!command.disabled){event.preventDefault();event.stopPropagation();command.run();}
    };
    window.addEventListener('keydown',invoke,true);
    return ()=>window.removeEventListener('keydown',invoke,true);
  },[commands,bindings]);
  const {hits,truncated}=mode==='replace'?searchProject(files,query,{matchCase:true}):{hits:[],truncated:false};
  return <dialog className="work-tools" ref={dlg} onCancel={close} {...backdropDismiss}>
    <div className="vq-win-chrome"><button type="button" className="vq-win-dot is-close" aria-label="Close" title="Close" onClick={close} /></div>
    <div className="vq-work-tools-head"><div className="vq-modal-head-leading"><div className="vq-modal-icon-badge">{mode==='keys'?<Keyboard size={16}/>:<Replace size={16}/>}</div><h2>{mode==='keys'?'Additional shortcuts':'Replace across project'}</h2></div></div>
    {mode==='keys'?<>
      <p>Use Alt + Shift and the selected key. Existing shortcuts stay available.</p>
      {commands.map(c=><Dropdown key={c.id} label={c.label} value={bindings[c.id]||''} onChange={value=>{
          const next={...bindings,[c.id]:value};setBindings(next);
          try{localStorage.setItem('vezquill-keys',JSON.stringify(next));}catch{}
        }} options={[{value:'',label:'None'},...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ',k=>({value:'Key'+k,label:k})).filter(o=>bindings[c.id]===o.value||!Object.values(bindings).includes(o.value))]}/>)}
    </>:<div className="vq-work-form">
      <p>Exact, case-sensitive text in editable files. Changes autosave.</p>
      <label htmlFor="workbench-replace-find">Find<input id="workbench-replace-find" name="replaceFind" value={query} onChange={e=>find(e.target.value)}/></label>
      <label htmlFor="workbench-replace-with">Replace with<input id="workbench-replace-with" name="replaceWith" value={replacement} onChange={e=>replace(e.target.value)}/></label>
      {truncated?<p>Over 300 matches. Narrow your search.</p>:<button type="button" className="btn-primary" disabled={!hits.length||replacement===query} onClick={()=>{
        const next={...files};
        for(const file of new Set(hits.map(h=>h.file)))next[file]=files[file].replaceAll(query,()=>replacement);
        apply(next);close();
      }}>Apply {hits.length} replacements</button>}
      {hits.map(h=><div key={JSON.stringify([h.file,h.line,h.column])}><strong>{h.file} · {h.line}</strong>
        <pre>{h.text}</pre><pre>{h.text.replaceAll(query,()=>replacement)}</pre></div>)}
    </div>}
  </dialog>;
}
