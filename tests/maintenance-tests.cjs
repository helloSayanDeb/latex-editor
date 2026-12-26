const {download,maintain}=require('../scripts/maintenance.cjs');
const ledger=require('../scripts/install-ledger.cjs');
const {outputs}=require('../scripts/workspace-install.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),zlib=require('node:zlib'),Module=require('node:module'),ts=require('typescript');
const {execFileSync}=require('node:child_process');
const {version:pkgVersion,vezquillBuild}=require('../package.json');

function loadTS(file){
  const filename=path.resolve(file),m=new Module(filename,module);
  m.filename=filename;m.paths=module.paths;
  m.require=name=>name.endsWith('.json')?require(path.resolve(path.dirname(filename),name)):name.startsWith('.')?loadTS(path.resolve(path.dirname(filename),name+'.ts')):name.startsWith('@/')?loadTS(path.resolve('src',name.slice(2)+'.ts')):require(name);
  m._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,filename);
  return m.exports;
}

function makeRawTarGz(entries){
  const blocks=[];
  for(const entry of entries){
    const header=Buffer.alloc(512,0);
    const data=Buffer.isBuffer(entry.data)?entry.data:Buffer.from(entry.data||'','utf8');
    header.write(entry.name,0,100,'utf8');
    header.write((['1','2'].includes(entry.type)?'0000777':'0000644')+'\0',100,8,'ascii');
    header.write('0000000\0',108,8,'ascii');
    header.write('0000000\0',116,8,'ascii');
    header.write((['1','2'].includes(entry.type)?0:data.length).toString(8).padStart(11,'0')+'\0',124,12,'ascii');
    header.write('00000000000\0',136,12,'ascii');
    header.fill(0x20,148,156);
    header.write(entry.type||'0',156,1,'ascii');
    if(entry.linkname)header.write(entry.linkname,157,100,'utf8');
    header.write('ustar\0',257,6,'ascii');
    header.write('00',263,2,'ascii');
    let sum=0;for(let i=0;i<512;i++)sum+=header[i];
    header.write(sum.toString(8).padStart(6,'0')+'\0 ',148,8,'ascii');
    blocks.push(header);
    if(!['1','2'].includes(entry.type)&&data.length>0){
      const pad=(512-(data.length%512))%512;
      blocks.push(data,Buffer.alloc(pad,0));
    }
  }
  blocks.push(Buffer.alloc(1024,0));
  return zlib.gzipSync(Buffer.concat(blocks));
}

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vezquill-release-'));
const file=path.join(dir,'update.zip');
const realFetch=global.fetch;
const oldLocal=process.env.LOCALAPPDATA,oldHome=process.env.HOME,oldPort=process.env.VEZQUILL_PORT,oldMan=process.env.VEZQUILL_MANAGED,oldRev=process.env.VEZQUILL_REVISION,oldDigest=process.env.VEZQUILL_ASSET_DIGEST,oldSess=process.env.VEZQUILL_SESSION_TOKEN,oldAllowUnverified=process.env.VEZQUILL_ALLOW_UNVERIFIED_COMMIT_UPDATE;

