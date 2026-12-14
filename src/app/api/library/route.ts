import {getProject,listProjects,saveProject,deleteProject} from '@/lib/project-store';
import {
  emptyRecycleBin,
  folders,
  moveFolder,
  organization,
  organize,
  purge,
  purgeFolder,
  recycled,
  recycledFolders,
  recycleFolder,
  renameFolder,
  restore,
  restoreFolder,
  setFolder,
} from '@/lib/project-library';
import {readRequestJSON} from '@/lib/request-limits';
import type {NextRequest} from 'next/server';
import {randomUUID} from 'node:crypto';

function library(extra:Record<string,unknown>={}){
  const projects=listProjects();
  const trash=recycled();
  return Response.json({
    ok:true,
    projects,
    labels:Object.fromEntries(projects.map(p=>[p.id,organization(p.id)])),
    trashLabels:Object.fromEntries(trash.map(p=>[p.id,organization(p.id)])),
    folders:[...folders()],
    recycledFolders:recycledFolders(),
    trash,
    ...extra,
  });
}
export function GET(){return library();}
export async function POST(req:NextRequest){
  try{
    const {id,action,settings,confirm,name:input,color,oldPath,newPath,targetParent}=await readRequestJSON(req,8192);
    if(action==='folder'||action==='removeFolder'){
      setFolder(input,color,action==='removeFolder',listProjects().map(p=>p.id));
    }else if(action==='renameFolder'){
      renameFolder(oldPath,newPath,listProjects().map(p=>p.id));
    }else if(action==='moveFolder'){
      moveFolder(oldPath,targetParent,listProjects().map(p=>p.id));
    }else if(action==='recycleFolder'){
      return library(recycleFolder(input,listProjects().map(p=>p.id)));
    }else if(action==='restoreFolder'){
      return library(restoreFolder(input));
    }else if(action==='purgeFolder'){
      purgeFolder(input,confirm);
    }else if(action==='emptyBin'){
      emptyRecycleBin(confirm);
    }else if(action==='purge'){
      purge(id,confirm);
    }else if(action==='restore'){
      restore(id);
    }else{
      const project=getProject(id);
      if(!project)throw Error('Project no longer exists.');
      if(action==='rename'){
        if(typeof input!=='string'||!input.trim()||input.length>100)throw Error('Enter a title up to 100 characters.');
        saveProject(id,{...project.metadata,name:input.trim(),files:project.files});
      }
      else if(action==='organize')organize(id,settings);
      else if(action==='duplicate'){
        const {name,engine,buildRecipe,mainFile}=project.metadata;
        const copy=randomUUID();
        const used=new Set([...listProjects(),...recycled()].map(p=>p.name.toLowerCase()));
        const base=name.replace(/(?: \(copy(?: \d+)?\))+$/i,'')||'Untitled';
        let next='',i=1;
        do{
          const suffix=i===1?' (copy)':' (copy '+i+')';
          next=base.slice(0,100-suffix.length)+suffix;
          i++;
        }while(used.has(next.toLowerCase()));
        saveProject(copy,{name:next,engine,buildRecipe,mainFile,files:project.files});
        organize(copy,{...organization(id),favorite:false,archived:false});
      }else if(action==='recycle'){
        if(!deleteProject(id))throw Error('Cannot remove the default workspace.');
      }else throw Error('Unknown library action.');
    }
    return library();
  }catch(e){return Response.json({error:(e as Error).message},{status:400});}
}
