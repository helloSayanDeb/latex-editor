const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os');
const core=require('../scripts/setup-core.cjs');
(async()=>{
 assert.deepEqual(core.distributions('win32','arm64').map(item=>item.value),['texlive']);
 assert.deepEqual(core.distributions('win32','x64').map(item=>item.value),['miktex','tiny','texlive']);
 assert.deepEqual(core.distributions('darwin','arm64').map(item=>item.value),['tiny','texlive']);
 const {frame}=require('../scripts/setup-terminal.cjs');
 const options=[...core.distributions('win32','x64'),{label:'Use an existing compiler directory'},{label:'Check again'},{label:'Continue with editing only'}];
 const menu=frame('Choose a TeX distribution',options,0).join('\n');
 assert.match(menu,/MiKTeX.*recommended/i);
 for(const platform of ['darwin','linux'])for(const arch of ['x64','arm64']){
   assert.match(core.distributions(platform,arch)[0].label,/TinyTeX.*recommended/i);
 }
 for(const text of ['Private installation','~57 MB','Minimal or full','6. Continue with editing only','Ctrl+C'])assert(menu.includes(text));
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
  const term=require('../scripts/setup-terminal.cjs');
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
  let capturedAnsiLog='';
  const logVal=await term.logTask('Unit log',async task=>{task.message('\x1b[32mline 1\x1b[39m '+'x'.repeat(160));return 'logged';},{successMessage:(v,lines)=>{capturedAnsiLog=lines[0]||'';return `log:${v}`;}});
  assert.equal(logVal,'logged');
  assert(!capturedAnsiLog.includes('[32m')&&capturedAnsiLog.startsWith('line 1 '),capturedAnsiLog);

  // Verify isUnicode() Win10/11 TTY detection + NO_COLOR, non-TTY, TERM=linux, TERM=dumb overrides
  assert.equal(typeof term.isUnicode,'function');
  const savedIsTTY=Object.getOwnPropertyDescriptor(process.stdout,'isTTY');
  const savedNoColor=process.env.NO_COLOR,savedTerm=process.env.TERM,savedWt=process.env.WT_SESSION,savedCi=process.env.CI,savedBanner=process.env.VEZQUILL_BANNER_SHOWN;
  try{
   Object.defineProperty(process.stdout,'isTTY',{value:false,configurable:true});
   delete process.env.NO_COLOR;delete process.env.TERM;delete process.env.WT_SESSION;delete process.env.CI;
   assert.equal(term.isUnicode(),false,'Non-TTY piped output must fall back to ASCII');
   Object.defineProperty(process.stdout,'isTTY',{value:true,configurable:true});
   if(process.platform!=='win32'||Number(os.release().split('.')[2]||0)>=10586){
    assert.equal(term.isUnicode(),true,'Modern interactive TTY must support Unicode even without WT_SESSION/TERM');
   }
   process.env.NO_COLOR='1';
   assert.equal(term.isUnicode(),false,'NO_COLOR must disable Unicode box art');
   delete process.env.NO_COLOR;
   process.env.TERM='linux';
   assert.equal(term.isUnicode(),false,'TERM=linux must force ASCII fallback');
   process.env.TERM='dumb';
   assert.equal(term.isUnicode(),false,'TERM=dumb must force ASCII fallback');
   delete process.env.TERM;
   delete process.env.VEZQUILL_BANNER_SHOWN;
   await term.renderHeader('Compact header',undefined,{compact:true});
   assert.equal(process.env.VEZQUILL_BANNER_SHOWN,undefined,'Compact header must not mark hero banner shown');
   await term.renderHeader('Hero header');
   assert.equal(process.env.VEZQUILL_BANNER_SHOWN,'1','First full renderHeader must set VEZQUILL_BANNER_SHOWN=1');
  }finally{
   if(savedIsTTY)Object.defineProperty(process.stdout,'isTTY',savedIsTTY);else delete process.stdout.isTTY;
   if(savedNoColor===undefined)delete process.env.NO_COLOR;else process.env.NO_COLOR=savedNoColor;
   if(savedTerm===undefined)delete process.env.TERM;else process.env.TERM=savedTerm;
   if(savedWt===undefined)delete process.env.WT_SESSION;else process.env.WT_SESSION=savedWt;
   if(savedCi===undefined)delete process.env.CI;else process.env.CI=savedCi;
   if(savedBanner===undefined)delete process.env.VEZQUILL_BANNER_SHOWN;else process.env.VEZQUILL_BANNER_SHOWN=savedBanner;
  }

  console.log('PASS wizard architecture menus, preserved settings, missing/broken compiler checks, socket-safe port probes, Clack TUI helpers and installer allowlist');
 }finally{if(path.dirname(dir)===os.tmpdir()&&path.basename(dir).startsWith('vezquill-wizard-check-'))fs.rmSync(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
