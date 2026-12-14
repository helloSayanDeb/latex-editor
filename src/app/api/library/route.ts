import {getProject,listProjects,saveProject,deleteProject} from '@/lib/project-store';
import {organization,organize,recycled,restore} from '@/lib/project-library';
import {readRequestJSON} from '@/lib/request-limits';
import type {NextRequest} from 'next/server';
import {randomUUID} from 'node:crypto';

function library(){
  const projects=listProjects();
  return Response.json({ok:true,projects,labels:Object.fromEntries(projects.map(p=>[p.id,organization(p.id)])),trash:recycled()});
}
export function GET(){return library();}
export async function POST(req:NextRequest){
  try{
    const {id,action,settings}=await readRequestJSON(req,8192);
    if(action==='restore')restore(id);
    else{
      const project=getProject(id);
      if(!project)throw Error('Project no longer exists.');
      if(action==='organize')organize(id,settings);
      else if(action==='duplicate'){
        const {name,engine,buildRecipe,mainFile}=project.metadata;
        const copy=randomUUID();
        saveProject(copy,{name:name.slice(0,93)+' (copy)',engine,buildRecipe,mainFile,files:project.files});
        organize(copy,{...organization(id),favorite:false,archived:false});
      }else if(action==='recycle'){
        if(!deleteProject(id))throw Error('Cannot remove the default workspace.');
      }else throw Error('Unknown library action.');
    }
    return library();
  }catch(e){return Response.json({error:(e as Error).message},{status:400});}
}
