'use client';
import {read,archive,Backups} from './BackupSession';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {FileText,Folder,FolderPlus,LayoutGrid,List,Trash2,X,MoreHorizontal,Star,Archive,Clock,Files,Plus} from 'lucide-react';
import type {ProjectMetadata} from '@/lib/project-store';
import type {Organization,RecycledFolder} from '@/lib/project-library';
import {Dropdown} from './Dropdown';
import {useAppDialog} from './AppDialog';
import {useNativeDialogBackdropDismiss} from './modals/usePanelFocus';
import {isContextMenuZoneEnabled} from '@/lib/context-menu-policy';
import './documents.css';

type Paper=Pick<ProjectMetadata,'id'|'name'|'updatedAt'|'createdAt'>;
type Library={
  projects:ProjectMetadata[];
  labels:Record<string,Organization>;
  trashLabels?:Record<string,Organization>;
  trash:Paper[];
  folders:[string,string][];
  recycledFolders?:RecycledFolder[];
};
type MenuState=
  | {x:number;y:number;kind:'paper';paper:Paper}
  | {x:number;y:number;kind:'folder';path:string;recycled?:boolean}
  | null;
type UndoState={ids:string[];folder?:string}|null;

const blank:Organization={folder:'',tags:[],archived:false,favorite:false};
const tabs=['Recent','All papers','Favorites','Archived','Recycle bin'];
const icons=[Clock,Files,Star,Archive,Trash2];
const colors=['#efb96f','#80b5ed','#91bca4','#ca9def','#ee9ba6'];
const insideFolder=(candidate:string,path:string)=>candidate===path||candidate.startsWith(path+'/');
const parentOf=(path:string)=>{const idx=path.lastIndexOf('/');return idx<0?'':path.slice(0,idx);};

