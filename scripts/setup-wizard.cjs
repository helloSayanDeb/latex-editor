const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const ledger=require('./install-ledger.cjs');
const core=require('./setup-core.cjs');
const PS_BIN=process.platform==='win32'?path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'):'powershell.exe';
const {
 choose,question,pressEnter,confirmChoice,renderHeader,
 spinTask,showNote,showOutro,logStep,logSuccess,logInfo,logWarn,loadClack,
}=require('./setup-terminal.cjs');
const root=path.resolve(__dirname,'..'),data=process.env.VEZQUILL_DATA_DIR||root,flags=new Set(process.argv.slice(2));

async function installLauncher(target) {
 if(flags.has('--no-shortcut'))return;
 try{
  if(process.platform==='darwin'){
   const app=await require('./installer/mac-launcher.cjs').createMacLauncher(target);
   await logInfo('Open Vezquill from Finder or Spotlight. Launcher: '+app);
  }else if(process.platform==='win32')await require('./installer/setup-shortcut.cjs').createShortcut(target);
 }catch(error){await logWarn('Shortcut could not be created: '+error.message);}
}

function isSameOrUnder(candidate,base){
 const norm=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
 const c=norm(candidate),b=norm(base);
 return c===b||c.startsWith(b.endsWith(path.sep)?b:b+path.sep);
}
function validateCompilerBinDirectory(rawDir){
 const directory=typeof rawDir==='string'?rawDir.trim():'';
 if(!directory||directory.startsWith('\\\\')||directory.startsWith('//')||!path.isAbsolute(directory)){
  throw new Error('Choose an existing local absolute compiler directory.');
 }
 const st=fs.lstatSync(directory,{throwIfNoEntry:false});
 if(!st||st.isSymbolicLink()||!st.isDirectory()){
  throw new Error('Choose an existing non-linked compiler directory.');
 }
 const real=fs.realpathSync(directory);
 const tempRoots=[os.tmpdir()];
 try{tempRoots.push(fs.realpathSync(os.tmpdir()));}catch{}
 if(tempRoots.some(tmp=>isSameOrUnder(directory,tmp)||isSameOrUnder(real,tmp))){
  throw new Error('Temporary directories cannot be used as compiler bin directories.');
 }
 const projectRoots=[path.resolve(root,'projects'),path.resolve(data,'projects')];
 for(const p of [...projectRoots]){
  try{projectRoots.push(fs.realpathSync(p));}catch{}
 }
 if(projectRoots.some(proj=>isSameOrUnder(directory,proj)||isSameOrUnder(real,proj))){
  throw new Error('Project directories cannot be used as compiler bin directories.');
 }
 if(!core.engines.some(engine=>Boolean(core.resolve(engine,[directory])))){
  throw new Error('Compiler directory does not contain pdflatex, xelatex, or lualatex.');
 }
 return directory;
}

