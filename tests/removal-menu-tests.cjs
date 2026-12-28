const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

if (process.platform !== 'win32') process.exit(0);
const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'vezquill-menu-')));
try {
  // Exercise real .lnk files without touching the user's Desktop or Start Menu.
  const sandbox=path.join(temp,"Shortcut fixture's folder");
  for(const name of ['DesktopDirectory','Programs']) fs.mkdirSync(path.join(sandbox,name),{recursive:true});
  // Intercept the console launch, then execute its command against a harmless fixture.
  require('../scripts/installer/setup-shortcut.cjs').openUninstaller(sandbox,(ps,args,options)=>{
    const open=Buffer.from(args.at(-1),'base64').toString('utf16le');
    const mock='function Start-Process {param($WindowStyle,$WorkingDirectory,$FilePath,$ArgumentList) if($WindowStyle -ne "Normal"){throw "Expected visible terminal"}; Write-Output $ArgumentList }\n'+open;
    const r=spawnSync(ps,[...args.slice(0,-1),Buffer.from(mock,'utf16le').toString('base64')],{...options,encoding:'utf8'});
    assert.equal(r.status,0,r.stderr);
    const interactive=r.stdout.trim().split(' ').at(-1);
    assert.equal(options.env.VQ_UNINSTALL,path.join(sandbox,'scripts','uninstall-windows.ps1'));
    fs.mkdirSync(path.join(sandbox,'scripts'));
    fs.writeFileSync(options.env.VQ_UNINSTALL,"Write-Output 'TEST-MENU'");
    const call=spawnSync(ps,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand',interactive],{...options,encoding:'utf8'});
    assert.equal(call.status,0,call.stderr);
    assert.match(call.stdout,/TEST-MENU/);
  });
  const shortcutScript=fs.readFileSync(path.resolve(__dirname,'../scripts/setup-shortcut.ps1'),'utf8');
  const isolated=shortcutScript.replace('[Environment]::GetFolderPath($place)','Join-Path $Root $place');
  assert.notEqual(isolated,shortcutScript);
  const psFile=path.join(sandbox,'shortcut.ps1');
  fs.writeFileSync(psFile,isolated);
  const invoke=(...args)=>{
   const result=spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',psFile,'-Root',sandbox,...args],{windowsHide:true,encoding:'utf8'});
   assert.equal(result.status,0,result.stderr);
  };
  const desktop=path.join(sandbox,'DesktopDirectory','Vezquill.lnk');
  const start=path.join(sandbox,'Programs','Vezquill.lnk');
  fs.writeFileSync(path.join(sandbox,'Vezquill Setup.cmd'),'@echo off');
  invoke();
  assert(fs.existsSync(desktop)&&fs.existsSync(start));
  fs.unlinkSync(path.join(sandbox,'.vezquill-shortcuts.json'));
  invoke('-Remove');
  assert(!fs.existsSync(desktop)&&!fs.existsSync(start));
  console.log('PASS Windows generated shortcuts without manifest');
  for (const mode of ['cancel','wrong','wrong-retry','keep','select-drop-chats','erase','unrelated','locked']) {
    const local = path.join(temp, mode);
    const app = path.join(local,'Vezquill');
    const root = path.join(app,'source');
    const id = crypto.randomUUID();
    const base = path.join(app,'toolchains',id);
    const runtime = path.join(base,'node');
    const owned = ['tiny','miktex','texlive','npm-cache','node'].map(id=>({id,kind:'directory',path:path.join(base,id),status:'installed'}));
    const external = path.join(local,'Independent TeX','pdflatex.exe');
    fs.mkdirSync(path.dirname(external),{recursive:true});
    fs.writeFileSync(external,'independent');
    for (const tool of owned) {
      fs.mkdirSync(tool.path,{recursive:true});
      fs.writeFileSync(path.join(tool.path,'.vezquill-owner'),id);
      fs.writeFileSync(path.join(tool.path,'fixture'),'owned');
    }
    const old = path.join(app,'toolchains',crypto.randomUUID());
    const projects = path.join(root,'projects');
    const chats = path.join(app,'chat-history');
    for (const folder of [projects,chats,old,path.join(root,'cache'),path.join(runtime,'runtime')]) {
      fs.mkdirSync(folder,{recursive:true});
    }
    const files = ['Vezquill Setup.cmd','package-lock.json','scripts/setup-windows.ps1','scripts/setup-shortcut.ps1',
      'scripts/uninstall-windows.ps1','scripts/uninstall-wizard.cjs','scripts/install-ledger.cjs',
      'scripts/install-settings.cjs','scripts/maintenance/removal-menu.cjs',
      'scripts/maintenance/bootstrap-source.cjs','scripts/setup-wizard.cjs','scripts/setup-core.cjs',
      'scripts/update-source.cjs','scripts/workspace-install.cjs','scripts/setup-terminal.cjs'];
    for (const file of files) {
      fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});
      fs.copyFileSync(path.resolve(__dirname,'..',file),path.join(root,file));
    }
    for(const name of ['.github/workflows','scripts/fixtures','scripts/__pycache__','docs','public/vendor/tex-demo'])
      fs.mkdirSync(path.join(root,name),{recursive:true});
    if(mode==='keep'||mode==='select-drop-chats'){
      fs.writeFileSync(path.join(root,'scripts/__pycache__/crawl4ai-bridge.cpython-312.pyc'),'bytecode');
      fs.writeFileSync(path.join(root,'scripts/__pycache__/stray.pyc'),'bytecode');
      fs.writeFileSync(path.join(root,'notes.txt'),'keep user note');
      fs.writeFileSync(path.join(root,'vezquill-settings.json'),'{"theme":"obsidian"}');
    }
    if(mode==='erase'||mode==='unrelated'){
      fs.writeFileSync(path.join(root,'scripts/__pycache__/crawl4ai-bridge.cpython-312.pyc'),'bytecode');
    }
    if(mode==='unrelated'){
      fs.writeFileSync(path.join(root,'scripts/__pycache__/keep-user.pyc'),'user bytecode');
      fs.writeFileSync(path.join(root,'public/vendor/tex-demo/LICENSE'),'user content');
    }
    // Substitute terminal input only. Run the actual CMD, PowerShell and Node removal chain.
    fs.appendFileSync(path.join(root,'scripts/setup-terminal.cjs'),String.raw`
      const mode=process.env.TEST_MODE;
      if(mode==='keep')Object.defineProperty(process.stdout,'isTTY',{value:true});
      module.exports.choose=async (_,choices)=>{
        require('node:assert/strict').deepEqual(choices.map(item=>item.value),['select','erase','cancel']);
        return ['cancel','keep','select-drop-chats'].includes(mode)?(mode==='cancel'?'cancel':'select'):'erase';
      };
      module.exports.chooseMany=async (title, items, defaults)=>{
        if(mode==='select-drop-chats'){
          return [...new Set([...defaults,'chats'])].filter(id=>id!=='component:miktex');
        }
        return defaults;
      };
      let promptCalls=0;
      const warnings=[];
      module.exports.logWarn=async(msg)=>{warnings.push(msg);console.log('WARN:'+msg);};
      module.exports.question=async(label,opts)=>{
        promptCalls++;
        if(mode==='wrong'){
          if(promptCalls===1){
            if(typeof opts?.validate==='function')require('node:assert/strict').match(opts.validate('delete'),/DELETE in uppercase/);
            return 'delete';
          }
          const err=new Error('Setup cancelled.');
          err.clackCancelled=true;
          throw err;
        }
        if(mode==='wrong-retry'){
          if(promptCalls<=6)return ['delete','Delete','abc','xyz','','12345'][promptCalls-1];
          return 'DELETE';
        }
        return 'DELETE';
      };
      module.exports.confirmChoice=async()=>true;
      for(const key of ['showNote','showOutro','renderHeader','logInfo'])module.exports[key]=async()=>{};
      module.exports.spinTask=async(_,action)=>action();
    `);
    const manifest=files.map(file=>hash(fs.readFileSync(path.join(root,file)))+'  ./'+file+'\n').join('');
    fs.writeFileSync(path.join(root,'.vezquill-source.sha256'),manifest);
    fs.writeFileSync(path.join(root,'.vezquill-install.json'),JSON.stringify({
      id,root,schema:1,sourceManifestHash:hash(manifest),
      components:owned,
    }));
    for(const folder of [old,base])fs.writeFileSync(path.join(folder,'.vezquill-root'),root);
    fs.writeFileSync(path.join(runtime,'.vezquill-owner'),id);
    fs.copyFileSync(process.execPath,path.join(runtime,'runtime','node.exe'));
    fs.writeFileSync(path.join(projects,'saved.tex'),'paper');
    fs.writeFileSync(path.join(chats,'saved.json'),'chat');
    if(mode==='unrelated')fs.writeFileSync(path.join(root,'notes.txt'),'untouched');
    const started=Date.now();
    const result=spawnSync(process.env.ComSpec,['/d','/s','/c','""'+path.join(root,'Vezquill Setup.cmd')+'" --uninstall"'],{
      cwd:mode==='locked'?root:local,windowsVerbatimArguments:true,encoding:'utf8',timeout:30000,windowsHide:true,
      env:{...process.env,LOCALAPPDATA:local,VEZQUILL_DATA_DIR:'',VEZQUILL_CHAT_HISTORY_DIR:'',
        VEZQUILL_PORT:'28547',TEMP:temp,TMP:temp,TEST_MODE:mode},
    });
    assert.equal(result.status,0,result.stdout+result.stderr);
    if(mode==='wrong')assert.match(result.stdout,/WARN:Incorrect confirmation\. Please type DELETE in uppercase\./);
    if(mode==='wrong-retry')assert.equal((result.stdout.match(/WARN:Incorrect confirmation\. Please type DELETE in uppercase\./g)||[]).length,6,result.stdout);
    if(mode==='keep')assert(Date.now()-started>=5000,'interactive summary closed too early');
    const cancelled=['cancel','wrong'].includes(mode);
    for(const tool of owned) {
      if(mode==='select-drop-chats'&&tool.id==='miktex') assert(fs.existsSync(tool.path),mode+' should keep unchecked miktex');
      else assert.equal(fs.existsSync(tool.path),cancelled,mode+' '+tool.id);
    }
    assert.equal(fs.readFileSync(external,'utf8'),'independent');
    assert.deepEqual(fs.readdirSync(temp).filter(name=>name.startsWith('vezquill-uninstall-')),[]);
    assert.equal(fs.existsSync(path.join(root,'Vezquill Setup.cmd')),cancelled||mode==='select-drop-chats',mode);
    for(const saved of [path.join(projects,'saved.tex'),path.join(chats,'saved.json')])
      if(mode==='select-drop-chats'&&saved.endsWith('saved.json')) assert(!fs.existsSync(saved),mode);
      else assert.equal(fs.existsSync(saved),cancelled||mode==='keep'||mode==='select-drop-chats',mode);
    if(mode==='erase'||mode==='wrong-retry'||mode==='unrelated')assert(!fs.existsSync(app),result.stdout+result.stderr);
    if(mode==='locked') {
      for(let i=0;i<40 && fs.existsSync(app);i++)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,200);
      assert(!fs.existsSync(app),'Locked folder remained after terminal exit: '+result.stdout+result.stderr);
    }
    if(mode==='keep'||mode==='select-drop-chats'){
      if(mode==='keep') assert(!fs.existsSync(path.join(root,'scripts/__pycache__')),'keep should remove scripts/__pycache__');
      assert.equal(fs.readFileSync(path.join(root,'notes.txt'),'utf8'),'keep user note');
      assert.equal(fs.readFileSync(path.join(root,'vezquill-settings.json'),'utf8'),'{"theme":"obsidian"}');
    }
    console.log('PASS Windows uninstall',mode);
  }
  // Verify selective __pycache__ cleanup refuses a symlinked/junctioned folder without touching its target.
  const symOutside=path.join(temp,'sym-outside');
  fs.mkdirSync(symOutside,{recursive:true});
  fs.writeFileSync(path.join(symOutside,'outside.txt'),'do-not-delete');
  const symRoot=path.join(temp,'sym-root');
  fs.mkdirSync(path.join(symRoot,'scripts'),{recursive:true});
  fs.symlinkSync(symOutside,path.join(symRoot,'scripts','__pycache__'),'junction');
  require('../scripts/maintenance/removal-menu.cjs').cleanLegacyBuild(symRoot);
  assert.equal(fs.readFileSync(path.join(symOutside,'outside.txt'),'utf8'),'do-not-delete');
  console.log('PASS symlink refusal for scripts/__pycache__');
} finally {
  fs.rmSync(temp,{recursive:true,force:true,maxRetries:3});
}
