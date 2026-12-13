const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ledger = require('./install-ledger.cjs');
const { update } = require('./update-source.cjs');
const { outputs } = require('./workspace-install.cjs');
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
    assert(require('./update-source.cjs').recoverUpdate(root));
    assert.equal(read('.next/BUILD_ID'),'previous');
    assert.equal(read('old.txt'),'old');
    assert.equal(read('scripts/setup-wizard.cjs'),'old');
    assert(!require('./update-source.cjs').recoverUpdate(root));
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
    console.log('PASS managed upgrade, preserved data, build failure, collisions and rollback');
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}
test().catch(error=>{console.error(error);process.exitCode=1;});
