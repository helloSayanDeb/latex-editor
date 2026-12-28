const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const filename=root=>path.join(root,'.vezquill-install.json');

function localDataRoot(){
  return process.platform==='win32'
    ? process.env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local')
    : path.join(os.homedir(),'.local','share');
}

function standardInstallDir(){
  if(process.env.VEZQUILL_INSTALL_DIRECTORY)return path.resolve(process.env.VEZQUILL_INSTALL_DIRECTORY);
  const parent=process.platform==='win32'
    ? path.join(localDataRoot(),'Vezquill')
    : process.platform==='darwin'
    ? path.join(os.homedir(),'Applications')
    : localDataRoot();
  return process.platform==='win32'?path.join(parent,'source'):path.join(parent,'Vezquill');
}

function read(root){try{const resolved=path.resolve(root);const data=JSON.parse(fs.readFileSync(filename(root),'utf8').replace(/^\uFEFF/,''));const sameRoot=typeof data.root==='string'&&(process.platform==='win32'?data.root.toLowerCase()===resolved.toLowerCase():data.root===resolved);if(data.schema!==1||!sameRoot||!/^[-a-f0-9]{36}$/.test(data.id)||!Array.isArray(data.components)||data.components.some(item=>!['tiny','texlive','node','miktex','basictex','mactex','workspace','npm-cache','crawl4ai'].includes(item.id)))throw new Error('Invalid installation record.');return data;}catch(error){if(error.code!=='ENOENT')throw error;return{schema:1,id:crypto.randomUUID(),root:path.resolve(root),components:[]};}}
function save(root,data){
 const target=filename(root), temporary=target+'.'+crypto.randomUUID()+'.tmp';
 try{
  fs.writeFileSync(temporary,JSON.stringify(data,null,2),{flag:'wx',mode:0o600,flush:true});
  fs.renameSync(temporary,target);
 }finally{fs.rmSync(temporary,{force:true});}
}
function record(root,component){const data=read(root);const previous=data.components.find(item=>item.id===component.id);if(previous)Object.assign(previous,component);else data.components.push({...component,createdAt:new Date().toISOString()});save(root,data);}

