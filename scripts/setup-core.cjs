const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),crypto=require('node:crypto'),net=require('node:net');
const ledger=require('./install-ledger.cjs');
const term=require('./setup-terminal.cjs');
const PS_BIN=process.platform==='win32'?path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'):'powershell.exe';
const TAR_BIN=process.platform==='win32'?path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'):'/usr/bin/tar';
const engines=['pdflatex','xelatex','lualatex'];
function settingsPath(root){return path.join(root,'vezquill-settings.json');}
function readSettings(root){try{return JSON.parse(fs.readFileSync(settingsPath(root),'utf8'));}catch{return {};}}
function saveSettings(root,patch){fs.mkdirSync(root,{recursive:true});const file=settingsPath(root);
 if(fs.lstatSync(file,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('Invalid settings path.');
 const tmp=file+'.'+require('node:crypto').randomUUID();
 fs.writeFileSync(tmp,JSON.stringify({...readSettings(root),...patch},null,2),{flag:'wx',mode:0o600,flush:true});
 try {fs.renameSync(tmp,file);}finally{fs.rmSync(tmp,{force:true});}}
function candidates(root){const home=os.homedir(),local=process.env.LOCALAPPDATA||path.join(home,'AppData','Local');return [...new Set([readSettings(root).binDirectory,process.env.VEZQUILL_TEX_BIN,...(process.env.PATH||'').split(path.delimiter),path.join(local,'Programs','MiKTeX','miktex','bin','x64'),path.join(process.env.APPDATA||path.join(home,'AppData','Roaming'),'TinyTeX','bin','windows'),path.join(home,'Library','TinyTeX','bin','universal-darwin'),path.join(home,'.TinyTeX','bin',process.arch==='arm64'?'aarch64-linux':'x86_64-linux'),'/Library/TeX/texbin',...['C:/texlive', '/usr/local/texlive'].flatMap(base=>{try{return fs.readdirSync(base).filter(year=>/^\d{4}(basic)?$/.test(year)).map(year=>path.join(base,year,'bin',process.platform==='win32'?'windows':process.platform==='darwin'?'universal-darwin':process.arch==='arm64'?'aarch64-linux':'x86_64-linux'));}catch{return [];}})].filter(value=>typeof value==='string'&&path.isAbsolute(value)))];}
function resolve(name,dirs){for(const dir of dirs){const file=path.join(dir,name+(process.platform==='win32'?'.exe':''));try{fs.accessSync(file,process.platform==='win32'?fs.constants.F_OK:fs.constants.X_OK);if(fs.statSync(file).isFile())return file;}catch{}}return null;}
function run(file,args,options={}){return new Promise((resolve,reject)=>{
 const child=cp.spawn(file,args,{stdio:'inherit',windowsHide:true,...options});
 const cleanup=()=>{process.removeListener('SIGINT',cancel);process.removeListener('SIGTERM',cancel);};
 const cancel=()=>{child.kill();cleanup();reject(new Error('Setup cancelled. The vendor may have partially installed files; retry or use its repair tools.'));};
 process.once('SIGINT',cancel);process.once('SIGTERM',cancel);
 child.once('error',error=>{cleanup();reject(error);});child.once('exit',(code,signal)=>{cleanup();if(code===0)resolve();else reject(new Error(`${path.basename(file)} failed (${signal||code}).`));});
});}
async function fetchHttps(url, options) {
 const headers = new Headers(options.headers);
 for (let hop = 0; hop <= 5; hop++) {
  const current = new URL(url);
  if (current.protocol !== 'https:') throw Error('Download requires HTTPS.');
  const response = await fetch(current.href, {...options, headers, redirect:'manual'});
  if (![301,302,303,307,308].includes(response.status)) return response;
  await response.body?.cancel();
  const location = response.headers.get('location');
  if (!location) throw Error('Missing redirect location.');
  const next = new URL(location, current);
  if (next.origin !== current.origin) headers.delete('authorization');
  url = next;
 }
 throw Error('Too many download redirects.');
}
async function runWithTaskLog(title,file,args,options={},logOptions={}){
 const lines=[];
 return term.logTask(title,async task=>{
  await new Promise((resolve,reject)=>{
   const child=cp.spawn(file,args,{stdio:['ignore','pipe','pipe'],windowsHide:true,...options});
   const cleanup=()=>{process.removeListener('SIGINT',cancel);process.removeListener('SIGTERM',cancel);};
   const cancel=()=>{child.kill();cleanup();reject(new Error('Setup cancelled. The vendor may have partially installed files; retry or use its repair tools.'));};
   process.once('SIGINT',cancel);process.once('SIGTERM',cancel);
   let carry='';
   const pushChunk=chunk=>{
    const text=(carry+chunk.toString('utf8')).replace(/\r/g,'\n');
    const parts=text.split('\n');
    carry=parts.pop()||'';
    for(const line of parts){const cleanLine=line.trim();if(cleanLine){lines.push(cleanLine);task.message(cleanLine);}}
   };
   child.stdout?.on('data',pushChunk);
   child.stderr?.on('data',pushChunk);
   child.once('error',error=>{cleanup();reject(error);});
   child.once('exit',(code,signal)=>{
    if(carry.trim()){lines.push(carry.trim());task.message(carry.trim());}
    cleanup();
    if(code===0)resolve();
    else reject(new Error(`${path.basename(file)} failed (${signal||code}).`));
   });
  });
  return lines;
 },logOptions);
}
async function verifyEngine(engine,file){if(!engines.includes(engine))throw new Error('Unknown engine.');if(!file)return{engine,ok:false,error:'Not found'};const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vezquill-engine-'));try{const b=String.fromCharCode(92);const condition=engine==='pdflatex'?'ifPDFTeX':engine==='xelatex'?'ifXeTeX':'ifLuaTeX';fs.writeFileSync(path.join(dir,'probe.tex'),b+'documentclass{article}'+b+'usepackage{iftex}'+b+condition+b+'else'+b+'errmessage{Wrong engine}'+b+'fi'+b+'begin{document}Vezquill engine check.'+b+'end{document}');const env={};for(const key of ['PATH','SystemRoot','SYSTEMROOT','WINDIR','TEMP','TMP','HOME','USERPROFILE','APPDATA','LOCALAPPDATA','ProgramData','COMSPEC'])if(process.env[key])env[key]=process.env[key];env.PATH=[path.dirname(file),env.PATH].filter(Boolean).join(path.delimiter);await new Promise((resolve,reject)=>cp.execFile(file,['-no-shell-escape','-interaction=nonstopmode','-halt-on-error','./probe.tex'],{cwd:dir,env,windowsHide:true,timeout:5*60*1000,maxBuffer:2*1024*1024},(error)=>error?reject(error):resolve()));const pdf=fs.readFileSync(path.join(dir,'probe.pdf'));if(pdf.subarray(0,5).toString()!=='%PDF-')throw new Error('No valid PDF produced.');return{engine,file,ok:true};}catch(error){let detail='';try{detail=fs.readFileSync(path.join(dir,'probe.log'),'utf8').split('\n').filter(line=>/^!/.test(line)).slice(0,3).join(' ');}catch{}return{engine,file,ok:false,error:detail||error.message};}finally{if(path.dirname(dir)===os.tmpdir()&&path.basename(dir).startsWith('vezquill-engine-'))fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});}}
async function verifyAll(root,{initial=false}={}){
 const dirs=candidates(root),results=[];
 const userBin=path.join(os.homedir(),'bin');
 if(process.platform==='darwin'&&fs.existsSync(path.join(userBin,'miktex')))dirs.push(userBin);
 const interactive=process.stdout.isTTY&&!process.argv.includes('--check');
 const resolved=engines.map(engine=>({engine,file:resolve(engine,dirs)}));
 if(initial&&interactive&&resolved.every(item=>!item.file)){
  return term.spinTask(
   'Checking existing TeX compilers...',
   async()=>resolved.map(item=>({engine:item.engine,ok:false,error:'Not found'})),
   {successMessage:'No existing TeX distribution detected yet'}
  );
 }
 for(const {engine,file} of resolved){
  if(initial&&interactive&&!file){
   await term.logWarn(`Missing ${engine} — not found`);
   results.push({engine,ok:false,error:'Not found'});
   continue;
  }
  const result=interactive
   ?await term.spinTask(`Checking ${engine}...`,()=>verifyEngine(engine,file),{isSuccess:r=>r.ok,successMessage:r=>`${r.ok?'PASS':'FAIL'} ${r.engine}${r.ok?' — actual PDF generated':' — '+r.error}`})
   :await verifyEngine(engine,file);
  results.push(result);
  if(!interactive)console.log(`  ${result.ok?'PASS':'FAIL'} ${engine}${result.ok?' — actual PDF generated':' — '+result.error}`);
 }
 return results;
}
function hostArch(){if(process.platform==='win32'&&/ARM64/i.test((process.env.PROCESSOR_ARCHITEW6432||'')+' '+(process.env.PROCESSOR_ARCHITECTURE||'')))return 'arm64';if(process.platform==='darwin'){try{if(cp.execFileSync('/usr/sbin/sysctl',['-n','hw.optional.arm64'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()==='1')return 'arm64';}catch{}}return process.arch;}
function distributions(platform=process.platform,arch=hostArch()){
 const tiny={value:'tiny',label:'TinyTeX — recommended',detail:'Compact user-local installation without TeXworks. Download roughly 100–300 MB; allow 1–2 GB. Add packages as needed.'};
 if(platform==='win32'){
  tiny.label='TinyTeX';
  tiny.summary='~57 MB \u00b7 Lightweight';
  tiny.detail='Private TinyTeX with three engines and SyncTeX. About 57 MB plus repository metadata.';
  const texLive={value:'texlive',summary:'Choose minimal or full installation',label:'TeX Live'+(arch==='arm64'?' (x64 emulation)':''),detail:'Choose a private portable installation size on the next screen.'};
  const miktex={value:'miktex',label:'MiKTeX',summary:'~70 MB \u00b7 On-demand packages',detail:'Private compiler tools with package management. Excludes TeXworks.'};
  return arch==='arm64'?[texLive]:[miktex,tiny,texLive];
 }
 if(platform==='darwin')return [
  tiny,
  {value:'basictex',label:'BasicTeX — small native Mac installation',detail:'Download roughly 150 MB; allow 1–2 GB. System package changes may require administrator approval in TeX Live Utility.'},
  {value:'mactex',label:'MacTeX — full native distribution',detail:'Download roughly 6–7 GB; allow 12–16 GB plus temporary files. Includes companion applications.'},
 ];
 return [tiny];
}
async function download(url,file,maxBytes=100*1024*1024,label=path.basename(file),hooks={}){
 if(new URL(url).protocol!=='https:')throw new Error('Installer downloads require HTTPS.');
 const response=await fetchHttps(url,{signal:AbortSignal.timeout(maxBytes>1024**3?2*60*60*1000:120000)});
 if(new URL(response.url).protocol!=='https:')throw new Error('Refusing a non-HTTPS download redirect.');
 if(!response.ok)throw new Error(`Download failed: HTTP ${response.status}`);
 const total=Number(response.headers.get('content-length')||0);if(total>maxBytes)throw new Error('Download exceeds expected size.');
 let received=0;
 const size=bytes=>bytes<1024?bytes+' B':bytes<1024**2?Math.ceil(bytes/1024)+' KiB':(bytes/1024**2).toFixed(1)+' MiB';
 const runTransfer=async onChunk=>{
  const progressStream=new (require('node:stream').Transform)({transform(chunk,encoding,done){
   received+=chunk.length;
   if(received>maxBytes){done(new Error('Download exceeds expected size.'));return;}
   onChunk(received,total);
   done(null,chunk);
  }});
  await require('node:stream/promises').pipeline(require('node:stream').Readable.fromWeb(response.body),progressStream,fs.createWriteStream(file));
 };
 if(hooks.silent){
  await runTransfer((r,t)=>hooks.onProgress?.(r,t));
  return received;
 }
 if(process.stdout.isTTY&&term.hasClack()){
  if(total>0){
   let lastPct=0;
   await term.progressTask(`Downloading ${label}`,100,async prog=>{
    await runTransfer((r,t)=>{
     const pct=Math.min(100,Math.floor((r/t)*100));
     if(pct>lastPct){prog.advance(pct-lastPct,`${size(r)} / ${size(t)}`);lastPct=pct;}
    });
    if(lastPct<100)prog.advance(100-lastPct,size(received));
   },{stopMessage:()=>`Downloaded ${label} (${size(received)})`});
  }else{
   await term.spinTask(`Downloading ${label}`,async msg=>{
    let lastUpdate=0;
    await runTransfer(r=>{if(Date.now()-lastUpdate>=250){lastUpdate=Date.now();msg(`${label}: ${size(r)}`);}});
   },{successMessage:()=>`Downloaded ${label} (${size(received)})`});
  }
  return received;
 }
 let lastUpdate=0;
 await runTransfer((r,t)=>{
  if(process.stdout.isTTY && Date.now()-lastUpdate>=250){
   process.stdout.write(`\r  ${label}: ${size(r)}${t?' / '+size(t):''}`);
   lastUpdate=Date.now();
  }
 });
 if(process.stdout.isTTY)require('node:readline').clearLine(process.stdout,0);
 console.log(`${process.stdout.isTTY?'\r':''}  Downloaded ${label} (${size(received)})`);
 return received;
}
async function readBoundedText(response,maxBytes=1024*1024){
 const declared=Number(response.headers.get('content-length')||0);
 if(declared>maxBytes)throw new Error('Metadata response exceeds expected size.');
 if(!response.body)return '';
 const chunks=[];
 let received=0;
 for await(const chunk of response.body){
  const buf=Buffer.from(chunk);
  received+=buf.length;
  if(received>maxBytes)throw new Error('Metadata response exceeds expected size.');
  chunks.push(buf);
 }
 return Buffer.concat(chunks).toString('utf8');
}
async function readBoundedJson(response,maxBytes=1024*1024){
 return JSON.parse(await readBoundedText(response,maxBytes));
}
function inspectTarArchive(archive,{allowInternalSymlinks=false}={}){
 const listing=cp.execFileSync(TAR_BIN,['-tf',archive],{encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024});
 let count=0;
 for(const rawLine of listing.split(/\r?\n/)){
  const line=rawLine.trim();
  if(!line||line==='pax_global_header'||line==='.'||line==='./')continue;
  if(line.startsWith('/')||line.startsWith('\\')||/^[A-Za-z]:/.test(line)||/[\x00-\x1f]/.test(line))throw new Error('Unsafe path in archive.');
  const clean=line.replace(/^\.\//,'');
  const parts=clean.split(/[\\/]+/).filter(Boolean);
  if(!parts.length||parts.some(p=>p==='..'||p==='.'))throw new Error('Invalid traversal path in archive.');
  count++;
 }
 if(!count)throw new Error('Empty archive.');
 const verbose=cp.execFileSync(TAR_BIN,['-tvf',archive],{encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024});
 const entries=listing.trimEnd().split(/\r?\n/);
 const names=new Set(entries.map(name=>name.replace(/^\.\//,'')));
 let index=0;
 for(const rawLine of verbose.split(/\r?\n/)){
  const line=rawLine.trim();
  if(!line)continue;
  const entry=entries[index++];
  if(allowInternalSymlinks && /^l/i.test(line)){
   const target=line.split(' -> ')[1];
   if(!target || !entry || !line.endsWith(entry+' -> '+target) || path.win32.isAbsolute(target) || target.includes('\\')) throw Error('Invalid archive link.');
   const resolved=path.posix.join(path.posix.dirname(entry),target);
   if(resolved==='..'||resolved.startsWith('../')||!names.has(resolved))throw Error('Unsafe archive link target.');
   continue;
  }
  if(/^[lhcbps]/i.test(line))throw new Error('Refusing archive containing links or special files.');
 }
}
async function powershell(script,args,dir){const file=path.join(dir,'install.ps1');fs.writeFileSync(file,script);await runWithTaskLog('Running TeX Live installer',PS_BIN,['-NoProfile','-ExecutionPolicy','Bypass','-File',file,...args],{},{successMessage:'TeX Live installer completed'});}
async function verifiedArchive(file, expected) {
 const stat=fs.lstatSync(file,{throwIfNoEntry:false});
 if(!stat)return false;
 if(!stat.isFile())throw new Error('Unexpected MiKTeX cache entry: '+file);
 const digest=crypto.createHash('sha256');
 for await(const chunk of fs.createReadStream(file))digest.update(chunk);
 return digest.digest('hex')===expected;
}

function miktexSnapshot(lock) {
 const sorted=Object.fromEntries(Object.keys(lock).sort().map(name=>[name,lock[name]]));
 return 'miktex-'+crypto.createHash('sha256').update(JSON.stringify(sorted)).digest('hex').slice(0,20);
}

async function fetchArchive(cache,name,expected,hooks={},transfer=download){
 const file=path.join(cache,name);
 if(await verifiedArchive(file,expected))return false;
 const mirrors=['https://mirrors.ctan.org','https://ctan.math.illinois.edu','https://mirrors.mit.edu/CTAN'];
 const urls=mirrors.map(mirror=>mirror+'/systems/win32/miktex/tm/packages/'+encodeURIComponent(name));
 const tag=miktexSnapshot(require('./installer/miktex-archives.cjs').windowsPackageLock());
 urls.push('https://github.com/helloSayanDeb/vezquill-toolchains/releases/download/'+tag+'/'+encodeURIComponent(name));
 let lastMirrorError;
 for(const [index,url] of urls.entries()){
  const temporary=path.join(cache,crypto.randomUUID()+'.part');
  try{
   if(index===mirrors.length)hooks.onBackup?.(name);
   await transfer(url,temporary,100*1024*1024,name,{silent:true,...hooks});
   if(!await verifiedArchive(temporary,expected))throw new Error('MiKTeX archive checksum mismatch');
   fs.renameSync(temporary,file);
   return true;
  }catch(error){
   if(index===mirrors.length)throw new Error(`Could not download ${name}. Last CTAN error: ${lastMirrorError}. Vezquill backup: ${error.message}. Retry MiKTeX to reuse verified files or choose another distribution.`);
   lastMirrorError=error.message;
   hooks.onRetry?.(name,error.message);
  }finally{
   fs.rmSync(temporary,{force:true});
  }
 }
 return true;
}

const texLiveSizes=[
 {value:'minimal',label:'Minimal',summary:'Essential compilers and on-demand packages',detail:'Install three engines, basic fonts and SyncTeX. Add packages as papers need them.'},
 {value:'full',label:'Full',summary:'Comprehensive offline package collection',detail:'Download roughly 5-7 GB. Allow 10-15 GB plus temporary files.'}
];
function texLiveProfile(destination,size){
 if(!texLiveSizes.some(option=>option.value===size))throw new Error('Choose a valid TeX Live installation size.');
 if(/[\r\n]/.test(destination))throw new Error('Invalid installation directory.');
 // Portable mode alone still defaults the system trees to C:/texlive.
 const tree=destination.replaceAll('\\','/');
 return ['selected_scheme scheme-'+size,'TEXDIR '+tree,
  'TEXMFLOCAL '+tree+'/texmf-local',
  'TEXMFSYSVAR '+tree+'/texmf-var','TEXMFSYSCONFIG '+tree+'/texmf-config',
  'TEXMFVAR '+tree+'/texmf-var','TEXMFCONFIG '+tree+'/texmf-config',
  'TEXMFHOME '+tree+'/texmf-local',
  ...(size==='minimal'?['tlpdbopt_install_docfiles 0','tlpdbopt_install_srcfiles 0']:[]),
  'instopt_adjustpath 0','instopt_letter 0','instopt_portable 1',''].join('\n');
}
async function prepareWindowsTeX(bin,distribution,minimal){
   const tree=path.resolve(bin,'../..');
   const perl=path.join(tree,'tlpkg','tlperl','bin','perl.exe');
   const manager=path.join(tree,'texmf-dist','scripts','texlive','tlmgr.pl');
   if(minimal){
    const packages=['latex-bin','xetex','luaotfload','synctex','bibtex','makeindex','lm','amsfonts','iftex'];
    // TeX Live post-install scripts invoke perl by name, even when tlmgr was launched directly.
    const options={cwd:tree,env:{...process.env,PATH:[bin,path.dirname(perl),process.env.PATH].join(path.delimiter)}};
    await runWithTaskLog(`Installing ${distribution} base packages`,perl,[manager,'install',...packages],options,{successMessage:`Installed ${distribution} base packages`});
   }
   fs.mkdirSync(path.join(tree,'texmf-var','fonts','cache'),{recursive:true});
   if(!resolve('synctex',[bin]))throw new Error(distribution+' setup is missing SyncTeX.');
   for(const engine of engines){
    if(!resolve(engine,[bin]))throw new Error(distribution+' setup is missing '+engine+'.');
   }
}
async function install(id,root,settingsRoot=root,size){
 if(id==='texlive'&&!texLiveSizes.some(option=>option.value===size))throw new Error('Choose a valid TeX Live installation size.');
 if(!distributions().some(item=>item.value===id))throw new Error('Distribution unavailable on this platform/architecture.');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vezquill-download-'));try{
 if(id==='miktex'){
  const audit=require('./installer/miktex-archives.cjs');
  const lock=audit.windowsPackageLock();
  const target=ledger.compilerAttempt(root,id);
  const names=Object.keys(lock);
  const cache=path.join(path.dirname(target),'archives');
  fs.mkdirSync(cache,{recursive:true});
  if(!fs.lstatSync(cache).isDirectory())throw new Error('Unexpected MiKTeX cache directory.');
  await term.logInfo(`MiKTeX archive cache: ${cache}`);
  await term.progressTask(`Downloading & verifying ${names.length} MiKTeX archives`,names.length,async prog=>{
   for(const [index,name] of names.entries()){
    prog.message(`[${index+1}/${names.length}] ${name}`);
    await fetchArchive(cache,name,lock[name],{
     onRetry:(_n,err)=>prog.message(`[${index+1}/${names.length}] Retrying ${name} (${err})`),
     onBackup:()=>prog.message(`[${index+1}/${names.length}] Checking Vezquill backup for ${name}`),
    });
    prog.advance(1,`[${index+1}/${names.length}] ${name}`);
   }
  },{stopMessage:`Verified all ${names.length} MiKTeX archives`});
  const bin=await term.logTask('Extracting MiKTeX & configuring portable root',async task=>{
   return audit.extractWindowsBinaries(cache,path.join(target,'distribution'),{
    onPhase:msg=>task.message(msg),
    onVerify:(i,total,name)=>{if(i===1||i%15===0||i===total)task.message(`Verified checksum ${i}/${total}: ${name}`);},
    onExtract:(i,total,name)=>{if(i===1||i%10===0||i===total)task.message(`Extracted ${i}/${total}: ${name}`);},
   });
  },{limit:6,successMessage:'MiKTeX binaries extracted and initialized'});
  for(const engine of engines){
   if(!resolve(engine,[bin]))throw new Error('Private MiKTeX setup is missing '+engine+'.');
  }
  require('./install-settings.cjs').write(root,settingsRoot,{binDirectory:bin});
  ledger.complete(root,id,{binDirectory:bin});
  return;
 }
 if(id==='tiny'){
  const target=ledger.compilerAttempt(root,'tiny');
  const assetName=process.platform==='win32'?'TinyTeX-0-windows.exe':process.platform==='darwin'?'TinyTeX-1-darwin.tar.xz':`TinyTeX-1-linux-${hostArch()==='arm64'?'arm64':'x86_64'}.tar.xz`;
  const headers={'User-Agent':'Vezquill-setup'};
  if(process.env.GITHUB_ACTIONS==='true'&&process.env.VEZQUILL_RELEASE_TOKEN)headers.Authorization='Bearer '+process.env.VEZQUILL_RELEASE_TOKEN;
  const asset=await term.spinTask('Fetching TinyTeX release metadata...',async()=>{
   const response=await fetch('https://api.github.com/repos/rstudio/tinytex-releases/releases/tags/daily',{headers,redirect:'error',signal:AbortSignal.timeout(30000)});
   if(!response.ok)throw new Error('Could not read official TinyTeX release metadata (HTTP '+response.status+').');
   const found=(await readBoundedJson(response,2*1024*1024)).assets?.find(item=>item.name===assetName);
   if(!found||!/^sha256:[a-f0-9]{64}$/.test(found.digest||'')||!found.browser_download_url.startsWith('https://github.com/rstudio/tinytex-releases/releases/download/'))throw new Error('The release is missing a verifiable TinyTeX archive.');
   return found;
  },{successMessage:`Resolved ${assetName}`});
  const archive=path.join(dir,assetName);await download(asset.browser_download_url,archive,1024**3,assetName);
  await term.spinTask('Verifying TinyTeX SHA-256 digest...',async()=>{
   const hash=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(archive))hash.update(chunk);
   if('sha256:'+hash.digest('hex')!==asset.digest)throw new Error('TinyTeX archive checksum mismatch.');
  },{successMessage:'TinyTeX checksum verified'});
  if(process.platform==='win32')await runWithTaskLog('Extracting TinyTeX distribution',archive,['-y'],{cwd:target},{successMessage:'Extracted TinyTeX distribution'});
  else{inspectTarArchive(archive,{allowInternalSymlinks:true});await runWithTaskLog('Extracting TinyTeX archive',TAR_BIN,['-xJf',archive,'-C',target],{},{successMessage:'Extracted TinyTeX archive'});}
  const bin=[path.join(target,'TinyTeX','bin',process.platform==='win32'?'windows':process.platform==='darwin'?'universal-darwin':hostArch()==='arm64'?'aarch64-linux':'x86_64-linux'),path.join(target,'.TinyTeX','bin',process.platform==='darwin'?'universal-darwin':hostArch()==='arm64'?'aarch64-linux':'x86_64-linux')].find(folder=>fs.existsSync(folder));
  if(!bin)throw new Error('Extracted archive has no expected compiler directory.');
  if(process.platform==='win32'){
   await prepareWindowsTeX(bin,'TinyTeX',true);
  }
  require('./install-settings.cjs').write(root,settingsRoot,{binDirectory:bin});ledger.complete(root,'tiny',{binDirectory:bin});return;
 }
 if(id==='basictex'||id==='mactex'){
  const macPackage=require('./installer/mac-package-state.cjs');
  macPackage.checkInstallLocation();
  const meta=await term.spinTask(`Fetching ${id} package metadata...`,async()=>{
   const response=await fetch(`https://formulae.brew.sh/api/cask/${id}.json`,{redirect:'error',signal:AbortSignal.timeout(30000)});
   if(!response.ok)throw new Error('Could not obtain official package metadata.');
   const parsed=await readBoundedJson(response,512*1024);
   if(!/^[a-f0-9]{64}$/.test(parsed.sha256)||!/^https:\/\//.test(parsed.url))throw new Error('Missing package checksum.');
   return parsed;
  },{successMessage:`Resolved ${id} installer`});
  const file=path.join(dir,'distribution.pkg');await download(meta.url,file,8*1024**3,`${id}.pkg`);
  await term.spinTask('Verifying package SHA-256 checksum...',async()=>{
   const hash=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file))hash.update(chunk);
   if(hash.digest('hex')!==meta.sha256)throw new Error('Package checksum mismatch.');
  },{successMessage:'Checksum verified. macOS may ask for your administrator password.'});
  await macPackage.installRecorded(root,id,()=>run('/usr/bin/sudo',['--','/usr/sbin/installer','-pkg',file,'-target','/']));
  require('./install-settings.cjs').write(root,settingsRoot,{binDirectory:'/Library/TeX/texbin'});
  return;
 }
 if(id==='texlive'){
  const newTree=()=>path.join(ledger.compilerAttempt(root,'texlive'),'distribution');
  const profile=path.join(dir,'install.profile');

  const file=path.join(dir,'texlive.zip');
  await download('https://mirror.ctan.org/systems/texlive/tlnet/install-tl.zip',file,100*1024*1024,'install-tl.zip');
  await term.spinTask('Verifying TeX Live installer SHA-512 checksum...',async()=>{
   const shaResp=await fetch('https://tug.org/texlive/tlnet/install-tl.zip.sha512',{redirect:'error',signal:AbortSignal.timeout(30000)});
   if(!shaResp.ok)throw new Error('Could not obtain TeX Live SHA-512 checksum.');
   const shaText=(await readBoundedText(shaResp,4096)).trim();
   const match=/^([a-f0-9]{128})(?:\s+\*?(?:install-tl\.zip))?$/i.exec(shaText);
   if(!match)throw new Error('Invalid TeX Live SHA-512 checksum format.');
   const expected=match[1].toLowerCase();
   const hash=crypto.createHash('sha512');
   for await(const chunk of fs.createReadStream(file))hash.update(chunk);
   const actual=hash.digest('hex');
   if(actual!==expected){
    fs.rmSync(file,{force:true});
    throw new Error('TeX Live installer SHA-512 checksum mismatch.');
   }
  },{successMessage:'TeX Live installer SHA-512 verified'});
  let destination;
  for(let attempt=0;attempt<2;attempt++){
   destination=newTree();
   fs.writeFileSync(profile,texLiveProfile(destination,size));
   try{
    await powershell(`param([string]$Archive,[string]$Destination,[string]$Profile)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
function Expand-SafeArchive {
  param([string]$ArchivePath,[string]$TargetDir)
  $targetFull = ([IO.Path]::GetFullPath($TargetDir)).TrimEnd('\')
  $toLong = { param([string]$P) if ($P.StartsWith('\\?\',[StringComparison]::Ordinal)) { $P } elseif ($P.StartsWith('\\',[StringComparison]::Ordinal)) { '\\?\UNC\' + $P.Substring(2) } else { '\\?\' + $P } }
  [void][IO.Directory]::CreateDirectory((& $toLong $targetFull))
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::OpenRead($ArchivePath)
  try {
    foreach ($entry in $zip.Entries) {
      if ((($entry.ExternalAttributes -shr 16) -band 0xF000) -eq 0xA000) { throw "Refusing archive symlink: $($entry.FullName)" }
      if ($entry.FullName -match '^[\\/]|^[A-Za-z]:|[\x00-\x1f]') { throw "Unsafe archive entry: $($entry.FullName)" }
      $isDir = $entry.FullName.EndsWith('/') -or $entry.FullName.EndsWith('\') -or $entry.Name -eq ''
      $parts = @($entry.FullName.Replace('\','/').Split('/') | Where-Object { $_ -ne '' })
      if (-not $parts.Count) { continue }
      foreach ($seg in $parts) {
        if ($seg -in @('.','..') -or $seg.Contains(':')) { throw "Unsafe archive entry: $($entry.FullName)" }
      }
      $dest = $targetFull + '\' + ($parts -join '\')
      if ($isDir) {
        [void][IO.Directory]::CreateDirectory((& $toLong $dest))
        continue
      }
      $parentDir = if ($parts.Count -gt 1) { $targetFull + '\' + ($parts[0..($parts.Count-2)] -join '\') } else { $targetFull }
      [void][IO.Directory]::CreateDirectory((& $toLong $parentDir))
      $inStream = $entry.Open()
      try {
        $outStream = [IO.File]::Open((& $toLong $dest), [IO.FileMode]::Create, [IO.FileAccess]::Write, [IO.FileShare]::None)
        try { $inStream.CopyTo($outStream) } finally { $outStream.Dispose() }
      } finally {
        $inStream.Dispose()
      }
    }
  } finally {
    $zip.Dispose()
  }
}
Expand-SafeArchive -ArchivePath $Archive -TargetDir $Destination
$entry=Get-ChildItem -LiteralPath $Destination -Recurse -Filter install-tl-windows.bat | Select-Object -First 1
if(-not $entry){throw "Installer entry point missing"}
& $entry.FullName --no-gui --profile $Profile
exit $LASTEXITCODE`,['-Archive',file,'-Destination',path.join(dir,'unpacked-'+attempt),'-Profile',profile],dir);
    // The Windows batch launcher can return success after a failed download.
    if(!fs.existsSync(path.join(destination,'tlpkg','texlive.profile')) ||
       !resolve('kpsewhich',[path.join(destination,'bin','windows')]))
     throw new Error('TeX Live base installation incomplete. Check the repository download messages.');
    break;
   }catch(error){
    if(attempt || error.message.includes('cancelled') || !fs.existsSync(path.join(dir,'installation.profile')))throw error;
    await term.logWarn('TeX Live download incomplete. Retrying once in a fresh directory.');
    fs.unlinkSync(path.join(dir,'installation.profile'));
   }
  }
  const bin=path.join(destination,'bin','windows');
  await prepareWindowsTeX(bin,'TeX Live',size==='minimal');
  require('./install-settings.cjs').write(root,settingsRoot,{binDirectory:bin});
  ledger.complete(root,'texlive',{binDirectory:bin,size});
 }
 }finally{if(path.dirname(dir)===os.tmpdir()&&path.basename(dir).startsWith('vezquill-download-'))fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});}}
function existingVezquillTexBins(dataRoot){
 const seen=new Set(candidates(dataRoot).map(dir=>path.resolve(dir).toLowerCase()));
 const found=[];
 const roots=[ledger.standardInstallDir()];
 for(const candidateRoot of roots){
  if(!candidateRoot||path.resolve(candidateRoot).toLowerCase()===path.resolve(dataRoot).toLowerCase())continue;
  const binDirs=[];
  const settingsBin=readSettings(candidateRoot).binDirectory;
  if(typeof settingsBin==='string'&&path.isAbsolute(settingsBin))binDirs.push(settingsBin);
  const rec=ledger.readValidReceipt(candidateRoot);
  if(rec){
   for(const item of rec.components){
    if(typeof item.binDirectory==='string'&&path.isAbsolute(item.binDirectory))binDirs.push(item.binDirectory);
   }
  }
  for(const dir of binDirs){
   const key=path.resolve(dir).toLowerCase();
   if(seen.has(key))continue;
   try{if(!fs.lstatSync(dir).isDirectory()||fs.lstatSync(dir).isSymbolicLink())continue;}catch{continue;}
   const available=engines.filter(engine=>Boolean(resolve(engine,[dir])));
   if(available.length){
    seen.add(key);
    found.push({binDirectory:dir,sourceLabel:candidateRoot,engines:available});
   }
  }
 }
 return found;
}
async function isPortAvailable(port,host='127.0.0.1'){
 const sockets=new Set();
 const server=net.createServer(socket=>{
  sockets.add(socket);
  socket.on('error',()=>{});
  socket.once('close',()=>sockets.delete(socket));
  socket.destroy();
 });
 try{
  return await new Promise((resolve,reject)=>{
   server.once('error',error=>error.code==='EADDRINUSE'?resolve(false):reject(error));
   server.listen(port,host,()=>resolve(true));
  });
 }finally{
  for(const socket of sockets)socket.destroy();
  if(server.listening)await new Promise(resolve=>server.close(()=>resolve()));
 }
}
module.exports={fetchArchive,miktexSnapshot,fetchHttps,inspectTarArchive,texLiveSizes,texLiveProfile,hostArch,engines,readSettings,saveSettings,candidates,resolve,verifyEngine,verifyAll,distributions,download,install,run,runWithTaskLog,existingVezquillTexBins,isPortAvailable};
