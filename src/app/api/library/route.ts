import fs from 'node:fs';
import path from 'node:path';
import {PROJECTS_DIR} from '@/lib/data-path';
import {sanitizeProjectId, validateFilename, publicErrorMessage} from '@/lib/security';
import {getProject,listProjects,saveProject,deleteProject} from '@/lib/project-store';
import {computeSourceHash, readPreviewCacheMeta} from '@/lib/preview-cache';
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
import {acquireJob, readRequestJSON} from '@/lib/request-limits';
import type {NextRequest} from 'next/server';
import {randomUUID} from 'node:crypto';

function measureProjectSummary(rootDir: string, id: string): { files: number; bytes: number } {
  try {
    const clean = sanitizeProjectId(id);
    const projDir = path.join(rootDir, clean);
    let files = 0;
    let bytes = 0;
    const walk = (dir: string, rel: string) => {
      let entries: fs.Dirent[];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
        if (!rel && entry.name === 'project.json') continue;
        const full = path.join(dir, entry.name);
        const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) walk(full, nextRel);
        else if (entry.isFile() && validateFilename(nextRel)) {
          files++;
          try { bytes += fs.lstatSync(full).size; } catch { /* Ignore transient stat errors. */ }
        }
      }
    };
    walk(projDir, '');
    return { files: Math.max(1, files), bytes };
  } catch {
    return { files: 1, bytes: 0 };
  }
}

function hasProjectThumbnail(rootDir: string, id: string): boolean {
  try {
    const rootStat = fs.lstatSync(rootDir, { throwIfNoEntry: false });
    if (!rootStat || rootStat.isSymbolicLink() || !rootStat.isDirectory()) return false;
    const clean = sanitizeProjectId(id);
    const projDir = path.join(rootDir, clean);
    const projStat = fs.lstatSync(projDir, { throwIfNoEntry: false });
    if (!projStat || projStat.isSymbolicLink() || !projStat.isDirectory()) return false;
    const cacheDir = path.join(projDir, '.synctex_cache');
    const cacheStat = fs.lstatSync(cacheDir, { throwIfNoEntry: false });
    if (!cacheStat || cacheStat.isSymbolicLink() || !cacheStat.isDirectory()) return false;
    for (const name of ['page1-thumb.webp', 'page1-thumb.png']) {
      const thumbStat = fs.lstatSync(path.join(cacheDir, name), { throwIfNoEntry: false });
      if (thumbStat && !thumbStat.isSymbolicLink() && thumbStat.isFile()) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function library(extra:Record<string,unknown>={}){
  const projects=listProjects();
  const trash=recycled();
  const fileCounts: Record<string, number> = {};
  const projectSizes: Record<string, number> = {};
  const hasThumbnail: Record<string, boolean> = {};
  const previewStale: Record<string, boolean> = {};
  for (const p of projects) {
    const stats = measureProjectSummary(PROJECTS_DIR, p.id);
    fileCounts[p.id] = stats.files;
    projectSizes[p.id] = stats.bytes;
    const thumb = hasProjectThumbnail(PROJECTS_DIR, p.id);
    hasThumbnail[p.id] = thumb;
    if (thumb) {
      const meta = readPreviewCacheMeta(p.id);
      if (meta) {
        try {
          const full = getProject(p.id);
          if (full) {
            previewStale[p.id] = computeSourceHash(full.files, full.metadata.mainFile, full.metadata.engine, full.metadata.buildRecipe || 'standard') !== meta.sourceHash;
          }
        } catch { /* Non-fatal stale check. */ }
      }
    }
  }
  const recycleRoot = path.join(PROJECTS_DIR, '.recycle');
  for (const t of trash) {
    const stats = measureProjectSummary(recycleRoot, t.id);
    fileCounts[t.id] = stats.files;
    projectSizes[t.id] = stats.bytes;
    hasThumbnail[t.id] = hasProjectThumbnail(recycleRoot, t.id);
  }
  return Response.json({
    ok:true,
    projects,
    fileCounts,
    projectSizes,
    hasThumbnail,
    previewStale,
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
  const release = acquireJob('library-mutation', 1);
  if (!release) return Response.json({ error: 'Another library operation is already running.' }, { status: 429 });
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
  }catch(e){return Response.json({error:publicErrorMessage(e, 'Library operation failed.')},{status:400});}
  finally{release();}
}
