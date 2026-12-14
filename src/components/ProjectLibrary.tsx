'use client';
import {read,archive,Backups} from './BackupSession';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {FileText,Folder,FolderPlus,LayoutGrid,List,Trash2,X,MoreHorizontal,Star,Archive,Clock,Files} from 'lucide-react';
import type {ProjectMetadata} from '@/lib/project-store';
import type {Organization} from '@/lib/project-library';
import {Dropdown} from './Dropdown';
import './documents.css';

type Paper=Pick<ProjectMetadata,'id'|'name'|'updatedAt'|'createdAt'>;
type Library={projects:ProjectMetadata[];labels:Record<string,Organization>;trash:Paper[];folders:[string,string][]};
const blank:Organization={folder:'',tags:[],archived:false,favorite:false};
const tabs=['Recent','All papers','Favorites','Archived','Recycle bin'];
const icons=[Clock,Files,Star,Archive,Trash2];
const colors=['#efb96f','#80b5ed','#91bca4','#ca9def','#ee9ba6'];

export function ProjectLibrary({papers,setPapers,onCreate}:{papers:ProjectMetadata[];setPapers:(papers:ProjectMetadata[])=>void;onCreate:(folder:string)=>void}){
  const [library,setLibrary]=useState<Library|null>(null);
  const [view,setView]=useState('All papers');
  const [query,setQuery]=useState('');
  const [folder,setFolder]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [grid,setGrid]=useState(false);
  const [sort,setSort]=useState('Modified');
  const [selection,select]=useState<string[]>([]);
  const [menu,setMenu]=useState<{x:number;y:number;paper:Paper}|null>(null);
  const [editing,edit]=useState('');
  const [notice,tell]=useState('');
  const [undo,setUndo]=useState<string[]>([]);
  const [recent,setRecent]=useState<string[]>([]);
  const dialog=useRef<HTMLDialogElement>(null);
  const bin=view==='Recycle bin';
  const dirs=new Map(library?.folders);
  for(const meta of Object.values(library?.labels||{})){
    const parts=meta.folder.split('/');
    parts.forEach((_,i)=>{const path=parts.slice(0,i+1).join('/');if(path&&!dirs.has(path))dirs.set(path,colors[0]);});
  }
  function navigate(tab:string,path=''){
    setView(tab);setFolder(path);setQuery('');select([]);edit('');setMenu(null);
  }
  useEffect(()=>{
    let live=true;
    read('/api/library').then(data=>{
      if(!live)return;
      setLibrary(data);setPapers(data.projects);
      try{setGrid(localStorage.getItem('vezquill-grid')==='yes');setRecent(JSON.parse(localStorage.getItem('vezquill-recent')||'[]'));}catch{}
    }).catch(e=>{if(live)setError(e.message);});
    return ()=>{live=false;};
  },[setPapers]);
  useEffect(()=>{if(notice){const t=setTimeout(()=>{tell('');setUndo([]);},6500);return ()=>clearTimeout(t);}},[notice]);
  const ordered=[...papers].sort((a,b)=>(recent.indexOf(a.id)<0?Infinity:recent.indexOf(a.id))-(recent.indexOf(b.id)<0?Infinity:recent.indexOf(b.id)));
  const active=ordered.filter(p=>!library?.labels[p.id]?.archived);
  const visible=(bin?library?.trash||[]:view==='Recent'?active.slice(0,12):papers).filter(p=>{
    const meta=library?.labels[p.id]||blank;
    return (bin||(view==='Archived'?meta.archived:!meta.archived&&(view!=='Favorites'||meta.favorite)))&&
      (!folder||meta.folder===folder)&&[p.name,meta.folder,...meta.tags].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  if(view!=='Recent')visible.sort((a,b)=>sort==='Name'?a.name.localeCompare(b.name):sort==='Created'?b.createdAt.localeCompare(a.createdAt):b.updatedAt.localeCompare(a.updatedAt));
  const chosen=visible.filter(p=>selection.includes(p.id)).map(p=>p.id);
  async function act(action:string,ids:string[],extra:Record<string,unknown>={}){
    if(busy||!ids.length)return;
    if(action==='purge'&&!confirm('Permanently delete '+ids.length+' recycled paper(s), including snapshots and reviews? This cannot be undone.'))return;
    if(action==='recycle'&&!confirm('Move '+ids.length+' paper(s) and their history to the recycle bin?'))return;
    setBusy(true);setError('');setMenu(null);tell('');setUndo([]);
    try{
      for(const id of ids){
        if(action==='download'){
          const url=URL.createObjectURL(await archive(id));
          const a=document.createElement('a');a.href=url;a.download=(papers.find(p=>p.id===id)?.name||id)+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
          continue;
        }
        const body=action==='organize'?{settings:{...(library?.labels[id]||blank),...extra}}:extra;
        const data=await read('/api/library',{id,action,confirm:action==='purge',...body});
        setLibrary(data);setPapers(data.projects);
      }
      select([]);edit('');
      if(action==='recycle')setUndo(ids);
      if(action==='restore'||action==='removeFolder'||action==='duplicate')navigate('All papers');

      tell(({organize:'Paper updated',restore:'Restored',duplicate:'Copy created',recycle:'Moved to recycle bin',rename:'Renamed',purge:'Permanently deleted',folder:'Folder saved',removeFolder:'Folder removed'} as Record<string,string>)[action]||'Download started');
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  function drop(path:string){
    return {
      onDragOver:(e:React.DragEvent)=>{if(e.dataTransfer.types.includes('application/x-vezquill'))e.preventDefault();},
      onDrop:(e:React.DragEvent)=>{
        e.preventDefault();
        const ids=e.dataTransfer.getData('application/x-vezquill').split(',').filter(id=>papers.some(p=>p.id===id));
        if(ids.length)void act('organize',ids,{folder:path});
      }
    };
  }
  function actions(p:Paper){
    const meta=library?.labels[p.id]||blank;
    const ids=[p.id];
    if(bin)return <>
      <button onClick={()=>act('restore',ids)}>Restore</button>
      <button className="danger" onClick={()=>act('purge',ids)}>Delete permanently</button>
    </>;
    return <>
      <button onClick={()=>edit(p.id)}>Rename</button>
      <button aria-pressed={meta.favorite} onClick={()=>act('organize',ids,{favorite:!meta.favorite})}>{meta.favorite?'★ Favorite':'☆ Favorite'}</button>
      <button onClick={()=>act('duplicate',ids)}>Duplicate</button>
      <button onClick={()=>act('organize',ids,{archived:!meta.archived})}>{meta.archived?'Unarchive':'Archive'}</button>
      <button onClick={()=>act('download',ids)}>Download ZIP</button>
      <Link href={'/vezquill?tool=health&project='+p.id}>Check paper</Link>
      <button onClick={()=>edit('org:'+p.id)}>Organize paper</button>
      {!ids.includes('default')&&<button className="danger" onClick={()=>act('recycle',ids)}>Move to recycle bin</button>}
    </>;
  }
  const message=<>{error&&<p role="alert">{error}</p>}{notice&&<div className="workspace-toast" role="status">{notice} {undo.length>0&&<button onClick={()=>act('restore',undo)}>Undo</button>}</div>}</>;
  const children=[...dirs.keys()].filter(path=>path.split('/').slice(0,-1).join('/')===folder);
  return <>
    {active.slice(0,4).map(p=><Link key={p.id} className="paper-row" href={'/vezquill?project='+p.id}>
      <FileText size={20}/><span><strong>{p.name}</strong><small>{p.mainFile} · {p.engine}</small></span><time>{new Date(p.updatedAt).toLocaleDateString()}</time>
    </Link>)}
    {!library&&error&&<p role="alert">{error}</p>}
    <button className="btn-secondary browse-docs" onClick={()=>{navigate('All papers');dialog.current?.showModal();}}><Files size={16}/> Browse all documents</button>
    <Backups/>
    <dialog className="documents" ref={dialog} aria-label="Documents" onClick={()=>setMenu(null)}
      onCancel={e=>{if(menu||editing){e.preventDefault();setMenu(null);edit('');}}}
      onKeyDown={e=>{
        if(menu){
          if(e.key==='Escape'){e.preventDefault();setMenu(null);}
          return;
        }
        if((e.target as HTMLElement).closest('input,textarea,.custom-select'))return;
        if((e.ctrlKey||e.metaKey)&&e.key==='a'){e.preventDefault();select(visible.map(p=>p.id));}
        if(e.key==='Delete'&&chosen.length&&(bin||!chosen.includes('default')))void act(bin?'purge':'recycle',chosen);
        if(e.key==='F2'&&chosen.length===1&&!bin)edit(chosen[0]);
        if(['ArrowUp','ArrowDown'].includes(e.key)){
          e.preventDefault();
          const rows=Array.from(dialog.current!.querySelectorAll<HTMLElement>('.doc-title'));
          const next=rows[rows.indexOf(document.activeElement as HTMLElement)+(e.key==='ArrowUp'?-1:1)]||rows[0];
          next?.focus();
        }
      }}>
      <div className="doc-head">
        <strong>Documents</strong>
        <input type="search" aria-label="Search papers" placeholder="Search papers or tags" value={query} onChange={e=>{setQuery(e.target.value);select([]);}}/>
        {query&&<button onClick={()=>setQuery('')}>Clear</button>}
        <button aria-label={grid?'List view':'Grid view'} title={grid?'List view':'Grid view'} onClick={()=>{setGrid(!grid);try{localStorage.setItem('vezquill-grid',grid?'no':'yes');}catch{}}}>{grid?<List/>:<LayoutGrid/>}</button>
        <button aria-label="Close documents" onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      <div className="doc-body">
        <nav aria-label="Library">
          {tabs.map((tab,i)=>{const Icon=icons[i];return <button key={tab} {...(tab==='All papers'?drop(''):{})} aria-pressed={view===tab&&!folder} onClick={()=>navigate(tab)}><Icon/>{tab}</button>;})}
          <small>Folders</small>
          {[...dirs.keys()].sort().map(path=><button key={path} title={path} {...drop(path)} aria-pressed={folder===path} onClick={()=>navigate('All papers',path)} style={{paddingLeft:10+Math.min(45,(path.split('/').length-1)*12)}}><Folder style={{color:dirs.get(path)}}/>{path.split('/').at(-1)}</button>)}
        </nav>
        <section className="paper-library" aria-busy={busy}>
          <div className="doc-actions">
            <button {...drop('')} onClick={()=>navigate('All papers')}>Documents</button>
            {folder?folder.split('/').map((part,i)=>{const path=folder.split('/').slice(0,i+1).join('/');return <button key={path} {...drop(path)} onClick={()=>navigate('All papers',path)}> / {part}</button>;}):<span> / {view}</span>}
            {view!=='Recent'&&<Dropdown label="Sort by" options={['Modified','Created','Name'].map(value=>({value,label:value}))} value={sort} onChange={setSort}/>}
          </div>
          {view==='All papers'&&!query&&<div className="doc-actions">
            {children.map(path=><button key={path} {...drop(path)} onClick={()=>navigate('All papers',path)}><Folder style={{color:dirs.get(path)}}/>{path.split('/').at(-1)}</button>)}
            {folder&&<><input aria-label="Folder color" type="color" defaultValue={dirs.get(folder)} key={folder} onBlur={e=>{if(e.target.value!==dirs.get(folder))void act('folder',['folder'],{name:folder,color:e.target.value});}}/>
            <button onClick={()=>act('removeFolder',['folder'],{name:folder,color:dirs.get(folder)})}>Remove empty folder</button></>}
          </div>}
          {editing==='folder'&&<form onSubmit={e=>{
            e.preventDefault();const fields=new FormData(e.currentTarget);
            const name=String(fields.get('folder')).trim(),path=(folder?folder+'/':'')+name;
            if(!name||name.includes('/')||dirs.has(path))return setError('Choose a unique name without slashes.');
            void act('folder',['folder'],{name:path,color:fields.get('color')});
          }}><input autoFocus required name="folder" aria-label="New folder name" placeholder="Folder name"/><input type="color" name="color" aria-label="New folder color" defaultValue={colors[0]}/><button>Create folder</button></form>}
          {chosen.length>0&&<div className="doc-actions"><button onClick={()=>select([])}>Clear selection ({chosen.length})</button>
          {bin?<><button onClick={()=>act('restore',chosen)}>Restore selected</button><button className="danger" onClick={()=>act('purge',chosen)}>Delete selected permanently</button></>:<>
            <Dropdown label="Move to" value="-" placeholder="Choose folder" options={['',...dirs.keys()].map(value=>({value,label:value||'Documents'}))} onChange={v=>act('organize',chosen,{folder:v})}/>
            <button onClick={()=>act('duplicate',chosen)}>Duplicate</button>
            <button onClick={()=>act('organize',chosen,{archived:view!=='Archived'})}>{view==='Archived'?'Unarchive':'Archive'}</button>
            {!chosen.includes('default')&&<button className="danger" onClick={()=>act('recycle',chosen)}>Move to recycle bin</button>}
          </>}</div>}
          {bin&&!query&&visible.length>0&&<button className="danger" onClick={()=>act('purge',library!.trash.map(p=>p.id))}>Empty recycle bin</button>}
          {message}
          {!visible.length&&<div className="doc-empty">{bin?<Trash2/>:<Folder/>}{query?'No matching papers':bin?'Recycle bin is empty':folder?'No papers in this folder':'No papers in this view'}</div>}
          <div className={grid?'doc-list tiles':'doc-list'}>
            {visible.map(p=>{
              const meta=library?.labels[p.id]||blank;
              const open=(e:React.MouseEvent)=>{
                e.preventDefault();e.stopPropagation();
                const rect=e.currentTarget.getBoundingClientRect();
                setMenu({paper:p,x:e.clientX||rect.left,y:e.clientY||rect.bottom});
              };
              const title=<><FileText/><span><strong>{p.name}</strong><small>{[meta.folder,...meta.tags].filter(Boolean).join(' · ')}</small></span></>;
              return <article key={p.id} onContextMenu={open} draggable={!bin} onDragStart={e=>e.dataTransfer.setData('application/x-vezquill',(chosen.includes(p.id)?chosen:[p.id]).join(','))}>
                <input type="checkbox" aria-label={'Select '+p.name} checked={selection.includes(p.id)} onChange={e=>select(e.target.checked?[...selection,p.id]:selection.filter(id=>id!==p.id))}/>
                {editing===p.id?<form onSubmit={e=>{e.preventDefault();void act('rename',[p.id],{name:new FormData(e.currentTarget).get('name')});}}><input autoFocus name="name" defaultValue={p.name} maxLength={100} aria-label="Paper title" required/><button>Save</button></form>:bin?<div tabIndex={0} className="doc-title">{title}</div>:<Link draggable={false} className="doc-title" href={'/vezquill?project='+p.id}>{title}</Link>}
                {meta.favorite&&!bin&&<Star/>}
                <time dateTime={p.updatedAt}>{new Date(p.updatedAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</time>
                {bin?actions(p):<button title="Paper actions" aria-label={'Actions for '+p.name} onClick={open}><MoreHorizontal/></button>}
                {editing==='org:'+p.id&&<form onSubmit={e=>{
                  e.preventDefault();const f=new FormData(e.currentTarget);
                  void act('organize',[p.id],{folder:String(f.get('folder')),tags:String(f.get('tags')).split(',')});
                }}><label>Folder<input name="folder" maxLength={80} defaultValue={meta.folder}/></label><label>Tags separated by commas<input name="tags" defaultValue={meta.tags.join(', ')}/></label><button>Save organization</button></form>}
              </article>;
            })}
          </div>
        </section>
      </div>
      <div className="doc-foot"><span>{visible.length} papers</span>
        <button onClick={()=>{if(view!=='All papers')navigate('All papers');edit('folder');}}><FolderPlus/> New folder</button>
        <Link href="/vezquill?tool=import">Import ZIP</Link>
        <button onClick={()=>{dialog.current?.close();onCreate(folder);}}>New project</button>
      </div>
      {menu&&<div className="doc-menu" ref={node=>{if(node&&!node.contains(document.activeElement))node.querySelector("button")?.focus();}} style={{left:Math.max(5,Math.min(menu.x,innerWidth-215)),top:Math.max(5,Math.min(menu.y,innerHeight-350))}}>{actions(menu.paper)}</div>}
    </dialog>
  </>;
}
