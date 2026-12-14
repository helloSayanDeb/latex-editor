'use client';
import {read,archive,Backups} from './BackupSession';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {FileText} from 'lucide-react';
import type {ProjectMetadata} from '@/lib/project-store';
import type {Organization} from '@/lib/project-library';

type Library={projects:ProjectMetadata[];labels:Record<string,Organization>;trash:{id:string;name:string}[]};
export function ProjectLibrary({papers,setPapers}:{papers:ProjectMetadata[];setPapers:(papers:ProjectMetadata[])=>void}){
  const [library,setLibrary]=useState<Library|null>(null);
  const [view,setView]=useState('Recent');
  const [query,setQuery]=useState('');
  const [folder,setFolder]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    let live=true;
    read('/api/library').then(data=>{if(live){setLibrary(data);setPapers(data.projects);}}).catch(e=>{if(live)setError(e.message);});
    return ()=>{live=false;};
  },[setPapers]);
  async function act(id:string,action:string,settings?:Organization){
    if(busy)return;
    setBusy(true);setError('');
    try{
      if(action==='download'){
        const url=URL.createObjectURL(await archive(id));
        const a=document.createElement('a');a.href=url;a.download=id+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
        return;
      }
      const data=await read('/api/library',{id,action,settings});
      setLibrary(data);setPapers(data.projects);
      if(action==='organize'&&folder&&settings?.folder!==folder)setFolder('');
      if(action==='duplicate'||action==='restore'){setView('Recent');setQuery('');setFolder('');}
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  const folders=Array.from(new Set(Object.values(library?.labels||{}).map(s=>s.folder).filter(Boolean))).sort();
  const visible=papers.filter(p=>{
    const meta=library?.labels[p.id];
    return (view==='Archived'?meta?.archived:view==='Favorites'?meta?.favorite&&!meta.archived:!meta?.archived)
      &&(!folder||meta?.folder===folder)&&[p.name,meta?.folder,...(meta?.tags||[])].join(' ').toLowerCase().includes(query.toLowerCase());
  });
  return <div className="paper-library" aria-busy={busy}>
    <div className="library-filters">{['Recent','Favorites','Archived','Recycle bin'].map(tab=><button key={tab} aria-pressed={view===tab} onClick={()=>setView(tab)}>{tab}</button>)}</div>
    {error&&<p role="alert">{error}</p>}
    {view==='Recycle bin'?<>
      {!library?.trash.length&&<p>Recycle bin is empty.</p>}
      {library?.trash.map(p=><p key={p.id}>{p.name} <button disabled={busy} onClick={()=>act(p.id,'restore')}>Restore</button></p>)}
    </>:<>
      <div className="library-filters"><input type="search" aria-label="Search papers" placeholder="Search papers or tags" value={query} onChange={e=>setQuery(e.target.value)}/>
        <select aria-label="Filter by folder" value={folder} onChange={e=>setFolder(e.target.value)}><option value="">All folders</option>{folders.map(f=><option key={f}>{f}</option>)}</select></div>
      {!visible.length&&<p>{library?'No matching papers.':'Loading papers...'}</p>}
      {visible.map(p=>{
        const meta=library?.labels[p.id]||{folder:'',tags:[],archived:false,favorite:false};
        const update=(changes:Partial<Organization>)=>act(p.id,'organize',{...meta,...changes});
        return <article key={p.id}>
          <Link className="paper-row" href={'/vezquill?project='+encodeURIComponent(p.id)}>
            <FileText size={20}/><span><strong>{p.name}</strong><small>{[p.mainFile,p.engine,meta.folder,...meta.tags].filter(Boolean).join(' / ')}</small></span>
            <time dateTime={p.updatedAt}>{new Date(p.updatedAt).toLocaleDateString()}</time>
          </Link>
          <div className="library-filters">
            <button disabled={busy} aria-pressed={meta.favorite} onClick={()=>update({favorite:!meta.favorite})}>{meta.favorite?'★ Favorite':'☆ Favorite'}</button>
            <button disabled={busy} onClick={()=>act(p.id,'duplicate')}>Duplicate</button>
            <button disabled={busy} onClick={()=>update({archived:!meta.archived})}>{meta.archived?'Unarchive':'Archive'}</button>
            <button disabled={busy} onClick={()=>act(p.id,'download')}>Download ZIP</button>
            <Link href={'/vezquill?tool=health&project='+encodeURIComponent(p.id)}>Check paper</Link>
          </div>
          <details><summary>Organize paper</summary>
            <form key={JSON.stringify([meta.folder,meta.tags])} onSubmit={e=>{
              e.preventDefault();const fields=new FormData(e.currentTarget);
              void update({folder:String(fields.get('folder')),tags:String(fields.get('tags')).split(',')});
            }}>
              <label>Folder<input name="folder" maxLength={80} defaultValue={meta.folder}/></label>
              <label>Tags separated by commas<input name="tags" defaultValue={meta.tags.join(', ')}/></label>
              <button disabled={busy}>Save organization</button>
              {p.id!=='default'&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm('Move '+p.name+' and its history to the recycle bin?'))void act(p.id,'recycle');}}>Move to recycle bin</button>}
            </form>
          </details>
        </article>;
      })}
    </>}
    <Backups/>
  </div>;
}
