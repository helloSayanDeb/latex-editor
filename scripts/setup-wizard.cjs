const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const ledger=require('./install-ledger.cjs');
const core=require('./setup-core.cjs'),{choose,question,amber,printBanner}=require('./setup-terminal.cjs');
const root=path.resolve(__dirname,'..'),data=process.env.VEZQUILL_DATA_DIR||root,flags=new Set(process.argv.slice(2));

async function runChildWizard(scriptArgs, cwd) {
 const code = await new Promise((resolve, reject) => {
  const child = require('node:child_process').spawn(process.execPath, scriptArgs, {
   cwd, stdio: 'inherit', windowsHide: true,
  });
  child.once('error', reject);
  child.once('exit', (exitCode, signal) => {
   if (signal) reject(new Error(`${path.basename(scriptArgs[0])} interrupted (${signal}).`));
   else resolve(exitCode ?? 0);
  });
 });
 if (code === 42 || code === 44 || code === 45) {
  process.exitCode = code;
  return;
 }
 if (code !== 0) throw new Error(`${path.basename(scriptArgs[0])} failed (${code}).`);
}

function compareVersions(a,b){
 const pa=String(a).split('.').map(Number),pb=String(b).split('.').map(Number);
 for(let i=0;i<Math.max(pa.length,pb.length);i++){
  const diff=(pa[i]||0)-(pb[i]||0);
  if(diff!==0)return diff;
 }
 return 0;
}

