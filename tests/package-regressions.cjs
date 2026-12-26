const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),Module=require('node:module'),ts=require('typescript');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'vezquill-package-test-'));
let version='MiKTeX-pdfTeX 25.12',enginePath=path.join(root,'bin','windows',process.platform==='win32'?'pdflatex.exe':'pdflatex');
const calls=[];let available=false,fail=false, updateRequired=false, discovered=true, silentFailure=false, legacyMiKTeX=false;
const catalog='pgf|texmf/tex/latex/pgf/frontendlayer/tikz.sty;texmf/tex/generic/pgf/pgfcore.tex\ncircuitikz|texmf/tex/latex/circuitikz/circuitikz.sty\n';
function load(file,stubs={}){const filename=path.resolve(file),mod=new Module(filename,module);mod.filename=filename;mod.paths=module.paths;const req=mod.require.bind(mod);mod.require=name=>name in stubs?stubs[name]:req(name);mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,filename);return mod.exports;}
(async()=>{try{
 const parsed=load('src/lib/package-catalog.ts');
 const {declaredStyles,checkStyles}=load('src/lib/package-preflight.ts',{'./package-catalog':parsed});
 const many=declaredStyles('%'+'x'.repeat(66000)+'\n\\usepackage{'+Array.from({length:127},(_,i)=>'pkg'+i).join(',')+'}\n\\RequirePackage{pkg0}',{});
 assert.equal(many.length,127);
 const batches=[];
 assert.deepEqual(await checkStyles(many,async files=>{
   batches.push(files.length);
   return files.filter(f=>f==='pkg9.sty'||f==='pkg23.sty'||f==='pkg126.sty');
 }),['pkg9.sty','pkg23.sty','pkg126.sty']);
 assert.deepEqual(batches,[...Array(12).fill(10),7]);
 assert.deepEqual(await checkStyles(many,async files=>files),many);
 assert.deepEqual(parsed.missingPackageFiles(many.map(f=>"File '"+f+"' not found.").join('\n')),many);
 await assert.rejects(checkStyles(many,async()=>{throw Error('probe failed');}),/probe failed/);
 for(const [message,file] of [
   ["! LaTeX Error: File 'verylongpack\r\nage.sty' not found.",'verylongpackage.sty'],
   ["!pdfTeX error: pdflatex (file uagd8a.pfb): cannot open Type 1 font file for reading",'uagd8a.pfb'],
   ["(file texnan\nsi.enc): cannot open enco\nding file for reading",'texnansi.enc'],
   ["I couldn't open style file ieeetr.bst\n---line 2 of file main.aux",'ieeetr.bst'],
   ["I can't find file `tcbsk\nins.code.tex'.",'tcbskins.code.tex'],
   ["Font pag\nk8t at 600 not found",'pagk8t.pfb'],
 ]){
   assert.deepEqual(parsed.missingPackageFiles(message+'\n'+message),[file]);
   assert.deepEqual(parsed.missingPackageFiles(message,['template/'+file]),[]);
 }
 assert.deepEqual(parsed.missingPackageFiles("I couldn't open database file refs.bib\nI couldn't open style file ../personal.bst\n(file ../bad.pfb): cannot open Type 1 font file for reading\nFile 'photo.pdf' not found."),[]);
 assert.deepEqual(declaredStyles('% \\usepackage{ignored}\n\\usepackage[a4paper]{geometry, booktabs,custom}\n\\RequirePackage{booktabs}\n\\begin{document}\\usepackage{later}',{'custom.sty':'local'}),['geometry.sty','booktabs.sty']);
 const {purgePreviews}=load('src/lib/preview-retention.ts');
 const cache=path.join(root,'paper','.synctex_cache');fs.mkdirSync(cache,{recursive:true});
 const record=path.join(cache,'source-root.json');
 fs.writeFileSync(record,JSON.stringify({pdf:'main.pdf'}));
 for(const name of ['main.pdf','main.synctex.gz','keep.tex'])fs.writeFileSync(path.join(cache,name),'test');
 assert.equal(purgePreviews(root,7),0);
 fs.utimesSync(record,new Date(0),new Date(0));
 assert.equal(purgePreviews(root,7),1);assert.deepEqual(fs.readdirSync(cache),['keep.tex']);
 assert.deepEqual(parsed.missingPackageFiles('!pdfTeX error: pdflatex.exe (file esint10): Font esint10 at 600 not found'),['esint10.pfb']);
 assert.deepEqual(parsed.missingPackageFiles('Font xyz=custom at 10.0pt not loadable: Metric (TFM) file not found.'),['custom.tfm']);
 assert.deepEqual(parsed.missingPackageFiles("main.tex:12: Package tikz Error: I did not find the tikz library 'shadows.blur'\n. I looked for files named tikzlibraryshadows.blur.code.tex and pgflibraryshado\nws.blur.code.tex, but neither could be found."),['tikzlibraryshadows.blur.code.tex']);
 assert.deepEqual(parsed.missingPackageFiles("Package pgf Error: I did not find the pgf library 'fpu'."),['pgflibraryfpu.code.tex']);
 assert.deepEqual(parsed.missingPackageFiles("I can't find file `tcbskins.code.tex'."),['tcbskins.code.tex']);
 assert.deepEqual(parsed.missingPackageFiles("I did not find the tikz library '../escape'.\nI can't find file `chapter.tex'."),[]);
 assert.deepEqual(parsed.miktexFilePackages('pgf-blur|texmf/tex/latex/pgf-blur/tikzlibraryshadows.blur.code.tex',['tikzlibraryshadows.blur.code.tex']),{'tikzlibraryshadows.blur.code.tex':['pgf-blur']});

 assert.deepEqual(parsed.missingPackageFiles("! LaTeX Error: File `tikz.sty' not found.\nLaTeX Error: File 'custom.cls' not found.\nFile `tikz.sty' not found."),['tikz.sty','custom.cls']);
 assert.deepEqual(parsed.missingPackageFiles("File `../evil.sty' not found\nFile `image.png' not found\nFile `chapter.tex' not found\nfontspec error: font missing"),[]);
 assert.deepEqual(parsed.miktexFilePackages(catalog,['tikz.sty','missing.cls']),{'tikz.sty':['pgf'],'missing.cls':[]});
 assert.deepEqual(parsed.texliveFilePackages('pgf:\n texmf-dist/tex/latex/pgf/frontendlayer/tikz.sty\nother:\n path/not-tikz.sty\n','tikz.sty'),['pgf']);
 fs.mkdirSync(path.dirname(enginePath),{recursive:true});fs.writeFileSync(path.join(path.dirname(enginePath),process.platform==='win32'?'miktex.exe':'miktex'),'fixture');
 fs.mkdirSync(path.join(root,'tlpkg'),{recursive:true});fs.mkdirSync(path.join(root,'texmf-dist'),{recursive:true});
 if(process.platform==='win32'){fs.mkdirSync(path.join(root,'tlpkg','tlperl','bin'),{recursive:true});fs.writeFileSync(path.join(root,'tlpkg','tlperl','bin','perl.exe'),'fixture');fs.mkdirSync(path.join(root,'texmf-dist','scripts','texlive'),{recursive:true});fs.writeFileSync(path.join(root,'texmf-dist','scripts','texlive','tlmgr.pl'),'fixture');}else fs.writeFileSync(path.join(path.dirname(enginePath),'tlmgr'),'fixture');
 const kpsewhich=path.join(root,'kpsewhich');
 const index=load('src/lib/texlive-index.ts',{'./package-catalog':parsed});
 const manager=load('src/lib/package-manager.ts',{'./texlive-index':index,'./package-catalog':parsed,'./compile-policy':{compilerEnvironment:()=>({PATH:process.env.PATH})},'./vezquill-environment':{resolveTool:()=>enginePath,resolveCompanionTool:()=>kpsewhich},'node:child_process':{execFile:(file,args,options,callback)=>{
  calls.push({file,args,options});
  if(args[0]==='--version')return callback(null,{stdout:version,stderr:''});
  if(file===kpsewhich)return callback(null,{stdout:args[0]==='-var-value=TEXMFROOT'?root:available || (discovered && calls.at(-2)?.args.includes('install'))?path.join(root,'tikz.sty'):'',stderr:''});
  if(legacyMiKTeX && path.basename(file)==='initexmf' && args[0]==='--report'){
   return callback(null,{stdout:`UserInstall: ${path.join(root,'empty')}\nRoot1: ${root}\n`,stderr:''});
  }
  if(legacyMiKTeX)return callback(Object.assign(new Error('failed'),{stderr:'Incorrect usage: packages: unknown topic'}));
  if(fail)return callback(Object.assign(new Error('permission denied'),{stderr:'permission denied'}));
  if(updateRequired)return callback(Object.assign(new Error('failed'),{stdout:'tlmgr itself needs to be updated',stderr:'operation stopped'}));
  if(silentFailure && args.includes('install'))return callback(null,{stdout:'',stderr:'texmf-dist is not writable'});
  callback(null,{stdout:args.includes('list')?catalog:args.includes('search')?'pgf:\n texmf-dist/tex/latex/pgf/frontendlayer/tikz.sty\n':'installed',stderr:args.includes('search')?'tlmgr.pl: package repository https://example.org (not verified: gpg unavailable)':''});
 }}});
 // A callback mock must expose the same promisified shape as native execFile.
 // The shim above returns a single object, which promisify preserves.
 await assert.rejects(manager.lookupPackages('pdftex',['tikz.sty']),/supported/);
 await assert.rejects(manager.lookupPackages('pdflatex',many.slice(0,11)),/valid/);
 await assert.rejects(manager.missingStyles('pdflatex',many.slice(0,11)),/10/);
 assert.deepEqual(await manager.missingStyles('pdflatex',many.slice(0,10)),many.slice(0,10));
 assert.deepEqual(Object.keys((await manager.lookupPackages('pdflatex',many.slice(0,10))).matches),many.slice(0,10));
 await assert.rejects(manager.lookupPackages('pdflatex',['../evil.sty']),/valid/);
 legacyMiKTeX=true;
 await assert.rejects(manager.lookupPackages('pdflatex',['tikz.sty']),/Open MiKTeX Console, check for updates/);
 if(process.platform==='darwin'){
  fs.writeFileSync(path.join(path.dirname(enginePath),'mpm'),'fixture');
  const config=path.join(root,'miktex','config');
  fs.mkdirSync(config,{recursive:true});
  fs.writeFileSync(path.join(config,'package-manifests.ini'),'[pgf]\nrun[]=tex/latex/pgf/tikz.sty\n');
  const legacy=await manager.lookupPackages('pdflatex',['tikz.sty']);
  assert.deepEqual(legacy.packages,['pgf']);
 }
 legacyMiKTeX=false;
 available=true;
 const before=calls.length;
 assert.deepEqual((await manager.lookupPackages('pdflatex',['tikz.sty'])).present,['tikz.sty']);
 assert(!calls.slice(before).some(call=>call.args.includes('list')));
 available=false;
 const lookup=await manager.lookupPackages('pdflatex',['tikz.sty']);assert.deepEqual(lookup.packages,['pgf']);
 assert(!calls.some(call=>call.args.includes('install')),'lookup never installs');
 await assert.rejects(manager.installPackages(lookup.token,['shell-escape']),/approved/);
 await manager.installPackages(lookup.token,['pgf']);assert(calls.some(call=>call.args.join(' ')==='--disable-installer packages install pgf'));
 await assert.rejects(manager.installPackages(lookup.token,['pgf']),/expired/);
 const stale=await manager.lookupPackages('pdflatex',['tikz.sty']);const oldPath=enginePath;enginePath=path.join(root,'other','pdflatex.exe');fs.mkdirSync(path.dirname(enginePath),{recursive:true});fs.writeFileSync(path.join(path.dirname(enginePath),process.platform==='win32'?'miktex.exe':'miktex'),'x');await assert.rejects(manager.installPackages(stale.token,['pgf']),/changed/);enginePath=oldPath;
 version='pdfTeX (TeX Live 2026)';
 fs.writeFileSync(path.join(root,'tlpkg','texlive.tlpdb'),'depend release/2026\ndepend opt_location:https://example.org\n');
 assert.deepEqual(parsed.missingPackageFiles('!pdfTeX error: pdflatex.exe (file 8r.enc): cannot open encoding file for reading'),['8r.enc']);
 assert.deepEqual(parsed.missingPackageFiles('(file ../8r.enc): cannot open encoding file for reading'),[]);
 assert.deepEqual(parsed.texliveFilePackages('dvips:\n texmf-dist/fonts/enc/dvips/base/8r.enc\npdftex:\n texmf-dist/doc/pdftex/tests/8r.enc','8r.enc'),['dvips']);
 const localDb=path.join(root,'tlpkg','texlive.tlpdb');
 const config=fs.readFileSync(localDb,'utf8');
 for(const repo of ['https://tlnet.yihui.org','https://mirror.ctan.org/systems/texlive/tlnet/']){
   fs.writeFileSync(localDb,config.replace('https://example.org',repo));
   const start=calls.length;
   assert.deepEqual((await manager.lookupPackages('pdflatex',['8r.enc'])).packages,['dvips']);
   const quick=await manager.lookupPackages('pdflatex',['avant.sty','geometry.sty','microtype.sty']);
   assert.deepEqual(quick.packages,['psnfss','geometry','microtype']);
   assert.equal((await manager.lookupPackages('pdflatex',['graphicx.sty'])).matches['graphicx.sty'].length,2);
   assert(!calls.slice(start).some(c=>c.args.includes('search')));
   fs.writeFileSync(localDb,config.replace('https://example.org',repo).replace('2026','2025'));
   assert(!(await index.texliveIndex(root)).owners.has('avant.sty'));
 }
 fs.writeFileSync(localDb,config);
 assert(!(await index.texliveIndex(root)).owners.has('avant.sty'));
 const snapshot=path.join(root,'tlpkg','texlive.tlpdb.main.'+require('crypto').createHash('md5').update('https://example.org').digest('hex'));
 fs.writeFileSync(snapshot,'depend release/2026\nname avantgar\ncontainersize 241568\ndepend fonts\nrunfiles size=1\n RELOC/fonts/pagk8t.tfm\n');
 const justWritten=(Date.now()+500)/1000;
 fs.utimesSync(snapshot,justWritten,justWritten);
 available=true;
 const found=await manager.lookupPackages('pdflatex',['already.sty']);
 assert.deepEqual(found.present,['already.sty']);assert.equal(found.packages.length,0);
 available=false;
 const local=await manager.lookupPackages('pdflatex',['pagk8t.tfm']);
 assert.deepEqual(local.packages,['avantgar']);
 assert.equal(local.sizes.avantgar,241568);
 assert.deepEqual(local.dependencies.avantgar,['fonts']);
 assert(!calls.some(c=>c.args.includes('search')));
 assert.equal(manager.packageProgress('[2/3, 00:10/00:20] install: pgf [200k]').current,2);
 assert.equal(manager.packageProgress('Installing package amsfonts...').package,'amsfonts');
 const tl=await manager.lookupPackages('pdflatex',['tikz.sty']);assert.match(tl.note,/GPG was unavailable/);assert.equal(tl.distribution,'TeX Live');assert.deepEqual(tl.packages,['pgf']);assert(calls.some(call=>call.args.includes('/tikz\\.sty$')));await manager.installPackages(tl.token,['pgf']);
 const beforeSearch=calls.length;
 const batch=await manager.lookupPackages("pdflatex",["tikz.sty","not-here.sty"]);
 assert.deepEqual(batch.matches,{"tikz.sty":["pgf"],"not-here.sty":[]});
 assert.equal(calls.slice(beforeSearch).filter(c=>c.args.includes("search")).length,1);
 assert.deepEqual(parsed.missingPackageFiles("main.tex:114: Font T1/pag/m/n/\r\n10.95=pagk8t at 10.95pt not loadable: Metric (TFM) file not found."),["pagk8t.tfm"]);
 const n=calls.length;
 await manager.lookupPackages('pdflatex',['tikz.sty']);
 assert(!calls.slice(n).some(c=>c.args.includes('search')));
 fs.utimesSync(snapshot,1,1);
 assert.deepEqual((await manager.lookupPackages('pdflatex',['pagk8t.tfm'])).packages,[]);
 const silent=await manager.lookupPackages('pdflatex',['tikz.sty']);
 silentFailure=true;await assert.rejects(manager.installPackages(silent.token,['pgf']),/administrator permissions[\s\S]+Packages to install: pgf/);silentFailure=false;
 const invisible=await manager.lookupPackages('pdflatex',['tikz.sty']);
 discovered=false;await assert.rejects(manager.installPackages(invisible.token,['pgf']),/still cannot find: tikz.sty/);discovered=true;
 updateRequired=true;await assert.rejects(manager.lookupPackages('pdflatex',['tikz.sty']),/tlmgr update --self/);updateRequired=false;
 index.invalidateIndex();fail=true;await assert.rejects(manager.lookupPackages('pdflatex',['tikz.sty']),/administrator permissions/);
 assert(calls.every(call=>!call.options.shell),'never use shell interpolation');
 console.log('PASS missing-file classification; real filename/package mapping; both vendor contracts; lookup-only behavior; approved tickets; replay, injection, switched distribution and permission handling');
 }finally{if(path.dirname(root)===os.tmpdir()&&path.basename(root).startsWith('vezquill-package-test-'))fs.rmSync(root,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
