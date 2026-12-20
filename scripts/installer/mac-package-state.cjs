const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ledger = require('../install-ledger.cjs');

// Vendor scripts can change these shared resources outside the distribution tree.
const ghostscriptFiles = ['/usr/local/bin/gs','/usr/local/bin/gs-X11','/usr/local/bin/gs-noX11'];
const shared = ['/Library/TeX','/Applications/TeX','/etc/paths.d/TeX','/etc/manpaths.d/TeX',
 '/usr/local/texlive/texmf-local','/usr/local/share/ghostscript',...ghostscriptFiles];
function inspect(file,plan) {
 const stat=fs.lstatSync(file,{throwIfNoEntry:false});
 if(!stat)return null;
 if(stat.isSymbolicLink()){
  const state={type:'link',target:fs.readlinkSync(file)};
  plan?.push({file,state});
  return state;
 }
 if(stat.isDirectory()){
  const entries=fs.readdirSync(file).sort();
  const digest=crypto.createHash('sha256');
  for(const name of entries){
   digest.update(JSON.stringify([name,inspect(path.join(file,name),plan)]));
  }
  plan?.push({file,state:{type:'directory'}});
  return {type:'directory',entries,sha256:digest.digest('hex')};
 }
 if(stat.isFile()){
  const digest=crypto.createHash('sha256');
  const fd=fs.openSync(file,'r');
  try{
   const buffer=Buffer.allocUnsafe(Math.min(stat.size,65536)||1);
   let count;
   while((count=fs.readSync(fd,buffer))>0)digest.update(buffer.subarray(0,count));
  }finally{fs.closeSync(fd);}
  const state={type:'file',sha256:digest.digest('hex')};
  plan?.push({file,state});
  return state;
 }
 throw new Error('Unexpected MacTeX resource type: '+file);
}
function installedYears(base){
 return fs.existsSync(base)?fs.readdirSync(base).filter(name=>/^\d{4}(basic)?$/.test(name)):[];
}
function checkInstallLocation(base='/usr/local/texlive'){
 if(installedYears(base).length)throw new Error('An existing TeX Live installation is present. Reuse or repair it before installing another system distribution.');
}
function capture(base,locations,createdTrees,priorTrees,overwritten){
 const years=installedYears(base);
 const resources=locations.map(file=>{
  const plan=[];
  const state=inspect(file,plan);
  if(state?.type==='directory'){
   const entries=plan.map(entry=>[path.relative(file,entry.file),entry.state]);
   createdTrees[file]=Object.fromEntries(entries.filter(([name])=>!Object.hasOwn(priorTrees?.[file]||{},name)));
   if(overwritten)overwritten[file]=Object.fromEntries(entries.filter(([name,state])=>{
    const original=priorTrees[file]?.[name];
    return original?.type==='file'&&state.type==='file'&&original.sha256!==state.sha256;
   }));
  }
  return [file,state];
 });
 return {years,shared:Object.fromEntries(resources)};
}
function listVendorReceipts(){
 if(process.platform!=='darwin')return {};
 const query=(...args)=>require('node:child_process').execFileSync('/usr/sbin/pkgutil',args,{encoding:'utf8'});
 const ids=query('--pkgs').split(/\r?\n/).filter(isTexReceipt);
 return Object.fromEntries(ids.map(id=>[id,query('--pkg-info-plist',id)]));
}
function isTexReceipt(id){
 return /^org\.tug\.(?:mactex|basictex|texlive)(?:[.-][a-z0-9._-]+)?$/i.test(id);
}
function backupDirectory(item){
 if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(item.backupId))throw new Error('Invalid macOS backup identifier.');
 return '/private/var/root/vezquill-'+item.backupId;
}
function backupFile(item,file){
 if(!shared.some(root=>file===root||file.startsWith(root+path.sep))||path.normalize(file)!==file)throw new Error('Unknown macOS backup source.');
 return backupDirectory(item)+'/'+crypto.createHash('sha256').update(file).digest('hex');
}
function checkFileParent(file){
 const parent=path.dirname(file);
 const expected=parent.startsWith('/etc/')?'/private'+parent:parent;
 if(fs.realpathSync(parent)!==expected)throw new Error('Changed system configuration directory: '+file);
}
async function reconcileReceipts(item,run,list=listVendorReceipts){
 if(!Object.keys(item.vendorReceipts||{}).length)return [];
 const current=list(),pending=[];
 for(const [id,info] of Object.entries(item.vendorReceipts)){
  if(!isTexReceipt(id))throw new Error('Unknown TeX package receipt: '+id);
  if(!Object.hasOwn(current,id))continue;
  if(current[id]!==info){pending.push(id);continue;}
  await run('/usr/bin/sudo',['--','/usr/sbin/pkgutil','--forget',id]);
 }
 return pending;
}
async function installRecorded(root,id,invoke,base='/usr/local/texlive',locations=shared,list=listVendorReceipts){
 checkInstallLocation(base);
 const existing=ledger.read(root).components.find(item=>item.id===id);
 const treesNow={};
 const baseline=capture(base,locations,treesNow);
 const retry=existing?.kind==='mac-package'&&existing.status==='partial'&&
  JSON.stringify(existing.after?.shared)===JSON.stringify(baseline.shared);
 if(existing&&(!retry||!existing.priorTrees||!existing.priorReceipts||(existing.backupId&&!existing.backupReady))){
  throw new Error('Use Uninstall to clear the previous recorded TeX installation before reinstalling.');
 }
 const before=retry?existing.before:baseline;
 const priorTrees=retry?existing.priorTrees:treesNow;
 const receiptsNow=list();
 const priorReceipts=retry?{...existing.priorReceipts,...Object.fromEntries(Object.entries(receiptsNow)
  .filter(([name,info])=>existing.vendorReceipts?.[name]!==info))}:receiptsNow;
 const originals=locations.filter(file=>shared.includes(file)).flatMap(file=>{
  if(before.shared[file]?.type==='file')return [file];
  return Object.entries(treesNow[file]||{}).filter(([,state])=>state.type==='file').map(([name])=>path.join(file,name));
 });
 const backupId=retry?existing.backupId:originals.length?crypto.randomUUID():undefined;
 ledger.record(root,{id,kind:'mac-package',status:'installing',before,priorTrees,priorReceipts,backupId,paths:[]});
 let completed=false;
 try{
  if(backupId&&!retry){
   const run=require('../setup-core.cjs').run;
   await run('/usr/bin/sudo',['--','/bin/mkdir','-m','700','--',backupDirectory({backupId})]);
   for(const file of originals){
    checkFileParent(file);
    await run('/usr/bin/sudo',['--','/bin/cp','-pP',file,backupFile({backupId},file)]);
   }
   ledger.record(root,{id,backupReady:true});
  }
  await invoke();
  completed=true;
 }finally{
  const createdTrees={};
  const overwritten={};
  const after=capture(base,locations,createdTrees,priorTrees,overwritten);
  const paths=after.years.filter(year=>!before.years.includes(year)).map(year=>path.join(base,year));
  const changes=locations.filter(file=>JSON.stringify(before.shared[file])!==JSON.stringify(after.shared[file]));
  ledger.record(root,{id,status:completed&&paths.length?'installed':'partial',paths,after,changes,createdTrees,overwritten});
  const vendorReceipts=Object.fromEntries(Object.entries(list()).filter(([name])=>!Object.hasOwn(priorReceipts,name)&&isTexReceipt(name)));
  ledger.record(root,{id,vendorReceipts});
  if(completed&&!paths.length)throw new Error('macOS installer returned success without creating a TeX distribution.');
 }
}
async function removeRecordedTree(plan,run) {
 for(const {file,state} of plan){
  if(fs.realpathSync(path.dirname(file))!==path.dirname(file))throw new Error('Changed shared TeX parent: '+file);
  if(state.type==='directory'){
   await run('/usr/bin/sudo',['--','/bin/rmdir','--',file]);
  }else{
   if(JSON.stringify(inspect(file))!==JSON.stringify(state))throw new Error('Changed shared TeX file: '+file);
   await run('/usr/bin/sudo',['--','/bin/rm','-f','--',file]);
  }
 }
}
async function reconcileShared(item,run,locations=shared) {
 const pending=[];
 for(const file of item.changes||[]){
  if(!locations.includes(file)||!Object.hasOwn(item.before?.shared||{},file)||!Object.hasOwn(item.after?.shared||{},file)){
   throw new Error('Unknown shared resource in MacTeX receipt.');
  }
  const before=item.before.shared[file],after=item.after.shared[file];
  const plan=after?.type==='directory'?[]:undefined;
  const current=inspect(file,plan);
  if(JSON.stringify(current)===JSON.stringify(before))continue;
  const created=before===null&&JSON.stringify(current)===JSON.stringify(after);
  const recorded=item.createdTrees?.[file];
  if(item.backupId&&before?.type==='file'&&current?.type==='file'&&JSON.stringify(current)===JSON.stringify(after)){
   checkFileParent(file);
   if(fs.lstatSync(file).nlink!==1)throw new Error('Cannot restore a multiply linked file: '+file);
   const tmp=`${file}.vezquill-restore-${crypto.randomBytes(6).toString('hex')}`;
   await run('/usr/bin/sudo',['--','/bin/cp','-pP',backupFile(item,file),tmp]);
   try{await run('/usr/bin/sudo',['--','/bin/mv','-f','--',tmp,file]);}
   catch(error){await run('/usr/bin/sudo',['--','/bin/rm','-f','--',tmp]).catch(()=>{});throw error;}
  }else if(created&&current?.type==='file'&&['/etc/paths.d/TeX','/etc/manpaths.d/TeX'].includes(file)){
   // Both directories reside under /private/etc on macOS. Reject a redirected parent.
   if(fs.realpathSync(path.dirname(file))!==path.join('/private',path.dirname(file)))throw new Error('Changed system configuration directory: '+file);
   await run('/usr/bin/sudo',['--','/bin/rm','-f','--',file]);
  }else if(created&&ghostscriptFiles.includes(file)&&['link','file'].includes(current?.type)){
   if(fs.realpathSync(path.dirname(file))!==path.dirname(file))throw new Error('Changed Ghostscript binary directory: '+file);
   await run('/usr/bin/sudo',['--','/bin/rm','-f','--',file]);
  }else if((before===null||before?.type==='directory')&&current?.type==='directory'&&recorded){
   for(const entry of plan){
    const name=path.relative(file,entry.file);
    const installed=item.overwritten?.[file]?.[name];
    if(item.backupReady&&installed?.type==='file'&&entry.state.type==='file'&&entry.state.sha256===installed.sha256){
     checkFileParent(entry.file);
     if(fs.lstatSync(entry.file).nlink!==1)throw new Error('Cannot restore a multiply linked file: '+entry.file);
     const tmp=`${entry.file}.vezquill-restore-${crypto.randomBytes(6).toString('hex')}`;
     await run('/usr/bin/sudo',['--','/bin/cp','-pP',backupFile(item,entry.file),tmp]);
     try{await run('/usr/bin/sudo',['--','/bin/mv','-f','--',tmp,entry.file]);}
     catch(error){await run('/usr/bin/sudo',['--','/bin/rm','-f','--',tmp]).catch(()=>{});throw error;}
     continue;
    }
    if((!name&&before!==null)||!Object.hasOwn(recorded,name)||JSON.stringify(entry.state)!==JSON.stringify(recorded[name]))continue;
    if(entry.state.type==='directory'&&fs.readdirSync(entry.file).length)continue;
    await removeRecordedTree([entry],run);
   }
  }else if(created&&current?.type==='directory'&&after.sha256&&current.entries.length){
   if(fs.realpathSync(file)!==file)throw new Error('Changed shared TeX directory: '+file);
   await removeRecordedTree(plan,run);
  }else if(before===null&&after?.type==='directory'&&current?.type==='directory'&&!current.entries.length){
   if(fs.realpathSync(file)!==file)throw new Error('Changed shared TeX directory: '+file);
   await run('/usr/bin/sudo',['--','/bin/rmdir','--',file]);
  }
  if(JSON.stringify(inspect(file))!==JSON.stringify(before))pending.push(file);
 }
 return pending;
}
async function removeBackups(item,run){
 if(item.backupId)await run('/usr/bin/sudo',['--','/bin/rm','-rf','--',backupDirectory(item)]);
}
module.exports={checkInstallLocation,installRecorded,reconcileShared,reconcileReceipts,removeBackups};
