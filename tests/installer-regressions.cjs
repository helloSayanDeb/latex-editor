const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {frame}=require('../scripts/setup-terminal.cjs'),ledger=require('../scripts/install-ledger.cjs'),{removeLocal,removeComponent,removeInstallation}=require('../scripts/uninstall-wizard.cjs');
(async()=>{
 const {inspectTarArchive}=require('../scripts/setup-core.cjs');
 const cp=require('node:child_process'),original=cp.execFileSync;
 try {
   const fixture=target=>{cp.execFileSync=(_exe,args)=>args[0]==='-tf'
     ? 'Tiny/bin/pdftex\nTiny/bin/pdflatex\n'
     : '-rw-r--r-- Tiny/bin/pdftex\nlrwxrwxrwx Tiny/bin/pdflatex -> '+target+'\n';};
   fixture('pdftex');
   assert.throws(()=>inspectTarArchive('fixture'),/links/);
   inspectTarArchive('fixture',{allowInternalSymlinks:true});
   for(const target of ['../../../outside','/tmp/outside','missing']){
     fixture(target);
     assert.throws(()=>inspectTarArchive('fixture',{allowInternalSymlinks:true}),/link/);
   }
 } finally {cp.execFileSync=original;}
 const options=Array.from({length:12},(_,i)=>({label:'Install selected distribution '+i,detail:'Download and install a distribution with a long explanation. '.repeat(10)}));
 for(const [width,height] of [[80,24],[35,10],[120,40],[25,8]])for(let i=0;i<200;i++){const lines=frame('Choose a distribution',options,i%options.length,width,height);assert(lines.length<height);assert(lines.every(line=>line.length<=width-2));assert(lines.filter(line=>line.startsWith(' >')).length<=1);}
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'vezquill-ownership-check-')),old=process.env.LOCALAPPDATA;
 try {
  process.env.LOCALAPPDATA=path.join(root,'local');
  {
   const mac=path.join(root,'Applications','Vezquill');
   fs.mkdirSync(mac,{recursive:true});
   const record=ledger.read(mac);
   ledger.save(mac,{...record,sourceManifestHash:'a'.repeat(64)});
   const plan=()=>require('../scripts/maintenance/removal-menu.cjs').planRemoval(mac,mac,root,'darwin');
   assert.equal(plan().tools,path.join(mac,'toolchains',record.id));
   assert.deepEqual(plan().personal,[path.join(mac,'projects'),path.join(mac,'chat-history')]);
   const oldTools=path.join(root,'.local','share','Vezquill','toolchains',record.id);
   fs.mkdirSync(oldTools,{recursive:true});
   assert.equal(plan().tools,oldTools);
   const tiny=path.join(oldTools,'tiny'),binDirectory=path.join(tiny,'bin');
   fs.mkdirSync(binDirectory,{recursive:true});
   fs.writeFileSync(path.join(oldTools,'.vezquill-root'),mac);
   ledger.record(mac,{kind:'directory',id:'tiny',path:tiny,binDirectory,status:'installed'});
   require('../scripts/install-settings.cjs').write(mac,mac,{binDirectory,defaultEngine:'xelatex'});
   assert.throws(()=>ledger.consolidateMacTools(mac,root),/ownership/);
   fs.writeFileSync(path.join(tiny,'.vezquill-owner'),record.id);
   const dest=path.join(mac,'toolchains',record.id);
   fs.mkdirSync(path.dirname(dest),{recursive:true});
   // Simulate a shutdown between the atomic move and the receipt update.
   fs.renameSync(oldTools,dest);
   assert.equal(ledger.consolidateMacTools(mac,root),true);
   assert.equal(ledger.consolidateMacTools(mac,root),false);
   const bin=path.join(dest,'tiny','bin');
   assert.equal(ledger.read(mac).components[0].binDirectory,bin);
   assert.equal(JSON.parse(fs.readFileSync(path.join(mac,'vezquill-settings.json'))).binDirectory,bin);
   assert.equal(plan().local,mac);
   fs.mkdirSync(path.dirname(oldTools),{recursive:true});
   fs.renameSync(dest,oldTools);
   ledger.record(mac,{id:'tiny',path:tiny,binDirectory});
   assert.equal(ledger.consolidateMacTools(mac,root),true);
   assert.equal(fs.existsSync(bin),true);
  }
  ledger.save(root,ledger.read(root));
  assert(fs.existsSync(path.join(root,'.vezquill-install.json')));
  const failedAttempt=ledger.compilerAttempt(root,'miktex');
  fs.writeFileSync(path.join(failedAttempt,'partial'),'incomplete download');
  const retryAttempt=ledger.compilerAttempt(root,'miktex');
  assert.notEqual(failedAttempt,retryAttempt);
  assert.deepEqual(fs.readdirSync(retryAttempt),[]);
  ledger.complete(root,'miktex');
  assert.throws(()=>ledger.compilerAttempt(root,'miktex'),/already exists/);
  await removeComponent(root,ledger.read(root).components.find(item=>item.id==='miktex'));
  assert(!fs.existsSync(failedAttempt)&&!fs.existsSync(retryAttempt));
  const target=ledger.claim(root,'tiny');fs.writeFileSync(path.join(target,'fixture'),'owned');
  assert.equal(ledger.assertOwned(root,ledger.read(root).components[0]),target);
  assert.throws(()=>ledger.claim(root,'../../escape'),/Invalid/);
  const outside=path.join(root,'existing-compiler');fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'keep'),'existing');
  await assert.rejects(removeComponent(root,{id:'tiny',kind:'directory',path:outside}),/Ownership/);
  fs.writeFileSync(path.join(target,'.vezquill-owner'),'wrong');await assert.rejects(removeComponent(root,ledger.read(root).components[0]),/Ownership/);
  fs.writeFileSync(path.join(target,'.vezquill-owner'),ledger.read(root).id);await removeComponent(root,ledger.read(root).components[0]);
  assert(!fs.existsSync(target));assert(fs.existsSync(path.join(outside,'keep')));assert.equal(ledger.read(root).components.length,0);
  fs.mkdirSync(path.join(root,'node_modules'));fs.writeFileSync(path.join(root,'node_modules','fixture'),'x');removeLocal(root,'node_modules');assert(!fs.existsSync(path.join(root,'node_modules')));
  assert.throws(()=>removeLocal(root,'../other'),/Unapproved/);assert.throws(()=>removeLocal(root,'README.md'),/Unapproved/);assert.throws(()=>removeLocal(root,'chat-history'),/Unapproved/);
  const compiler=ledger.claim(root,'tiny'),runtime=ledger.claim(root,'node');
  const cache=ledger.claim(root,'npm-cache');
  assert.equal(ledger.claim(root,'npm-cache'),cache);
  fs.writeFileSync(path.join(cache,'downloaded-package'),'fixture');
  fs.mkdirSync(path.join(root,'projects'));
  fs.writeFileSync(path.join(root,'projects','paper.tex'),'paper');
  fs.writeFileSync(path.join(root,'vezquill-settings.json'),'{}');
  const settings=require('../scripts/install-settings.cjs');
  settings.write(root,root,{defaultEngine:'xelatex'});
  settings.write(root,root,{defaultEngine:undefined});
  assert(!Object.hasOwn(JSON.parse(fs.readFileSync(path.join(root,'vezquill-settings.json'))),'defaultEngine'));
  const installedSettings=fs.readFileSync(path.join(root,'vezquill-settings.json'));
  fs.writeFileSync(path.join(root,'vezquill-settings.json'),'{"userEdit":true}');
  assert.throws(()=>settings.restore(root,root),/changed after setup/);
  fs.writeFileSync(path.join(root,'vezquill-settings.json'),installedSettings);
  fs.writeFileSync(path.join(root,'README.md'),'source');
  const workspace=require('../scripts/workspace-install.cjs');
  fs.mkdirSync(path.join(root,'.next'));
  fs.writeFileSync(path.join(root,'.next','original'),'before setup');
  fs.mkdirSync(path.join(root,'tmp'));
  fs.writeFileSync(path.join(root,'tmp','notes'),'user notes');
  workspace.prepare(root);
  fs.mkdirSync(path.join(root,'.next'));
  fs.writeFileSync(path.join(root,'.next','replacement'),'built');
  fs.mkdirSync(path.join(root,'node_modules'));
  workspace.prepare(root);
  const preview=require('../scripts/uninstall-wizard.cjs').cleanupPreview(root,root);
  assert(preview.includes('Restore original .next'));
  assert(preview.includes('Remove installed node_modules'));
  assert(preview.includes('Keep papers, snapshots and reviews in '+path.join(root,'projects')));
  assert(preview.includes(compiler)&&preview.includes(runtime));
  await removeInstallation(root,root);
  assert.equal(fs.readFileSync(path.join(root,'.next','original'),'utf8'),'before setup');
  assert(!fs.existsSync(path.join(root,'.next','replacement')));
  assert(!fs.existsSync(path.join(root,'node_modules')));
  assert.equal(fs.readFileSync(path.join(root,'tmp','notes'),'utf8'),'user notes');
  assert(!fs.existsSync(cache),'full uninstall removes the setup-owned npm download cache');
  await removeInstallation(root,root);
  assert(!fs.existsSync(compiler));assert(!fs.existsSync(runtime));assert.equal(fs.readFileSync(path.join(root,'vezquill-settings.json'),'utf8'),'{}');
  assert(fs.existsSync(path.join(root,'projects','paper.tex')));assert(fs.existsSync(path.join(root,'README.md')));
  assert(fs.existsSync(path.join(outside,'keep')));
  const {removeSource}=require('../scripts/maintenance/bootstrap-source.cjs');
  assert.equal(removeSource(root),false);
  const digest=value=>require('node:crypto').createHash('sha256').update(value).digest('hex');
  const manifest=digest('source')+'  ./README.md\n'+digest('original')+'  ./setup.sh\n';
  fs.writeFileSync(path.join(root,'.vezquill-source.sha256'),manifest);
  fs.writeFileSync(path.join(root,'setup.sh'),'edited');
  ledger.save(root,{...ledger.read(root),sourceManifestHash:digest(manifest)});
  assert.throws(()=>removeSource(root),/Source changed/);
  assert.equal(fs.readFileSync(path.join(root,'README.md'),'utf8'),'source');
  fs.writeFileSync(path.join(root,'setup.sh'),'original');
  assert.equal(removeSource(root),true);
  assert(!fs.existsSync(path.join(root,'README.md')));
  assert(fs.existsSync(path.join(root,'projects','paper.tex')));
  assert(fs.existsSync(path.join(root,'tmp','notes')));
  const macRoot=path.join(root,'mac-fixture'),base=path.join(macRoot,'texlive'),pathsFile=path.join(macRoot,'TeX');
  fs.mkdirSync(base,{recursive:true});
  await assert.rejects(require('../scripts/installer/mac-package-state.cjs').installRecorded(macRoot,'basictex',async()=>{
   fs.mkdirSync(path.join(base,'2026basic'));
   fs.writeFileSync(pathsFile,'/Library/TeX/texbin');
   throw new Error('installer interrupted');
  },base,[pathsFile]),/installer interrupted/);
  const partial=ledger.read(macRoot).components[0];
  assert.throws(()=>require('../scripts/installer/mac-package-state.cjs').checkInstallLocation(base),/existing TeX Live/);
  assert.equal(partial.status,'partial');
  assert.deepEqual(partial.paths,[path.join(base,'2026basic')]);
  assert.deepEqual(partial.changes,[pathsFile]);
  const {reconcileShared}=require('../scripts/installer/mac-package-state.cjs');
  const noCommand=()=>{throw new Error('Unexpected system command');};
  fs.writeFileSync(pathsFile,'changed after installation');
  assert.deepEqual(await reconcileShared(partial,noCommand,[pathsFile]),[pathsFile]);
  assert.equal(fs.readFileSync(pathsFile,'utf8'),'changed after installation');
  fs.unlinkSync(pathsFile);
  assert.deepEqual(await reconcileShared(partial,noCommand,[pathsFile]),[]);
  ledger.forget(macRoot,'basictex');
  const sharedDir=path.join(fs.realpathSync(root),'shared-tex');
  const vendorFile=path.join(sharedDir,'config','installed.tex');
  const nested=path.join(sharedDir,'config','defaults');
  fs.mkdirSync(path.dirname(nested),{recursive:true});
  fs.writeFileSync(nested,'original');
  const freshBase=path.join(root,'fresh-texlive');
  await require('../scripts/installer/mac-package-state.cjs').installRecorded(macRoot,'mactex',async()=>{
   fs.mkdirSync(path.join(freshBase,'2026'),{recursive:true});
   fs.writeFileSync(nested,'modified');
   fs.writeFileSync(vendorFile,'vendor');
  },freshBase,[sharedDir]);
  const receipt=ledger.read(macRoot).components.find(item=>item.id==='mactex');
  assert.deepEqual(receipt.changes,[sharedDir]);
  assert.deepEqual(receipt.overwritten[sharedDir],{
   [path.relative(sharedDir,nested)]:{type:'file',sha256:digest('modified')}
  });
  assert.deepEqual(await reconcileShared(receipt,(cmd,args)=>{
   assert.equal(cmd,'/usr/bin/sudo');
   assert.deepEqual(args,['--','/bin/rm','-f','--',vendorFile]);
   fs.unlinkSync(vendorFile);
  },[sharedDir]),[sharedDir]);
  assert(!fs.existsSync(vendorFile));
  assert.equal(fs.readFileSync(nested,'utf8'),'modified');
  fs.writeFileSync(nested,'original');
  assert.deepEqual(await reconcileShared(receipt,noCommand,[sharedDir]),[]);
  const createdTree=path.join(fs.realpathSync(root),'installed-tex');
  const treeBase=path.join(root,'tree-base');
  const vendor={'org.tug.mactex.existing':'preexisting'};
  await assert.rejects(require('../scripts/installer/mac-package-state.cjs').installRecorded(macRoot,'basictex',async()=>{
   fs.mkdirSync(createdTree);
   fs.writeFileSync(path.join(createdTree,'first-attempt'),'partial');
   vendor['org.tug.mactex.basictex']='installed';
   throw new Error('download interrupted');
  },treeBase,[createdTree],()=>({...vendor})),/download interrupted/);
  await require('../scripts/installer/mac-package-state.cjs').installRecorded(macRoot,'basictex',async()=>{
   fs.mkdirSync(path.join(treeBase,'2026basic'),{recursive:true});
   fs.mkdirSync(path.join(createdTree,'bin'),{recursive:true});
   fs.writeFileSync(path.join(createdTree,'bin','tool'),'installed');
   vendor['org.tug.mactex.basictex']='installed';
   vendor['com.example.other']='unrelated';
  },treeBase,[createdTree],()=>({...vendor}));
  const treeReceipt=ledger.read(macRoot).components.find(item=>item.id==='basictex');
  assert.equal(treeReceipt.before.shared[createdTree],null);
  assert.equal(treeReceipt.createdTrees[createdTree]['first-attempt'].type,'file');
  assert.deepEqual(treeReceipt.vendorReceipts,{'org.tug.mactex.basictex':'installed'});
  const {reconcileReceipts}=require('../scripts/installer/mac-package-state.cjs');
  assert.deepEqual(await reconcileReceipts(treeReceipt,noCommand,()=>({'org.tug.mactex.basictex':'updated'})),['org.tug.mactex.basictex']);
  assert.deepEqual(await reconcileReceipts(treeReceipt,(cmd,args)=>{
   assert.equal(cmd,'/usr/bin/sudo');
   assert.deepEqual(args,['--','/usr/sbin/pkgutil','--forget','org.tug.mactex.basictex']);
  },()=>vendor),[]);
  const extra=path.join(createdTree,'notes');
  fs.writeFileSync(extra,'mine');
  await assert.rejects(reconcileShared(treeReceipt,(_cmd,args)=>{
   if(args[1]==='/bin/rmdir')throw new Error('cleanup interrupted');
   assert.deepEqual(args,['--','/bin/rm','-f','--',path.join(createdTree,'bin','tool')]);
   fs.unlinkSync(args.at(-1));
  },[createdTree]),/cleanup interrupted/);
  assert(!fs.existsSync(path.join(createdTree,'bin','tool')));
  const removeTreeEntry=(cmd,args)=>{
   assert.equal(cmd,'/usr/bin/sudo');
   const target=args.at(-1);
   assert(target===createdTree||target.startsWith(createdTree+path.sep));
   if(args[1]==='/bin/rmdir')fs.rmdirSync(target);
   else{assert.deepEqual(args.slice(0,-1),['--','/bin/rm','-f','--']);fs.unlinkSync(target);}
  };
  assert.deepEqual(await reconcileShared(treeReceipt,removeTreeEntry,[createdTree]),[createdTree]);
  assert.equal(fs.readFileSync(extra,'utf8'),'mine');
  assert(!fs.existsSync(path.join(createdTree,'bin')));
  fs.unlinkSync(extra);
  assert.deepEqual(await reconcileShared(treeReceipt,removeTreeEntry,[createdTree]),[]);
  const legacyDir=path.join(fs.realpathSync(root),'legacy-shared');
  fs.mkdirSync(legacyDir);
  const legacyReceipt={
   changes:[legacyDir],before:{shared:{[legacyDir]:null}},
   after:{shared:{[legacyDir]:{type:'directory',entries:['texbin']}}}
  };
  const retained=path.join(legacyDir,'custom');
  fs.writeFileSync(retained,'keep');
  assert.deepEqual(await reconcileShared(legacyReceipt,noCommand,[legacyDir]),[legacyDir]);
  fs.unlinkSync(retained);
  assert.deepEqual(await reconcileShared(legacyReceipt,(cmd,args)=>{
   assert.equal(cmd,'/usr/bin/sudo');
   assert.deepEqual(args,['--','/bin/rmdir','--',legacyDir]);
   fs.rmdirSync(legacyDir);
  },[legacyDir]),[]);
  // Verify .vezquill-root markers, orphaned toolchain detection/cleanup, bundle install/upgrade/downgrade & TeX reuse
  const tcRoot=fs.realpathSync(fs.mkdtempSync(path.join(root,'tc-env-')));
  const prevLocalAppData=process.env.LOCALAPPDATA, prevHome=process.env.HOME, prevInstallDir=process.env.VEZQUILL_INSTALL_DIRECTORY;
  try{
   process.env.LOCALAPPDATA=process.env.HOME=tcRoot;
   const stdRoot=path.join(tcRoot,'Vezquill','source');
   process.env.VEZQUILL_INSTALL_DIRECTORY=stdRoot;
   const updater=require('../scripts/update-source.cjs');
   const makeBundle=(dir,ver,rev)=>{
    const files={'package.json':JSON.stringify({version:ver}),'package-lock.json':'{}','scripts/setup-wizard.cjs':'// '+ver,'scripts/update-source.cjs':'// '+ver,'bootstrap.ps1':'# '+ver,'bootstrap.sh':'# '+ver,'START-HERE.txt':'Source revision '+rev+'\n'};
    for(const [k,v] of Object.entries(files)){const p=path.join(dir,k);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,v);}
    const m=Object.entries(files).map(([k,v])=>digest(v)+'  ./'+k+'\n').join('');
    fs.writeFileSync(path.join(dir,'.vezquill-source.sha256'),m);
   };
   const b205=path.join(tcRoot,'dl-205');makeBundle(b205,'2.0.5','c'.repeat(40));
   const copied=await updater.installBundle(b205,stdRoot);
   assert.equal(copied.mode,'copied');
   assert.equal(JSON.parse(fs.readFileSync(path.join(stdRoot,'package.json'),'utf8')).version,'2.0.5');
   fs.mkdirSync(path.join(stdRoot,'projects','p1'),{recursive:true});
   fs.writeFileSync(path.join(stdRoot,'projects','p1','main.tex'),'saved paper');
   const stdBin=path.join(tcRoot,'Vezquill','toolchains',ledger.read(stdRoot).id,'miktex','bin');
   fs.mkdirSync(stdBin,{recursive:true});
   fs.writeFileSync(path.join(stdBin,process.platform==='win32'?'pdflatex.exe':'pdflatex'),'bin',{mode:0o755});
   fs.writeFileSync(path.join(stdRoot,'vezquill-settings.json'),JSON.stringify({binDirectory:stdBin,defaultEngine:'pdflatex'}));
   const stdRec=ledger.read(stdRoot);
   const {outputs}=require('../scripts/workspace-install.cjs');
   ledger.save(stdRoot,{...stdRec,outputs:outputs.map(name=>({name})),components:[{id:'workspace',kind:'workspace',status:'installed'}]});
   ledger.claim(stdRoot,'npm-cache');
   const stdToolMarker=path.join(ledger.toolBase(stdRoot),'.vezquill-root');
   assert.equal(fs.readFileSync(stdToolMarker,'utf8').trim(),fs.realpathSync(stdRoot));
   assert.equal(ledger.findOrphanToolchains([stdRoot]).length,0);

   process.env.VEZQUILL_PORT='0';
   const b204=path.join(tcRoot,'dl-204');makeBundle(b204,'2.0.4','d'.repeat(40));
   const fakeBuild=async(stage)=>{fs.mkdirSync(path.join(stage,'.next','standalone'),{recursive:true});fs.writeFileSync(path.join(stage,'.next','standalone','server.js'),'built');};
   const down=await updater.installBundle(b204,stdRoot,fakeBuild);
   assert.equal(down.mode,'updated');
   assert.equal(JSON.parse(fs.readFileSync(path.join(stdRoot,'package.json'),'utf8')).version,'2.0.4');
   assert.equal(fs.readFileSync(path.join(stdRoot,'projects','p1','main.tex'),'utf8'),'saved paper');
   assert.equal(JSON.parse(fs.readFileSync(path.join(stdRoot,'vezquill-settings.json'),'utf8')).binDirectory,stdBin);

   const portableDir=path.join(tcRoot,'portable');fs.mkdirSync(portableDir);
   const reusable=require('../scripts/setup-core.cjs').existingVezquillTexBins(portableDir);
   assert(reusable.some(r=>path.resolve(r.binDirectory)===path.resolve(stdBin)),'Expected standard TeX bin to be reusable');

   const goneRoot=path.join(tcRoot,'gone-downloads');
   fs.mkdirSync(goneRoot);
   const orphanNode=ledger.claim(goneRoot,'node');
   const orphanId=ledger.read(goneRoot).id;
   fs.writeFileSync(path.join(orphanNode,'node.exe'),'x'.repeat(2048));
   fs.rmSync(goneRoot,{recursive:true,force:true});
   const legacyOrphanId='11111111-2222-3333-4444-555555555555';
   const legacyOrphanDir=path.join(tcRoot,'Vezquill','toolchains',legacyOrphanId,'miktex');
   fs.mkdirSync(legacyOrphanDir,{recursive:true});
   fs.writeFileSync(path.join(legacyOrphanDir,'.vezquill-owner'),legacyOrphanId);
   const unrecognizedDir=path.join(tcRoot,'Vezquill','toolchains','22222222-2222-3333-4444-555555555555','random');
   fs.mkdirSync(unrecognizedDir,{recursive:true});

   const orphans=ledger.findOrphanToolchains([stdRoot]);
   assert.equal(orphans.length,2);
   assert(orphans.some(o=>o.id===orphanId&&o.sizeBytes>=2048));
   assert(orphans.some(o=>o.id===legacyOrphanId));
   for(const o of orphans)ledger.removeOrphanToolchain(o.path,[stdRoot]);
   assert.equal(ledger.findOrphanToolchains([stdRoot]).length,0);
   assert(fs.existsSync(unrecognizedDir),'Unrecognized directory must never be removed');
   assert.throws(()=>ledger.removeOrphanToolchain(path.dirname(unrecognizedDir),[stdRoot]),/Refusing/);

   // Verify fresh installBundle adopts bundle's pre-installed Node component without orphaning
   const freshRoot=path.join(tcRoot,'fresh-std');
   const freshDl=path.join(tcRoot,'fresh-dl');makeBundle(freshDl,'2.0.5','e'.repeat(40));
   const preNode=ledger.claim(freshDl,'node');
   fs.writeFileSync(path.join(preNode,'node.exe'),'node-bin');
   ledger.complete(freshDl,'node');
   const preId=ledger.read(freshDl).id;
   const adopted=await updater.installBundle(freshDl,freshRoot);
   assert.equal(adopted.mode,'copied');
   assert.equal(ledger.read(freshRoot).id,preId);
   assert.equal(ledger.read(freshRoot).components.find(c=>c.id==='node')?.status,'installed');
   assert(fs.existsSync(path.join(preNode,'node.exe')));
   assert.equal(fs.readFileSync(path.join(ledger.toolBase(freshRoot),'.vezquill-root'),'utf8').trim(),fs.realpathSync(freshRoot));
   assert(!fs.existsSync(path.join(freshDl,'.vezquill-install.json')));
   fs.rmSync(freshDl,{recursive:true,force:true});
   assert.equal(ledger.findOrphanToolchains([stdRoot,freshRoot]).length,0);

   // Verify pre-flight settings guard never leaves partial MiKTeX/cache/workspace state, and test keep/overwrite/--confirmed-full-cleanup
   const makeInstallFixture=(name,initialSettings)=>{
    const inst=path.join(tcRoot,name);fs.mkdirSync(inst,{recursive:true});
    if(initialSettings!==null)fs.writeFileSync(path.join(inst,'vezquill-settings.json'),initialSettings);
    const comp=ledger.claim(inst,'miktex'),nc=ledger.claim(inst,'npm-cache'),nd=ledger.claim(inst,'node');
    fs.writeFileSync(path.join(comp,'compiler.bin'),'x');
    fs.writeFileSync(path.join(nc,'pkg.tgz'),'x');
    fs.writeFileSync(path.join(nd,'node.exe'),'x');
    workspace.prepare(inst);
    fs.mkdirSync(path.join(inst,'node_modules'));fs.mkdirSync(path.join(inst,'.next'));
    fs.mkdirSync(path.join(inst,'projects'));fs.writeFileSync(path.join(inst,'projects','keep.tex'),'keep');
    assert.equal(settings.inspectSettings(inst,inst),'none');
    settings.write(inst,inst,{defaultEngine:'pdflatex'});
    assert.equal(settings.inspectSettings(inst,inst),'clean');
    fs.writeFileSync(path.join(inst,'vezquill-settings.json'),JSON.stringify({defaultEngine:'xelatex',backupMinutes:15}));
    return {inst,comp,nc,nd};
   };
   const fStrict=makeInstallFixture('preflight-strict','{"pre":1}');
   assert.equal(settings.inspectSettings(fStrict.inst,fStrict.inst),'changed');
   assert(require('../scripts/uninstall-wizard.cjs').cleanupPreview(fStrict.inst,fStrict.inst).includes('(keep or remove choice)'));
   assert(require('../scripts/uninstall-wizard.cjs').cleanupPreview(fStrict.inst,fStrict.inst,'keep').includes('Keep modified settings at'));
   assert(require('../scripts/uninstall-wizard.cjs').cleanupPreview(fStrict.inst,fStrict.inst,'overwrite').includes('Restore pre-setup settings at'));
   await assert.rejects(removeInstallation(fStrict.inst,fStrict.inst),/changed after setup/);
   // Pre-flight failure must NOT delete MiKTeX, npm-cache, node_modules, .next, or node!
   assert(fs.existsSync(fStrict.comp),'Pre-flight settings guard must keep compiler intact on strict failure');
   assert(fs.existsSync(fStrict.nc),'Pre-flight settings guard must keep npm-cache intact on strict failure');
   assert(fs.existsSync(fStrict.nd),'Pre-flight settings guard must keep node intact on strict failure');
   assert(fs.existsSync(path.join(fStrict.inst,'node_modules')));
   assert(fs.existsSync(path.join(fStrict.inst,'.next')));
   // Now remove with settingsMode: 'keep'
   await removeInstallation(fStrict.inst,fStrict.inst,{settingsMode:'keep'});
   assert(!fs.existsSync(fStrict.comp)&&!fs.existsSync(fStrict.nc)&&!fs.existsSync(fStrict.nd));
   assert(!fs.existsSync(path.join(fStrict.inst,'node_modules'))&&!fs.existsSync(path.join(fStrict.inst,'.next')));
   assert.equal(JSON.parse(fs.readFileSync(path.join(fStrict.inst,'vezquill-settings.json'),'utf8')).backupMinutes,15);
   assert.equal(ledger.read(fStrict.inst).settings,undefined);
   assert(fs.existsSync(path.join(fStrict.inst,'projects','keep.tex')));

   // Overwrite when original === null deletes modified settings; overwrite when original !== null restores pre-setup settings
   const fOverNull=makeInstallFixture('preflight-over-null',null);
   await removeInstallation(fOverNull.inst,fOverNull.inst,{settingsMode:'overwrite'});
   assert(!fs.existsSync(path.join(fOverNull.inst,'vezquill-settings.json')));
   assert(!fs.existsSync(fOverNull.comp)&&!fs.existsSync(fOverNull.nc)&&!fs.existsSync(fOverNull.nd));
   const fOverOrig=makeInstallFixture('preflight-over-orig','{"pre":2}');
   await removeInstallation(fOverOrig.inst,fOverOrig.inst,{settingsMode:'overwrite'});
   assert.equal(fs.readFileSync(path.join(fOverOrig.inst,'vezquill-settings.json'),'utf8'),'{"pre":2}');

   // Non-interactive --confirmed-full-cleanup preserves modified settings safely via 'keep' and preserves chat-history
   const cliCopy=path.join(tcRoot,'cli-copy');fs.mkdirSync(path.join(cliCopy,'scripts'),{recursive:true});
   for(const f of ['uninstall-wizard.cjs','install-ledger.cjs','setup-core.cjs','install-settings.cjs','setup-terminal.cjs','setup-banner.cjs','workspace-install.cjs']){
    fs.copyFileSync(path.join(__dirname,'..','scripts',f),path.join(cliCopy,'scripts',f));
   }
   fs.writeFileSync(path.join(cliCopy,'scripts','select-engine.cjs'),'module.exports={};');
   const cliComp=ledger.claim(cliCopy,'miktex'),cliCache=ledger.claim(cliCopy,'npm-cache');
   workspace.prepare(cliCopy);
   fs.mkdirSync(path.join(cliCopy,'node_modules'));fs.mkdirSync(path.join(cliCopy,'.next'));
   fs.mkdirSync(path.join(cliCopy,'projects','paper-1'),{recursive:true});
   fs.writeFileSync(path.join(cliCopy,'projects','paper-1','main.tex'),'paper body');
   const dataChatDir=path.join(cliCopy,'chat-history','sessions');
   const appDataChatDir=path.join(tcRoot,'Vezquill','chat-history','sessions');
   fs.mkdirSync(dataChatDir,{recursive:true});
   fs.mkdirSync(appDataChatDir,{recursive:true});
   const chatSample=JSON.stringify({schema:1,id:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',messages:[{id:'m1',sender:'user',content:'Keep chat history'}]});
   fs.writeFileSync(path.join(dataChatDir,'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.json'),chatSample);
   fs.writeFileSync(path.join(cliCopy,'chat-history','index.json'),JSON.stringify({schema:1,sessions:[]}));
   fs.writeFileSync(path.join(appDataChatDir,'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.json'),chatSample);
   fs.writeFileSync(path.join(tcRoot,'Vezquill','chat-history','index.json'),JSON.stringify({schema:1,sessions:[]}));
   const prevDataDirEnv=process.env.VEZQUILL_DATA_DIR, prevChatDirEnv=process.env.VEZQUILL_CHAT_HISTORY_DIR;
   try{
    delete process.env.VEZQUILL_CHAT_HISTORY_DIR;
    process.env.VEZQUILL_DATA_DIR=cliCopy;
    assert(require('../scripts/uninstall-wizard.cjs').cleanupPreview(cliCopy,cliCopy).includes('Keep personal AI chat history in '+path.join(cliCopy,'chat-history')));
    delete process.env.VEZQUILL_DATA_DIR;
    assert(require('../scripts/uninstall-wizard.cjs').cleanupPreview(cliCopy,cliCopy).includes('Keep personal AI chat history in '+path.join(tcRoot,'Vezquill','chat-history')));
   }finally{
    if(prevDataDirEnv===undefined)delete process.env.VEZQUILL_DATA_DIR;else process.env.VEZQUILL_DATA_DIR=prevDataDirEnv;
    if(prevChatDirEnv===undefined)delete process.env.VEZQUILL_CHAT_HISTORY_DIR;else process.env.VEZQUILL_CHAT_HISTORY_DIR=prevChatDirEnv;
   }
   settings.write(cliCopy,cliCopy,{defaultEngine:'pdflatex'});
   fs.writeFileSync(path.join(cliCopy,'vezquill-settings.json'),'{"defaultEngine":"lualatex","backupMinutes":30}');
   const cliOut=require('node:child_process').spawnSync(process.execPath,[path.join(cliCopy,'scripts','uninstall-wizard.cjs'),'--confirmed-full-cleanup'],{
    env:{...process.env,VEZQUILL_DATA_DIR:cliCopy,VEZQUILL_PORT:'0',NO_COLOR:'1'},
    encoding:'utf8',windowsHide:true,timeout:15000,
   });
   assert.equal(cliOut.status,0,cliOut.stderr||cliOut.stdout);
   assert(!fs.existsSync(cliComp)&&!fs.existsSync(cliCache)&&!fs.existsSync(path.join(cliCopy,'node_modules')));
   assert.equal(JSON.parse(fs.readFileSync(path.join(cliCopy,'vezquill-settings.json'),'utf8')).backupMinutes,30);
   assert.equal(fs.readFileSync(path.join(dataChatDir,'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.json'),'utf8'),chatSample);
   assert.equal(fs.readFileSync(path.join(appDataChatDir,'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.json'),'utf8'),chatSample);
   // Simulate individual 'papers' deletion (DELETE PAPERS -> removeLocal(data, 'projects'))
   removeLocal(cliCopy,'projects');
   assert(!fs.existsSync(path.join(cliCopy,'projects')));
   assert.equal(fs.readFileSync(path.join(dataChatDir,'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.json'),'utf8'),chatSample);
   assert.equal(fs.readFileSync(path.join(appDataChatDir,'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.json'),'utf8'),chatSample);
   // Full removeInstallation also leaves chat-history untouched and cleans owned crawl4ai toolchain cleanly
   const crawlOwned=ledger.claim(cliCopy,'crawl4ai');
   fs.mkdirSync(path.join(crawlOwned,'bin'),{recursive:true});
   fs.writeFileSync(path.join(crawlOwned,'bridge.pid'),'999999');
   ledger.complete(cliCopy,'crawl4ai');
   assert(require('../scripts/uninstall-wizard.cjs').cleanupPreview(cliCopy,cliCopy).includes(crawlOwned));
   await removeInstallation(cliCopy,cliCopy,{settingsMode:'keep'});
   assert(!fs.existsSync(crawlOwned),'full removeInstallation must remove ledger-owned crawl4ai toolchain');
   assert.equal(fs.readFileSync(path.join(dataChatDir,'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.json'),'utf8'),chatSample);
   assert.equal(fs.readFileSync(path.join(appDataChatDir,'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.json'),'utf8'),chatSample);
  }finally{
   if(prevLocalAppData===undefined)delete process.env.LOCALAPPDATA;else process.env.LOCALAPPDATA=prevLocalAppData;
   if(prevHome===undefined)delete process.env.HOME;else process.env.HOME=prevHome;
   if(prevInstallDir===undefined)delete process.env.VEZQUILL_INSTALL_DIRECTORY;else process.env.VEZQUILL_INSTALL_DIRECTORY=prevInstallDir;
  }

  console.log('PASS 800 bounded menu renders; owned-only uninstall, marker tampering, traversal, source preservation, bundle standard-dest & orphan cleanup');
 }finally {if(old===undefined)delete process.env.LOCALAPPDATA;else process.env.LOCALAPPDATA=old;if(path.dirname(root)===os.tmpdir()&&path.basename(root).startsWith('vezquill-ownership-check-'))fs.rmSync(root,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
