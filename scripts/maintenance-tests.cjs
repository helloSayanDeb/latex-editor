const {download,maintain}=require('./maintenance.cjs');
const ledger=require('./install-ledger.cjs');
const {outputs}=require('./workspace-install.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),Module=require('node:module'),ts=require('typescript');
const {version:pkgVersion}=require('../package.json');

function loadTS(file){
  const filename=path.resolve(file),m=new Module(filename,module);
  m.filename=filename;m.paths=module.paths;
  m.require=name=>name.endsWith('.json')?require(path.resolve(path.dirname(filename),name)):name.startsWith('.')?loadTS(path.resolve(path.dirname(filename),name+'.ts')):name.startsWith('@/')?loadTS(path.resolve('src',name.slice(2)+'.ts')):require(name);
  m._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,filename);
  return m.exports;
}

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vezquill-release-'));
const file=path.join(dir,'update.zip');
const realFetch=global.fetch;
const oldLocal=process.env.LOCALAPPDATA,oldHome=process.env.HOME,oldPort=process.env.VEZQUILL_PORT,oldMan=process.env.VEZQUILL_MANAGED,oldRev=process.env.VEZQUILL_REVISION,oldSess=process.env.VEZQUILL_SESSION_TOKEN;

async function test(){
  const data=Buffer.from('sample archive');
  const asset={browser_download_url:'https://example.invalid/archive',size:data.length,
    digest:'sha256:'+crypto.createHash('sha256').update(data).digest('hex')};
  fs.writeFileSync(file,data.subarray(0,3));
  global.fetch=async (url,opts)=>{
    assert.equal(opts.headers.Range,'bytes=3-');
    const result=new Response(data.subarray(3),{status:206,headers:{'content-range':'bytes 3-13/14'}});
    Object.defineProperty(result,'url',{value:url});
    return result;
  };
  await download(asset,file);
  assert.deepEqual(fs.readFileSync(file),data);
  fs.writeFileSync(file,Buffer.alloc(data.length));
  await assert.rejects(download(asset,file),/checksum mismatch/);
  assert(!fs.existsSync(file));

  // Verify same-version refresh rejection / acceptance & updates route differentBuild
  process.env.VEZQUILL_SESSION_TOKEN='test-token';
  process.env.VEZQUILL_MANAGED='1';
  process.env.VEZQUILL_REVISION='a'.repeat(40);
  const {POST:checkUpdates}=loadTS('src/app/api/updates/route.ts');
  const suffix={win32:'Windows.zip',darwin:'macOS.tar.gz',linux:'Linux.tar.gz'}[process.platform];
  const assetName='Vezquill-'+pkgVersion+'-'+suffix;
  const newerDigest='sha256:'+'b'.repeat(64);
  const assetUrl='https://github.com/helloSayanDeb/latex-editor/releases/download/v'+pkgVersion+'/'+assetName;
  global.fetch=async()=>Response.json({tag_name:'v'+pkgVersion,body:'Release notes',assets:[{name:assetName,digest:newerDigest,browser_download_url:assetUrl}]});
  const diffRes=await (await checkUpdates()).json();
  assert.equal(diffRes.ok,true);
  assert.equal(diffRes.newer,false);
  assert.equal(diffRes.differentBuild,true);

  process.env.VEZQUILL_REVISION='b'.repeat(40);
  const sameRes=await (await checkUpdates()).json();
  assert.equal(sameRes.differentBuild,false);

  // Verify bundle/bootstrap commit SHA (target_commitish) matches or differs accurately
  const commitSha='c'.repeat(40);
  global.fetch=async()=>Response.json({tag_name:'v'+pkgVersion,target_commitish:commitSha,body:'Release notes',assets:[{name:assetName,digest:newerDigest,browser_download_url:assetUrl}]});
  process.env.VEZQUILL_REVISION=commitSha;
  assert.equal((await (await checkUpdates()).json()).differentBuild,false);
  process.env.VEZQUILL_REVISION='d'.repeat(40);
  assert.equal((await (await checkUpdates()).json()).differentBuild,true);
  global.fetch=async()=>Response.json({tag_name:'v'+pkgVersion,target_commitish:'main',body:'Release notes',assets:[{name:assetName,digest:newerDigest,browser_download_url:assetUrl}]});
  assert.equal((await (await checkUpdates()).json()).differentBuild,true);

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
  ledger.claim(instRoot,'npm-cache');
  const major=Number(pkgVersion.split('.')[0]);
  await assert.rejects(maintain(instRoot,(major-1)+'.0.0'),/Choose the current release or a newer version/);
  await assert.rejects(maintain(instRoot,pkgVersion),/already installed/);

  console.log('PASS release resume, corrupt archive rejection, same-version refresh detection and duplicate build rejection');
}
test().finally(()=>{
  global.fetch=realFetch;
  if(oldLocal===undefined)delete process.env.LOCALAPPDATA;else process.env.LOCALAPPDATA=oldLocal;
  if(oldHome===undefined)delete process.env.HOME;else process.env.HOME=oldHome;
  if(oldPort===undefined)delete process.env.VEZQUILL_PORT;else process.env.VEZQUILL_PORT=oldPort;
  if(oldMan===undefined)delete process.env.VEZQUILL_MANAGED;else process.env.VEZQUILL_MANAGED=oldMan;
  if(oldRev===undefined)delete process.env.VEZQUILL_REVISION;else process.env.VEZQUILL_REVISION=oldRev;
  if(oldSess===undefined)delete process.env.VEZQUILL_SESSION_TOKEN;else process.env.VEZQUILL_SESSION_TOKEN=oldSess;
  fs.rmSync(dir,{recursive:true,force:true});
}).catch(e=>{console.error(e);process.exitCode=1;});