async function runChildWizard(scriptArgs, cwd) {
 const code = await new Promise((resolve, reject) => {
  const macSetup = process.platform === 'darwin' && path.basename(scriptArgs[0]) === 'setup-wizard.cjs';
  const child = require('node:child_process').spawn(macSetup ? '/bin/bash' : process.execPath,
   macSetup ? ['./setup.sh', ...scriptArgs.slice(1)] : scriptArgs, {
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
 const updater=require('./update-source.cjs');
 updater.recoverUpdate(root);
 if(process.platform==='darwin' && root===path.resolve(data) && await core.isPortAvailable(Number(process.env.VEZQUILL_PORT||2303))
    && ledger.consolidateMacTools(root)){
  // Restart through setup.sh so Node and npm use their new absolute paths.
  return runChildWizard([__filename,...process.argv.slice(2)],root);
 }

 const standardRoot=ledger.standardInstallDir();
 const isStandardRoot=path.resolve(root).toLowerCase()===path.resolve(standardRoot).toLowerCase();
 const preReceipt=ledger.readValidReceipt(root);
 const preWorkspace=preReceipt?.components.find(item=>item.id==='workspace');
 const preBuilt=fs.existsSync(path.join(root,'.next','BUILD_ID')) && fs.existsSync(path.join(root,'node_modules','next','dist','bin','next'));
 const preInstalled=preBuilt && preWorkspace?.status==='installed';
 const preInterrupted=!preInstalled && Boolean(preReceipt?.components.some(item=>item.id!=='node'||item.status!=='installed'));

 if(flags.has('--run')&&preInstalled){
  if(process.platform==='darwin'&&!fs.existsSync(path.join(root,'Vezquill.app')))await installLauncher(root);
  return launch(root,data,{desktop:true});
 }
 if(!process.stdin.isTTY)throw new Error('Run setup in an interactive terminal, or use --check.');

 const bundleInfo=!isStandardRoot&&!preInstalled&&!preInterrupted?updater.parseBundleInfo(root):null;
 if(bundleInfo){
  await renderHeader('Welcome to Vezquill');
  await pressEnter('A LaTeX editor for proofs, lemmas & everything between.','Press Enter to continue.');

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
   if(choice==='run-standard')return launch(standardRoot,standardRoot,{desktop:flags.has('--run')});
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
     await logInfo(`Updated files at ${standardRoot}. Continuing setup there...`);
     return runChildWizard([path.join(standardRoot,'scripts','setup-wizard.cjs'),...process.argv.slice(2)],standardRoot);
    }
    await installLauncher(standardRoot);
    await showNote(`Standard installation updated to v${bundleInfo.version}\nLocation: ${standardRoot}`,'Update complete');
    const next=await choose('Standard installation ready',[
     {value:'run',label:'Run Vezquill',detail:'Open the updated workstation.'},
     {value:'done',label:'Finish',detail:'Exit setup. You may delete this extracted folder.'},
    ]);
    if(next==='run')return launch(standardRoot,standardRoot,{desktop:flags.has('--run')});
    await showOutro('Setup complete. You may delete this extracted folder.');
    return;
   }
  }else{
   const choice=await choose('Choose installation destination',[
    {value:'install-standard',label:'Install to standard folder (Recommended)',detail:`Install Vezquill v${bundleInfo.version} into ${standardRoot}. You can delete this extracted folder afterward.`},
    {value:'portable',label:'Install here instead (Portable)',detail:`Install inside ${root}. Keep this folder to run Vezquill.`},
   ]);
   if(choice==='install-standard'){
    await updater.installBundle(root,standardRoot);
    await logSuccess(`Copied application files to ${standardRoot}. You may delete this extracted folder after setup finishes.`);
    return runChildWizard([path.join(standardRoot,'scripts','setup-wizard.cjs'),...process.argv.slice(2)],standardRoot);
   }
  }
 }

 updater.registerBundle(root);
 const {components,sourceManifestHash}=ledger.read(root);
 const workspace=components.find(item=>item.id==='workspace');
 const built=fs.existsSync(path.join(root,'.next','BUILD_ID')) && fs.existsSync(path.join(root,'node_modules','next','dist','bin','next'));
 const installed=built && workspace?.status==='installed';
 if(flags.has('--run')&&installed)return launch(root,data,{desktop:true});
 if(!bundleInfo){
  await renderHeader('Welcome to Vezquill');
  await pressEnter('A LaTeX editor for proofs, lemmas & everything between.','Press Enter to continue.');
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
  await showNote(orphans.map(item=>`- ${item.id} (${ledger.formatBytes(item.sizeBytes)}) · ${item.components.join(', ')||'empty'} · ${item.reason}${item.recordedRoot?' ('+item.recordedRoot+')':''}`).join('\n'),'Orphaned toolchains');
  if(await confirmChoice('Remove these unused toolchain folders?',{initialValue:false})){
   for(const item of orphans){
    ledger.removeOrphanToolchain(item.path,[root,standardRoot]);
    await logSuccess(`Removed ${item.id} (${ledger.formatBytes(item.sizeBytes)})`);
   }
  }
  await showOutro('Toolchain check finished.');
  return;
 }
 if(action==='remove'){
  if(process.platform==='win32'&&process.env.VEZQUILL_WINDOWS_LAUNCHER==='1'){
   process.exitCode=42;
   return;
  }
  return core.run(process.execPath,[path.join(__dirname,'uninstall-wizard.cjs')]);
 }
 if(action==='run'){
  if(process.platform==='darwin')await installLauncher(root);
  return launch(root,data,{desktop:flags.has('--run')});
 }
 if(action==='repair' && sourceManifestHash){
  if(process.platform==='win32')return core.run(PS_BIN,['-NoProfile','-ExecutionPolicy','Bypass','-File',path.join(root,'bootstrap.ps1'),'-InstallDirectory',root,'-Update']);
  return core.run('/bin/bash',[path.join(root,'bootstrap.sh'),'--update'],{env:{...process.env,VEZQUILL_INSTALL_DIRECTORY:root}});
 }
 if(action==='install')flags.add('--no-launch');
 if(!flags.has('--no-launch')){const port=Number(process.env.VEZQUILL_PORT||2303);if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid VEZQUILL_PORT.');if(!await core.isPortAvailable(port))throw new Error(`Port ${port} is occupied. Stop the existing server before setup, or choose VEZQUILL_PORT.`);}
 ledger.record(root,{id:'workspace',kind:'workspace',status:'installing'});
 await logStep('1 / 5  Prepare the application');
 if(!flags.has('--skip-build')){
  require('./workspace-install.cjs').prepare(root);
  const cache=ledger.claim(root,'npm-cache');
  const options={cwd:root,env:{...process.env,CI:'1',NEXT_TELEMETRY_DISABLED:'1',npm_config_cache:cache}};
  const npmSummary=lines=>{
   const added=[...lines].reverse().find(l=>/\badded\s+\d+\s+package/i.test(l));
   const match=added?.match(/\badded\s+(\d+)\s+packages?/i);
   return match?`Installed dependencies (${match[1]} packages)`:'Installed application dependencies';
  };
  const npmCli=path.join(path.dirname(process.execPath),process.platform==='win32'?'node_modules/npm/bin/npm-cli.js':'../lib/node_modules/npm/bin/npm-cli.js');
  if(fs.existsSync(npmCli))await core.runWithTaskLog('Installing application dependencies (npm ci)',process.execPath,[npmCli,'ci','--omit=dev','--no-audit','--no-fund'],options,{successMessage:npmSummary});
  else if(process.platform!=='win32')await core.runWithTaskLog('Installing application dependencies (npm ci)','npm',['ci','--omit=dev','--no-audit','--no-fund'],options,{successMessage:npmSummary});
  else throw new Error('npm CLI was not found alongside Node.js.');
  // Stage B transition: @clack/prompts is now inside node_modules.
  await loadClack();
  await core.runWithTaskLog('Syncing offline PDF assets',process.execPath,[path.join(__dirname,'sync-pdf-assets.cjs')],options,{successMessage:lines=>{const ver=[...lines].reverse().find(l=>/PDF\.js\s+[\d.]+/i.test(l))?.match(/PDF\.js\s+([\d.]+)/i)?.[1];return ver?`Synced offline PDF assets (PDF.js ${ver})`:'Synced offline PDF assets';}});
  await core.runWithTaskLog('Building Vezquill production bundle',process.execPath,[path.join(root,'node_modules','next','dist','bin','next'),'build'],options,{successMessage:'Built Vezquill production bundle'});
  try{for(const entry of fs.readdirSync(cache))fs.rmSync(path.join(cache,entry),{recursive:true,force:true});}catch{}
  ledger.complete(root,'npm-cache');
 }else{
  await loadClack();
 }
 await logStep('2 / 5  Check existing TeX compilers');let results=await core.verifyAll(data,{initial:true});
 while(!results.every(result=>result.ok)){
  let freeLine='';
  try{const free=fs.statfsSync(data);freeLine=' · Free space: '+Math.round(Number(free.bavail)*Number(free.bsize)/1024**3)+' GB';}catch{}
  await logInfo('Available disk space and package sizes vary. Estimates below include growth, not a guaranteed download size.'+freeLine);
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
    const directory=validateCompilerBinDirectory(choice.slice(6));
    require('./install-settings.cjs').write(root,data,{binDirectory:directory});
   }
   else if(choice==='custom'){
    const directory=validateCompilerBinDirectory(await question('Absolute compiler bin directory:'));
    require('./install-settings.cjs').write(root,data,{binDirectory:directory});
   }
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
    await logStep('3 / 5  Download / install');
    await core.install(choice,root,data,size);
   }
   await logStep('4 / 5  Verify PDF compilation');results=await core.verifyAll(data);
  }catch(error){await logWarn('Installation/check failed: '+error.message+' — You can retry, choose an existing directory or continue editing.');}
 }
 const verified=results.filter(result=>result.ok);
 if(verified.length){
  const engine=await choose('Choose the default engine',verified.map(result=>({value:result.engine,label:result.engine,detail:result.engine==='pdflatex'?'Fast conventional documents; standard LaTeX fonts.':result.engine==='xelatex'?'Unicode, system/OpenType fonts and multilingual documents.':'Unicode/OpenType fonts and Lua-based typesetting.'})));
  const selected=verified.find(result=>result.engine===engine);
  require('./install-settings.cjs').write(root,data,{defaultEngine:engine,binDirectory:path.dirname(selected.file)});
  await logSuccess(verified.length===3?'All three engines verified successfully.':`Partial setup: ${verified.length}/3 engines verified.`);
 }
 await installLauncher(root);
 const builtServer=path.join(root,'.next','standalone','server.js');
 if(fs.existsSync(builtServer))ledger.save(root,{...ledger.read(root),serverHash:require('node:crypto').createHash('sha256').update(fs.readFileSync(builtServer)).digest('hex')});
 ledger.complete(root,'workspace');
 if(!verified.length)await logInfo('Vezquill installed for editing only. PDF compilation requires a working TeX engine.');
 if(flags.has('--no-launch')){
  await showNote(`Install root: ${root}\nSaved papers: ${path.resolve(data,'projects')}${verified.length?`\nVerified engines: ${verified.map(r=>r.engine).join(', ')}`:'\nCompiler status: Editing-only'}`,'Vezquill installed');
  await showOutro('Setup complete.');
  return;
 }
 return launch(root,data,{desktop:flags.has('--run')});
}
async function launch(targetRoot=root,targetData=data,{desktop=flags.has('--run')}={}){
 const port=Number(process.env.VEZQUILL_PORT||2303);if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid VEZQUILL_PORT.');
 const url=`http://127.0.0.1:${port}/`;
 const openBrowser=()=>process.platform==='win32'
  ?core.run(path.join(process.env.SystemRoot||'C:\\Windows','System32','rundll32.exe'),['url.dll,FileProtocolHandler',url])
  :core.run(process.platform==='darwin'?'/usr/bin/open':(fs.existsSync('/usr/bin/xdg-open')?'/usr/bin/xdg-open':'xdg-open'),[url]);
 const available=await core.isPortAvailable(port);
 if(!available){
  const page=await fetch(url,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(2000)}).catch(()=>null);
  if(page?.ok && page.headers.get('x-vezquill-installation')===ledger.read(targetRoot).id){
   if(desktop){
    await renderHeader('Opening Vezquill…',undefined,{compact:true});
    await logSuccess(`Already running at ${url}`);
   }
   await openBrowser();
   if(desktop)await showOutro('Opened Vezquill in your browser.');
   return;
  }
  throw new Error(`Another application is using port ${port}. Choose VEZQUILL_PORT or stop that application.`);
 }
 const verifiedFlag=core.readSettings(targetData).defaultEngine?['--setup-verified']:[];
 if(desktop){
  await renderHeader('Opening Vezquill…',undefined,{compact:true});
  await new Promise((resolve,reject)=>{
   const launcher=require('node:child_process').spawn(process.execPath,[path.join(targetRoot,'scripts','launch-local.cjs'),'start','--detached','--idle-shutdown','--no-engine-prompt',...verifiedFlag],{cwd:targetRoot,stdio:['ignore','pipe','pipe'],windowsHide:true,env:{...process.env,VEZQUILL_DATA_DIR:targetData}});
   let errOut='';
   launcher.stderr?.on('data',c=>{errOut+=c.toString('utf8');});
   launcher.once('error',reject);
   launcher.once('exit',code=>{
    if(code===0)resolve();
    else reject(new Error(errOut.trim()||`Background launcher failed (${code}).`));
   });
  });
  await spinTask(`Starting local server at ${url}...`,async()=>{
   let ready=false;
   for(let i=0;i<120;i++){
    try{const response=await fetch(url,{signal:AbortSignal.timeout(1000)});await response.body?.cancel();if(response.ok){ready=true;break;}}catch{}
    await new Promise(resolve=>setTimeout(resolve,500));
   }
   if(!ready){
    const logHint=path.join(targetData,'.vezquill-server.log');
    throw new Error(`Local server did not become ready. Check ${logHint}`);
   }
  },{successMessage:`Ready at ${url}`});
  await openBrowser();
  await showOutro('Vezquill is open in your browser (background server · auto-closes after 25 min idle).');
  return;
 }
 await logStep('5 / 5  Start Vezquill and open your browser');
 const child=require('node:child_process').spawn(process.execPath,[path.join(targetRoot,'scripts','launch-local.cjs'),'start','--no-engine-prompt',...verifiedFlag],{cwd:targetRoot,stdio:'inherit',windowsHide:true,env:{...process.env,VEZQUILL_DATA_DIR:targetData}});
 let exited=false;child.once('error',error=>{exited=true;console.error(error.message);});child.once('exit',code=>{
  exited=true;
  if(code===42 && process.env.VEZQUILL_WINDOWS_LAUNCHER==='1')process.exitCode=42;
 });
 const stop=()=>{child.kill();};process.once('SIGINT',stop);process.once('SIGTERM',stop);
 try{let ready=false;for(let i=0;i<120&&!exited;i++){try{const response=await fetch(`http://127.0.0.1:${port}/`,{signal:AbortSignal.timeout(1000)});await response.body?.cancel();if(response.ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,500));}if(!ready)throw new Error('Local server did not become ready.');await openBrowser();await showNote(`Vezquill is ready: ${url}\nKeep this terminal open. Ctrl+C stops the server.`,'Workstation running');await new Promise(resolve=>{if(exited)resolve();else child.once('exit',resolve);});}catch(error){child.kill();throw error;}finally{process.removeListener('SIGINT',stop);process.removeListener('SIGTERM',stop);}
}
if(require.main===module)main().catch(error=>{if(!error?.clackCancelled)console.error('\n  '+error.message);process.exitCode=1;});
module.exports={main};