async function main(){
 if(Number(process.versions.node.split('.')[0])<22)throw new Error('Use Node.js 22 or newer.');
 if(flags.has('--check')){const results=await core.verifyAll(data);if(!results.every(result=>result.ok))process.exitCode=1;return;}
 if(process.platform==='darwin'&&!['arm64','x64'].includes(core.hostArch()))throw new Error('Mac setup requires Apple Silicon or Intel x64.');
 if(process.platform==='win32'&&!['x64','arm64'].includes(core.hostArch()))throw new Error('Automatic setup requires Windows x64 or ARM64.');
 if(!process.stdin.isTTY)throw new Error('Run setup in an interactive terminal, or use --check.');
 const updater=require('./update-source.cjs');
 updater.recoverUpdate(root);

 const standardRoot=ledger.standardInstallDir();
 const isStandardRoot=path.resolve(root).toLowerCase()===path.resolve(standardRoot).toLowerCase();
 const preReceipt=ledger.readValidReceipt(root);
 const preWorkspace=preReceipt?.components.find(item=>item.id==='workspace');
 const preBuilt=fs.existsSync(path.join(root,'.next','BUILD_ID')) && fs.existsSync(path.join(root,'node_modules','next','dist','bin','next'));
 const preInstalled=preBuilt && preWorkspace?.status==='installed';
 const preInterrupted=!preInstalled && Boolean(preReceipt?.components.some(item=>item.id!=='node'||item.status!=='installed'));

 if(flags.has('--run')&&preInstalled)return launch(root,data);

 const bundleInfo=!isStandardRoot&&!preInstalled&&!preInterrupted?updater.parseBundleInfo(root):null;
 if(bundleInfo){
  const greeting=' Welcome to Vezquill ';
  const border='─'.repeat(greeting.length);
  console.log(amber(`╭${border}╮\n│${greeting}│\n╰${border}╯`));
  printBanner();
  await question('A LaTeX editor for proofs, lemmas & everything between.\nPress Enter to continue.');

  const stdPkg=path.join(standardRoot,'package.json');
  const stdHasFiles=fs.existsSync(stdPkg)&&fs.existsSync(path.join(standardRoot,'scripts','setup-wizard.cjs'));
  if(stdHasFiles){
   const stdVersion=JSON.parse(fs.readFileSync(stdPkg,'utf8')).version;
   const stdReceipt=ledger.readValidReceipt(standardRoot);
   const stdBuilt=fs.existsSync(path.join(standardRoot,'.next','BUILD_ID'))&&fs.existsSync(path.join(standardRoot,'node_modules','next','dist','bin','next'));
   const stdInstalled=Boolean(stdBuilt&&stdReceipt?.components.some(c=>c.id==='workspace'&&c.status==='installed'));
   const cmp=compareVersions(bundleInfo.version,stdVersion);
   const verb=cmp>0?'Update':cmp<0?'Downgrade':'Repair';
   const choice=await choose(`Extracted Vezquill ${bundleInfo.version} archive`,[
    {value:'update-standard',label:`${verb} standard installation (v${stdVersion} → v${bundleInfo.version})`,detail:`Apply this bundle to ${standardRoot}. Keeps saved papers, settings, compilers and shortcuts.`},
    ...(stdInstalled?[{value:'run-standard',label:`Run existing standard installation (v${stdVersion})`,detail:`Open Vezquill from ${standardRoot} without modifying it.`}]:[]),
    {value:'uninstall-standard',label:'Uninstall standard installation',detail:`Review and remove the installation in ${standardRoot}.`},
    {value:'portable',label:'Install here instead (Portable)',detail:`Keep this extracted folder (${root}) as a separate portable installation.`},
   ]);
   if(choice==='run-standard')return launch(standardRoot,standardRoot);
   if(choice==='uninstall-standard'){
    if(process.platform==='win32'&&process.env.VEZQUILL_WINDOWS_LAUNCHER==='1'&&fs.existsSync(path.join(standardRoot,'scripts','uninstall-windows.ps1'))){
     process.exitCode=45;
     return;
    }
    return runChildWizard([path.join(standardRoot,'scripts','uninstall-wizard.cjs')],standardRoot);
   }
   if(choice==='update-standard'){
    const result=await updater.installBundle(root,standardRoot);
    if(result.mode==='copied'){
     console.log(`\n  Updated files at ${standardRoot}. Continuing setup there...`);
     return runChildWizard([path.join(standardRoot,'scripts','setup-wizard.cjs'),...process.argv.slice(2)],standardRoot);
    }
    if(process.platform==='win32'&&!flags.has('--no-shortcut')){
     try{await require('./setup-shortcut.cjs').createShortcut(standardRoot);}catch(error){console.log('  Shortcut could not be created: '+error.message);}
    }
    console.log(amber(`\n  Standard installation updated to v${bundleInfo.version} at ${standardRoot}.`));
    const next=await choose('Standard installation ready',[
     {value:'run',label:'Run Vezquill',detail:'Open the updated workstation.'},
     {value:'done',label:'Finish',detail:'Exit setup. You may delete this extracted folder.'},
    ]);
    if(next==='run')return launch(standardRoot,standardRoot);
    return;
   }
  }else{
   const choice=await choose('Choose installation destination',[
    {value:'install-standard',label:'Install to standard folder (Recommended)',detail:`Install Vezquill v${bundleInfo.version} into ${standardRoot}. You can delete this extracted folder afterward.`},
    {value:'portable',label:'Install here instead (Portable)',detail:`Install inside ${root}. Keep this folder to run Vezquill.`},
   ]);
   if(choice==='install-standard'){
    await updater.installBundle(root,standardRoot);
    console.log(`\n  Copied application files to ${standardRoot}. You may delete this extracted folder after setup finishes.`);
    return runChildWizard([path.join(standardRoot,'scripts','setup-wizard.cjs'),...process.argv.slice(2)],standardRoot);
   }
  }
 }

 updater.registerBundle(root);
 const {components,sourceManifestHash}=ledger.read(root);
 const workspace=components.find(item=>item.id==='workspace');
 const built=fs.existsSync(path.join(root,'.next','BUILD_ID')) && fs.existsSync(path.join(root,'node_modules','next','dist','bin','next'));
 const installed=built && workspace?.status==='installed';
 if(flags.has('--run')&&installed)return launch(root,data);
 if(!bundleInfo){
  const greeting=' Welcome to Vezquill ';
  const border='─'.repeat(greeting.length);
  console.log(amber(`╭${border}╮\n│${greeting}│\n╰${border}╯`));
  printBanner();
  await question('A LaTeX editor for proofs, lemmas & everything between.\nPress Enter to continue.');
 }
 const orphans=ledger.findOrphanToolchains([root,standardRoot]);
 const orphanBytes=orphans.reduce((sum,item)=>sum+item.sizeBytes,0);
 const interrupted=!installed && components.some(item=>item.id!=='node'||item.status!=='installed');
 const action=await choose('Vezquill setup',installed?[
  {value:'run',label:'Run Vezquill',detail:'Open the installed workstation.'},
  {value:'repair',label:sourceManifestHash?'Reinstall latest':'Rebuild local files',detail:sourceManifestHash?'Download the latest main revision and rebuild. Keep papers, settings and compilers.':'This checkout or archive is unmanaged. Rebuild the current files and check compilers.'},
  {value:'remove',label:'Uninstall',detail:'Review and remove installed components.'},
  ...(orphans.length?[{value:'orphans',label:`Clean up orphaned toolchains (${ledger.formatBytes(orphanBytes)})`,detail:`Remove ${orphans.length} leftover toolchain folder(s) from missing installations.`}]:[]),
 ]:interrupted?[
  {value:'resume',label:'Resume installation',detail:'Retry setup and verify the installed compilers.'},
  {value:'remove',label:'Uninstall partial installation',detail:'Review and remove components recorded during setup.'},
 ]:[
  {value:'install',label:'Install',detail:'Prepare the workstation for later.'},
  {value:'both',label:'Install and run',detail:'Open Vezquill after setup.'},
 ]);
 if(action==='orphans'){
  console.log('\nOrphaned toolchains:');
  for(const item of orphans){
   console.log(`  - ${item.id} (${ledger.formatBytes(item.sizeBytes)}) · ${item.components.join(', ')||'empty'} · ${item.reason}${item.recordedRoot?' ('+item.recordedRoot+')':''}`);
  }
  const ans=(await question('\nRemove these unused toolchain folders? [y/N]')).toLowerCase();
  if(['y','yes'].includes(ans)){
   for(const item of orphans){
    ledger.removeOrphanToolchain(item.path,[root,standardRoot]);
    console.log(`  Removed ${item.id} (${ledger.formatBytes(item.sizeBytes)})`);
   }
  }
  return;
 }
 if(action==='remove'){
  if(process.platform==='win32'&&process.env.VEZQUILL_WINDOWS_LAUNCHER==='1'){
   process.exitCode=42;
   return;
  }
  return core.run(process.execPath,[path.join(__dirname,'uninstall-wizard.cjs')]);
 }
 if(action==='run')return launch(root,data);
 if(action==='repair' && sourceManifestHash){
  if(process.platform==='win32')return core.run('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(root,'bootstrap.ps1'),'-InstallDirectory',root,'-Update']);
  return core.run('/bin/bash',[path.join(root,'bootstrap.sh'),'--update'],{env:{...process.env,VEZQUILL_INSTALL_DIRECTORY:root}});
 }
 if(action==='install')flags.add('--no-launch');
 if(!flags.has('--no-launch')){const port=Number(process.env.VEZQUILL_PORT||2303);if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid VEZQUILL_PORT.');await new Promise((resolve,reject)=>{const test=net.createServer();test.once('error',()=>reject(new Error(`Port ${port} is occupied. Stop the existing server before setup, or choose VEZQUILL_PORT.`)));test.listen(port,'127.0.0.1',()=>test.close(resolve));});}
 ledger.record(root,{id:'workspace',kind:'workspace',status:'installing'});
 console.log('  1 / 5  Prepare the application');
 if(!flags.has('--skip-build')){
  require('./workspace-install.cjs').prepare(root);
  const cache=ledger.claim(root,'npm-cache');
  const options={cwd:root,env:{...process.env,CI:'1',NEXT_TELEMETRY_DISABLED:'1',npm_config_cache:cache},stdio:['ignore','inherit','inherit']};
  if(process.platform==='win32')await core.run('powershell.exe',['-NoProfile','-Command','& npm.cmd ci --omit=dev --no-audit --no-fund; exit $LASTEXITCODE'],options);
  else await core.run('npm',['ci','--omit=dev','--no-audit','--no-fund'],options);
  await core.run(process.execPath,[path.join(__dirname,'sync-pdf-assets.cjs')],options);
  await core.run(process.execPath,[path.join(root,'node_modules','next','dist','bin','next'),'build'],options);
  ledger.complete(root,'npm-cache');
 }
 console.log('\n  2 / 5  Check actual PDF compilation');let results=await core.verifyAll(data);
 while(!results.every(result=>result.ok)){
  console.log('\n  Available disk space and package sizes vary. Estimates below include growth, not a guaranteed download size.');
  try{const free=fs.statfsSync(data);console.log('  Free space on the data volume: '+Math.round(Number(free.bavail)*Number(free.bsize)/1024**3)+' GB');}catch{}
  const reusable=core.existingVezquillTexBins(data);
  const choice=await choose('Choose a TeX distribution',[
   ...core.distributions(),
   ...reusable.map(item=>({value:'reuse:'+item.binDirectory,label:'Reuse existing Vezquill TeX compilers',summary:item.binDirectory,detail:`Reuse verified engines (${item.engines.join(', ')}) from ${item.sourceLabel} without downloading another distribution.`})),
   {value:'custom',label:'Use an existing compiler directory',detail:'Keep your installation. Supply the absolute bin folder containing the engines.'},
   {value:'retry',label:'Check again',detail:'Use after repairing packages or finishing an installation.'},
   ...(results.some(result=>result.ok)?[{value:'partial',label:'Continue with verified engines only',detail:'Failed engines remain unavailable; installation is not reported as fully verified.'}]:[]),
   {value:'editing',label:'Continue with editing only',detail:'No default compiler is marked verified. Install a distribution later in Vezquill setup.'},
  ]);
  if(choice==='editing'){
   if(core.readSettings(data).defaultEngine){
    require('./install-settings.cjs').write(root,data,{defaultEngine:undefined});
   }
   results=[];
   break;
  }
  if(choice==='partial')break;
  try{
   if(choice.startsWith('reuse:')){
    const directory=choice.slice(6);
    if(!path.isAbsolute(directory)||!fs.statSync(directory).isDirectory())throw new Error('Compiler directory is no longer available.');
    require('./install-settings.cjs').write(root,data,{binDirectory:directory});
   }
   else if(choice==='custom'){const directory=await question('Absolute compiler bin directory:');if(!path.isAbsolute(directory)||!fs.statSync(directory).isDirectory())throw new Error('Choose an existing absolute directory.');require('./install-settings.cjs').write(root,data,{binDirectory:directory});}
   else if(choice!=='retry'){
    let option=core.distributions().find(item=>item.value===choice);
    let size;
    if(choice==='texlive'){
     size=await choose('Choose installation size',[...core.texLiveSizes,{value:'back',label:'Back',detail:'Return to distribution choices.'}]);
     if(size==='back')continue;
     const selected=core.texLiveSizes.find(item=>item.value===size);
     option={label:option.label+' / '+selected.label,detail:selected.detail};
    }
    const confirmation=await choose('Download and install '+option.label+'?',[
     {value:'yes',label:'Install selected distribution',detail:option.detail+' Official vendor downloads; OS approval may be required.'},
     {value:'no',label:'Back',detail:'No download or installation.'}
    ]);
    if(confirmation==='no')continue;
    console.log('  3 / 5  Download / install - vendor progress follows');
    await core.install(choice,root,data,size);
   }
   console.log('\n  4 / 5  Verify all three engines again');results=await core.verifyAll(data);
  }catch(error){console.error('\n  Installation/check failed: '+error.message+'\n  You can retry, choose an existing directory or continue editing.');}
 }
 const verified=results.filter(result=>result.ok);
 if(verified.length){const engine=await choose('Choose the default engine',verified.map(result=>({value:result.engine,label:result.engine,detail:result.engine==='pdflatex'?'Fast conventional documents; standard LaTeX fonts.':result.engine==='xelatex'?'Unicode, system/OpenType fonts and multilingual documents.':'Unicode/OpenType fonts and Lua-based typesetting.'})));const selected=verified.find(result=>result.engine===engine);require('./install-settings.cjs').write(root,data,{defaultEngine:engine,binDirectory:path.dirname(selected.file)});console.log(amber(verified.length===3?'\n  All three engines verified successfully.':'\n  Partial setup: '+verified.length+'/3 engines verified.'));}
 if(process.platform==='win32'&&!flags.has('--no-shortcut')){try{await require('./setup-shortcut.cjs').createShortcut(root);}catch(error){console.log('  Shortcut could not be created: '+error.message);}}
 ledger.complete(root,'workspace');
 if(!verified.length)console.log('  Vezquill installed for editing only. PDF compilation requires a working TeX engine.');
 if(flags.has('--no-launch'))return;
 return launch(root,data);
}
async function launch(targetRoot=root,targetData=data){
 console.log('\n  5 / 5  Start Vezquill and open your browser');
 const port=Number(process.env.VEZQUILL_PORT||2303);if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid VEZQUILL_PORT.');
 const url=`http://127.0.0.1:${port}/`;
 const openBrowser=()=>process.platform==='win32'?core.run('rundll32.exe',['url.dll,FileProtocolHandler',url]):core.run(process.platform==='darwin'?'open':'xdg-open',[url]);
 const available=await new Promise((resolve,reject)=>{
  const test=net.createServer();
  test.once('error',error=>error.code==='EADDRINUSE'?resolve(false):reject(error));
  test.listen(port,'127.0.0.1',()=>test.close(()=>resolve(true)));
 });
 if(!available){
  const page=await fetch(url,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(2000)}).catch(()=>null);
  if(page?.ok && page.headers.get('x-vezquill-installation')===ledger.read(targetRoot).id)return openBrowser();
  throw new Error(`Another application is using port ${port}. Choose VEZQUILL_PORT or stop that application.`);
 }
 const child=require('node:child_process').spawn(process.execPath,[path.join(targetRoot,'scripts','launch-local.cjs'),'start','--no-engine-prompt',...(core.readSettings(targetData).defaultEngine?['--setup-verified']:[])],{cwd:targetRoot,stdio:'inherit',windowsHide:true,env:{...process.env,VEZQUILL_DATA_DIR:targetData}});
 let exited=false;child.once('error',error=>{exited=true;console.error(error.message);});child.once('exit',code=>{
  exited=true;
  if(code===42 && process.env.VEZQUILL_WINDOWS_LAUNCHER==='1')process.exitCode=42;
 });
 const stop=()=>{child.kill();};process.once('SIGINT',stop);process.once('SIGTERM',stop);
 try{let ready=false;for(let i=0;i<120&&!exited;i++){try{const response=await fetch(`http://127.0.0.1:${port}/`,{signal:AbortSignal.timeout(1000)});await response.body?.cancel();if(response.ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,500));}if(!ready)throw new Error('Local server did not become ready.');await openBrowser();console.log(amber('\n  Vezquill is ready: '+url+'\n  Keep this terminal open. Ctrl+C stops the server.'));await new Promise(resolve=>{if(exited)resolve();else child.once('exit',resolve);});}catch(error){child.kill();throw error;}finally{process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);}
}
if(require.main===module)main().catch(error=>{console.error('\n  '+error.message);process.exitCode=1;});
module.exports={main};
