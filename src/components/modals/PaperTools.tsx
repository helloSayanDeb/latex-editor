'use client';
import {Dropdown} from '../Dropdown';
import {Checkbox} from '../Checkbox';
import {BookCheck} from 'lucide-react';
import {useEffect,useMemo,useRef,useState} from 'react';
import {paperAnalysis} from '@/lib/paper-analysis';
import {buildProjectIndex} from '@/lib/project-index';
import {useNativeDialogBackdropDismiss} from './usePanelFocus';
import {ModalWindowControls} from './ModalWindowControls';

type Props={
  files:Record<string,string>;selected:string;active:string;
  close:()=>void;insert:(value:string)=>void;write:(name:string,text:string)=>void;
  jump:(file:string,line:number)=>void;submission:()=>void;
};
type Saved={name:string;source:string;template:boolean};
export function PaperTools({files,selected,active,close,insert,write,jump,submission}:Props){
  const ref=useRef<HTMLDialogElement>(null);
  const [tab,setTab]=useState('Health');
  const [expanded,setExpanded]=useState(false);
  const [query,search]=useState('');
  const [doi,setDoi]=useState('');
  const [bib,setBib]=useState('');
  const [busy,setBusy]=useState(false);
  const backdropDismiss=useNativeDialogBackdropDismiss(close,busy);
  const [error,setError]=useState('');
  const [name,setName]=useState('');
  const [snippet,setSnippet]=useState(selected);
  const [template,setTemplate]=useState(false);
  const [saved,setSaved]=useState<Saved[]>(()=>{
    try{const items=JSON.parse(localStorage.getItem('vezquill-writing')||'[]');return Array.isArray(items)?items:[];}catch{return [];}
  });
  const data=useMemo(()=>paperAnalysis(files),[files]);
  const bibs=Object.keys(files).filter(f=>f.endsWith('.bib'));
  const [target,setTarget]=useState(bibs[0]||'references.bib');
  useEffect(()=>{const el=ref.current;el?.showModal();return()=>el?.close();},[]);
  function save(items:Saved[]){
    try{localStorage.setItem('vezquill-writing',JSON.stringify(items));setSaved(items);setError('');}
    catch{setError('Could not save in this browser. Check available storage.');}
  }
  async function lookup(){
    setBusy(true);setError('');setBib('');
    try{
      const result=await fetch('/api/doi',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({doi:doi.trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,''),approved:true})});
      const value=await result.json();if(!result.ok)throw Error(value.error);
      setBib(value.bib);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  function add(){
    const entries=buildProjectIndex({'incoming.bib':bib}).citations;
    if(entries.length!==1)return setError('Provide one BibTeX entry with a citation key.');
    const entry=entries[0];
    if(data.citations.some(c=>c.key===entry.key||entry.doi&&entry.doi.toLowerCase()===c.doi?.toLowerCase()))return setError('That key or DOI already exists in your project.');
    write(target,((files[target]||'').trimEnd()+'\n\n'+bib.trim()+'\n').trimStart());close();
  }
  function go(file:string,line:number){close();jump(file,line);}
  function put(value:string){close();insert(value);}
  return <dialog className={`work-tools paper-tools${expanded ? ' is-modal-expanded' : ''}`} ref={ref} onCancel={event=>{if(busy){event.preventDefault();return;}close();}} {...backdropDismiss} aria-label="Paper tools">
    <div className="vq-win-chrome"><ModalWindowControls onClose={close} closeLabel="Close paper tools" expandable expanded={expanded} onToggleExpand={() => setExpanded(v => !v)} disabled={busy} /></div>
    <div className="vq-work-tools-head"><div className="vq-modal-head-leading"><div className="vq-modal-icon-badge"><BookCheck size={16}/></div><h2>Paper tools</h2></div></div>
    <nav>{['Health','Citations','Words','Glossary','Snippets'].map(item=><button key={item} aria-pressed={tab===item} onClick={()=>{setTab(item);setError('');}}>{item}</button>)}</nav>
    {error&&<p role="alert">{error}</p>}
    {tab==='Health'&&<>
      <p>Static checks across project files. External and generated references may need manual review.</p>
      <button className="btn-primary" onClick={()=>{close();submission();}}>Check submission files and packages</button>
      <h3>{data.findings.length} reference findings</h3>
      {data.findings.slice(0,200).map((f,i)=><button className="paper-entry" key={i} onClick={()=>go(f.file,f.line)}>{f.message}<small>{f.file} · {f.line}</small></button>)}
      {data.findings.length>200&&<p>Showing the first 200 findings.</p>}
    </>}
    {tab==='Citations'&&<>
      <label htmlFor="paper-tools-find-ref">Find reference<input id="paper-tools-find-ref" name="findReference" value={query} onChange={e=>search(e.target.value)} placeholder="Key, author, title or year"/></label>
      {data.citations.filter(c=>(c.key+' '+c.detail).toLowerCase().includes(query.toLowerCase())).slice(0,40).map((c,i)=>
        <button className="paper-entry" key={i} disabled={!active.endsWith('.tex')} onClick={()=>put('\\cite{'+c.key+'}')}>{c.key}<small>{c.detail}</small></button>)}
      <h3>Add a reference</h3>
      <label htmlFor="paper-tools-doi">DOI<input id="paper-tools-doi" name="doi" value={doi} disabled={busy} onChange={e=>setDoi(e.target.value)}/></label>
      <p>Lookup sends the DOI to Crossref. Review the result before saving. You can also paste BibTeX offline.</p>
      <button className="btn-secondary" onClick={lookup} disabled={busy||!doi.trim()}>{busy?'Looking up...':'Look up DOI online'}</button>
      <textarea id="paper-tools-bib-entry" name="bibEntry" rows={7} aria-label="BibTeX entry" value={bib} onChange={e=>setBib(e.target.value)}/>
      <Dropdown label="Bibliography" value={target} onChange={setTarget} options={(bibs.length?bibs:[target]).map(n=>({value:n,label:n}))}/>
      <button className="btn-primary" disabled={!bib.trim()||busy} onClick={add}>Add to bibliography</button>
    </>}
    {tab==='Words'&&<>
      <p>Approximate prose words per heading in each TeX file, including headings. Included files appear separately.</p>
      {data.sections.map((s,i)=><button key={i} className="paper-entry" onClick={()=>go(s.file,s.line)}>{s.title} · {s.words} words<small>{s.file}</small></button>)}
    </>}
    {tab==='Glossary'&&<>
      <p>Repeated acronyms and technical terms. Insert a draft at your cursor, fill in the expansion and place it in a preamble using the glossaries package.</p>
      {!data.suggestions.length&&<p>No repeated terms found.</p>}
      {data.suggestions.map(([term,count])=><button key={term} disabled={!active.endsWith('.tex')} className="paper-entry" onClick={()=>put(/^[A-Z]+$/.test(term)?'\\newacronym{'+term.toLowerCase()+'}{'+term+'}{Expansion}':'\\newglossaryentry{'+term+'}{name={'+term+'},description={Definition}}')}>{term} · {count} uses</button>)}
    </>}
    {tab==='Snippets'&&<div className="vq-work-form">
      <p>Saved as plain text in this browser. Templates create a separate project from one TeX file. Use ZIP import for templates with assets.</p>
      <label htmlFor="paper-tools-snippet-name">Name<input id="paper-tools-snippet-name" name="snippetName" maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label htmlFor="paper-tools-snippet-source">Snippet source<textarea id="paper-tools-snippet-source" name="snippetSource" aria-label="Reusable source" rows={7} value={snippet} onChange={e=>setSnippet(e.target.value)}/></label>
      <div className="vq-work-form-row"><Checkbox id="paper-tools-save-template" name="saveAsTemplate" checked={template} onChange={setTemplate}>Save as project template</Checkbox>
      <button type="button" className="btn-primary" disabled={!name.trim()||!snippet.trim()} onClick={()=>{
        if(saved.some(s=>s.name===name.trim()))return setError('Choose a unique name.');
        save([...saved,{name:name.trim(),source:snippet,template}]);
      }}>Save reusable source</button></div>
      {saved.map((s,i)=><div className="vq-work-form-row" key={s.name}><button type="button" className="btn-secondary" disabled={busy} onClick={async()=>{
        if(!s.template)return put(s.source);
        setBusy(true);
        try{
          const response=await fetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:s.name,initialTex:s.source})});
          const value=await response.json();if(!response.ok)throw Error(value.error);
          setError('Project created. Open '+s.name+' from the project list after refreshing the dashboard.');
        }catch(e){setError((e as Error).message);}finally{setBusy(false);}
      }}>{s.template?'Create project':'Insert'} / {s.name}</button> <button type="button" className="btn-secondary" onClick={()=>save(saved.filter((_,j)=>i!==j))}>Remove</button></div>)}
    </div>}
  </dialog>;
}
