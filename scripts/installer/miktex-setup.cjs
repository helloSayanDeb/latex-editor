const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');

// Published together at https://miktex.org/download (Windows setup utility).
const filename='miktexsetup-5.5.0+1763023-x64.zip';
const digest='0571e90f6d94353089b4f189fd82a532f9fe559a388c7e7f1102b14b3c1ae27d';
const packages=`lua-uni-algos miktex-latex miktex-luatex miktex-metafont miktex-pdftex miktex-tex miktex-xetex
miktex-dvipdfmx amsfonts amsmath arabi atbegshi atveryend avantgar babel-english babel bibtex bookman cbcoptic
cm courier csfonts csplain dehyph dvipdfmx dvips ec elhyphen enctex environ epstopdf-pkg etoolbox everyshi
fontconfig fontspec ghostscript glyphlist graphics-cfg graphics-def graphics helvetic hyperref hyph-utf8 iftex
knuth-lib l3kernel l3packages latex-firstaid latex-fonts latex-tools lm ltxbase lualibs luaotfload luatex85
metafont metapost modes mptopdf ncntrsbk oberdiek palatino pdftex pdftexcmds plain ragged2e rsfs ruhyphen
symbol tex-ini-files times trimspaces ukrhyph unicode-data url xcolor xetex xkeyval zapfchan zapfding`.split(/\s+/);

function checkPortable(report,root){
 const roots=Array.from(report.matchAll(/^(?:Root\d+|UserInstall|UserData|UserConfig|LinkTargetDirectory):[ \t]*(.+)$/gm),m=>m[1].trim());
 if(!/^Configuration: +Portable\s*$/mi.test(report)||!/^SharedSetup: +no\s*$/mi.test(report)||!roots.length ||
    roots.some(value=>{
     const relative=path.relative(root,fs.realpathSync(value));
     return relative.startsWith('..')||path.isAbsolute(relative);
    }))throw Error('MiKTeX did not confirm private portable storage. Setup stopped.');
}

const repositories=[
 'https://ctan.math.illinois.edu/systems/win32/miktex/tm/packages/',
 'https://mirrors.mit.edu/CTAN/systems/win32/miktex/tm/packages/',
 'https://mirrors.ctan.org/systems/win32/miktex/tm/packages/',
];
function packageProgress(repo,root){
 const log=path.join(root,'texmfs','data','miktex','log','miktex.log');
 return ()=>{
  try{
   const files=fs.readdirSync(repo);
   let bytes=0;
   for(const file of files)bytes+=fs.lstatSync(path.join(repo,file),{throwIfNoEntry:false})?.size||0;
   let status=files.length+' files in cache ('+Math.ceil(bytes/1024)+' KiB)';
   if(fs.lstatSync(log,{throwIfNoEntry:false})?.isFile()){
    const fd=fs.openSync(log,'r');
    try{
     const tail=Buffer.alloc(4096);
     const n=fs.readSync(fd,tail,0,tail.length,Math.max(0,fs.fstatSync(fd).size-tail.length));
     const last=Array.from(tail.toString('utf8',0,n).matchAll(/(?:packages\/|Installing package )([\w.+-]+)/g)).at(-1);
     if(last)status='Package '+last[1].slice(0,70);
    }finally{fs.closeSync(fd);}
   }
   // During package installation MiKTeX writes the archive beside the cache.
   const staging=path.dirname(repo);
   let partial=0;
   for(const file of fs.readdirSync(staging)){
    if(!/^mik[0-9a-f]+\.tmp$/i.test(file))continue;
    const stat=fs.lstatSync(path.join(staging,file),{throwIfNoEntry:false});
    if(stat?.isFile())partial+=stat.size;
   }
   return partial?status+' - '+Math.ceil(partial/1024)+' KiB downloading':status;
  }catch{return '';}
 };
}