function macToolDirectory(root,id,home=os.homedir()) {
 const legacy=path.join(home,'.local','share','Vezquill','toolchains',id);
 let base=path.join(root,'toolchains',id);
 if(!fs.lstatSync(base,{throwIfNoEntry:false}) && fs.existsSync(legacy)) base=legacy;
 for(const dir of [path.dirname(base),base]){
  if(fs.lstatSync(dir,{throwIfNoEntry:false})?.isSymbolicLink()) throw Error('Linked toolchain directory: '+dir);
 }
 return base;
}
// Only move the standard installation's recorded components, on the same volume.
// The receipt's old paths also serve as a restart journal if the move is interrupted.
function consolidateMacTools(root,home=os.homedir()){
 if(root!==path.join(home,'Applications','Vezquill')||fs.existsSync(path.join(root,'.git')))return false;
 const receipt=read(root);
 if(!receipt.sourceManifestHash)return false;
 const from=path.join(home,'.local','share','Vezquill','toolchains',receipt.id);
 const to=path.join(root,'toolchains',receipt.id);
 const items=receipt.components.filter(item=>item.kind==='directory');
 if(!items.some(item=>item.path===path.join(from,item.id)))return false;
 const stat=file=>fs.lstatSync(file,{throwIfNoEntry:false});
 const here=stat(from)?from:to;
 if(here===from&&stat(to))throw Error('Both Mac tool directories exist. No files were moved.');
 if(!stat(here)?.isDirectory()||fs.realpathSync(here)!==here||fs.realpathSync(root)!==root)throw Error('Unexpected Mac tool location.');
 const owned=(file,value)=>stat(file)?.isFile()&&fs.readFileSync(file,'utf8').trim()===value;
 if(!owned(path.join(here,'.vezquill-root'),root))throw Error('Cannot verify Mac tool ownership.');
 for(const item of items){
  if(item.path!==path.join(from,item.id)||!stat(path.join(here,item.id))?.isDirectory()||
     !owned(path.join(here,item.id,'.vezquill-owner'),receipt.id))throw Error('Cannot verify '+item.id+' ownership.');
 }
 if(fs.readdirSync(here).some(name=>!['.DS_Store','.vezquill-root'].includes(name)&&!items.some(item=>item.id===name)))
  throw Error('Unexpected files in the old Mac tool directory. No files were moved.');
 const relocate=value=>typeof value==='string'&&value.startsWith(from+path.sep)?to+value.slice(from.length):value;
 const settings=path.join(root,'vezquill-settings.json');
 if(stat(settings)&&!stat(settings).isFile())throw Error('Unexpected Mac settings file.');
 const bin=stat(settings)&&JSON.parse(fs.readFileSync(settings,'utf8').replace(/^\uFEFF/,'')).binDirectory;
 if(here===from){
  const parent=path.dirname(to);
  fs.mkdirSync(parent,{recursive:true});
  if(fs.realpathSync(parent)!==parent)throw Error('Linked Mac tool directory.');
  fs.renameSync(from,to);
 }
 if(bin!==relocate(bin))require('./install-settings.cjs').write(root,root,{binDirectory:relocate(bin)});
 const updated=read(root);
 for(const item of updated.components.filter(item=>item.kind==='directory')){
  item.path=relocate(item.path);
  if(item.binDirectory)item.binDirectory=relocate(item.binDirectory);
 }
 save(root,updated);
 for(const folder of [path.dirname(from),path.dirname(path.dirname(from))]){
  try{fs.rmdirSync(folder);}catch{/* Other installations may still use this folder. */}
 }
 return true;
}
function toolBase(root) {
 const data = read(root);
 save(root, data);
 const base = process.platform==='darwin' ? macToolDirectory(root,data.id) : path.join(localDataRoot(), 'Vezquill', 'toolchains', data.id);
 writeRootMarker(base, root);
 return base;
}
function writeRootMarker(base, root){
 const st=fs.lstatSync(base,{throwIfNoEntry:false});
 if(!st||st.isSymbolicLink()||!st.isDirectory())return;
 const marker=path.join(base,'.vezquill-root');
 const markerSt=fs.lstatSync(marker,{throwIfNoEntry:false});
 if(markerSt?.isSymbolicLink())return;
 const resolved=path.resolve(root);
 if(markerSt?.isFile()&&fs.readFileSync(marker,'utf8').trim()===resolved)return;
 const tmp=marker+'.'+crypto.randomUUID()+'.tmp';
 try{
  fs.writeFileSync(tmp,resolved,{flag:'wx',mode:0o600,flush:true});
  fs.renameSync(tmp,marker);
 }finally{fs.rmSync(tmp,{force:true});}
}
function claim(root,id){
 if(!['tiny','texlive','miktex','node','npm-cache','crawl4ai'].includes(id))throw new Error('Invalid managed component.');
 const target=path.join(toolBase(root),id);
 const previous=read(root).components.find(item=>item.id===id);
 if(previous && fs.existsSync(target)){
  if(id==='npm-cache')return assertOwned(root,previous);
  throw new Error('A managed tool folder already exists. Reuse it or uninstall it first.');
 }
 if(fs.existsSync(target))throw new Error('Unrecognized managed tool directory.');
 record(root,{id,kind:'directory',path:target,status:'installing'});
 fs.mkdirSync(target,{recursive:true});
 writeRootMarker(path.dirname(target),root);
 fs.writeFileSync(path.join(target,'.vezquill-owner'),read(root).id,{flag:'wx'});
 return target;
}
function assertOwned(root,component){const data=read(root),base=toolBase(root),expected=path.join(base,component.id);if(fs.realpathSync(base)!==path.resolve(base))throw new Error('Linked toolchain parent; refusing removal.');if(component.kind!=='directory'||path.resolve(component.path)!==path.resolve(expected)||fs.lstatSync(component.path).isSymbolicLink()||fs.readFileSync(path.join(component.path,'.vezquill-owner'),'utf8')!==data.id)throw new Error('Ownership check failed; refusing removal.');return expected;}
function complete(root,id,extra={}){record(root,{id,status:'installed',...extra});}
function compilerAttempt(root,id){
 if(!['miktex','tiny','texlive'].includes(id))throw new Error('Invalid private compiler.');
 const previous=read(root).components.find(item=>item.id===id);
 const reuse=previous?.kind==='directory'&&previous.status==='installing'&&fs.existsSync(previous.path);
 const owned=reuse?assertOwned(root,previous):claim(root,id);
 // Each retry extracts into an empty tree. Failed attempts stay owned by the
 // same receipt and are removed together when the compiler is uninstalled.
 return fs.mkdtempSync(path.join(owned,'attempt-'));
}
function forget(root,id){const data=read(root);data.components=data.components.filter(item=>item.id!==id);save(root,data);}

function dirSize(target){
 let total=0;
 const stack=[target];
 while(stack.length){
  const cur=stack.pop();
  let entries;
  try{entries=fs.readdirSync(cur,{withFileTypes:true});}catch{continue;}
  for(const entry of entries){
   const full=path.join(cur,entry.name);
   if(entry.isSymbolicLink())continue;
   if(entry.isDirectory())stack.push(full);
   else if(entry.isFile()){
    try{total+=fs.lstatSync(full).size;}catch{}
   }
  }
 }
 return total;
}

function formatBytes(bytes){
 if(bytes<1024*1024)return Math.ceil(bytes/1024)+' KB';
 if(bytes<1024**3)return (bytes/(1024*1024)).toFixed(1)+' MB';
 return (bytes/1024**3).toFixed(2)+' GB';
}

