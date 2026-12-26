// Run the Windows bootstrap twice against local release fixtures, without contacting GitHub.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process'),assert=require('node:assert/strict');
const {zipSync}=require('fflate');
if(process.platform!=='win32')process.exit(0);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'Vezquill bootstrap '));
const ps=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
const target=path.join(temp,'Local','Vezquill','source');
const fixture=path.join(temp,'fixture.zip');
const launcher=path.join(temp,'bootstrap.ps1');
try{
 const original=fs.readFileSync(path.resolve(__dirname,'../bootstrap.ps1'),'utf8');
 const script=original.replace(/function Invoke-HttpsRequest[\s\S]*?\n}/,()=>`function Invoke-HttpsRequest {
 param($Uri,$OutFile,$Headers,$TimeoutMs)
 $zipFile=Join-Path $PSScriptRoot 'fixture.zip'
 if($OutFile){Copy-Item -LiteralPath $zipFile -Destination $OutFile;return}
 if($Uri -like '*/git/*'){return '{}'}
 $name='Vezquill-2.0.9-Windows.zip'
 $asset=@{name=$name;digest=('sha256:'+(Get-FileHash $zipFile).Hash.ToLowerInvariant());browser_download_url="https://github.com/helloSayanDeb/latex-editor/releases/download/v2.0.9/$name"}
 return (@{tag_name='v2.0.9';assets=@($asset)}|ConvertTo-Json -Depth 4)
}`);
 assert.notEqual(script,original);
 fs.writeFileSync(launcher,script);
 function run(version){
  const entries={'scripts/setup-wizard.cjs':Buffer.from("require('fs').writeFileSync('ran.txt','"+version+"')"),'package-lock.json':Buffer.from('{}')};
  for(const name of ['Vezquill Setup.cmd','scripts/setup-node.ps1','scripts/setup-windows.ps1'])entries[name]=fs.readFileSync(path.resolve(__dirname,'..',name));
  fs.writeFileSync(fixture,zipSync(entries));
  execFileSync(ps,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',launcher,'-InstallDirectory',target],{stdio:'pipe',cwd:temp,env:{...process.env,LOCALAPPDATA:path.join(temp,'Local'),PATH:path.dirname(process.execPath)+';'+process.env.PATH},windowsHide:true,timeout:30000});
  assert.equal(fs.readFileSync(path.join(target,'ran.txt'),'utf8'),version);
 }
 for(const name of ['.github/workflows','scripts/fixtures','docs','public/vendor/tex-demo'])
  fs.mkdirSync(path.join(target,name),{recursive:true});
 const demo=path.join(target,'public/vendor/tex-demo/LICENSE');
 fs.writeFileSync(demo,'user content');
 assert.throws(()=>run('unexpected'));
 assert.equal(fs.readFileSync(demo,'utf8'),'user content');
 fs.unlinkSync(demo);
 // Reinstall into the remaining projects tree after "keep my work".
 const paper=path.join(target,'projects','paper','main.tex');
 fs.mkdirSync(path.dirname(paper),{recursive:true});
 fs.writeFileSync(paper,'preserve');
 run('first');
 assert.equal(fs.readFileSync(paper,'utf8'),'preserve');
 const record=()=>JSON.parse(fs.readFileSync(path.join(target,'.vezquill-install.json'),'utf8').replace(/^\uFEFF/,''));
 const id=record().id;
 const point='Write-VqAtomic $oldManifest ([IO.File]::ReadAllBytes($manifest))';
 assert(script.includes(point));
 const abandoned=path.join(path.dirname(target),'.vq-1234abcd');
 fs.mkdirSync(abandoned);
 fs.writeFileSync(path.join(abandoned,'.vq-owner'),target);
 fs.utimesSync(abandoned,1,1);
 fs.writeFileSync(launcher,script.replace(point,point+";throw 'Simulated interruption'"));
 assert.throws(()=>run('second'),/Simulated interruption/);
 assert(record().pendingRefresh);
 assert(!fs.existsSync(abandoned));
 fs.writeFileSync(launcher,script);
 run('second');
 assert(!record().pendingRefresh);
 fs.unlinkSync(path.join(target,'scripts','setup-wizard.cjs'));
 run('second');
 run('second');
 const wizard=path.join(target,'scripts','setup-wizard.cjs');
 fs.writeFileSync(wizard,'local edits');
 assert.throws(()=>run('third'),/Local file changed/);
 assert.equal(fs.readFileSync(wizard,'utf8'),'local edits');
 assert.equal(record().id,id);
 assert.equal(fs.readFileSync(paper,'utf8'),'preserve');
 console.log('PASS Windows bootstrap, refreshed interrupted setup, repeat launch and preserved paper');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
