const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ledger = require('../scripts/install-ledger.cjs');
const {createMacLauncher,removeMacLauncher} = require('../scripts/installer/mac-launcher.cjs');
const {planRemoval,finishRemoval} = require('../scripts/maintenance/uninstall-managed.cjs');

async function test() {
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(require('node:os').tmpdir(),'vezquill-mac-')));
  delete process.env.VEZQUILL_CHAT_HISTORY_DIR;
  try {
    for (const mode of ['keep','erase','unknown','changed','linked']) {
      const home = path.join(temp,mode);
      const apps = path.join(home,'Applications');
      const root = path.join(apps,'Vezquill');
      fs.mkdirSync(path.join(root,'public'),{recursive:true});
      const file = path.join(root,'public','favicon.svg');
      fs.copyFileSync(path.resolve(__dirname,'../public/favicon.svg'),file);
      const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
      const manifest = hash(fs.readFileSync(file)) + '  ./public/favicon.svg\n';
      fs.writeFileSync(path.join(root,'.vezquill-source.sha256'),manifest);
      const receipt = ledger.read(root);
      ledger.save(root,{...receipt,sourceManifestHash:hash(manifest)});
      const plan = planRemoval(root,root,home,'darwin');
      assert(plan.canErase);
      assert(!planRemoval(root,home,home,'darwin').canErase);
      assert(!planRemoval(root,root,temp,'darwin').canErase);
      for (const dir of plan.personal) {
        fs.mkdirSync(dir,{recursive:true});
        fs.writeFileSync(path.join(dir,'test'),'keep me');
      }
      fs.mkdirSync(plan.tools,{recursive:true});
      fs.writeFileSync(path.join(plan.tools,'.vezquill-root'),root);
      if (mode === 'keep') {
        const calls = [];
        const run = (exe,args) => {
          calls.push(exe);
          if (exe.endsWith('osacompile')) {
            assert.match(args.at(-1),/setup\.sh --run/);
            fs.mkdirSync(path.join(args[1],'Contents','Resources'),{recursive:true});
          }
          if (exe.endsWith('iconutil')) assert.equal(fs.readdirSync(args.at(-1)).length,10);
        };
        const app = await createMacLauncher(root,apps,run);
        await createMacLauncher(root,apps,run);
        assert.equal(calls.length,3);
        removeMacLauncher(home,apps);
        assert(fs.existsSync(app));
        removeMacLauncher(root,apps);
        assert(!fs.existsSync(app));
        fs.mkdirSync(app);
        await assert.rejects(createMacLauncher(root,apps,run),/Another app/);
        removeMacLauncher(root,apps);
        assert(fs.existsSync(app));
      }
      if (mode === 'linked') {
        fs.renameSync(plan.personal[0],path.join(home,'outside'));
        fs.symlinkSync(path.join(home,'outside'),plan.personal[0],'junction');
        assert.throws(()=>finishRemoval(plan,true),/linked/);
        assert(fs.existsSync(path.join(home,'outside','test')));
        continue;
      }
      if (mode === 'changed') {
        fs.appendFileSync(file,'edit');
        assert.throws(()=>finishRemoval(plan,true),/Source changed/);
        assert(fs.existsSync(path.join(plan.personal[0],'test')));
        continue;
      }
      if (mode === 'unknown') fs.writeFileSync(path.join(root,'notes.txt'),'other');
      finishRemoval(plan,mode !== 'keep');
      for (const dir of plan.personal) assert.equal(fs.existsSync(path.join(dir,'test')),mode === 'keep');
      assert.equal(fs.existsSync(root),mode !== 'erase');
      assert(!fs.existsSync(plan.tools));
      if (mode === 'unknown') assert(fs.existsSync(path.join(root,'notes.txt')));
    }
  } finally {
    fs.rmSync(temp,{recursive:true,force:true});
  }
}
test().then(()=>console.log('PASS simulated Mac launcher, ownership and managed removal')).catch(error=>{console.error(error);process.exitCode=1;});
