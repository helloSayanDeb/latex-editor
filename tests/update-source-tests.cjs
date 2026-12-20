const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ledger = require('../scripts/install-ledger.cjs');
const { update } = require('../scripts/update-source.cjs');
const { outputs } = require('../scripts/workspace-install.cjs');
const hash = text=>crypto.createHash('sha256').update(text).digest('hex');
const write = (root,file,text)=>{
  const target=path.join(root,file);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,text);
};
function source(root, version) {
  const files=['scripts/setup-wizard.cjs','package-lock.json',version+'.txt'];
  for (const name of files) write(root,name,version);
  const manifest=files.map(name=>hash(version)+'  ./'+name+'\n').join('');
  write(root,'.vezquill-source.sha256',manifest);
  return hash(manifest);
}

async function test(){
  const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'vezquill-test-')));
  const root=path.join(dir,'installed'), stage=path.join(dir,'new source');
  process.env.LOCALAPPDATA=process.env.HOME=dir;
  process.env.VEZQUILL_PORT='0';
  try {
    const original=source(root,'old'), latest=source(stage,'new');
    const revision='a'.repeat(40);
    const receipt={...ledger.read(root),sourceManifestHash:original,outputs:outputs.map(name=>({name})),
      components:[{id:'workspace',status:'installed'}]};
    ledger.save(root,receipt);
    ledger.claim(root,'npm-cache');
    const read=file=>fs.readFileSync(path.join(root,file),'utf8');
    write(root,'projects/paper/main.tex','paper');
    write(root,'vezquill-settings.json','settings');
    write(root,'.next/BUILD_ID','previous');
    const build=async()=>write(stage,'.next/standalone/server.js','built');
    await assert.rejects(update(root,stage,revision,async()=>{throw Error('npm failed');}),/npm failed/);
    write(root,'old.txt','edited');
    await assert.rejects(update(root,stage,revision,build),/edited source/);
    assert.equal(read('old.txt'),'edited');
    write(root,'old.txt','old');
    write(root,'new.txt','custom');
    await assert.rejects(update(root,stage,revision,build),/Existing local file/);
    fs.unlinkSync(path.join(root,'new.txt'));
    const rename=fs.renameSync;
    try {
      fs.renameSync=(a,b)=>{
        if(a===path.join(stage,'.next')) throw Error('locked');
        return rename(a,b);
      };
      await assert.rejects(update(root,stage,revision,build),/locked/);
    } finally { fs.renameSync=rename; }
    assert.equal(read('.next/BUILD_ID'),'previous');
    assert.equal(read('scripts/setup-wizard.cjs'),'old');
    assert.equal(ledger.read(root).sourceManifestHash,original);
    source(stage,'new');
    await assert.rejects(update(root,stage,revision,async()=>write(stage,'.next/standalone/server.js','process.exit(7)'),null,require('../scripts/update-source.cjs').verifyStartup),/startup check/);
    assert.equal(read('.next/BUILD_ID'),'previous');
    assert.equal(read('projects/paper/main.tex'),'paper');
    assert.equal(ledger.read(root).pendingUpdate,undefined);
    source(stage,'new');
    await build();
    const crash=require('node:child_process').spawnSync(process.execPath,['-e',`
      const fs=require('node:fs'),path=require('node:path');
      const [root,stage,revision]=process.argv.slice(1);
      const rename=fs.renameSync;
      fs.renameSync=(from,to)=>{
        rename(from,to);
        if(to===path.join(root,'.next')) process.exit(77);
      };
      require('./scripts/update-source.cjs').update(root,stage,revision,async()=>{});
    `,root,stage,revision],{cwd:path.dirname(__dirname)});
    assert.equal(crash.status,77,crash.stderr.toString());
    assert(ledger.read(root).pendingUpdate);
    assert(require('../scripts/update-source.cjs').recoverUpdate(root));
    assert.equal(read('.next/BUILD_ID'),'previous');
    assert.equal(read('old.txt'),'old');
    assert.equal(read('scripts/setup-wizard.cjs'),'old');
    assert(!require('../scripts/update-source.cjs').recoverUpdate(root));
    source(stage,'new');
    await update(root,stage,revision,build);
    assert.equal(read('new.txt'),'new');
    assert.equal(fs.existsSync(path.join(root,'old.txt')),false);
    assert.equal(read('.next/standalone/server.js'),'built');
    assert.equal(read('projects/paper/main.tex'),'paper');
    assert.equal(read('vezquill-settings.json'),'settings');
    assert.equal(ledger.read(root).id,receipt.id);
    assert.equal(ledger.read(root).revision,revision);
    assert.equal(ledger.read(root).sourceManifestHash,latest);
    // Verify client sockets / HTTP polls connecting during update() do not hang server.close() or crash
    source(stage,'newer');
    const net=require('node:net');
    const probe=net.createServer();
    await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
    const lockPort=probe.address().port;
    await new Promise(resolve=>probe.close(resolve));
    const child=require('node:child_process').spawn(process.execPath,['-e',`
      const assert=require('node:assert/strict'),fs=require('node:fs'),net=require('node:net'),path=require('node:path');
      const [root,stage,revision]=process.argv.slice(1);
      require('./scripts/update-source.cjs').update(root,stage,revision,async()=>{
        const closed=await new Promise((resolve,reject)=>{
          const client=net.connect(Number(process.env.VEZQUILL_PORT),'127.0.0.1',()=>{
            client.write('GET / HTTP/1.1\\r\\nHost: 127.0.0.1\\r\\n\\r\\n');
          });
          client.on('error',()=>{});
          client.on('close',()=>resolve(true));
          setTimeout(()=>reject(Error('Lock server failed to close probing socket')),2000);
        });
        assert.equal(closed,true);
        await fetch('http://127.0.0.1:'+process.env.VEZQUILL_PORT+'/').catch(()=>{});
        fs.mkdirSync(path.join(stage,'.next','standalone'),{recursive:true});
        fs.writeFileSync(path.join(stage,'.next','standalone','server.js'),'built2');
      }).catch(e=>{console.error(e);process.exit(1);});
    `,root,stage,revision],{cwd:path.dirname(__dirname),env:{...process.env,VEZQUILL_PORT:String(lockPort)}});
    const exitCode=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{child.kill();reject(Error('update() hung waiting on port lock connections'));},10000);
      child.once('exit',code=>{clearTimeout(timer);resolve(code);});
    });
    assert.equal(exitCode,0);
    const rebind=net.createServer();
    await new Promise((resolve,reject)=>{rebind.once('error',reject);rebind.listen(lockPort,'127.0.0.1',resolve);});
    await new Promise(resolve=>rebind.close(resolve));
    console.log('PASS managed upgrade, preserved data, build failure, collisions, rollback and socket-safe port release');
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}
test().catch(error=>{console.error(error);process.exitCode=1;});
