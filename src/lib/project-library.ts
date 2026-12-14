import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {PROJECTS_DIR} from './data-path';
import {sanitizeProjectId} from './security';

export type Organization={folder:string;tags:string[];favorite:boolean;archived:boolean};
function directory(name:string){
  const dir=path.join(PROJECTS_DIR,name);
  if(!fs.existsSync(dir))fs.mkdirSync(dir,{recursive:true});
  if(!fs.lstatSync(dir).isDirectory())throw Error('Invalid library directory.');
  return dir;
}
function record(id:string){return path.join(directory('.library'),sanitizeProjectId(id)+'.json');}
export function organize(id:string,settings:Organization){
  if(!settings||typeof settings.folder!=='string'||settings.folder.length>80||!Array.isArray(settings.tags)||
     settings.tags.length>20||settings.tags.some(tag=>typeof tag!=='string'||tag.length>50)||
     typeof settings.favorite!=='boolean'||typeof settings.archived!=='boolean')throw Error('Use a folder name up to 80 characters and up to 20 short tags.');
  const file=record(id),temp=file+'.'+randomUUID();
  fs.writeFileSync(temp,JSON.stringify({folder:settings.folder.trim(),tags:[...new Set(settings.tags.map(t=>t.trim()).filter(Boolean))],favorite:settings.favorite,archived:settings.archived}),{flag:'wx',flush:true});
  fs.renameSync(temp,file);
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
      return meta.id===id?[{id,name:String(meta.name)}]:[];
    }catch{return [];}
  });
}
export function restore(id:string){
  const source=path.join(bin(),sanitizeProjectId(id)),dest=path.join(PROJECTS_DIR,id);
  if(!recycled().some(item=>item.id===id))throw Error('Project is no longer in the recycle bin.');
  if(fs.existsSync(dest))throw Error('Another project occupies this location. No files were replaced.');
  fs.renameSync(source,dest);
}