export function ProjectLibrary({papers,setPapers,onCreate}:{papers:ProjectMetadata[];setPapers:(papers:ProjectMetadata[])=>void;onCreate:(folder:string)=>void}){
  const [library,setLibrary]=useState<Library|null>(null);
  const [view,setView]=useState('All papers');
  const [query,setQuery]=useState('');
  const [folder,setFolder]=useState('');
  const [folderParent,setFolderParent]=useState('');
  const [moveTarget,setMoveTarget]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [grid,setGrid]=useState(false);
  const [sort,setSort]=useState('Modified');
  const [selection,select]=useState<string[]>([]);
  const [menu,setMenu]=useState<MenuState>(null);
  const [editing,edit]=useState('');
  const [notice,tell]=useState('');
  const [undo,setUndo]=useState<UndoState>(null);
  const [recent,setRecent]=useState<string[]>([]);
  const dialog=useRef<HTMLDialogElement>(null);
  const {ask,dialog:confirmDialog,isOpen:confirmOpen}=useAppDialog();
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
  useEffect(()=>{if(notice){const t=setTimeout(()=>{tell('');setUndo(null);},6500);return ()=>clearTimeout(t);}},[notice]);

  const ordered=[...papers].sort((a,b)=>(recent.indexOf(a.id)<0?Infinity:recent.indexOf(a.id))-(recent.indexOf(b.id)<0?Infinity:recent.indexOf(b.id)));
  const active=ordered.filter(p=>!library?.labels[p.id]?.archived);
  const q=query.trim().toLowerCase();
  const visible=(bin?library?.trash||[]:view==='Recent'?active.slice(0,12):papers).filter(p=>{
    const meta=(bin?library?.trashLabels?.[p.id]:library?.labels[p.id])||blank;
    return (bin||(view==='Archived'?meta.archived:!meta.archived&&(view!=='Favorites'||meta.favorite)))&&
      (!folder||meta.folder===folder)&&[p.name,meta.folder,...meta.tags].join(' ').toLowerCase().includes(q);
  });
  if(view!=='Recent')visible.sort((a,b)=>sort==='Name'?a.name.localeCompare(b.name):sort==='Created'?b.createdAt.localeCompare(a.createdAt):b.updatedAt.localeCompare(a.updatedAt));
  const chosen=visible.filter(p=>selection.includes(p.id)).map(p=>p.id);

  const children=view==='All papers'&&!q?[...dirs.keys()].filter(path=>parentOf(path)===folder).sort((a,b)=>a.localeCompare(b)):[];
  const allRecycledFolders=library?.recycledFolders||[];
  const topRecycledFolders=bin&&!q
    ? allRecycledFolders.filter(entry=>!allRecycledFolders.some(other=>other.path!==entry.path&&insideFolder(entry.path,other.path))).sort((a,b)=>a.path.localeCompare(b.path))
    : [];

  function activeFolderSummary(path:string){
    const subCount=[...dirs.keys()].filter(k=>parentOf(k)===path).length;
    const matching=papers.filter(p=>insideFolder(library?.labels[p.id]?.folder||'',path));
    const activeCount=matching.filter(p=>!library?.labels[p.id]?.archived).length;
    const archivedCount=matching.length-activeCount;
    const parts=[];
    if(subCount)parts.push(`${subCount} ${subCount===1?'subfolder':'subfolders'}`);
    if(activeCount)parts.push(`${activeCount} ${activeCount===1?'paper':'papers'}`);
    if(archivedCount)parts.push(`${archivedCount} archived`);
    return parts.length?parts.join(' · '):'Empty';
  }
  function recycledFolderSummary(path:string){
    const subCount=allRecycledFolders.filter(entry=>entry.path!==path&&insideFolder(entry.path,path)).length;
    const paperCount=(library?.trash||[]).filter(p=>insideFolder(library?.trashLabels?.[p.id]?.folder||'',path)).length;
    const parts=[];
    if(subCount)parts.push(`${subCount} ${subCount===1?'subfolder':'subfolders'}`);
    parts.push(`${paperCount} ${paperCount===1?'paper':'papers'}`);
    return parts.join(' · ');
  }

  async function act(action:string,ids:string[],extra:Record<string,unknown>={}){
    if(busy||!ids.length)return;
    if(action==='purge'){
      const ok=await ask({
        title:'Delete permanently?',
        message:`Permanently delete ${ids.length} recycled paper(s), including snapshots and reviews? This cannot be undone.`,
        confirmLabel:'Delete permanently',
        cancelLabel:'Cancel',
        tone:'danger',
      });
      if(!ok)return;
    }
    if(action==='recycle'){
      const ok=await ask({
        title:'Move to recycle bin?',
        message:`Move ${ids.length} paper(s) and their history to the recycle bin?`,
        confirmLabel:'Move to bin',
        cancelLabel:'Cancel',
        tone:'danger',
      });
      if(!ok)return;
    }
    setBusy(true);setError('');setMenu(null);tell('');setUndo(null);
    try{
      let lastData:Library&{recycledIds?:string[];keptDefault?:boolean}|null=null;
      for(const id of ids){
        if(action==='download'){
          const url=URL.createObjectURL(await archive(id));
          const a=document.createElement('a');a.href=url;a.download=(papers.find(p=>p.id===id)?.name||id)+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
          continue;
        }
        const body=action==='organize'?{settings:{...(library?.labels[id]||blank),...extra}}:extra;
        const data=await read('/api/library',{id,action,confirm:action==='purge'||action==='purgeFolder'||action==='emptyBin',...body});
        lastData=data;
        setLibrary(data);setPapers(data.projects);
      }
      select([]);edit('');
      if(action==='recycle')setUndo({ids});
      if(action==='recycleFolder'&&typeof extra.name==='string'){
        setUndo({ids:lastData?.recycledIds||[],folder:extra.name});
        if(folder&&insideFolder(folder,extra.name))setFolder(parentOf(extra.name));
      }
      if(action==='renameFolder'&&typeof extra.oldPath==='string'&&typeof extra.newPath==='string'&&folder&&insideFolder(folder,extra.oldPath)){
        setFolder(extra.newPath+folder.slice(extra.oldPath.length));
      }
      if(action==='moveFolder'&&typeof extra.oldPath==='string'&&typeof extra.targetParent==='string'&&folder&&insideFolder(folder,extra.oldPath)){
        const movedRoot=(extra.targetParent?extra.targetParent+'/':'')+extra.oldPath.split('/').at(-1)!;
        setFolder(movedRoot+folder.slice(extra.oldPath.length));
      }
      if(action==='restore'||action==='removeFolder'||action==='duplicate'||action==='restoreFolder')navigate('All papers');
      const baseNotice=({
        organize:'Paper updated',
        restore:'Restored',
        duplicate:'Copy created',
        recycle:'Moved to recycle bin',
        rename:'Renamed',
        purge:'Permanently deleted',
        folder:'Folder saved',
        removeFolder:'Folder removed',
        renameFolder:'Folder renamed',
        moveFolder:'Folder moved',
        recycleFolder:lastData?.keptDefault?'Folder moved to recycle bin (Default Workspace moved to parent)':'Folder moved to recycle bin',
        restoreFolder:'Folder restored',
        purgeFolder:'Folder permanently deleted',
        emptyBin:'Recycle bin emptied',
      } as Record<string,string>)[action]||'Download started';
      tell(baseNotice);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }

  async function deleteFolder(path:string){
    if(busy)return;
    const paperCount=papers.filter(p=>p.id!=='default'&&insideFolder(library?.labels[p.id]?.folder||'',path)).length;
    const subCount=[...dirs.keys()].filter(k=>k!==path&&insideFolder(k,path)).length;
    const hasDefault=papers.some(p=>p.id==='default'&&insideFolder(library?.labels[p.id]?.folder||'',path));
    const contents=[
      ...(subCount?[`${subCount} subfolder(s)`]:[]),
      ...(paperCount?[`${paperCount} paper(s)`]:[]),
    ].join(' and ');
    const promptText=contents
      ? `Move folder "${path}" and ${contents} inside it to the recycle bin?`+(hasDefault?' Default Workspace will move to the parent folder.':'')
      : `Move folder "${path}" to the recycle bin?`+(hasDefault?' Default Workspace will move to the parent folder.':'');
    const ok=await ask({
      title:'Delete folder?',
      message:promptText,
      confirmLabel:'Move to bin',
      cancelLabel:'Cancel',
      tone:'danger',
    });
    if(!ok)return;
    await act('recycleFolder',['folder'],{name:path});
  }
  async function purgeFolderAction(path:string){
    if(busy)return;
    const paperCount=(library?.trash||[]).filter(p=>insideFolder(library?.trashLabels?.[p.id]?.folder||'',path)).length;
    const ok=await ask({
      title:'Delete folder permanently?',
      message:`Permanently delete recycled folder "${path}"`+(paperCount?` and ${paperCount} paper(s) inside it`:'')+'? This cannot be undone.',
      confirmLabel:'Delete permanently',
      cancelLabel:'Cancel',
      tone:'danger',
    });
    if(!ok)return;
    await act('purgeFolder',['folder'],{name:path});
  }
  async function emptyBin(){
    if(busy)return;
    const count=(library?.trash.length||0)+allRecycledFolders.length;
    if(!count)return;
    const ok=await ask({
      title:'Empty recycle bin?',
      message:`Permanently delete all ${library?.trash.length||0} recycled paper(s) and ${allRecycledFolders.length} recycled folder(s), including snapshots and reviews? This cannot be undone.`,
      confirmLabel:'Empty recycle bin',
      cancelLabel:'Cancel',
      tone:'danger',
    });
    if(!ok)return;
    await act('emptyBin',['bin']);
  }

  async function saveFolderColor(path:string,color:string){
    if(busy)return;
    setBusy(true);setError('');
    try{
      const data=await read('/api/library',{id:'folder',action:'folder',name:path,color});
      setLibrary(data);setPapers(data.projects);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  function startNewFolder(parentPath:string){
    setFolderParent(parentPath);
    edit('folder');
    setMenu(null);
  }
  function startRenameFolder(path:string){
    edit('rename-folder:'+path);
    setMenu(null);
  }
  function startMoveFolder(path:string){
    const validTargets=['',...[...dirs.keys()].sort()].filter(dest=>dest!==path&&!dest.startsWith(path+'/')&&dest!==parentOf(path));
    setMoveTarget(validTargets[0]??'');
    edit('move-folder:'+path);
    setMenu(null);
  }
  function openFolderMenu(e:React.MouseEvent,path:string,recycled=false){
    if(e.type==='contextmenu'){
      if((e.target as HTMLElement|null)?.closest('input, textarea')){setMenu(null);return;}
      if(!isContextMenuZoneEnabled('documents')){setMenu(null);return;}
    }
    e.preventDefault();e.stopPropagation();
    const rect=e.currentTarget.getBoundingClientRect();
    setMenu({kind:'folder',path,recycled,x:e.clientX||rect.left,y:e.clientY||rect.bottom});
  }

  function drop(path:string){
    return {
      onDragOver:(e:React.DragEvent)=>{
        if(e.dataTransfer.types.includes('application/x-vezquill')||e.dataTransfer.types.includes('application/x-vezquill-folder'))e.preventDefault();
      },
      onDrop:(e:React.DragEvent)=>{
        e.preventDefault();
        const draggedFolder=e.dataTransfer.getData('application/x-vezquill-folder');
        if(draggedFolder){
          if(!insideFolder(path,draggedFolder)&&parentOf(draggedFolder)!==path){
            void act('moveFolder',['folder'],{oldPath:draggedFolder,targetParent:path});
          }
          return;
        }
        const ids=e.dataTransfer.getData('application/x-vezquill').split(',').filter(id=>papers.some(p=>p.id===id));
        if(ids.length)void act('organize',ids,{folder:path});
      }
    };
  }
  function paperActions(p:Paper){
    const meta=(bin?library?.trashLabels?.[p.id]:library?.labels[p.id])||blank;
    const ids=[p.id];
    if(bin)return <>
      <button type="button" className="doc-btn" disabled={busy} onClick={()=>act('restore',ids)}>Restore</button>
      <button type="button" className="doc-btn doc-btn-danger" disabled={busy} onClick={()=>act('purge',ids)}>Delete permanently</button>
    </>;
    return <>
      <button type="button" disabled={busy} onClick={()=>{edit(p.id);setMenu(null);}}>Rename</button>
      <button type="button" disabled={busy} aria-pressed={meta.favorite} onClick={()=>act('organize',ids,{favorite:!meta.favorite})}>{meta.favorite?'★ Favorite':'☆ Favorite'}</button>
      <button type="button" disabled={busy} onClick={()=>act('duplicate',ids)}>Duplicate</button>
      <button type="button" disabled={busy} onClick={()=>act('organize',ids,{archived:!meta.archived})}>{meta.archived?'Unarchive':'Archive'}</button>
      <button type="button" disabled={busy} onClick={()=>act('download',ids)}>Download ZIP</button>
      <Link href={'/vezquill?tool=health&project='+p.id} onClick={()=>setMenu(null)}>Check paper</Link>
      <button type="button" disabled={busy} onClick={()=>{edit('org:'+p.id);setMenu(null);}}>Organize paper</button>
      {!ids.includes('default')&&<button type="button" className="danger" disabled={busy} onClick={()=>act('recycle',ids)}>Move to recycle bin</button>}
    </>;
  }

  const visibleFoldersCount=bin?topRecycledFolders.length:children.length;
  const footerParts:string[]=[];
  if(visibleFoldersCount>0)footerParts.push(`${visibleFoldersCount} ${visibleFoldersCount===1?'folder':'folders'}`);
  footerParts.push(`${visible.length} ${visible.length===1?'paper':'papers'}`);

  const message=<>{error&&<p role="alert">{error}</p>}{notice&&<div className="workspace-toast" role="status">{notice} {undo&&<button type="button" className="doc-btn" onClick={()=>undo.folder?void act('restoreFolder',['folder'],{name:undo.folder}):void act('restore',undo.ids)}>Undo</button>}</div>}</>;

  const renameTarget=editing.startsWith('rename-folder:')?editing.slice('rename-folder:'.length):'';
  const moveSource=editing.startsWith('move-folder:')?editing.slice('move-folder:'.length):'';
  const moveDestinations=moveSource?['',...[...dirs.keys()].sort()].filter(dest=>dest!==moveSource&&!dest.startsWith(moveSource+'/')&&dest!==parentOf(moveSource)):[];

  const libraryBackdrop=useNativeDialogBackdropDismiss(()=>{
    if(menu)setMenu(null);
    else dialog.current?.close();
  },busy||Boolean(editing)||confirmOpen);

  return <>
    {active.slice(0,4).map(p=><Link key={p.id} className="paper-row" href={'/vezquill?project='+p.id}>
      <FileText size={20}/><span><strong>{p.name}</strong><small>{p.mainFile} · {p.engine}</small></span><time>{new Date(p.updatedAt).toLocaleDateString()}</time>
    </Link>)}
    {!library&&error&&<p role="alert">{error}</p>}
    <button className="btn-secondary browse-docs" onClick={()=>{navigate('All papers');dialog.current?.showModal();}}><Files size={16}/> Browse all documents</button>
    <Backups/>
    <dialog className="documents" data-context-zone="documents" ref={dialog} aria-label="Documents"
      onPointerDown={libraryBackdrop.onPointerDown}
      onClick={e=>{setMenu(null);libraryBackdrop.onClick(e);}}
      onContextMenu={()=>setMenu(null)}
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
        {query&&<button type="button" className="doc-btn" onClick={()=>setQuery('')}>Clear</button>}
        <button type="button" className="doc-icon-btn" aria-label={grid?'List view':'Grid view'} title={grid?'List view':'Grid view'} onClick={()=>{setGrid(!grid);try{localStorage.setItem('vezquill-grid',grid?'no':'yes');}catch{}}}>{grid?<List/>:<LayoutGrid/>}</button>
        <button type="button" className="doc-icon-btn" aria-label="Close documents" onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      <div className="doc-body">
        <nav aria-label="Library">
          {tabs.map((tab,i)=>{const Icon=icons[i];return <button type="button" key={tab} {...(tab==='All papers'?drop(''):{})} aria-pressed={view===tab&&!folder} onClick={()=>navigate(tab)}><Icon/>{tab}</button>;})}
          <div className="doc-nav-head">
            <small>Folders</small>
            <button type="button" aria-label="Add root folder" title="New folder" onClick={()=>{if(view!=='All papers')navigate('All papers');startNewFolder('');}}><Plus/></button>
          </div>
          {[...dirs.keys()].sort().map(path=><div key={path} className="doc-nav-folder" draggable onDragStart={e=>e.dataTransfer.setData('application/x-vezquill-folder',path)} onContextMenu={e=>openFolderMenu(e,path)}>
            <button type="button" title={path} {...drop(path)} aria-pressed={folder===path} onClick={()=>navigate('All papers',path)} style={{paddingLeft:10+Math.min(45,(path.split('/').length-1)*12)}}>
              <Folder style={{color:dirs.get(path)}}/><span>{path.split('/').at(-1)}</span>
            </button>
            <button type="button" className="doc-nav-more" aria-label={`Folder actions for ${path}`} title={`Folder actions for ${path}`} onClick={e=>openFolderMenu(e,path)}><MoreHorizontal/></button>
          </div>)}
        </nav>
        <section className="paper-library doc-pane" aria-busy={busy}>
          <div className="doc-topbar">
            <div className="doc-breadcrumbs">
              <button type="button" {...drop('')} onClick={()=>navigate('All papers')}>Documents</button>
              {folder?folder.split('/').map((part,i)=>{const path=folder.split('/').slice(0,i+1).join('/');return <button type="button" key={path} {...drop(path)} onClick={()=>navigate('All papers',path)}> / {part}</button>;}):<span> / {view}</span>}
            </div>
            {view!=='Recent'&&<Dropdown label="Sort by" options={['Modified','Created','Name'].map(value=>({value,label:value}))} value={sort} onChange={setSort}/>}
          </div>

          {view==='All papers'&&!q&&folder&&<div className="doc-folder-bar">
            <strong><Folder style={{color:dirs.get(folder)}}/>{folder}</strong>
            <button type="button" className="doc-btn" disabled={busy} onClick={()=>startNewFolder(folder)}><FolderPlus/> New subfolder</button>
            <button type="button" className="doc-btn" disabled={busy} onClick={()=>startRenameFolder(folder)}>Rename</button>
            <label className="doc-color-field" title="Folder color">
              <span>Color</span>
              <input aria-label="Folder color" type="color" disabled={busy} value={dirs.get(folder)||colors[0]} onChange={e=>void saveFolderColor(folder,e.target.value)}/>
            </label>
            <button type="button" className="doc-btn doc-btn-danger" disabled={busy} onClick={()=>void deleteFolder(folder)}><Trash2/> Delete folder</button>
          </div>}

          {bin&&!q&&(visible.length>0||topRecycledFolders.length>0)&&<div className="doc-bin-bar">
            <span>{topRecycledFolders.length>0?`${topRecycledFolders.length} ${topRecycledFolders.length===1?'folder':'folders'} · `:''}{visible.length} {visible.length===1?'paper':'papers'} in recycle bin</span>
            <button type="button" className="doc-btn doc-btn-danger" disabled={busy} onClick={()=>void emptyBin()}><Trash2/> Empty recycle bin</button>
          </div>}

          {editing==='folder'&&<form className="doc-inline-form" onSubmit={e=>{
            e.preventDefault();const fields=new FormData(e.currentTarget);
            const name=String(fields.get('folder')).trim(),path=(folderParent?folderParent+'/':'')+name;
            if(!name||name.includes('/')||dirs.has(path))return setError('Choose a unique name without slashes.');
            void act('folder',['folder'],{name:path,color:fields.get('color')});
          }}>
            {folderParent&&<strong>New subfolder in {folderParent}</strong>}
            <input autoFocus required name="folder" aria-label="New folder name" placeholder="Folder name"/>
            <input type="color" name="color" aria-label="New folder color" defaultValue={folderParent?dirs.get(folderParent)||colors[0]:colors[0]}/>
            <button type="submit" className="doc-btn doc-btn-primary">Create folder</button>
            <button type="button" className="doc-btn" onClick={()=>edit('')}>Cancel</button>
          </form>}

          {renameTarget&&<form className="doc-inline-form" onSubmit={e=>{
            e.preventDefault();const fields=new FormData(e.currentTarget);
            const nextLeaf=String(fields.get('folder')).trim();
            if(!nextLeaf||nextLeaf.includes('/'))return setError('Choose a valid folder name without slashes.');
            const parent=parentOf(renameTarget);
            const newPath=parent?`${parent}/${nextLeaf}`:nextLeaf;
            void act('renameFolder',['folder'],{oldPath:renameTarget,newPath});
          }}>
            <strong>Rename folder {renameTarget}</strong>
            <input autoFocus required name="folder" aria-label="Rename folder" defaultValue={renameTarget.split('/').at(-1)} maxLength={80}/>
            <button type="submit" className="doc-btn doc-btn-primary">Save name</button>
            <button type="button" className="doc-btn" onClick={()=>edit('')}>Cancel</button>
          </form>}

          {moveSource&&<form className="doc-inline-form" onSubmit={e=>{
            e.preventDefault();
            if(!moveDestinations.length)return;
            void act('moveFolder',['folder'],{oldPath:moveSource,targetParent:moveTarget});
          }}>
            <strong>Move folder {moveSource}</strong>
            {moveDestinations.length>0?(
              <>
                <Dropdown label="Destination" value={moveTarget} options={moveDestinations.map(value=>({value,label:value||'Documents (root)'}))} onChange={setMoveTarget}/>
                <button type="submit" className="doc-btn doc-btn-primary">Move folder</button>
              </>
            ):(
              <span>Create another folder first to move this folder into it.</span>
            )}
            <button type="button" className="doc-btn" onClick={()=>edit('')}>Cancel</button>
          </form>}

          {chosen.length>0&&<div className="doc-actions"><button type="button" className="doc-btn" onClick={()=>select([])}>Clear selection ({chosen.length})</button>
          {bin?<><button type="button" className="doc-btn" disabled={busy} onClick={()=>act('restore',chosen)}>Restore selected</button><button type="button" className="doc-btn doc-btn-danger" disabled={busy} onClick={()=>act('purge',chosen)}>Delete selected permanently</button></>:<>
            <Dropdown label="Move to" value="-" placeholder="Choose folder" disabled={busy} options={['',...dirs.keys()].map(value=>({value,label:value||'Documents'}))} onChange={v=>act('organize',chosen,{folder:v})}/>
            <button type="button" className="doc-btn" disabled={busy} onClick={()=>act('duplicate',chosen)}>Duplicate</button>
            <button type="button" className="doc-btn" disabled={busy} onClick={()=>act('organize',chosen,{archived:view!=='Archived'})}>{view==='Archived'?'Unarchive':'Archive'}</button>
            {!chosen.includes('default')&&<button type="button" className="doc-btn doc-btn-danger" disabled={busy} onClick={()=>act('recycle',chosen)}>Move to recycle bin</button>}
          </>}</div>}

          {message}
          {!visible.length&&!visibleFoldersCount&&<div className="doc-empty">{bin?<Trash2/>:<Folder/>}{q?'No matching papers':bin?'Recycle bin is empty':folder?'No papers in this folder':'No papers in this view'}</div>}

          <div className={grid?'doc-list tiles':'doc-list'}>
            {children.map(path=><div key={'folder:'+path} className="doc-folder-item" draggable onDragStart={e=>e.dataTransfer.setData('application/x-vezquill-folder',path)} {...drop(path)} onContextMenu={e=>openFolderMenu(e,path)}>
              <button type="button" className="doc-title doc-folder-open" onClick={()=>navigate('All papers',path)}>
                <Folder style={{color:dirs.get(path)}}/>
                <span><strong>{path.split('/').at(-1)}</strong><small>{activeFolderSummary(path)}</small></span>
              </button>
              <span className="doc-folder-kind">Folder</span>
              <button type="button" className="doc-icon-btn" title="Folder actions" aria-label={`Actions for folder ${path}`} onClick={e=>openFolderMenu(e,path)}><MoreHorizontal/></button>
            </div>)}

            {topRecycledFolders.map(entry=><div key={'trash-folder:'+entry.path} className="doc-folder-item" onContextMenu={e=>openFolderMenu(e,entry.path,true)}>
              <div tabIndex={0} className="doc-title">
                <Folder style={{color:entry.color||colors[0]}}/>
                <span><strong>{entry.path}</strong><small>Deleted folder · {recycledFolderSummary(entry.path)}</small></span>
              </div>
              <div className="doc-row-actions">
                <button type="button" className="doc-btn" disabled={busy} onClick={()=>void act('restoreFolder',['folder'],{name:entry.path})}>Restore</button>
                <button type="button" className="doc-btn doc-btn-danger" disabled={busy} onClick={()=>void purgeFolderAction(entry.path)}>Delete permanently</button>
              </div>
            </div>)}

            {visible.map(p=>{
              const meta=(bin?library?.trashLabels?.[p.id]:library?.labels[p.id])||blank;
              const open=(e:React.MouseEvent)=>{
                if(e.type==='contextmenu'){
                  if((e.target as HTMLElement|null)?.closest('input, textarea')){setMenu(null);return;}
                  if(!isContextMenuZoneEnabled('documents')){setMenu(null);return;}
                }
                e.preventDefault();e.stopPropagation();
                const rect=e.currentTarget.getBoundingClientRect();
                setMenu({kind:'paper',paper:p,x:e.clientX||rect.left,y:e.clientY||rect.bottom});
              };
              const title=<><FileText/><span><strong>{p.name}</strong><small>{[meta.folder,...meta.tags].filter(Boolean).join(' · ')}</small></span></>;
              return <article key={p.id} onContextMenu={open} draggable={!bin} onDragStart={e=>e.dataTransfer.setData('application/x-vezquill',(chosen.includes(p.id)?chosen:[p.id]).join(','))}>
                <input type="checkbox" aria-label={'Select '+p.name} checked={selection.includes(p.id)} onChange={e=>select(e.target.checked?[...selection,p.id]:selection.filter(id=>id!==p.id))}/>
                {editing===p.id?<form onSubmit={e=>{e.preventDefault();void act('rename',[p.id],{name:new FormData(e.currentTarget).get('name')});}}><input autoFocus name="name" defaultValue={p.name} maxLength={100} aria-label="Paper title" required/><button type="submit" className="doc-btn doc-btn-primary">Save</button></form>:bin?<div tabIndex={0} className="doc-title">{title}</div>:<Link draggable={false} className="doc-title" href={'/vezquill?project='+p.id}>{title}</Link>}
                {meta.favorite&&!bin&&<Star/>}
                <time dateTime={p.updatedAt}>{new Date(p.updatedAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</time>
                {bin?<div className="doc-row-actions">{paperActions(p)}</div>:<button type="button" className="doc-icon-btn" title="Paper actions" aria-label={'Actions for '+p.name} onClick={open}><MoreHorizontal/></button>}
                {editing==='org:'+p.id&&<form onSubmit={e=>{
                  e.preventDefault();const f=new FormData(e.currentTarget);
                  void act('organize',[p.id],{folder:String(f.get('folder')),tags:String(f.get('tags')).split(',')});
                }}><label>Folder<input name="folder" maxLength={80} defaultValue={meta.folder}/></label><label>Tags separated by commas<input name="tags" defaultValue={meta.tags.join(', ')}/></label><button type="submit" className="doc-btn doc-btn-primary">Save organization</button></form>}
              </article>;
            })}
          </div>
        </section>
      </div>
      <div className="doc-foot"><span>{footerParts.join(' · ')}</span>
        <button type="button" className="doc-btn" onClick={()=>{const currentParent=view==='All papers'?folder:'';if(view!=='All papers')navigate('All papers');startNewFolder(currentParent);}}><FolderPlus/> New folder</button>
        <Link className="doc-btn" href="/vezquill?tool=import">Import ZIP</Link>
        <button type="button" className="doc-btn-primary" onClick={()=>{dialog.current?.close();onCreate(folder);}}>New project</button>
      </div>
      {menu&&<div className="doc-menu" onClick={e=>e.stopPropagation()} ref={node=>{if(node&&!node.contains(document.activeElement))node.querySelector("button")?.focus();}} style={{left:Math.max(5,Math.min(menu.x,innerWidth-230)),top:Math.max(5,Math.min(menu.y,innerHeight-370))}}>
        {menu.kind==='paper'?paperActions(menu.paper):menu.recycled?<>
          <button type="button" disabled={busy} onClick={()=>void act('restoreFolder',['folder'],{name:menu.path})}>Restore</button>
          <button type="button" className="danger" disabled={busy} onClick={()=>void purgeFolderAction(menu.path)}>Delete permanently</button>
        </>:<>
          <button type="button" onClick={()=>navigate('All papers',menu.path)}>Open</button>
          <button type="button" disabled={busy} onClick={()=>{setView('All papers');setFolder(menu.path);setQuery('');select([]);startNewFolder(menu.path);}}>New subfolder</button>
          <button type="button" disabled={busy} onClick={()=>startRenameFolder(menu.path)}>Rename</button>
          <button type="button" disabled={busy} onClick={()=>startMoveFolder(menu.path)}>Move to…</button>
          <hr/>
          <div className="doc-menu-colors">
            <span>Folder color</span>
            {colors.map(c=><button key={c} type="button" className="doc-swatch" disabled={busy} aria-label={`Color ${c}`} aria-pressed={(dirs.get(menu.path)||colors[0]).toLowerCase()===c.toLowerCase()} style={{background:c}} onClick={()=>{void saveFolderColor(menu.path,c);setMenu(null);}}/>)}
            <input type="color" aria-label="Custom folder color" disabled={busy} value={dirs.get(menu.path)||colors[0]} onChange={e=>void saveFolderColor(menu.path,e.target.value)}/>
          </div>
          <hr/>
          <button type="button" className="danger" disabled={busy} onClick={()=>void deleteFolder(menu.path)}>Delete folder</button>
        </>}
      </div>}
    </dialog>
    {confirmDialog}
  </>;
}