function readValidReceipt(rootDir){
 try{
  const st=fs.lstatSync(rootDir,{throwIfNoEntry:false});
  if(!st||st.isSymbolicLink()||!st.isDirectory())return null;
  const recordFile=path.join(rootDir,'.vezquill-install.json');
  const fst=fs.lstatSync(recordFile,{throwIfNoEntry:false});
  if(!fst||fst.isSymbolicLink()||!fst.isFile())return null;
  const data=JSON.parse(fs.readFileSync(recordFile,'utf8').replace(/^\uFEFF/,''));
  if(data.schema!==1||data.root!==path.resolve(rootDir)||!/^[-a-f0-9]{36}$/.test(data.id)||!Array.isArray(data.components))return null;
  return data;
 }catch{return null;}
}

function hasAnySymlink(dir){
 const stack=[dir];
 while(stack.length){
  const cur=stack.pop();
  let entries;
  try{entries=fs.readdirSync(cur,{withFileTypes:true});}catch{continue;}
  for(const entry of entries){
   if(entry.isSymbolicLink())return true;
   if(entry.isDirectory())stack.push(path.join(cur,entry.name));
  }
 }
 return false;
}

function findOrphanToolchains(excludeRoots=[]){
 const local=localDataRoot();
 const resolvedExcludes=new Set([standardInstallDir(),...excludeRoots].filter(Boolean).map(r=>path.resolve(r)));
 const activeIds=new Map();
 for(const r of resolvedExcludes){
  const rec=readValidReceipt(r);
  if(rec)activeIds.set(rec.id,path.resolve(r));
 }
 const orphans=[];
 const parent=path.join(local,'Vezquill','toolchains');
 const pst=fs.lstatSync(parent,{throwIfNoEntry:false});
 if(pst&&!pst.isSymbolicLink()&&pst.isDirectory()){
  let entries=[];
  try{entries=fs.readdirSync(parent,{withFileTypes:true});}catch{}
  for(const entry of entries){
   if(entry.isSymbolicLink()||!entry.isDirectory())continue;
   if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(entry.name))continue;
   const full=path.join(parent,entry.name);
   try{if(fs.realpathSync(full)!==path.resolve(full))continue;}catch{continue;}
   if(hasAnySymlink(full))continue;

   const markerPath=path.join(full,'.vezquill-root');
   const marker=fs.lstatSync(markerPath,{throwIfNoEntry:false})?.isFile()?markerPath:null;
   let recordedRoot=null;
   if(marker){
    recordedRoot=fs.readFileSync(marker,'utf8').trim();
    if(!recordedRoot)continue;
    const resolvedMarker=path.resolve(recordedRoot);
    if(resolvedExcludes.has(resolvedMarker)){
     const rec=readValidReceipt(resolvedMarker);
     if(rec&&rec.id===entry.name)continue;
    }
    const markerReceipt=readValidReceipt(resolvedMarker);
    if(markerReceipt&&markerReceipt.id===entry.name)continue;
    // Also check if another known excluded root claims this ID cleanly
    if(activeIds.has(entry.name))continue;
   }else{
    if(activeIds.has(entry.name))continue;
    // Legacy toolchain without .vezquill-root: verify at least one recognized component with matching owner ID
    const subEntries=fs.readdirSync(full,{withFileTypes:true}).filter(d=>d.isDirectory());
    const validOwners=subEntries.filter(d=>{
     if(!['node','miktex','tiny','texlive','npm-cache','crawl4ai'].includes(d.name))return false;
     const ownerFile=path.join(full,d.name,'.vezquill-owner');
     const ost=fs.lstatSync(ownerFile,{throwIfNoEntry:false});
     return ost?.isFile()&&fs.readFileSync(ownerFile,'utf8').trim()===entry.name;
    });
    if(!validOwners.length)continue;
   }

   const components=fs.readdirSync(full,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name);
   orphans.push({
    id:entry.name,
    path:full,
    recordedRoot,
    reason:recordedRoot?(fs.existsSync(recordedRoot)?'Install record mismatch':'Install directory no longer exists'):'Unreferenced legacy toolchain',
    sizeBytes:dirSize(full),
    components,
   });
  }
 }
 return orphans;
}

function removeOrphanToolchain(targetPath,excludeRoots=[]){
 const resolved=path.resolve(targetPath);
 const match=findOrphanToolchains(excludeRoots).find(item=>path.resolve(item.path)===resolved);
 if(!match)throw new Error('Refusing to remove an unrecognized or active toolchain directory.');
 if(hasAnySymlink(match.path))throw new Error('Refusing to remove a toolchain containing symbolic links.');
 fs.rmSync(match.path,{recursive:true,force:true,maxRetries:3});
 return match;
}

module.exports={consolidateMacTools,macToolDirectory,read,save,record,claim,compilerAttempt,assertOwned,complete,forget,toolBase,standardInstallDir,findOrphanToolchains,removeOrphanToolchain,formatBytes,readValidReceipt};
