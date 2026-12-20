const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const ledger=require('./install-ledger.cjs'),core=require('./setup-core.cjs'),installSettings=require('./install-settings.cjs');
const {choose,question,confirmChoice,renderHeader,spinTask,showNote,showOutro,logSuccess,logInfo,logWarn}=require('./setup-terminal.cjs');
const PS_BIN=process.platform==='win32'?path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'):'powershell.exe';
const generated=['node_modules','.next','tmp','temp','out','tsconfig.tsbuildinfo','next-env.d.ts','Vezquill Setup.lnk','public/vezquill.ico','public/vendor/pdf.min.mjs','public/vendor/pdf.worker.min.mjs','public/vendor/pdfjs','public/vendor/PDFJS-LICENSE'];
function isMatchingBridgeProcess(pid,startedAt){
 if(!Number.isInteger(pid)||pid<=1||pid===process.pid)return false;
 try{process.kill(pid,0);}catch(e){if(e.code==='ESRCH')return false;}
 try{
  if(process.platform==='win32'){
   const out=cp.execFileSync(PS_BIN,['-NoProfile','-NonInteractive','-Command',`$p=Get-CimInstance Win32_Process -Filter "ProcessId=${pid}";if($p){[pscustomobject]@{cmd=$p.CommandLine;start=$p.CreationDate.ToUniversalTime().ToString('o')}|ConvertTo-Json -Compress}`],{encoding:'utf8',windowsHide:true,timeout:5000}).trim();
   if(!out)return false;
   const info=JSON.parse(out);
   if(typeof info.cmd!=='string'||!/crawl4ai-bridge\.py/i.test(info.cmd))return false;
   if(startedAt&&info.start){
    const expectedMs=Date.parse(startedAt),actualMs=Date.parse(info.start);
    if(Number.isFinite(expectedMs)&&Number.isFinite(actualMs)&&Math.abs(actualMs-expectedMs)>120000)return false;
   }
   return true;
  }
  const out=cp.execFileSync('/bin/ps',['-p',String(pid),'-o','lstart=,command='],{encoding:'utf8',timeout:5000}).trim();
  if(!out||!/crawl4ai-bridge\.py/.test(out))return false;
  if(startedAt){
   const parts=out.match(/^([A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d+\s+\d+:\d+:\d+\s+\d{4})\s+(.*)$/);
   if(parts){
    const expectedMs=Date.parse(startedAt),actualMs=Date.parse(parts[1]);
    if(Number.isFinite(expectedMs)&&Number.isFinite(actualMs)&&Math.abs(actualMs-expectedMs)>120000)return false;
   }
  }
  return true;
 }catch{return false;}
}
const compilerIds=['tiny','texlive','miktex','basictex','mactex'];
function resolveChatHistoryDir(){
 const explicit=process.env.VEZQUILL_CHAT_HISTORY_DIR?.trim();
 if(explicit)return path.resolve(explicit);
 const dataDir=process.env.VEZQUILL_DATA_DIR?.trim();
 if(dataDir)return path.join(path.resolve(dataDir),'chat-history');
 if(process.platform==='win32')return path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local'),'Vezquill','chat-history');
 if(process.platform==='darwin')return path.join(os.homedir(),'Library','Application Support','Vezquill','chat-history');
 return path.join(process.env.XDG_DATA_HOME||path.join(os.homedir(),'.local','share'),'Vezquill','chat-history');
}
function removeLocal(root,relative){if(![...generated,'projects','vezquill-settings.json'].includes(relative))throw new Error('Unapproved cleanup target.');const file=path.resolve(root,relative);if(!file.startsWith(path.resolve(root)+path.sep))throw new Error('Target escaped checkout.');if(fs.existsSync(file)){if(!fs.realpathSync(path.dirname(file)).startsWith(fs.realpathSync(root)+path.sep)&&fs.realpathSync(path.dirname(file))!==fs.realpathSync(root))throw new Error('Cleanup parent escaped checkout.');if(fs.lstatSync(file).isSymbolicLink())throw new Error('Refusing linked cleanup root.');fs.rmSync(file,{recursive:true,force:true,maxRetries:3});}}
function removeServerLog(data){
 try{
  const logFile=path.join(path.resolve(data),'.vezquill-server.log');
  const st=fs.lstatSync(logFile,{throwIfNoEntry:false});
  if(st&&!st.isSymbolicLink()&&st.isFile())fs.rmSync(logFile,{force:true,maxRetries:3});
 }catch{}
}
async function removeComponent(root,item){
 if(item.kind==='directory'){
  if(!fs.existsSync(item.path)){ledger.forget(root,item.id);return;}
  const target=ledger.assertOwned(root,item);
  if(item.id==='crawl4ai'){
   const pidFile=path.join(target,'bridge.pid');
   try{
    if(fs.lstatSync(pidFile,{throwIfNoEntry:false})?.isFile()){
     const raw=fs.readFileSync(pidFile,'utf8').trim();
     let pid=NaN,startedAt=null;
     if(raw.startsWith('{')){const parsed=JSON.parse(raw);pid=Number(parsed?.pid);startedAt=parsed?.startedAt||null;}
     else if(/^\d+$/.test(raw)){pid=Number(raw);}
     if(isMatchingBridgeProcess(pid,startedAt)){try{process.kill(pid);}catch{}}
    }
   }catch{}
  }
  if(item.id==='node'&&process.execPath.startsWith(target+path.sep)&&process.platform==='win32'){
   const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'vezquill-remove-node-')),request=path.join(temp,'request.json');
   const startedAt=new Date(Date.now()-Math.floor(process.uptime()*1000)).toISOString();
   fs.writeFileSync(request,JSON.stringify({pid:process.pid,startedAt,target,id:ledger.read(root).id,root}));
   ledger.record(root,{id:'node',status:'removal-pending'});
   const child=cp.spawn(PS_BIN,['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'uninstall-runtime.ps1'),'-Request',request],{detached:true,stdio:'ignore',windowsHide:true});
   await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
   child.unref();
   await logInfo('Node removal will start after this uninstaller exits. If it fails, see '+request+'.log');
   return;
  }
  await spinTask(`Removing ${item.id}...`,async()=>{fs.rmSync(target,{recursive:true,force:true,maxRetries:3});ledger.forget(root,item.id);},{successMessage:`Removed ${item.id}`});
  return;
 }
 if(item.kind==='winget'&&item.id==='miktex'&&item.packageId==='MiKTeX.MiKTeX'&&process.platform==='win32'){
  const silent=process.argv.includes('--confirmed-full-cleanup');
  await logInfo('Removing the recorded MiKTeX installation with its Windows uninstaller.');
  await core.run('winget',['uninstall','--exact','--id',item.packageId,...(silent?['--silent','--disable-interactivity']:['--interactive']),'--accept-source-agreements']);
  ledger.forget(root,item.id);
  return;
 }
 if(item.kind==='mac-package'&&['basictex','mactex'].includes(item.id)&&process.platform==='darwin'){
  if(!item.paths?.length&&!item.after)throw new Error('No verified created paths were recorded. Use the vendor repair/uninstall tools.');
  for(const target of item.paths){if(!/^\/usr\/local\/texlive\/\d{4}(basic)?$/.test(target))throw new Error('Invalid package path.');if(!fs.existsSync(target))continue;if(fs.realpathSync(target)!==target)throw new Error('Changed package path.');await core.run('/usr/bin/sudo',['--','/bin/rm','-rf','--',target]);}
  const pending=await require('./installer/mac-package-state.cjs').reconcileShared(item,core.run);
  if(pending.length){
   ledger.record(root,{id:item.id,status:'shared-cleanup-pending'});
   throw new Error('Shared macOS resources still require cleanup: '+pending.join(', '));
  }
  const changedReceipts=await require('./installer/mac-package-state.cjs').reconcileReceipts(item,core.run);
  if(changedReceipts.length)throw new Error('TeX package receipts changed since installation: '+changedReceipts.join(', '));
  await require('./installer/mac-package-state.cjs').removeBackups(item,core.run);
  ledger.forget(root,item.id);await logSuccess('Removed recorded compiler directories and package receipts.');return;
 }
 throw new Error('This component cannot be safely removed automatically.');
}
function cleanupPreview(root,data,settingsMode){
 const receipt=ledger.read(root);
 const lines=['Uninstall this installation',root];
 for(const item of receipt.components){
  if(item.id==='workspace')continue;
  const location=item.path||item.packageId||item.paths?.join(', ');
  lines.push('Remove '+item.id+' ('+item.status+')'+(location?' — '+location:''));
 }
 for(const output of receipt.outputs||[]){
  if(!output.restored)lines.push((output.original?'Restore original ':'Remove installed ')+output.name);
 }
 if(receipt.settings){
  let status='clean';
  try{status=installSettings.inspectSettings(root,data);}catch{status='changed';}
  if(status==='changed'){
   if(settingsMode==='keep')lines.push('Keep modified settings at '+receipt.settings.file);
   else if(settingsMode==='overwrite')lines.push((receipt.settings.original===null?'Remove modified settings at ':'Restore pre-setup settings at ')+receipt.settings.file);
   else lines.push('Modified settings at '+receipt.settings.file+' (keep or remove choice)');
  }else{
   lines.push((receipt.settings.original===null?'Remove installed settings at ':'Restore previous settings at ')+receipt.settings.file);
  }
 }
 if(fs.existsSync(path.join(root,'.vezquill-shortcuts.json')))lines.push('Remove recorded Vezquill shortcuts that still point to this installation.');
 lines.push(receipt.sourceManifestHash?'Remove unchanged downloaded source files.':'Keep source checkout.');
 lines.push('Keep papers, snapshots and reviews in '+path.resolve(data,'projects'));
 lines.push('Keep personal AI chat history in '+resolveChatHistoryDir());
 return lines.join('\n');
}
async function resolveSettingsMode(root,data,{interactive=true,defaultChangedMode='keep'}={}){
 const status=installSettings.inspectSettings(root,data);
 if(status!=='changed')return 'strict';
 if(!interactive)return defaultChangedMode;
 const receipt=ledger.read(root);
 const file=receipt.settings?.file||path.resolve(data,'vezquill-settings.json');
 const choice=await choose(`Application settings modified after setup (${path.basename(file)})`,[
  {value:'keep',label:'Keep modified settings (Recommended)',detail:`Preserve your edited settings in ${file} alongside saved papers while removing Vezquill components.`},
  {value:'overwrite',label:'Remove settings anyway',detail:receipt.settings?.original===null?`Delete modified ${file} and continue uninstall.`:`Restore pre-setup settings at ${file} and continue uninstall.`},
  {value:'cancel',label:'Cancel uninstall',detail:'Exit without removing any compilers, caches, build artifacts or settings.'},
 ]);
 return choice==='cancel'?null:choice;
}
async function removeInstallation(root,data,options={}){
 const settingsMode=options?.settingsMode??'strict';
 if(!['strict','keep','overwrite'].includes(settingsMode))throw new Error('Invalid settings restore mode: '+settingsMode);
 // Pre-flight settings check BEFORE removing any compiler, cache, shortcut, or build artifact.
 const settingsStatus=installSettings.inspectSettings(root,data);
 if(settingsStatus==='changed'&&settingsMode==='strict'){
  installSettings.restore(root,data,{mode:'strict'});
 }
 const failures=[];
 const attempt=async(label,action)=>{try{await action();}catch(error){failures.push(label+': '+error.message);}};
 const entries=ledger.read(root).components;
 if(process.platform==='darwin'){
  await attempt('Mac application',()=>require('./installer/mac-launcher.cjs').removeMacLauncher(root));
 }
 if(process.platform==='win32'&&fs.existsSync(path.join(root,'.vezquill-shortcuts.json'))){
  await attempt('Windows shortcuts',()=>core.run(PS_BIN,['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'setup-shortcut.ps1'),'-Root',root,'-Remove']));
 }
 for(const item of entries.filter(item=>compilerIds.includes(item.id)||item.id==='npm-cache'||item.id==='crawl4ai')){
  await attempt(item.id,()=>removeComponent(root,item));
 }
 if(ledger.read(root).outputs)await attempt('workspace build outputs',()=>spinTask('Restoring workspace build outputs...',async()=>require('./workspace-install.cjs').restore(root),{successMessage:'Removed workspace build outputs'}));
 else await logInfo('No ownership record for build outputs. Legacy or untracked files are retained.');
 await attempt('settings',()=>installSettings.restore(root,data,{mode:settingsMode}));
 removeServerLog(data);
 if(failures.length)throw new Error(failures.join('\n'));
 const runtime=entries.find(item=>item.id==='node');
 if(runtime)await removeComponent(root,runtime);
 if(entries.some(item=>item.id==='workspace'))ledger.forget(root,'workspace');
}
function parseSettingsModeArg(argv){
 const flag=argv.find(arg=>arg.startsWith('--settings-mode='));
 if(!flag)return null;
 const mode=flag.slice('--settings-mode='.length);
 if(!['strict','keep','overwrite'].includes(mode))throw new Error('Invalid --settings-mode value.');
 return mode;
}
async function main(){const root=path.resolve(__dirname,'..'),data=process.env.VEZQUILL_DATA_DIR||root;
 if(process.argv.includes('--list')){console.log(JSON.stringify(ledger.read(root).components.map(({id,kind,status})=>({id,kind,status})),null,2));return;}
 if(!process.argv.includes('--confirmed-full-cleanup'))await renderHeader('Uninstall Vezquill',root);
 if(!await core.isPortAvailable(Number(process.env.VEZQUILL_PORT||2303)).catch(()=>false))throw new Error('Stop the Vezquill server before cleanup. The configured port is occupied.');
 const explicitMode=parseSettingsModeArg(process.argv);
 if(process.argv.includes('--confirmed-full-cleanup')){
  const settingsMode=explicitMode??await resolveSettingsMode(root,data,{interactive:false,defaultChangedMode:'keep'});
  await removeInstallation(root,data,{settingsMode});
  return;
 }
 let advanced=process.argv.includes('--individual');
 if(!advanced && process.platform!=='win32'){
  return require('./maintenance/uninstall-managed.cjs').uninstallManaged(root,data,removeInstallation);
 }
 for(;;){
  let choice;
  if(!advanced){
   if(process.platform==='win32' && process.env.VEZQUILL_WINDOWS_LAUNCHER==='1'){
    const mode=await resolveSettingsMode(root,data,{interactive:true});
    if(mode===null){await showOutro('Uninstall cancelled. Nothing was removed.');process.exitCode=48;return;}
    process.exitCode=mode==='keep'?46:mode==='overwrite'?47:44;
    return;
   }
   await showNote(cleanupPreview(root,data),'Planned cleanup');
   const answer=(await question('Remove listed items? [y/N] or A for individual options:',{placeholder:'y / N / a'})).toLowerCase();
   if(answer==='a'){advanced=true;continue;}
   if(!['y','yes'].includes(answer)){await showOutro('Uninstall cancelled.');return;}
   choice='all';
  }else{
   const orphans=ledger.findOrphanToolchains([root]);
   const orphanBytes=orphans.reduce((sum,item)=>sum+item.sizeBytes,0);
   choice=await choose('Individual cleanup options',[
    {value:'generated',label:'Application dependencies and generated builds',detail:'Remove node_modules, build/test output and generated shortcut/icon. Keep source, settings and papers.'},
    {value:'engines',label:'Setup-owned compiler installations',detail:'Choose individually. Existing/untracked installations are never selected automatically.'},
    {value:'settings',label:'Reset application settings',detail:'Remove this checkout’s settings. Browser AI preferences are separate; clear them in your browser if needed.'},
    {value:'papers',label:'Delete saved projects and papers',detail:'Permanent deletion including snapshots and reviews. Requires typed confirmation.'},
    {value:'node',label:'Setup-owned Node runtime',detail:'Only a private runtime logged by this installation. Your pre-existing system Node.js and Git are preserved.'},
    ...(orphans.length?[{value:'orphans',label:`Orphaned toolchains (${ledger.formatBytes(orphanBytes)})`,detail:`Remove ${orphans.length} unused toolchain folder(s) from missing installations.`}]:[]),
    {value:'done',label:'Finish',detail:'Leave remaining files in place.'}
   ]);
  }
  if(choice==='done'){await showOutro('Cleanup finished.');break;}
  try{if(choice==='all'){
   const settingsMode=await resolveSettingsMode(root,data,{interactive:true});
   if(settingsMode===null){await showOutro('Uninstall cancelled. Nothing was removed.');return;}
   await removeInstallation(root,data,{settingsMode});
   if(require('./maintenance/bootstrap-source.cjs').removeSource(root)){
    await showNote('Downloaded source removed. Additional files are kept in '+root+'\nSaved project location: '+path.resolve(data,'projects'),'Uninstall complete');
   }else{
    await showNote('Source checkout kept in '+root+'\nSaved project location: '+path.resolve(data,'projects'),'Uninstall complete');
   }
   await showOutro('Vezquill cleanup finished.');
   break;
  }else if(choice==='orphans'){
   const orphans=ledger.findOrphanToolchains([root]);
   await showNote(orphans.map(item=>`- ${item.id} (${ledger.formatBytes(item.sizeBytes)}) · ${item.reason}${item.recordedRoot?' ('+item.recordedRoot+')':''}`).join('\n'),'Orphaned toolchains');
   if(await confirmChoice('Remove listed orphaned toolchains?',{initialValue:false})){
    for(const item of orphans){ledger.removeOrphanToolchain(item.path,[root]);await logSuccess('Removed '+item.id);}
   }
  }else if(choice==='generated'){
   if(!ledger.read(root).outputs){await logInfo('No recorded build outputs to remove.');continue;}
   if(await choose('Remove the installed build and restore previous files?',[
    {value:'yes',label:'Remove installed build',detail:'Restore the files saved before setup.'},
    {value:'no',label:'Keep installed build',detail:'Return to cleanup options.'},
   ])==='yes')await spinTask('Restoring workspace build outputs...',async()=>require('./workspace-install.cjs').restore(root),{successMessage:'Restored workspace build outputs'});
  }
  else if(choice==='settings'||choice==='papers'){
   const phrase=choice==='papers'?'DELETE PAPERS':'RESET SETTINGS';
   if(await question('Type '+phrase+' to confirm:')!==phrase)continue;
   removeLocal(data,choice==='papers'?'projects':'vezquill-settings.json');
   if(choice==='settings'){
    const rec=ledger.read(root);
    if(rec.settings){delete rec.settings;ledger.save(root,rec);}
   }
   await logSuccess(choice==='papers'?'Deleted saved projects and papers.':'Reset application settings.');
  }
  else{
   const entries=ledger.read(root).components.filter(item=>choice==='node'?item.id==='node':[...compilerIds,'crawl4ai'].includes(item.id));
   if(!entries.length){await logInfo('No setup-owned components recorded. Nothing external was removed.');continue;}
   const id=await choose('Choose a recorded component',[...entries.map(item=>({value:item.id,label:item.id+' / '+item.status,detail:item.path||'Vendor installation recorded by this checkout.'})),{value:'back',label:'Back',detail:'No changes.'}]);
   if(id==='back')continue;
   if(!await confirmChoice('Remove '+id+'?',{initialValue:false}))continue;
   await removeComponent(root,entries.find(item=>item.id===id));
  }
  await logSuccess('Selected cleanup completed.');if(choice==='node'){await showOutro('Cleanup finished.');break;}}catch(error){await logWarn('Cleanup stopped: '+error.message);}
 }
}
if(require.main===module)main().catch(error=>{if(!error?.clackCancelled)console.error(error.message);process.exitCode=1;});
module.exports={removeLocal,removeComponent,removeInstallation,cleanupPreview,resolveSettingsMode};
