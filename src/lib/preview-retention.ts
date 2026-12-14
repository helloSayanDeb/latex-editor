import fs from 'node:fs';
import path from 'node:path';

// Only remove the generated PDF pair identified by a Vezquill SyncTeX record.
export function purgePreviews(projects:string,days:number){
  if(![0,1,7,30].includes(days))throw Error('Invalid preview retention.');
  if(!fs.lstatSync(projects,{throwIfNoEntry:false})?.isDirectory())return 0;
  const cutoff=Date.now()-days*86400000;
  let removed=0;
  for(const item of fs.readdirSync(projects,{withFileTypes:true})){
    if(!item.isDirectory())continue;
    const cache=path.join(projects,item.name,'.synctex_cache');
    if(!fs.lstatSync(cache,{throwIfNoEntry:false})?.isDirectory())continue;
    const index=path.join(cache,'source-root.json');
    const info=fs.lstatSync(index,{throwIfNoEntry:false});
    if(!info?.isFile()||info.size>4096||info.mtimeMs>cutoff)continue;
    let pdf:string;
    try{pdf=JSON.parse(fs.readFileSync(index,'utf8')).pdf;}catch{continue;}
    if(typeof pdf!=='string'||!pdf.endsWith('.pdf')||/[\\/:]/.test(pdf))continue;
    for(const file of [path.join(cache,pdf),path.join(cache,pdf.slice(0,-4)+'.synctex.gz'),index]){
      if(fs.lstatSync(file,{throwIfNoEntry:false})?.isFile())fs.unlinkSync(file);
    }
    removed++;
  }
  return removed;
}