// Race a small sample from the two fixed CTAN mirrors. Keep the redirector
// as a fallback. A slow sample alone never disqualifies a working mirror.
async function selectMirror(fetchHttps){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),8000);
 try{
  return await Promise.any(repositories.slice(0,2).map(async url=>{
   const res=await fetchHttps(url+'miktex-zzdb1-2.9.tar.lzma',{
    headers:{Range:'bytes=0-65535'},signal:controller.signal
   });
   if(!res.ok||!res.body)throw Error('Mirror unavailable');
   let received=0;
   for await(const chunk of res.body){
    received+=chunk.length;
    if(received>=65536)return url;
   }
   throw Error('Incomplete sample');
  }));
 }catch{return undefined;}
 finally{clearTimeout(timer);controller.abort();}
}
async function withRepository(fetchHttps,task,session={failed:new Set()}){
 let last;
 const order=[...new Set([session.preferred,...repositories].filter(Boolean))];
 const tried=new Set();
 for(const url of order){
  if(session.failed.has(url))continue;
  let mirror=url;
  try{
   const response=await fetchHttps(url+'miktex-zzdb1-2.9.tar.lzma',{signal:AbortSignal.timeout(15000)});
   await response.body?.cancel();
   if(!response.ok)throw Error('Repository returned HTTP '+response.status);
   mirror=new URL('.',response.url).href;
   if(session.failed.has(mirror)||tried.has(mirror))continue;
   tried.add(mirror);
   if(last)console.log('Retrying with '+new URL(mirror).hostname+' ...');
   await task(mirror);
   session.preferred=mirror;
   return;
  }catch(error){
   if(error.clackCancelled||/cancelled/i.test(error.message))throw error;
   session.failed.add(url);session.failed.add(mirror);
   last=error;
   console.warn('MiKTeX repository '+new URL(mirror).hostname+' failed: '+error.message);
  }
 }
 throw Error('MiKTeX could not finish downloading from CTAN. Check your connection and retry setup. '+(last?.message||'No other mirror is available.'));
}

async function install(target,dir,{download,fetchHttps,runWithTaskLog,installerOptions}){
 const zip=path.join(dir,filename);
 await download('https://mirrors.ctan.org/systems/win32/miktex/setup/windows-x64/'+filename,zip,16*1024*1024);
 if(crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex')!==digest)
  throw Error('MiKTeX setup SHA-256 mismatch. The manager was not run.');
 const options=installerOptions(dir);
 const executable='miktexsetup_standalone.exe';
 execFileSync(path.join(process.env.SystemRoot,'System32','tar.exe'),['-xf',zip,'-C',dir,executable],{windowsHide:true});
 const root=path.join(target,'distribution');
 const setup=path.join(dir,executable);
 const repo=path.join(dir,'repository');
 const flags=['--verbose','--package-set=essential','--shared=no','--modify-path=no','--use-registry=no',
  '--portable='+root,'--local-package-repository='+repo];
 const session={failed:new Set(),preferred:await selectMirror(fetchHttps)};
 const monitor={idleMs:90000,progress:packageProgress(repo,root)};
 await withRepository(fetchHttps,mirror=>runWithTaskLog('Downloading MiKTeX Essentials from '+new URL(mirror).hostname,setup,[...flags,'--remote-package-repository='+mirror,'download'],options,monitor),session);
 await runWithTaskLog('Installing portable MiKTeX',setup,[...flags,'install'],options);
 const bin=path.join(root,'texmfs','install','miktex','bin','x64');
 options.env.PATH=bin+path.delimiter+process.env.PATH;
 const init=path.join(bin,'initexmf.exe');
 const cli=path.join(bin,'miktex.exe');
 const report=execFileSync(init,['--report'],{...options,windowsHide:true,encoding:'utf8',timeout:30000});
 checkPortable(report,fs.realpathSync(root));
 await runWithTaskLog('Configuring package approval',init,['--set-config-value=[MPM]AutoInstall=0'],options);
 if(fs.existsSync(path.join(bin,'miktex-texworks.exe'))){
  await runWithTaskLog('Removing bundled TeXworks',cli,['packages','remove','miktex-texworks-bin-x64-2.9'],options);
 }
 const list=path.join(dir,'packages.txt');
 fs.writeFileSync(list,packages.join('\n')+'\n');
 await withRepository(fetchHttps,mirror=>runWithTaskLog('Installing LaTeX base packages from '+new URL(mirror).hostname,cli,['packages','install','--package-id-file='+list,'--repository='+mirror],options,monitor),session);
 for(const arg of ['--update-fndb','--mklinks'])await runWithTaskLog('Preparing MiKTeX engines',init,[arg],options);
 // The vendor's package removal can leave a second executable hard link.
 fs.rmSync(path.join(bin,'texworks.exe'),{force:true});
 if(fs.existsSync(path.join(bin,'miktex-texworks.exe')))throw Error('Could not remove bundled TeXworks.');
 return bin;
}
module.exports={install,checkPortable,withRepository,selectMirror,packageProgress};
