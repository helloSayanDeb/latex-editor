import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {PACKAGE_FILE, PACKAGE_ID} from './package-catalog';

const lifetime=24*60*60*1000;
type Entry={owners:Map<string,string[]>; sizes:Map<string,number>; dependencies:Map<string,string[]>};
let cached:{stamp:string;until:number;index:Entry}|undefined;

async function stamp(file:string){
  const s=await fs.promises.lstat(file).catch(()=>null);
  if(!s?.isFile()||s.size>64*1024*1024)return null;
  return {key:[file,s.size,s.mtimeMs,s.ctimeMs].join('|'),time:s.mtimeMs};
}

// tlmgr's installed database contains only installed packages. The separate
// repository snapshot maps files that have not yet been installed.
export async function texliveIndex(root:string){
  const local=path.join(root,'tlpkg','texlive.tlpdb');
  const meta=await stamp(local);
  const empty:Entry={owners:new Map(),sizes:new Map(),dependencies:new Map()};
  if(!meta)return empty;
  const installed=await fs.promises.readFile(local,'utf8');
  const location=/^depend opt_location:(\S+)$/m.exec(installed)?.[1];
  const year=/^depend release\/(\d{4})$/m.exec(installed)?.[1];
  if(!location||!year)return empty;
  // MD5 is only tlmgr's filename convention, never a trust or integrity check.
  const key=createHash('md5').update(location).digest('hex');
  const remote=local+'.main.'+key;
  const snapshot=await stamp(remote);
  const fresh=snapshot && snapshot.time<=Date.now() && Date.now()-snapshot.time<lifetime;
  const signature=meta.key+'|'+(fresh?snapshot.key:'online');
  if(cached?.stamp===signature&&cached.until>Date.now())return cached.index;
  const db=fresh?await fs.promises.readFile(remote,'utf8'):'';
  if(db && /^depend release\/(\d{4})$/m.exec(db)?.[1]===year){
    const present=new Set(Array.from(installed.matchAll(/^name (\S+)$/gm),m=>m[1]));
    let id='',run=false;
    for(const line of db.split(/\r?\n/)){
      if(!line.startsWith(' '))run=line.startsWith('runfiles ');
      if(line.startsWith('name ')){
        id=line.slice(5);
        if(!PACKAGE_ID.test(id))id='';
      }else if(id && run && line.startsWith(' ')){
        const file=line.slice(line.lastIndexOf('/')+1);
        if(!PACKAGE_FILE.test(file))continue;
        const ids=empty.owners.get(file)??[];
        if(ids.length<12&&!ids.includes(id))ids.push(id);
        empty.owners.set(file,ids);
      }else if(id && line.startsWith('containersize ')){
        const bytes=Number(line.slice(14));
        if(Number.isSafeInteger(bytes)&&bytes>0)empty.sizes.set(id,bytes);
      }else if(id && line.startsWith('depend ')){
        const dep=line.slice(7);
        if(PACKAGE_ID.test(dep)&&!present.has(dep)){
          const list=empty.dependencies.get(id)??[];
          if(list.length<64)list.push(dep);
          empty.dependencies.set(id,list);
        }
      }
    }
  }
  cached={stamp:signature,until:Math.min(Date.now()+lifetime,fresh?snapshot.time+lifetime:Infinity),index:empty};
  return empty;
}

export function invalidateIndex(){cached=undefined;}