async function test(){
  const data=Buffer.from('sample archive');
  const asset={browser_download_url:'https://example.invalid/archive',size:data.length,
    digest:'sha256:'+crypto.createHash('sha256').update(data).digest('hex')};
  fs.writeFileSync(file,data.subarray(0,3));
  global.fetch=async (url,opts)=>{
    assert.equal(new Headers(opts.headers).get('range'),'bytes=3-');
    const result=new Response(data.subarray(3),{status:206,headers:{'content-range':'bytes 3-13/14'}});
    Object.defineProperty(result,'url',{value:url});
    return result;
  };
  await download(asset,file);
  assert.deepEqual(fs.readFileSync(file),data);
  fs.writeFileSync(file,Buffer.alloc(data.length));
  await assert.rejects(download(asset,file),/checksum mismatch/);
  assert(!fs.existsSync(file));

  global.fetch=async (_url,opts)=>{
    assert.equal(opts.redirect,'manual');
    return Response.redirect('http://example.invalid/file');
  };
  await assert.rejects(download(asset,file),/HTTPS/);

  // Verify same-version refresh rejection / acceptance & updates route differentBuild
  process.env.VEZQUILL_SESSION_TOKEN='a'.repeat(64);
  process.env.VEZQUILL_MANAGED='1';
  process.env.VEZQUILL_REVISION='a'.repeat(40);
  delete process.env.VEZQUILL_ASSET_DIGEST;
  const {POST:checkUpdates}=loadTS('src/app/api/updates/route.ts');
  const suffix={win32:'Windows.zip',darwin:'macOS.tar.gz',linux:'Linux.tar.gz'}[process.platform];
  const assetName='Vezquill-'+pkgVersion+'-'+suffix;
  const nextLabel='Archive (Build '+(vezquillBuild+1)+')';
  const newerDigest='sha256:'+'b'.repeat(64);
  const assetUrl='https://github.com/helloSayanDeb/latex-editor/releases/download/v'+pkgVersion+'/'+assetName;
  global.fetch=async()=>Response.json({tag_name:'v'+pkgVersion,body:'Release notes',assets:[{name:assetName,label:nextLabel,digest:newerDigest,browser_download_url:assetUrl}]});
  const higherBuild=global.fetch;
  for(const label of [undefined,'Archive (Build 1)','Archive (Build '+vezquillBuild+')','Archive (Build -1)']){
    global.fetch=async()=>Response.json({tag_name:'v'+pkgVersion,assets:[{name:assetName,label,digest:newerDigest,browser_download_url:assetUrl}]});
    assert.equal((await (await checkUpdates()).json()).differentBuild,false);
  }
  global.fetch=higherBuild;
  const diffRes=await (await checkUpdates()).json();
  assert.equal(diffRes.ok,true);
  assert.equal(diffRes.availableBuild,vezquillBuild+1);
  assert.equal(diffRes.newer,false);
  assert.equal(diffRes.differentBuild,true);
  assert.equal(diffRes.installable,true);
  const originalFetch=global.fetch;
  global.fetch=async()=>Response.json({tag_name:'v'+pkgVersion,assets:[{name:assetName,browser_download_url:assetUrl}]});
  assert.equal((await (await checkUpdates()).json()).installable,false);
  global.fetch=originalFetch;
  assert.equal(diffRes.mainUpdate,false);

  process.env.VEZQUILL_REVISION='b'.repeat(40);
  const sameRes=await (await checkUpdates()).json();
  assert.equal(sameRes.differentBuild,false);

  // Verify bundle/bootstrap commit SHA (target_commitish) matches or differs accurately
  const commitSha='c'.repeat(40);
  global.fetch=async()=>Response.json({tag_name:'v'+pkgVersion,target_commitish:commitSha,body:'Release notes',assets:[{name:assetName,label:nextLabel,digest:newerDigest,browser_download_url:assetUrl}]});
  process.env.VEZQUILL_REVISION=commitSha;
  assert.equal((await (await checkUpdates()).json()).differentBuild,false);
  process.env.VEZQUILL_REVISION='d'.repeat(40);
  assert.equal((await (await checkUpdates()).json()).differentBuild,true);
  global.fetch=async()=>Response.json({tag_name:'v'+pkgVersion,target_commitish:'main',body:'Release notes',assets:[{name:assetName,label:nextLabel,digest:newerDigest,browser_download_url:assetUrl}]});
  assert.equal((await (await checkUpdates()).json()).differentBuild,true);

  // Verify /git/ref/tags peel + /compare/{rev}...main + Release preference + /commits/main fallback
  const tagObjSha='1'.repeat(40);
  const peeledSha='2'.repeat(40);
  const mainFixSha='3'.repeat(40);
  const altDigest='sha256:'+'9'.repeat(64);
  process.env.VEZQUILL_REVISION=peeledSha;
  process.env.VEZQUILL_ASSET_DIGEST=newerDigest;
  global.fetch=async url=>{
    if(url.endsWith('/releases/latest'))return Response.json({tag_name:'v'+pkgVersion,target_commitish:'main',body:'Notes',assets:[{name:assetName,label:nextLabel,digest:newerDigest,browser_download_url:assetUrl}]});
    if(url.endsWith('/git/ref/tags/v'+pkgVersion))return Response.json({object:{type:'tag',sha:tagObjSha}});
    if(url.endsWith('/git/tags/'+tagObjSha))return Response.json({object:{type:'commit',sha:peeledSha}});
    if(url.includes('/compare/'+peeledSha+'...main'))return Response.json({status:'ahead',ahead_by:2,commits:[{sha:'4'.repeat(40)},{sha:mainFixSha}]});
    return new Response(null,{status:404});
  };
  const mainAheadRes=await (await checkUpdates()).json();
  assert.equal(mainAheadRes.newer,false);
  assert.equal(mainAheadRes.differentBuild,false);
  assert.equal(mainAheadRes.mainUpdate,true);
  assert.equal(mainAheadRes.mainAheadBy,2);
  assert.equal(mainAheadRes.mainRevision,mainFixSha);

  // When refreshed Release already ships mainFixSha, prefer checksum-verified Release ZIP (differentBuild=true, mainUpdate=false)
  process.env.VEZQUILL_REVISION=peeledSha;
  process.env.VEZQUILL_ASSET_DIGEST=newerDigest;
  global.fetch=async url=>{
    if(url.endsWith('/releases/latest'))return Response.json({tag_name:'v'+pkgVersion,target_commitish:'main',body:'Notes',assets:[{name:assetName,label:nextLabel,digest:altDigest,browser_download_url:assetUrl}]});
    if(url.endsWith('/git/ref/tags/v'+pkgVersion))return Response.json({object:{type:'commit',sha:mainFixSha}});
    if(url.includes('/compare/'+peeledSha+'...main'))return Response.json({status:'ahead',ahead_by:1,commits:[{sha:mainFixSha}]});
    return new Response(null,{status:404});
  };
  const preferReleaseRes=await (await checkUpdates()).json();
  assert.equal(preferReleaseRes.differentBuild,true);
  assert.equal(preferReleaseRes.mainUpdate,false);

  // When /compare fails (e.g. legacy truncated ZIP digest in revision), /commits/main fallback must not false-positive when main === releaseCommitSha
  process.env.VEZQUILL_REVISION='b'.repeat(40);
  delete process.env.VEZQUILL_ASSET_DIGEST;
  global.fetch=async url=>{
    if(url.endsWith('/releases/latest'))return Response.json({tag_name:'v'+pkgVersion,target_commitish:peeledSha,body:'Notes',assets:[{name:assetName,label:nextLabel,digest:newerDigest,browser_download_url:assetUrl}]});
    if(url.endsWith('/git/ref/tags/v'+pkgVersion))return Response.json({object:{type:'commit',sha:peeledSha}});
    if(url.includes('/compare/'))return new Response(null,{status:404});
    if(url.endsWith('/commits/main'))return Response.json({sha:peeledSha});
    return new Response(null,{status:404});
  };
  const noFalsePos=await (await checkUpdates()).json();
  assert.equal(noFalsePos.differentBuild,false);
  assert.equal(noFalsePos.mainUpdate,false);

  // When /compare fails and mainSha !== releaseCommitSha, fallback detects mainUpdate cleanly
  global.fetch=async url=>{
    if(url.endsWith('/releases/latest'))return Response.json({tag_name:'v'+pkgVersion,target_commitish:peeledSha,body:'Notes',assets:[{name:assetName,label:nextLabel,digest:newerDigest,browser_download_url:assetUrl}]});
    if(url.endsWith('/git/ref/tags/v'+pkgVersion))return Response.json({object:{type:'commit',sha:peeledSha}});
    if(url.includes('/compare/'))return new Response(null,{status:404});
    if(url.endsWith('/commits/main'))return Response.json({sha:mainFixSha});
    return new Response(null,{status:404});
  };
  const fallbackMainRes=await (await checkUpdates()).json();
  assert.equal(fallbackMainRes.mainUpdate,true);
  assert.equal(fallbackMainRes.mainRevision,mainFixSha);

  // When /compare fails and user is ALREADY at main HEAD (rev === mainSha !== releaseCommitSha), fallback must NOT false-positive
  process.env.VEZQUILL_REVISION=mainFixSha;
  delete process.env.VEZQUILL_ASSET_DIGEST;
  global.fetch=async url=>{
    if(url.endsWith('/releases/latest'))return Response.json({tag_name:'v'+pkgVersion,target_commitish:peeledSha,body:'Notes',assets:[{name:assetName,label:nextLabel,digest:newerDigest,browser_download_url:assetUrl}]});
    if(url.endsWith('/git/ref/tags/v'+pkgVersion))return Response.json({object:{type:'commit',sha:peeledSha}});
    if(url.includes('/compare/'))return new Response(null,{status:503});
    if(url.endsWith('/commits/main'))return Response.json({sha:mainFixSha});
    return new Response(null,{status:404});
  };
  const alreadyAtMainFallback=await (await checkUpdates()).json();
  assert.equal(alreadyAtMainFallback.mainUpdate,false);

  // When /compare truncates commits (>250 ahead_by), fetch /commits/main for true HEAD SHA
  process.env.VEZQUILL_REVISION=peeledSha;
  process.env.VEZQUILL_ASSET_DIGEST=newerDigest;
  global.fetch=async url=>{
    if(url.endsWith('/releases/latest'))return Response.json({tag_name:'v'+pkgVersion,target_commitish:peeledSha,body:'Notes',assets:[{name:assetName,label:nextLabel,digest:newerDigest,browser_download_url:assetUrl}]});
    if(url.endsWith('/git/ref/tags/v'+pkgVersion))return Response.json({object:{type:'commit',sha:peeledSha}});
    if(url.includes('/compare/'+peeledSha+'...main'))return Response.json({status:'ahead',ahead_by:300,commits:[{sha:'4'.repeat(40)}]});
    if(url.endsWith('/commits/main'))return Response.json({sha:mainFixSha});
    return new Response(null,{status:404});
  };
  const largeAheadRes=await (await checkUpdates()).json();
  assert.equal(largeAheadRes.mainUpdate,true);
  assert.equal(largeAheadRes.mainAheadBy,300);
  assert.equal(largeAheadRes.mainRevision,mainFixSha);

  // When user is already at main HEAD (status: identical), differentBuild must not offer a downgrade to older release
  process.env.VEZQUILL_REVISION=mainFixSha;
  delete process.env.VEZQUILL_ASSET_DIGEST;
  global.fetch=async url=>{
    if(url.endsWith('/releases/latest'))return Response.json({tag_name:'v'+pkgVersion,target_commitish:peeledSha,body:'Notes',assets:[{name:assetName,label:nextLabel,digest:newerDigest,browser_download_url:assetUrl}]});
    if(url.endsWith('/git/ref/tags/v'+pkgVersion))return Response.json({object:{type:'commit',sha:peeledSha}});
    if(url.includes('/compare/'+mainFixSha+'...main'))return Response.json({status:'identical',ahead_by:0,commits:[]});
    return new Response(null,{status:404});
  };
  const atMainHead=await (await checkUpdates()).json();
  assert.equal(atMainHead.differentBuild,false);
  assert.equal(atMainHead.mainUpdate,false);

  // Verify maintain() rejects downgrade and rejects identical build digest
  const instRoot=fs.realpathSync(fs.mkdtempSync(path.join(dir,'inst-')));
  process.env.LOCALAPPDATA=process.env.HOME=dir;
  process.env.VEZQUILL_PORT='0';
  const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
  const files={'package.json':JSON.stringify({version:pkgVersion}),'package-lock.json':'{}','scripts/setup-wizard.cjs':'// v1'};
  for(const [k,v] of Object.entries(files)){
    const p=path.join(instRoot,k);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,v);
  }
  const manifestText=Object.entries(files).map(([k,v])=>hash(v)+'  ./'+k+'\n').join('');
  fs.writeFileSync(path.join(instRoot,'.vezquill-source.sha256'),manifestText);
  ledger.save(instRoot,{...ledger.read(instRoot),revision:'b'.repeat(40),sourceManifestHash:hash(manifestText),outputs:outputs.map(name=>({name})),components:[{id:'workspace',status:'installed'}]});
  const cacheDir=ledger.claim(instRoot,'npm-cache');
  const major=Number(pkgVersion.split('.')[0]);
  global.fetch=async()=>Response.json({tag_name:'v'+pkgVersion,body:'Release notes',assets:[{name:assetName,label:nextLabel,digest:newerDigest,browser_download_url:assetUrl}]});
  await assert.rejects(maintain(instRoot,(major-1)+'.0.0'),/Choose the current release or a newer version/);
  await assert.rejects(maintain(instRoot,pkgVersion),/already installed/);

  // Verify maintain() with targetRevision rejects unverified commit tarballs by default, then with VEZQUILL_ALLOW_UNVERIFIED_COMMIT_UPDATE=1 tests symlink/hardlink/multi-root/downgrade/success
  const fakeBuild=async stage=>{
    fs.mkdirSync(path.join(stage,'.next','standalone'),{recursive:true});
    fs.writeFileSync(path.join(stage,'.next','standalone','server.js'),'built');
  };
  delete process.env.VEZQUILL_ALLOW_UNVERIFIED_COMMIT_UPDATE;
  global.fetch=async url=>{
    if(url.endsWith('/commits/'+mainFixSha))return Response.json({sha:mainFixSha});
    if(url.endsWith('/releases/latest'))return Response.json({tag_name:'v'+pkgVersion,target_commitish:peeledSha,assets:[]});
    return new Response(null,{status:404});
  };
  await assert.rejects(maintain(instRoot,pkgVersion,mainFixSha,fakeBuild),/VEZQUILL_ALLOW_UNVERIFIED_COMMIT_UPDATE|verified release asset/i);
  process.env.VEZQUILL_ALLOW_UNVERIFIED_COMMIT_UPDATE='1';
  const symlinkTar=makeRawTarGz([
    {name:'latex-editor-'+mainFixSha+'/package.json',data:JSON.stringify({version:pkgVersion})},
    {name:'latex-editor-'+mainFixSha+'/evil-link',type:'2',linkname:'/etc/passwd'},
  ]);
  global.fetch=async url=>{
    if(url.endsWith('/commits/'+mainFixSha))return Response.json({sha:mainFixSha});
    if(url.endsWith('/releases/latest'))return Response.json({tag_name:'v'+pkgVersion,target_commitish:peeledSha,assets:[]});
    if(url.endsWith('/tar.gz/'+mainFixSha)){const r=new Response(symlinkTar);Object.defineProperty(r,'url',{value:url});return r;}
    return new Response(null,{status:404});
  };
  await assert.rejects(maintain(instRoot,pkgVersion,mainFixSha,fakeBuild),/links|symbolic link/i);
  assert.equal(fs.readdirSync(cacheDir).filter(n=>n.endsWith('.tar.gz')).length,0,'Tarball must be cleaned up on failure');

  const hardlinkTar=makeRawTarGz([
    {name:'latex-editor-'+mainFixSha+'/package.json',data:JSON.stringify({version:pkgVersion})},
    {name:'latex-editor-'+mainFixSha+'/evil-hardlink',type:'1',linkname:'latex-editor-'+mainFixSha+'/package.json'},
  ]);
  global.fetch=async url=>{
    if(url.endsWith('/commits/'+mainFixSha))return Response.json({sha:mainFixSha});
    if(url.endsWith('/releases/latest'))return Response.json({tag_name:'v'+pkgVersion,target_commitish:peeledSha,assets:[]});
    if(url.endsWith('/tar.gz/'+mainFixSha)){const r=new Response(hardlinkTar);Object.defineProperty(r,'url',{value:url});return r;}
    return new Response(null,{status:404});
  };
  await assert.rejects(maintain(instRoot,pkgVersion,mainFixSha,fakeBuild),/links|special files/i);

  const multiRootTar=makeRawTarGz([
    {name:'rootA/package.json',data:JSON.stringify({version:pkgVersion})},
    {name:'rootB/other.txt',data:'bad'},
  ]);
  global.fetch=async url=>{
    if(url.endsWith('/commits/'+mainFixSha))return Response.json({sha:mainFixSha});
    if(url.endsWith('/releases/latest'))return Response.json({tag_name:'v'+pkgVersion,target_commitish:peeledSha,assets:[]});
    if(url.endsWith('/tar.gz/'+mainFixSha)){const r=new Response(multiRootTar);Object.defineProperty(r,'url',{value:url});return r;}
    return new Response(null,{status:404});
  };
  await assert.rejects(maintain(instRoot,pkgVersion,mainFixSha,fakeBuild),/multi-root|Unexpected archive layout/i);

  const downgradeTar=makeRawTarGz([
    {name:'latex-editor-'+mainFixSha+'/package.json',data:JSON.stringify({version:(major-1)+'.0.0'})},
    {name:'latex-editor-'+mainFixSha+'/package-lock.json',data:'{}'},
    {name:'latex-editor-'+mainFixSha+'/scripts/setup-wizard.cjs',data:'// old'},
  ]);
  global.fetch=async url=>{
    if(url.endsWith('/commits/'+mainFixSha))return Response.json({sha:mainFixSha});
    if(url.endsWith('/releases/latest'))return Response.json({tag_name:'v'+pkgVersion,target_commitish:peeledSha,assets:[]});
    if(url.endsWith('/tar.gz/'+mainFixSha)){const r=new Response(downgradeTar);Object.defineProperty(r,'url',{value:url});return r;}
    return new Response(null,{status:404});
  };
  await assert.rejects(maintain(instRoot,pkgVersion,mainFixSha,fakeBuild),/Refusing downgrade/);

  // Successful targetRevision codeload update generates START-HERE.txt + .vezquill-source.sha256 and clears releaseDigest
  ledger.save(instRoot,{...ledger.read(instRoot),releaseDigest:newerDigest});
  const goodTar=makeRawTarGz([
    {name:'latex-editor-'+mainFixSha+'/package.json',data:JSON.stringify({version:pkgVersion})},
    {name:'latex-editor-'+mainFixSha+'/package-lock.json',data:'{}'},
    {name:'latex-editor-'+mainFixSha+'/scripts/setup-wizard.cjs',data:'// v2-fix'},
    {name:'latex-editor-'+mainFixSha+'/tests/example.cjs',data:'developer only'},
    {name:'latex-editor-'+mainFixSha+'/.github/workflows/test.yml',data:'developer only'},
  ]);
  global.fetch=async url=>{
    if(url.endsWith('/commits/'+mainFixSha))return Response.json({sha:mainFixSha});
    if(url.endsWith('/releases/latest'))return Response.json({tag_name:'v'+pkgVersion,target_commitish:peeledSha,assets:[]});
    if(url.endsWith('/tar.gz/'+mainFixSha)){const r=new Response(goodTar);Object.defineProperty(r,'url',{value:url});return r;}
    return new Response(null,{status:404});
  };
  await maintain(instRoot,pkgVersion,mainFixSha,fakeBuild);
  const afterMainRec=ledger.read(instRoot);
  assert.equal(afterMainRec.revision,mainFixSha);
  assert.equal(afterMainRec.releaseDigest,undefined);
  assert(fs.readFileSync(path.join(instRoot,'START-HERE.txt'),'utf8').includes('Source revision '+mainFixSha));
  assert.equal(fs.readFileSync(path.join(instRoot,'scripts','setup-wizard.cjs'),'utf8'),'// v2-fix');
  assert(!fs.existsSync(path.join(instRoot,'tests','example.cjs')));
  assert(!fs.existsSync(path.join(instRoot,'.github','workflows','test.yml')));
  assert.equal(fs.readdirSync(cacheDir).filter(n=>n.endsWith('.tar.gz')).length,0);

  // Release archive install reads START-HERE.txt revision and stores releaseDigest
  const relDir=path.join(dir,'rel-src');
  const relSha='5'.repeat(40);
  const relFiles={
    'package.json':JSON.stringify({version:pkgVersion,vezquillBuild:2}),
    'package-lock.json':'{}',
    'scripts/setup-wizard.cjs':'// rel-v3',
    'scripts/update-source.cjs':'// rel-upd',
    'START-HERE.txt':'Vezquill '+pkgVersion+'\nSource revision '+relSha+'\n',
  };
  for(const [k,v] of Object.entries(relFiles)){
    const p=path.join(relDir,k);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,v);
  }
  const relManifest=Object.entries(relFiles).map(([k,v])=>hash(v)+'  ./'+k+'\n').join('');
  fs.writeFileSync(path.join(relDir,'.vezquill-source.sha256'),relManifest);
  const relArchivePath=path.join(dir,'release-bundle.tar.gz');
  execFileSync('tar',['-czf',relArchivePath,'-C',relDir,'.'],{windowsHide:true});
  const relBytes=fs.readFileSync(relArchivePath);
  let relLabel='Archive (Build 3)';
  const relDigest='sha256:'+hash(relBytes);
  global.fetch=async url=>{
    if(url.endsWith('/releases/latest'))return Response.json({
      tag_name:'v'+pkgVersion,target_commitish:'main',
      assets:[{name:assetName,label:relLabel,size:relBytes.length,digest:relDigest,browser_download_url:assetUrl}],
    });
    if(url.endsWith('/git/ref/tags/v'+pkgVersion))return Response.json({object:{type:'commit',sha:relSha}});
    if(url===assetUrl){const r=new Response(relBytes,{status:200});Object.defineProperty(r,'url',{value:url});return r;}
    return new Response(null,{status:404});
  };
  await assert.rejects(maintain(instRoot,pkgVersion,null,fakeBuild),/build number does not match/);
  relLabel='Archive (Build 2)';
  await maintain(instRoot,pkgVersion,null,fakeBuild);
  const afterRelRec=ledger.read(instRoot);
  assert.equal(afterRelRec.revision,relSha);
  assert.equal(afterRelRec.releaseDigest,relDigest);

  // Verify update-source.cjs CLI entrypoint clears releaseDigest (bootstrap.ps1 -Update / bootstrap.sh --update path)
  const cliStage=path.join(dir,'cli-stage');
  const cliSha='6'.repeat(40);
  const cliFiles={
    'package.json':JSON.stringify({version:pkgVersion}),
    'package-lock.json':'{}',
    'scripts/setup-wizard.cjs':'// cli-upd',
    'scripts/update-source.cjs':fs.readFileSync(path.join(__dirname,'..','scripts','update-source.cjs'),'utf8'),
    'scripts/setup-core.cjs':fs.readFileSync(path.join(__dirname,'..','scripts','setup-core.cjs'),'utf8'),
    'scripts/setup-terminal.cjs':fs.readFileSync(path.join(__dirname,'..','scripts','setup-terminal.cjs'),'utf8'),
    'scripts/setup-banner.cjs':fs.readFileSync(path.join(__dirname,'..','scripts','setup-banner.cjs'),'utf8'),
    'scripts/install-ledger.cjs':fs.readFileSync(path.join(__dirname,'..','scripts','install-ledger.cjs'),'utf8'),
    'scripts/workspace-install.cjs':fs.readFileSync(path.join(__dirname,'..','scripts','workspace-install.cjs'),'utf8'),
    'START-HERE.txt':'Vezquill '+pkgVersion+'\nSource revision '+cliSha+'\n',
  };
  for(const [k,v] of Object.entries(cliFiles)){
    const p=path.join(cliStage,k);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,v);
  }
  const cliManifest=Object.entries(cliFiles).map(([k,v])=>hash(v)+'  ./'+k+'\n').join('');
  fs.writeFileSync(path.join(cliStage,'.vezquill-source.sha256'),cliManifest);
  const cliUpd=require('node:child_process').spawnSync(process.execPath,['-e',`
    const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
    const [instRoot,cliStage,cliSha]=process.argv.slice(1);
    const corePath=path.join(cliStage,'scripts','setup-core.cjs');
    const core=require(corePath);
    core.run=async(cmd,args,opts)=>{
      if(args&&args.some(a=>String(a).includes('next'))){
        fs.mkdirSync(path.join(opts.cwd,'.next','standalone'),{recursive:true});
        fs.writeFileSync(path.join(opts.cwd,'.next','standalone','server.js'),"require('node:http').createServer((req,res)=>{res.setHeader('x-vezquill-run',process.env.VEZQUILL_RUN_ID);res.end()}).listen(Number(process.env.PORT),'127.0.0.1')");
      }
    };
    const updPath=path.join(cliStage,'scripts','update-source.cjs');
    process.argv=[process.execPath,updPath,instRoot,cliSha];
    Module._load(updPath,null,true);
  `,instRoot,cliStage,cliSha],{cwd:cliStage,env:{...process.env,LOCALAPPDATA:dir,HOME:dir,VEZQUILL_PORT:'0'},encoding:'utf8',windowsHide:true});
  assert.equal(cliUpd.status,0,cliUpd.stderr||cliUpd.stdout);
  const afterCliRec=ledger.read(instRoot);
  assert.equal(afterCliRec.revision,cliSha);
  assert.match(afterCliRec.serverHash,/^[a-f0-9]{64}$/);
  const {verifyInstallation}=require('../scripts/update-source.cjs');
  verifyInstallation(instRoot,afterCliRec);
  const serverPath=path.join(instRoot,'.next','standalone','server.js');
  const savedServer=fs.readFileSync(serverPath);
  fs.writeFileSync(serverPath,'changed');
  assert.throws(()=>verifyInstallation(instRoot,afterCliRec),/entry point/);
  fs.writeFileSync(serverPath,savedServer);
  assert.equal(afterCliRec.releaseDigest,undefined);

  // Verify /api/system action:'maintenance' validates strict targetRevision
  const {POST:systemPost}=loadTS('src/app/api/system/route.ts');
  const {NextRequest}=require('next/server');
  const savedSend=process.send,savedConn=Object.getOwnPropertyDescriptor(process,'connected'),savedRun=process.env.VEZQUILL_RUN_ID;
  const sent=[];
  try{
    process.env.VEZQUILL_RUN_ID='run-maint-test';
    const maintToken='a'.repeat(64);
    process.env.VEZQUILL_SESSION_TOKEN=maintToken;
    Object.defineProperty(process,'connected',{value:true,configurable:true});
    process.send=msg=>{sent.push(msg);return true;};
    const makeSysReq=body=>new NextRequest('http://127.0.0.1:2306/api/system',{
      method:'POST',
      headers:{'content-type':'application/json',host:'127.0.0.1:2306',origin:'http://127.0.0.1:2306','sec-fetch-site':'same-origin','x-vezquill-token':maintToken},
      body:JSON.stringify({action:'maintenance',runId:'run-maint-test',confirmStop:true,version:pkgVersion,...body}),
    });
    assert.equal((await systemPost(makeSysReq({targetRevision:'not-a-sha'}))).status,400);
    assert.equal((await systemPost(makeSysReq({targetRevision:'A'.repeat(40)}))).status,400);
    assert.equal((await systemPost(makeSysReq({targetRevision:mainFixSha}))).status,409);
    assert.equal(sent.length,0);
    assert.equal((await systemPost(makeSysReq({}))).status,200);
    assert.deepEqual(sent.at(-1),{action:'maintain',version:pkgVersion,targetRevision:null});
  }finally{
    if(savedSend===undefined)delete process.send;else process.send=savedSend;
    if(savedConn)Object.defineProperty(process,'connected',savedConn);else delete process.connected;
    if(savedRun===undefined)delete process.env.VEZQUILL_RUN_ID;else process.env.VEZQUILL_RUN_ID=savedRun;
  }

  console.log('PASS release resume, corrupt archive rejection, tag peel + main compare, targetRevision codeload update, symlink/downgrade guards and duplicate build rejection');
}
test().finally(()=>{
  global.fetch=realFetch;
  if(oldLocal===undefined)delete process.env.LOCALAPPDATA;else process.env.LOCALAPPDATA=oldLocal;
  if(oldHome===undefined)delete process.env.HOME;else process.env.HOME=oldHome;
  if(oldPort===undefined)delete process.env.VEZQUILL_PORT;else process.env.VEZQUILL_PORT=oldPort;
  if(oldMan===undefined)delete process.env.VEZQUILL_MANAGED;else process.env.VEZQUILL_MANAGED=oldMan;
  if(oldRev===undefined)delete process.env.VEZQUILL_REVISION;else process.env.VEZQUILL_REVISION=oldRev;
  if(oldDigest===undefined)delete process.env.VEZQUILL_ASSET_DIGEST;else process.env.VEZQUILL_ASSET_DIGEST=oldDigest;
  if(oldSess===undefined)delete process.env.VEZQUILL_SESSION_TOKEN;else process.env.VEZQUILL_SESSION_TOKEN=oldSess;
  if(oldAllowUnverified===undefined)delete process.env.VEZQUILL_ALLOW_UNVERIFIED_COMMIT_UPDATE;else process.env.VEZQUILL_ALLOW_UNVERIFIED_COMMIT_UPDATE=oldAllowUnverified;
  fs.rmSync(dir,{recursive:true,force:true});
}).catch(e=>{console.error(e);process.exitCode=1;});
