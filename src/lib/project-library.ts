import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {PROJECTS_DIR} from './data-path';
import {sanitizeProjectId} from './security';

export type Organization={folder:string;tags:string[];favorite:boolean;archived:boolean};
export type RecycledFolder={path:string;color:string;deletedAt:string};
export const DEFAULT_FOLDER_COLOR='#efb96f';

function directory(name:string){
  const dir=path.join(PROJECTS_DIR,name);
  if(!fs.existsSync(dir))fs.mkdirSync(dir,{recursive:true});
  if(!fs.lstatSync(dir).isDirectory())throw Error('Invalid library directory.');
  return dir;
}
function record(id:string){return path.join(directory('.library'),sanitizeProjectId(id)+'.json');}
function writeAtomic(file:string,data:string){
  const temp=file+'.'+randomUUID();
  if(fs.lstatSync(file,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('Invalid library record.');
  fs.writeFileSync(temp,data,{flag:'wx',mode:0o600,flush:true});
  try {fs.renameSync(temp,file);} finally {fs.rmSync(temp,{force:true});}
}
function validFolderPath(name:unknown):string{
  if(typeof name!=='string'||!name||name.length>80||name.split('/').some(n=>!n.trim()||n!==n.trim()||n==='.'||n==='..'||/[\\:\x00-\x1f]/.test(n))){
    throw Error('Choose a valid folder name up to 80 characters.');
  }
  return name;
}
function validFolderColor(color:unknown):string{
  if(typeof color!=='string'||!/^#[a-f0-9]{6}$/i.test(color))throw Error('Choose a valid folder color.');
  return color;
}
function insideFolder(candidate:string,folderPath:string){
  return candidate===folderPath||candidate.startsWith(folderPath+'/');
}
function parentFolder(folderPath:string){
  const index=folderPath.lastIndexOf('/');
  return index<0?'':folderPath.slice(0,index);
}

export function organize(id:string,settings:Organization){
  if(!settings||typeof settings.folder!=='string'||settings.folder.length>80||!Array.isArray(settings.tags)||
     settings.tags.length>20||settings.tags.some(tag=>typeof tag!=='string'||tag.length>50)||
     typeof settings.favorite!=='boolean'||typeof settings.archived!=='boolean')throw Error('Use a folder name up to 80 characters and up to 20 short tags.');
  const trimmedFolder=settings.folder.trim();
  if(trimmedFolder)validFolderPath(trimmedFolder);
  writeAtomic(record(id),JSON.stringify({folder:trimmedFolder,tags:[...new Set(settings.tags.map(t=>t.trim()).filter(Boolean))],favorite:settings.favorite,archived:settings.archived}));
}
export function organization(id:string):Organization{
  const file=record(id);
  if(fs.lstatSync(file,{throwIfNoEntry:false})?.isFile())return JSON.parse(fs.readFileSync(file,'utf8'));
  return {folder:'',tags:[],favorite:false,archived:false};
}
function bin(){return directory('.recycle');}
export function recycle(id:string){
  const source=path.join(PROJECTS_DIR,sanitizeProjectId(id));
  if(id.toLowerCase()==='default'||!fs.lstatSync(source).isDirectory()||!fs.lstatSync(path.join(source,'project.json')).isFile())throw Error('Only saved, non-default projects can be moved to the recycle bin.');
  fs.renameSync(source,path.join(bin(),id));
}
export function recycled(){
  return fs.readdirSync(bin(),{withFileTypes:true}).flatMap(entry=>{
    if(!entry.isDirectory())return [];
    try{
      const id=sanitizeProjectId(entry.name);
      const file=path.join(bin(),id,'project.json');
      if(!fs.lstatSync(file).isFile())return [];
      const meta=JSON.parse(fs.readFileSync(file,'utf8'));
      return meta.id===id?[{id,name:String(meta.name),updatedAt:meta.updatedAt,createdAt:meta.createdAt}]:[];
    }catch{return [];}
  });
}
function recycledCatalog(){return path.join(bin(),'.folders.json');}
export function recycledFolders():RecycledFolder[]{
  const file=recycledCatalog();
  if(!fs.lstatSync(file,{throwIfNoEntry:false})?.isFile())return [];
  try{
    const parsed=JSON.parse(fs.readFileSync(file,'utf8'));
    if(!Array.isArray(parsed))return [];
    return parsed.filter((entry):entry is RecycledFolder=>
      Boolean(entry&&typeof entry.path==='string'&&typeof entry.color==='string'&&typeof entry.deletedAt==='string')
    );
  }catch{return [];}
}
function writeRecycledFolders(entries:RecycledFolder[]){
  writeAtomic(recycledCatalog(),JSON.stringify(entries));
}
function catalog(){return path.join(directory('.library'),'.folders.json');}
export function folders(){
  const file=catalog();
  return new Map<string,string>(fs.lstatSync(file,{throwIfNoEntry:false})?.isFile()?JSON.parse(fs.readFileSync(file,'utf8')):[['Research','#80b5ed'],['Lectures','#91bca4'],['Journals','#efb96f']]);
}
function writeFolders(all:Map<string,string>){
  writeAtomic(catalog(),JSON.stringify([...all]));
}
function ensureAncestors(all:Map<string,string>,folderPath:string,colorLookup:(key:string)=>string){
  const parts=folderPath.split('/');
  for(let i=0;i<parts.length;i++){
    const key=parts.slice(0,i+1).join('/');
    if(!all.has(key))all.set(key,colorLookup(key));
  }
}

export function restore(id:string){
  const cleanId=sanitizeProjectId(id);
  const source=path.join(bin(),cleanId),dest=path.join(PROJECTS_DIR,cleanId);
  if(!recycled().some(item=>item.id===cleanId))throw Error('Project is no longer in the recycle bin.');
  if(fs.existsSync(dest))throw Error('Another project occupies this location. No files were replaced.');
  fs.renameSync(source,dest);
  const org=organization(cleanId);
  if(org.folder){
    const all=folders();
    const trashFolders=recycledFolders();
    const trashColor=(key:string)=>trashFolders.find(f=>f.path===key)?.color||DEFAULT_FOLDER_COLOR;
    ensureAncestors(all,org.folder,trashColor);
    writeFolders(all);
    if(trashFolders.length){
      const remainingProjects=recycled();
      const remainingFolders=trashFolders.filter(entry=>{
        if(!insideFolder(org.folder,entry.path))return true;
        const hasOtherPaper=remainingProjects.some(p=>insideFolder(organization(p.id).folder,entry.path));
        if(hasOtherPaper)return true;
        const hasChildFolder=trashFolders.some(other=>other.path!==entry.path&&insideFolder(other.path,entry.path)&&remainingProjects.some(p=>insideFolder(organization(p.id).folder,other.path)));
        return hasChildFolder;
      });
      if(remainingFolders.length!==trashFolders.length)writeRecycledFolders(remainingFolders);
    }
  }
}

export function purge(id:string,confirm:boolean){
  if(confirm!==true||sanitizeProjectId(id).toLowerCase()==='default'||!recycled().some(p=>p.id===id))
    throw Error('Confirm deletion of a recycled paper.');
  const target=path.join(bin(),id);
  if(!fs.lstatSync(target).isDirectory()||fs.existsSync(path.join(PROJECTS_DIR,id)))throw Error('Invalid recycled paper.');
  fs.rmSync(target,{recursive:true});
  fs.rmSync(record(id),{force:true});
}

// Folder paths are labels only. No user-entered path is used for filesystem access.
export function setFolder(name:string,color:string,remove:boolean,ids:string[]){
  validFolderPath(name);
  validFolderColor(color);
  const all=folders();
  if(remove){
    if([...all.keys()].some(n=>n!==name&&insideFolder(n,name))||ids.some(id=>insideFolder(organization(id).folder,name)))throw Error('Move the papers and subfolders out first.');
    all.delete(name);
  }else{
    const parts=name.split('/');
    parts.forEach((_,i)=>{
      const key=parts.slice(0,i+1).join('/');
      if(!all.has(key)||key===name)all.set(key,color);
    });
  }
  writeFolders(all);
}

export function renameFolder(oldPathRaw:string,newPathRaw:string,activeIds:string[]){
  const oldPath=validFolderPath(oldPathRaw);
  const newPath=validFolderPath(newPathRaw);
  const all=folders();
  const activeOrgs=activeIds.map(id=>({id,org:organization(id)}));
  const hasOld=all.has(oldPath)||activeOrgs.some(item=>insideFolder(item.org.folder,oldPath));
  if(!hasOld)throw Error('Folder not found.');
  if(oldPath===newPath)return;
  if(insideFolder(newPath,oldPath))throw Error('Cannot move a folder into itself or a subfolder.');

  const moving=new Map<string,string>();
  moving.set(oldPath,all.get(oldPath)||DEFAULT_FOLDER_COLOR);
  for(const [key,color] of all){
    if(insideFolder(key,oldPath))moving.set(key,color);
  }
  for(const {org} of activeOrgs){
    if(insideFolder(org.folder,oldPath)){
      const suffix=org.folder.slice(oldPath.length);
      const segments=suffix?suffix.split('/').filter(Boolean):[];
      let acc=oldPath;
      for(const seg of segments){
        acc+='/'+seg;
        if(!moving.has(acc))moving.set(acc,all.get(acc)||DEFAULT_FOLDER_COLOR);
      }
    }
  }

  for(const key of moving.keys()){
    const destKey=newPath+key.slice(oldPath.length);
    if(destKey.length>80)throw Error('Resulting folder path exceeds 80 characters.');
    if((all.has(destKey)&&!moving.has(destKey))||activeOrgs.some(({org})=>!insideFolder(org.folder,oldPath)&&insideFolder(org.folder,destKey))){
      throw Error('A folder with that name already exists.');
    }
  }

  for(const key of moving.keys())all.delete(key);
  const parent=parentFolder(newPath);
  if(parent)ensureAncestors(all,parent,key=>all.get(key)||DEFAULT_FOLDER_COLOR);
  for(const [key,color] of moving)all.set(newPath+key.slice(oldPath.length),color);
  writeFolders(all);

  for(const {id,org} of activeOrgs){
    if(insideFolder(org.folder,oldPath)){
      organize(id,{...org,folder:newPath+org.folder.slice(oldPath.length)});
    }
  }
}

export function moveFolder(oldPathRaw:string,targetParentRaw:string,activeIds:string[]){
  const oldPath=validFolderPath(oldPathRaw);
  const targetParent=typeof targetParentRaw==='string'?targetParentRaw.trim():'';
  if(targetParent)validFolderPath(targetParent);
  if(targetParent&&insideFolder(targetParent,oldPath))throw Error('Cannot move a folder into itself or a subfolder.');
  const leaf=oldPath.split('/').at(-1)!;
  const newPath=targetParent?`${targetParent}/${leaf}`:leaf;
  if(newPath===oldPath)return;
  renameFolder(oldPath,newPath,activeIds);
}

export function recycleFolder(folderPathRaw:string,activeIds:string[]):{recycledIds:string[];keptDefault:boolean}{
  const folderPath=validFolderPath(folderPathRaw);
  const all=folders();
  const activeOrgs=activeIds.map(id=>({id,org:organization(id)}));
  const exists=all.has(folderPath)||activeOrgs.some(item=>insideFolder(item.org.folder,folderPath));
  if(!exists)throw Error('Folder not found.');

  const toRecycle=new Map<string,string>();
  toRecycle.set(folderPath,all.get(folderPath)||DEFAULT_FOLDER_COLOR);
  for(const [key,color] of all){
    if(insideFolder(key,folderPath))toRecycle.set(key,color);
  }
  for(const {org} of activeOrgs){
    if(insideFolder(org.folder,folderPath)&&org.folder!==folderPath){
      const suffix=org.folder.slice(folderPath.length).split('/').filter(Boolean);
      let acc=folderPath;
      for(const seg of suffix){
        acc+='/'+seg;
        if(!toRecycle.has(acc))toRecycle.set(acc,all.get(acc)||DEFAULT_FOLDER_COLOR);
      }
    }
  }

  const recycledIds:string[]=[];
  let keptDefault=false;
  const fallbackParent=parentFolder(folderPath);
  for(const {id,org} of activeOrgs){
    if(!insideFolder(org.folder,folderPath))continue;
    if(id.toLowerCase()==='default'){
      organize(id,{...org,folder:fallbackParent});
      keptDefault=true;
    }else{
      recycle(id);
      recycledIds.push(id);
    }
  }

  for(const key of toRecycle.keys())all.delete(key);
  if(keptDefault&&fallbackParent)ensureAncestors(all,fallbackParent,key=>all.get(key)||DEFAULT_FOLDER_COLOR);
  writeFolders(all);

  const deletedAt=new Date().toISOString();
  const existingTrash=recycledFolders().filter(entry=>!toRecycle.has(entry.path));
  const added=[...toRecycle.entries()].map(([p,color])=>({path:p,color,deletedAt}));
  writeRecycledFolders([...existingTrash,...added]);
  return {recycledIds,keptDefault};
}

export function restoreFolder(folderPathRaw:string):{restoredIds:string[]}{
  const folderPath=validFolderPath(folderPathRaw);
  const trashFolders=recycledFolders();
  const trashProjects=recycled();
  const matchingFolders=trashFolders.filter(f=>insideFolder(f.path,folderPath));
  const matchingProjects=trashProjects.filter(p=>insideFolder(organization(p.id).folder,folderPath));
  if(!matchingFolders.length&&!matchingProjects.length)throw Error('Folder is no longer in the recycle bin.');

  for(const p of matchingProjects){
    if(fs.existsSync(path.join(PROJECTS_DIR,sanitizeProjectId(p.id))))throw Error('Another project occupies this location. No files were replaced.');
  }

  const all=folders();
  const trashColor=(key:string)=>trashFolders.find(f=>f.path===key)?.color||DEFAULT_FOLDER_COLOR;
  ensureAncestors(all,folderPath,trashColor);
  for(const entry of matchingFolders){
    if(!all.has(entry.path))all.set(entry.path,entry.color||DEFAULT_FOLDER_COLOR);
  }
  for(const p of matchingProjects){
    const folder=organization(p.id).folder;
    if(folder)ensureAncestors(all,folder,trashColor);
  }
  writeFolders(all);

  const restoredIds:string[]=[];
  for(const p of matchingProjects){
    const cleanId=sanitizeProjectId(p.id);
    fs.renameSync(path.join(bin(),cleanId),path.join(PROJECTS_DIR,cleanId));
    restoredIds.push(cleanId);
  }
  writeRecycledFolders(trashFolders.filter(f=>!insideFolder(f.path,folderPath)));
  return {restoredIds};
}

export function purgeFolder(folderPathRaw:string,confirm:boolean){
  if(confirm!==true)throw Error('Confirm deletion of a recycled folder.');
  const folderPath=validFolderPath(folderPathRaw);
  const trashFolders=recycledFolders();
  const trashProjects=recycled();
  const matchingFolders=trashFolders.filter(f=>insideFolder(f.path,folderPath));
  const matchingProjects=trashProjects.filter(p=>insideFolder(organization(p.id).folder,folderPath));
  if(!matchingFolders.length&&!matchingProjects.length)throw Error('Confirm deletion of a recycled folder.');

  for(const p of matchingProjects)purge(p.id,true);
  writeRecycledFolders(trashFolders.filter(f=>!insideFolder(f.path,folderPath)));
}

export function emptyRecycleBin(confirm:boolean){
  if(confirm!==true)throw Error('Confirm emptying the recycle bin.');
  const trashProjects=recycled();
  const trashFolders=recycledFolders();
  if(!trashProjects.length&&!trashFolders.length)throw Error('Recycle bin is already empty.');
  for(const p of trashProjects)purge(p.id,true);
  writeRecycledFolders([]);
}
