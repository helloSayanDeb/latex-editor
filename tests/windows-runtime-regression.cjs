const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');

if(process.platform!=='win32')process.exit(0);
const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'vezquill-runtime-test-'));
try {
 const root=path.join(fixture,'source'), scripts=path.join(root,'scripts');
 const local=path.join(fixture,'local'),temp=path.join(fixture,'temp');
 fs.mkdirSync(temp);fs.mkdirSync(scripts,{recursive:true});
 fs.copyFileSync(path.join(__dirname,'..','scripts','uninstall-windows.ps1'),path.join(scripts,'uninstall-windows.ps1'));
 const id=crypto.randomUUID(),target=path.join(local,'Vezquill','toolchains',id,'node');
 const chatHistoryRoot=path.join(local,'Vezquill','chat-history');
 const chatSessions=path.join(chatHistoryRoot,'sessions');
 const chatId=crypto.randomUUID();
 const chatSessionFile=path.join(chatSessions,chatId+'.json');
 const chatIndexFile=path.join(chatHistoryRoot,'index.json');
 const chatPayload=JSON.stringify({schema:1,id:chatId,title:'Preserved Windows chat',messages:[{id:'m1',sender:'user',content:'Do not delete during Windows uninstall'}]});
 fs.mkdirSync(chatSessions,{recursive:true});
 fs.writeFileSync(chatSessionFile,chatPayload);
 fs.writeFileSync(chatIndexFile,JSON.stringify({schema:1,sessions:[{id:chatId}]}));
 fs.mkdirSync(path.join(target,'runtime'),{recursive:true});
 fs.copyFileSync(process.execPath,path.join(target,'runtime','node.exe'));
 fs.writeFileSync(path.join(target,'.vezquill-owner'),id);
 const wizard=`const root=require('path').resolve(__dirname,'..');
 require(${JSON.stringify(path.join(__dirname,'..','scripts','uninstall-wizard.cjs'))}).removeInstallation(root,root)
 .then(()=>require(${JSON.stringify(path.join(__dirname,'..','scripts','maintenance','bootstrap-source.cjs'))}).removeSource(root))
 .catch(error=>{console.error(error);process.exitCode=1;});`;
 fs.writeFileSync(path.join(scripts,'uninstall-wizard.cjs'),wizard);
 const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
 const batch=path.join(root,'Vezquill Setup.cmd');
 fs.copyFileSync(path.join(__dirname,'..','Vezquill Setup.cmd'),batch);
 fs.copyFileSync(path.join(__dirname,'..','scripts','setup-windows.ps1'),path.join(scripts,'setup-windows.ps1'));
 const manifest=hash(fs.readFileSync(batch))+'  ./Vezquill Setup.cmd\n'+fs.readdirSync(scripts).map(name=>hash(fs.readFileSync(path.join(scripts,name)))+'  ./scripts/'+name+'\n').join('');
 fs.writeFileSync(path.join(root,'.vezquill-source.sha256'),manifest);
 fs.writeFileSync(path.join(root,'.vezquill-install.json'),JSON.stringify({schema:1,id,root,sourceManifestHash:hash(manifest),components:[{id:'node',kind:'directory',path:target,status:'installed'}]}));
 const result=spawnSync(process.env.ComSpec,['/d','/s','/c','""Vezquill Setup.cmd" --uninstall"'],{windowsVerbatimArguments:true,cwd:root,env:{...process.env,LOCALAPPDATA:local,TMP:temp,TEMP:temp},encoding:'utf8',windowsHide:true,timeout:30000});
 assert.equal(result.status,0,result.stderr||result.error?.message);
 assert(!fs.existsSync(batch));assert.doesNotMatch(result.stderr,/batch file cannot be found/i);
 assert(!fs.existsSync(target));assert(!fs.existsSync(scripts));assert(!fs.existsSync(path.join(root,'.vezquill-install.json')));
 assert.deepEqual(fs.readdirSync(temp),[]);
 assert.equal(fs.readFileSync(chatSessionFile,'utf8'),chatPayload);
 assert(fs.existsSync(chatIndexFile));
 console.log('PASS private Node, bootstrap scripts, receipt and temporary helper removed synchronously while preserving chat-history');
 fs.mkdirSync(scripts);
 const launcher=path.join(scripts,'uninstall-windows.ps1');
 fs.copyFileSync(path.join(__dirname,'..','scripts','uninstall-windows.ps1'),launcher);
 fs.mkdirSync(target,{recursive:true});
 fs.writeFileSync(path.join(target,'.vezquill-owner'),id);
 fs.writeFileSync(path.join(target,'node.zip'),'interrupted download');
 const partialManifest=hash(fs.readFileSync(launcher))+'  ./scripts/uninstall-windows.ps1\n';
 fs.writeFileSync(path.join(root,'.vezquill-source.sha256'),partialManifest);
 fs.writeFileSync(path.join(root,'.vezquill-install.json'),JSON.stringify({schema:1,id,root,sourceManifestHash:hash(partialManifest),components:[{id:'node',kind:'directory',path:target,status:'installing'}]}));
 fs.writeFileSync(path.join(root,'paper.tex'),'user document');
 const ps=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 const partial=spawnSync(ps,['-NoProfile','-ExecutionPolicy','Bypass','-File',launcher],{
  env:{...Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toLowerCase()!=='path')),PATH:path.dirname(ps),LOCALAPPDATA:local,TMP:temp,TEMP:temp},
  input:'y\r\n',encoding:'utf8',windowsHide:true,timeout:30000,
 });
 assert.equal(partial.status,0,partial.stderr);
 assert(!fs.existsSync(target));assert(!fs.existsSync(launcher));assert(!fs.existsSync(path.join(root,'.vezquill-install.json')));
 assert.equal(fs.readFileSync(path.join(root,'paper.tex'),'utf8'),'user document');
 assert.equal(fs.readFileSync(chatSessionFile,'utf8'),chatPayload);
 assert(fs.existsSync(chatIndexFile));
 console.log('PASS interrupted bootstrap uninstall without Node preserves paper and chat-history');
 fs.copyFileSync(path.join(__dirname,'..','scripts','uninstall-windows.ps1'),launcher);
 const wrapper=path.join(fixture,'legacy-test.ps1');
 fs.writeFileSync(wrapper,`function global:winget.exe {
  $stateFile=Join-Path $env:TEMP $args[3]
  if($args[0] -eq 'list'){
   $global:LASTEXITCODE=if($args[3] -eq 'OpenJS.NodeJS' -or (Test-Path -LiteralPath $stateFile)){-1978335212}else{0}
  } elseif($args[0] -eq 'uninstall'){
   if($args -notcontains '--silent'){throw 'Expected silent vendor cleanup'}
   if($args[3] -eq 'MiKTeX.MiKTeX' -and $env:SIMULATE_FAILURE -eq 'yes'){$global:LASTEXITCODE=1;return}
   New-Item -ItemType File -Path $stateFile | Out-Null
   $global:LASTEXITCODE=0
  } else {throw 'Unexpected WinGet command'}
 }
 & $env:TEST_LAUNCHER --legacy-tools
 exit $LASTEXITCODE`);
 for(const fail of [true,false]){
  const result=spawnSync(ps,['-NoProfile','-ExecutionPolicy','Bypass','-File',wrapper],{
   env:{...Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toLowerCase()!=='path')),PATH:path.dirname(ps),TEMP:temp,TMP:temp,LOCALAPPDATA:local,TEST_LAUNCHER:launcher,SIMULATE_FAILURE:fail?'yes':'no'},
   input:'y\r\n',encoding:'utf8',windowsHide:true,timeout:30000,
  });
  assert.equal(result.status,fail?1:0,result.stderr||result.error?.message);
  assert.equal(fs.existsSync(path.join(temp,'MiKTeX.MiKTeX')),!fail);
  assert(fs.existsSync(path.join(temp,'OpenJS.NodeJS.LTS')),result.stdout+result.stderr);
 }
 console.log('PASS one confirmation removes both simulated legacy tools and vendor failures can be retried');
} finally {
 if(path.dirname(fixture)===os.tmpdir()&&path.basename(fixture).startsWith('vezquill-runtime-test-'))fs.rmSync(fixture,{recursive:true,force:true,maxRetries:3});
}
