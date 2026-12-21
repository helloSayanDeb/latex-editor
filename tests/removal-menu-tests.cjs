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
  for (const mode of ['cancel','wrong','keep','erase','unrelated','locked']) {
    const local = path.join(temp, mode);
    const app = path.join(local,'Vezquill');
    const root = path.join(app,'source');
    const id = crypto.randomUUID();
    const base = path.join(app,'toolchains',id);
    const runtime = path.join(base,'node');
    const old = path.join(app,'toolchains',crypto.randomUUID());
    const projects = path.join(root,'projects');
    const chats = path.join(app,'chat-history');
    for (const folder of [projects,chats,old,path.join(root,'cache'),path.join(runtime,'runtime')]) {
      fs.mkdirSync(folder,{recursive:true});
    }
    const files = ['Vezquill Setup.cmd','package-lock.json','scripts/setup-windows.ps1',
      'scripts/uninstall-windows.ps1','scripts/uninstall-wizard.cjs','scripts/install-ledger.cjs',
      'scripts/install-settings.cjs','scripts/maintenance/removal-menu.cjs',
      'scripts/maintenance/bootstrap-source.cjs','scripts/setup-wizard.cjs','scripts/setup-core.cjs',
      'scripts/update-source.cjs','scripts/workspace-install.cjs','scripts/setup-terminal.cjs'];
    for (const file of files) {
      fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});
      fs.copyFileSync(path.resolve(__dirname,'..',file),path.join(root,file));
    }
    // Substitute terminal input only. Run the actual CMD, PowerShell and Node removal chain.
    fs.appendFileSync(path.join(root,'scripts/setup-terminal.cjs'),String.raw`
      const mode=process.env.TEST_MODE;
      module.exports.choose=async (_,choices)=>{
        require('node:assert/strict').deepEqual(choices.map(item=>item.value),['keep','erase','cancel']);
        return ['cancel','keep'].includes(mode)?mode:'erase';
      };
      module.exports.question=async()=>mode==='wrong'?'delete':'DELETE';
      module.exports.confirmChoice=async()=>true;
      for(const key of ['showNote','showOutro','renderHeader','logInfo'])module.exports[key]=async()=>{};
      module.exports.spinTask=async(_,action)=>action();
    `);
    const manifest=files.map(file=>hash(fs.readFileSync(path.join(root,file)))+'  ./'+file+'\n').join('');
    fs.writeFileSync(path.join(root,'.vezquill-source.sha256'),manifest);
    fs.writeFileSync(path.join(root,'.vezquill-install.json'),JSON.stringify({
      id,root,schema:1,sourceManifestHash:hash(manifest),
      components:[{id:'node',kind:'directory',path:runtime,status:'installed'}],
    }));
    for(const folder of [old,base])fs.writeFileSync(path.join(folder,'.vezquill-root'),root);
    fs.writeFileSync(path.join(runtime,'.vezquill-owner'),id);
    fs.copyFileSync(process.execPath,path.join(runtime,'runtime','node.exe'));
    fs.writeFileSync(path.join(projects,'saved.tex'),'paper');
    fs.writeFileSync(path.join(chats,'saved.json'),'chat');
    if(mode==='unrelated')fs.writeFileSync(path.join(root,'notes.txt'),'untouched');
    const result=spawnSync(process.env.ComSpec,['/d','/s','/c','""'+path.join(root,'Vezquill Setup.cmd')+'" --uninstall"'],{
      cwd:mode==='locked'?root:local,windowsVerbatimArguments:true,encoding:'utf8',timeout:30000,windowsHide:true,
      env:{...process.env,LOCALAPPDATA:local,VEZQUILL_DATA_DIR:'',VEZQUILL_CHAT_HISTORY_DIR:'',
        VEZQUILL_PORT:'28547',TEMP:temp,TMP:temp,TEST_MODE:mode},
    });
    assert.equal(result.status,0,result.stdout+result.stderr);
    const cancelled=['cancel','wrong'].includes(mode);
    assert.equal(fs.existsSync(runtime),cancelled,mode);
    assert.equal(fs.existsSync(path.join(root,'Vezquill Setup.cmd')),cancelled,mode);
    for(const saved of [path.join(projects,'saved.tex'),path.join(chats,'saved.json')])
      assert.equal(fs.existsSync(saved),cancelled||mode==='keep',mode);
    if(mode==='erase')assert(!fs.existsSync(app),result.stdout+result.stderr);
    if(mode==='locked') {
      for(let i=0;i<40 && fs.existsSync(app);i++)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,200);
      assert(!fs.existsSync(app),'Locked folder remained after terminal exit: '+result.stdout+result.stderr);
    }
    if(mode==='unrelated')assert.equal(fs.readFileSync(path.join(root,'notes.txt'),'utf8'),'untouched');
    console.log('PASS Windows uninstall',mode);
  }
} finally {
  fs.rmSync(temp,{recursive:true,force:true,maxRetries:3});
}
