const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os');
const core=require('./setup-core.cjs');
(async()=>{
 assert.deepEqual(core.distributions('win32','arm64').map(item=>item.value),['texlive']);
 assert.deepEqual(core.distributions('win32','x64').map(item=>item.value),['miktex','tiny','texlive']);
 assert.deepEqual(core.distributions('darwin','arm64').map(item=>item.value),['tiny','basictex','mactex']);
 const {frame}=require('./setup-terminal.cjs');
 const options=[...core.distributions('win32','x64'),{label:'Use an existing compiler directory'},{label:'Check again'},{label:'Continue with editing only'}];
 const menu=frame('Choose a TeX distribution',options,0).join('\n');
 for(const text of ['~70 MB','~57 MB','Choose minimal or full installation','6. Continue with editing only','Ctrl+C'])assert(menu.includes(text));
 for(const [cols,rows] of [[35,10],[56,20],[80,24],[120,40]]){
  for(let index=0;index<options.length;index++){
   const lines=frame('Choose a TeX distribution',options,index,cols,rows);
   assert(lines.length<rows && lines.every(line=>line.length<=cols-2));
   assert(lines.some(line=>line.startsWith(' > '+(index+1)+'.')));
   assert(lines.at(-1).includes('Enter'));
  }
 }
 assert.deepEqual(core.texLiveSizes.map(item=>item.value),['minimal','full']);
 for(const size of ['minimal','full']){
  const profile=core.texLiveProfile('C:/Private tools/TeX',size);
  assert(profile.startsWith('selected_scheme scheme-'+size+'\n'));
  assert(profile.includes('TEXDIR C:/Private tools/TeX\n'));
  for(const key of ['TEXMFLOCAL','TEXMFSYSVAR','TEXMFSYSCONFIG','TEXMFVAR','TEXMFCONFIG','TEXMFHOME']){
   assert(profile.includes(key+' C:/Private tools/TeX/texmf-'),key+' must stay private');
  }
  for(const option of ['docfiles','srcfiles']){
   assert.equal(profile.includes('tlpdbopt_install_'+option+' 0\n'),size==='minimal');
  }
  assert(profile.includes('instopt_adjustpath 0\n') && profile.includes('instopt_portable 1\n'));
 }
 assert.throws(()=>core.texLiveProfile('C:/TeX','other'),/valid TeX Live/);
 assert.throws(()=>core.texLiveProfile('C:/TeX\nother','full'),/Invalid installation/);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vezquill-wizard-check-'));
 try{
  core.saveSettings(dir,{binDirectory:'preserved',extra:true});core.saveSettings(dir,{defaultEngine:'xelatex'});
  assert.deepEqual(core.readSettings(dir),{binDirectory:'preserved',extra:true,defaultEngine:'xelatex'});
  assert.equal((await core.verifyEngine('pdflatex',null)).ok,false);
  assert.equal((await core.verifyEngine('xelatex',process.execPath)).ok,false);
  await assert.rejects(core.verifyEngine('arbitrary',null),/Unknown/);
  await assert.rejects(core.install('not-an-installer',dir),/unavailable/);
  const net=require('node:net');
  const busy=net.createServer();
  await new Promise(resolve=>busy.listen(0,'127.0.0.1',resolve));
  const busyPort=busy.address().port;
  assert.equal(await core.isPortAvailable(busyPort),false);
  await new Promise(resolve=>busy.close(resolve));
  assert.equal(await core.isPortAvailable(busyPort),true);
  // Hammer isPortAvailable with concurrent TCP connects so any accepted socket must close cleanly
  let probing=true;
  const hammer=(async()=>{while(probing){const c=net.connect(busyPort,'127.0.0.1');c.on('error',()=>{});await new Promise(r=>setTimeout(r,2));c.destroy();}})();
  try{
   for(let i=0;i<5;i++)assert.equal(await core.isPortAvailable(busyPort),true);
  }finally{probing=false;await hammer;}
  const term=require('./setup-terminal.cjs');
  assert.equal(typeof term.hasClack,'function');
  assert.equal(term.hasClack(),true,'Expected @clack/prompts to resolve in repo workspace');
  const clack=await term.loadClack();
  assert(clack && clack.prompts && clack.core);
  assert(!clack.core.settings.aliases.has(' '),'Spacebar alias must be cleared to prevent accidental menu cancel');
  if(!process.stdin.isTTY||!process.stdout.isTTY){
   await assert.rejects(term.choose('Non-TTY',[{value:'a',label:'A'}]),/Run setup in a terminal/);
  }
  let dynamicCount=0;
  const spinVal=await term.spinTask('Unit spin',async()=>{dynamicCount=42;return 'ok';},{successMessage:v=>`done:${v}:${dynamicCount}`});
  assert.equal(spinVal,'ok');
  const spinFail=await term.spinTask('Unit spin fail',async()=>({ok:false}),{isSuccess:r=>r.ok,successMessage:r=>`fail:${r.ok}`});
  assert.deepEqual(spinFail,{ok:false});
  process.env.VEZQUILL_DISABLE_CLACK='1';
  assert.equal(await term.loadClack(),null,'VEZQUILL_DISABLE_CLACK=1 must bypass cached Clack');
  delete process.env.VEZQUILL_DISABLE_CLACK;
  assert(await term.loadClack(),'Clearing VEZQUILL_DISABLE_CLACK restores Clack');
  const progVal=await term.progressTask('Unit prog',2,async prog=>{prog.advance(1,'half');prog.advance(1,'full');return 99;},{stopMessage:v=>`prog:${v}`});
  assert.equal(progVal,99);
  const logVal=await term.logTask('Unit log',async task=>{task.message('line 1');return 'logged';},{successMessage:v=>`log:${v}`});
  assert.equal(logVal,'logged');
  console.log('PASS wizard architecture menus, preserved settings, missing/broken compiler checks, socket-safe port probes, Clack TUI helpers and installer allowlist');
 }finally{if(path.dirname(dir)===os.tmpdir()&&path.basename(dir).startsWith('vezquill-wizard-check-'))fs.rmSync(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
