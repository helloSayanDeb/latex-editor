// Runs from the freshly extracted, commit-pinned archive, never from the live build.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const ledger = require('./install-ledger.cjs');
const { outputs } = require('./workspace-install.cjs');
const { run } = require('./setup-core.cjs');
const PS_BIN = process.platform === 'win32'
  ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  : 'powershell.exe';
const manifest = '.vezquill-source.sha256';
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const stat = file => fs.lstatSync(file, {throwIfNoEntry:false});

function checkedPath(root, name) {
  let file = root;
  for (const part of name.split('/')) {
    if (!part || part === '.' || part === '..' || /[\\:\x00-\x1f]/.test(part)) throw Error('Invalid source path.');
    file = path.join(file, part);
    if (stat(file)?.isSymbolicLink()) throw Error('Linked file or directory: '+file);
  }
  return file;
}

function verifyInstallation(root,record) {
  if(record.pendingRefresh || record.pendingUpdate)throw Error('Incomplete maintenance. Rerun setup to recover.');
  if(!record.sourceManifestHash || fs.existsSync(path.join(root,'.git')))return;
  inspect(root,record.sourceManifestHash);
  const file=checkedPath(root,'.next/standalone/server.js');
  if(!stat(file)?.isFile() || (record.serverHash && hash(fs.readFileSync(file))!==record.serverHash))
    throw Error('Server entry point is missing or changed.');
}

function inspect(root, expected) {
  const bytes = fs.readFileSync(checkedPath(root, manifest));
  if (expected && hash(bytes) !== expected) throw Error('Source manifest changed. Update stopped.');
  const files = new Map();
  for (const line of bytes.toString().split(/\r?\n/).filter(Boolean)) {
    const match = /^([a-f0-9]{64})  \.\/(.+)$/.exec(line);
    if (!match || /^(projects|toolchains|Vezquill\.app|chat-history|node_modules|\.next|\.git|\.vezquill[^/]*|vezquill-settings\.json)(\/|$)/i.test(match[2])) {
      throw Error('Invalid source manifest.');
    }
    const [,digest,name] = match;
    const file = checkedPath(root,name);
    if (!stat(file)?.isFile() || hash(fs.readFileSync(file)) !== digest) {
      throw Error('Missing or edited source. Preserve your changes before updating: '+file);
    }
    files.set(name,digest);
  }
  if (!files.has('package-lock.json') || !files.has('scripts/setup-wizard.cjs')) throw Error('Incomplete source archive.');
  return {files,digest:hash(bytes)};
}

function parseBundleInfo(root) {
  if (stat(path.join(root,'.git')) || !stat(path.join(root,manifest))?.isFile() || !stat(path.join(root,'START-HERE.txt'))?.isFile()) {
    return null;
  }
  const { files, digest } = inspect(root);
  if (!files.has('START-HERE.txt') || !files.has('scripts/update-source.cjs') || !files.has('package.json')) return null;
  const pkg = JSON.parse(fs.readFileSync(checkedPath(root, 'package.json'), 'utf8'));
  const startText = fs.readFileSync(checkedPath(root, 'START-HERE.txt'), 'utf8');
  const revMatch = /^Source revision ([a-f0-9]{40})$/m.exec(startText);
  return {
    version: String(pkg.version || '0.0.0'),
    revision: revMatch ? revMatch[1] : digest.slice(0, 40),
    digest,
    files,
  };
}

// Release archives ship a source manifest, but their final path and installation
// ID are only known on the user's machine. Never adopt a developer checkout.
function registerBundle(root) {
  const receipt = ledger.read(root);
  if (receipt.sourceManifestHash || stat(path.join(root,'.git')) ||
      !stat(path.join(root,manifest)) || !stat(path.join(root,'START-HERE.txt'))) return;
  const { files, digest } = inspect(root);
  if (!files.has('START-HERE.txt') || !files.has('scripts/update-source.cjs') ||
      !files.has(process.platform==='win32' ? 'bootstrap.ps1' : 'bootstrap.sh')) {
    throw Error('Incomplete release bundle. Extract the entire archive and try again.');
  }
  const startText = fs.readFileSync(checkedPath(root, 'START-HERE.txt'), 'utf8');
  const revMatch = /^Source revision ([a-f0-9]{40})$/m.exec(startText);
  ledger.save(root,{...receipt,...(revMatch&&!receipt.revision?{revision:revMatch[1]}:{}),sourceManifestHash:digest});
}

async function build(stage, cache) {
  const options = {cwd:stage,env:{...process.env,CI:'1',NEXT_TELEMETRY_DISABLED:'1',npm_config_cache:cache}};
  const npmCli = path.join(path.dirname(process.execPath), process.platform === 'win32' ? 'node_modules/npm/bin/npm-cli.js' : '../lib/node_modules/npm/bin/npm-cli.js');
  if (fs.existsSync(npmCli)) {
    await run(process.execPath,[npmCli,'ci','--omit=dev','--no-audit','--no-fund'],options);
  } else if (process.platform !== 'win32') {
    await run('npm',['ci','--omit=dev','--no-audit','--no-fund'],options);
  } else {
    throw Error('npm CLI was not found alongside Node.js.');
  }
  await run(process.execPath,['scripts/sync-pdf-assets.cjs'],options);
  await run(process.execPath,['node_modules/next/dist/bin/next','build'],options);
}

function isLiveUpdateProcess(pid, startedAt) {
  if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) return false;
  try { process.kill(pid, 0); } catch (error) { if (error.code === 'ESRCH') return false; }
  try {
    if (process.platform === 'win32') {
      const out = execFileSync(PS_BIN, [
        '-NoProfile', '-NonInteractive', '-Command',
        `$p=Get-CimInstance Win32_Process -Filter "ProcessId=${pid}";if($p){[pscustomobject]@{cmd=$p.CommandLine;start=$p.CreationDate.ToUniversalTime().ToString('o')}|ConvertTo-Json -Compress}`,
      ], { encoding: 'utf8', windowsHide: true, timeout: 5000 }).trim();
      if (!out) return false;
      const info = JSON.parse(out);
      if (typeof info.cmd !== 'string' || !/\bnode(?:\.exe)?\b/i.test(info.cmd)) return false;
      if (startedAt && info.start) {
        const expectedMs = Date.parse(startedAt), actualMs = Date.parse(info.start);
        if (Number.isFinite(expectedMs) && Number.isFinite(actualMs) && Math.abs(actualMs - expectedMs) > 120000) return false;
      }
      return true;
    }
    const out = execFileSync('/bin/ps', ['-p', String(pid), '-o', 'lstart=,command='], { encoding: 'utf8', timeout: 5000 }).trim();
    if (!out || !/\bnode\b/i.test(out)) return false;
    if (startedAt) {
      const parts = out.match(/^([A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d+\s+\d+:\d+:\d+\s+\d{4})\s+(.*)$/);
      if (parts) {
        const expectedMs = Date.parse(startedAt), actualMs = Date.parse(parts[1]);
        if (Number.isFinite(expectedMs) && Number.isFinite(actualMs) && Math.abs(actualMs - expectedMs) > 120000) return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function recoverUpdate(root) {
  const receipt=ledger.read(root);
  const pending=receipt.pendingUpdate;
  if(!pending)return false;
  if(!/^\.vezquill-rollback-[a-zA-Z0-9]{6}$/.test(pending.folder)) throw Error('Invalid update recovery folder.');
  const backup=checkedPath(path.dirname(root),pending.folder);
  const raw=fs.readFileSync(checkedPath(backup,'plan.json'));
  if(hash(raw)!==pending.digest) throw Error('Update journal changed. Keep '+backup+' for recovery.');
  const plan=JSON.parse(raw);
  if(isLiveUpdateProcess(Number(plan.pid), plan.startedAt)) throw Error('An update is still running.');
  for(const [i,item] of [...plan.items.entries()].reverse()){
    const target=checkedPath(root,item.name);
    const old=checkedPath(backup,'old-'+i);
    const discard=checkedPath(backup,'discard-'+i);
    if(item.existed && !stat(old))continue;
    if(stat(target) && stat(old)?.isFile() && stat(target).isFile() && hash(fs.readFileSync(old))===hash(fs.readFileSync(target)))continue;
    if(stat(target)){
      if(!item.incoming || stat(discard) || (item.digest && hash(fs.readFileSync(target))!==item.digest)){
        throw Error('Unexpected file during recovery. Preserve '+target+' and '+backup);
      }
      fs.renameSync(target,discard);
    }
    if(item.existed)fs.renameSync(old,target);
  }
  delete receipt.pendingUpdate;
  ledger.save(root,receipt);
  fs.rmSync(backup,{recursive:true,force:true,maxRetries:3});
  console.log('Restored the previous build after an interrupted update.');
  return true;
}

// Test the swapped build while the rollback journal is still authoritative.
async function verifyStartup(root) {
  const probe = net.createServer();
  await new Promise((resolve,reject)=>probe.once('error',reject).listen(0,'127.0.0.1',resolve));
  const port=String(probe.address().port);
  await new Promise(resolve=>probe.close(resolve));
  const runId=crypto.randomBytes(16).toString('hex');
  const data=fs.mkdtempSync(path.join(os.tmpdir(),'vezquill-start-'));
  const child=require('node:child_process').spawn(process.execPath,[path.join(root,'.next','standalone','server.js')],{
    cwd:root,windowsHide:true,stdio:'ignore',env:{...process.env,HOSTNAME:'127.0.0.1',PORT:port,
      VEZQUILL_PORT:port,VEZQUILL_INSTALL_ID:crypto.randomUUID(),VEZQUILL_RUN_ID:runId,
      VEZQUILL_DATA_DIR:data,VEZQUILL_APP_ROOT:root,VEZQUILL_SESSION_TOKEN:crypto.randomBytes(32).toString('hex')}
  });
  const ended=new Promise(resolve=>{child.once('error',resolve);child.once('exit',resolve);});
  try {
    const deadline=Date.now()+60000;
    while(Date.now()<deadline && child.pid && child.exitCode===null && !child.signalCode){
      try {
        const response=await fetch('http://127.0.0.1:'+port+'/',{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(3000)});
        if(response.ok && response.headers.get('x-vezquill-run')===runId)return;
      } catch { /* Server still starting. */ }
      await new Promise(resolve=>setTimeout(resolve,300));
    }
    throw Error('Replacement server failed its startup check. See the terminal for rollback status.');
  } finally {
    if(child.pid && child.exitCode===null)child.kill('SIGKILL');
    await ended;
    fs.rmSync(data,{recursive:true,force:true,maxRetries:3});
  }
}

async function update(root, stage, revision, prepare = build, extra = null, verify = prepare===build ? verifyStartup : null) {
  if (!/^[a-f0-9]{40}$/.test(revision) || fs.realpathSync(root)!==root || stat(path.join(root,'.git'))) {
    throw Error('Update requires a managed installation outside a Git checkout.');
  }
  recoverUpdate(root);
  const receipt = ledger.read(root);
  if (!receipt.sourceManifestHash || !receipt.components.some(c=>c.id==='workspace' && c.status==='installed')) {
    throw Error('Finish setup before updating.');
  }
  const cache = receipt.components.find(c=>c.id==='npm-cache');
  if (!cache) throw Error('Missing managed npm cache.');
  const cachePath = ledger.assertOwned(root,cache);
  const sockets = new Set();
  const server = net.createServer(socket => {
    sockets.add(socket);
    socket.on('error', () => {});
    socket.once('close', () => sockets.delete(socket));
    socket.destroy();
  });
  await new Promise((resolve,reject)=>{
    server.once('error',()=>reject(Error('Stop the running Vezquill server before updating.')));
    server.listen(Number(process.env.VEZQUILL_PORT || 2303),'127.0.0.1',resolve);
  });
  try {
    const old = inspect(root,receipt.sourceManifestHash);
    const fresh = inspect(stage);
    const changed = [...new Set([...old.files.keys(),...fresh.files.keys()])]
      .filter(name=>old.files.get(name)!==fresh.files.get(name));
    console.log('Building Vezquill '+revision.slice(0,10)+' in a temporary folder...');
    await prepare(stage,cachePath);
    if (!stat(path.join(stage,'.next','standalone','server.js'))?.isFile()) throw Error('Incomplete build.');
    inspect(root,receipt.sourceManifestHash);
    inspect(stage,fresh.digest);
    if (JSON.stringify(ledger.read(root))!==JSON.stringify(receipt)) throw Error('Installation changed during build. Retry.');
    for (const name of changed) {
      if (!old.files.has(name) && stat(checkedPath(root,name))) throw Error('Existing local file: '+name);
    }
    for (const name of outputs) {
      if (!stat(checkedPath(stage,name))) continue;
      if (!receipt.outputs?.some(item=>item.name===name)) throw Error('Untracked build output: '+name);
      checkedPath(root,name);
      changed.push(name);
    }
    changed.push(manifest);
    const backup = fs.mkdtempSync(path.join(path.dirname(root),'.vezquill-rollback-'));
    const startedAt = new Date(Date.now() - Math.floor(process.uptime() * 1000)).toISOString();
    const incomingStat = name => fresh.files.has(name) || name===manifest || outputs.includes(name) ? stat(checkedPath(stage,name)) : null;
    const plan=JSON.stringify({pid:process.pid,startedAt,items:changed.map(name=>({
      name,existed:!!stat(checkedPath(root,name)),incoming:!!incomingStat(name),
      digest:fresh.files.get(name) || (name===manifest?fresh.digest:null)
    }))});
    fs.writeFileSync(path.join(backup,'plan.json'),plan,{flag:'wx',flush:true});
    ledger.save(root,{...receipt,pendingUpdate:{folder:path.basename(backup),digest:hash(plan)}});
    try {
      for (const [i,name] of changed.entries()) {
        const target = checkedPath(root,name);
        const incoming = checkedPath(stage,name);
        if (stat(target)) {
          const old=path.join(backup,'old-'+i);
          // Keep launch scripts readable throughout replacement.
          if (stat(target).isFile() && incomingStat(name)?.isFile()) {
            fs.writeFileSync(old+'.tmp',fs.readFileSync(target),{flag:'wx',mode:stat(target).mode,flush:true});
            fs.renameSync(old+'.tmp',old);
          }
          else fs.renameSync(target,old);
        }
        if (incomingStat(name)) {
          fs.mkdirSync(path.dirname(target),{recursive:true});
          fs.renameSync(incoming,target);
        }
      }
      const nextReceipt={...receipt,revision,sourceManifestHash:fresh.digest};
      if(extra && Object.hasOwn(extra,'releaseDigest')){
        if(extra.releaseDigest)nextReceipt.releaseDigest=extra.releaseDigest;
        else delete nextReceipt.releaseDigest;
      }
      if(verify){
        console.log('Checking replacement server before committing the update...');
        await verify(root);
        nextReceipt.serverHash=hash(fs.readFileSync(checkedPath(root,'.next/standalone/server.js')));
      }
      ledger.save(root,nextReceipt);
    } catch (error) {
      recoverUpdate(root);
      throw error;
    }
    console.log('Updated to '+revision.slice(0,10)+'.');
    try { fs.rmSync(backup,{recursive:true,force:true}); }
    catch { console.warn('Previous build retained at '+backup); }
  } finally {
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => server.close(() => resolve()));
  }
}

async function installBundle(bundleDir, destination, prepare = build) {
  const dest = path.resolve(destination);
  if (dest === path.parse(dest).root || dest === os.homedir()) {
    throw Error('Choose a dedicated installation folder.');
  }
  const destStat = stat(dest);
  if (destStat && (destStat.isSymbolicLink() || !destStat.isDirectory())) {
    throw Error('Choose a non-linked installation directory.');
  }
  if (stat(path.join(dest, '.git'))) {
    throw Error('Cannot overwrite a Git checkout.');
  }
  const bundle = parseBundleInfo(bundleDir);
  if (!bundle) throw Error('Not a verified release bundle.');

  if (destStat && fs.realpathSync(dest) !== dest) {
    throw Error('Destination contains a symbolic link.');
  }

  const destReceipt = destStat ? ledger.read(dest) : null;
  const isInstalledManaged = Boolean(
    destReceipt &&
    destReceipt.sourceManifestHash &&
    destReceipt.components.some(c => c.id === 'workspace' && c.status === 'installed')
  );

  if (isInstalledManaged) {
    const stage = fs.mkdtempSync(path.join(path.dirname(dest), '.vezquill-bundle-'));
    try {
      for (const name of [...bundle.files.keys(), manifest]) {
        const src = checkedPath(bundleDir, name);
        const dst = checkedPath(stage, name);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(src, dst);
      }
      await update(dest, stage, bundle.revision, prepare, {releaseDigest:null});
      return { mode: 'updated', destination: dest, revision: bundle.revision, version: bundle.version };
    } finally {
      fs.rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
    }
  }

  const destReceiptFile = path.join(dest, '.vezquill-install.json');
  const destHadReceipt = Boolean(stat(destReceiptFile));
  fs.mkdirSync(dest, { recursive: true });
  const realDest = fs.realpathSync(dest);
  if (destReceipt?.sourceManifestHash) {
    inspect(realDest, destReceipt.sourceManifestHash);
  } else {
    for (const name of [...bundle.files.keys(), manifest]) {
      if (stat(checkedPath(realDest, name))) {
        throw Error('Destination already contains ' + name + '. Preserve your files or uninstall first.');
      }
    }
  }
  for (const name of [...bundle.files.keys(), manifest]) {
    const src = checkedPath(bundleDir, name);
    const dst = checkedPath(realDest, name);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
  const savedReceipt = ledger.read(realDest);
  const nextReceipt = {
    ...savedReceipt,
    root: realDest,
    revision: bundle.revision,
    sourceManifestHash: bundle.digest,
  };
  if (!destHadReceipt) {
    const bundleReceipt = ledger.readValidReceipt(bundleDir);
    const bundleNode = bundleReceipt?.components.find(item => item.id === 'node' && item.status === 'installed');
    if (bundleReceipt && bundleNode) {
      if (process.platform === 'darwin') {
        // The extracted archive may be on a different disk and can be deleted after setup.
        const source = ledger.assertOwned(bundleDir, bundleNode);
        const runtime = path.join(source, 'runtime');
        if (!stat(runtime)?.isDirectory() || !stat(path.join(runtime,'bin','node'))?.isFile()) throw Error('Missing private Mac runtime.');
        ledger.save(realDest, nextReceipt);
        const target = ledger.claim(realDest, 'node');
        fs.cpSync(runtime, path.join(target,'runtime'), {recursive:true, verbatimSymlinks:true, force:false, errorOnExist:true});
        ledger.complete(realDest, 'node');
        return { mode: 'copied', destination: realDest, revision: bundle.revision, version: bundle.version };
      }
      try {
        ledger.assertOwned(bundleDir, bundleNode);
        nextReceipt.id = bundleReceipt.id;
        nextReceipt.components = [bundleNode];
      } catch {
        // Leave destination ID independent if bundle node ownership verification fails.
      }
    }
  }
  ledger.save(realDest, nextReceipt);
  if (!destHadReceipt && nextReceipt.components.some(item => item.id === 'node')) {
    ledger.toolBase(realDest);
    const bundleReceiptFile = path.join(bundleDir, '.vezquill-install.json');
    if (path.resolve(bundleDir) !== path.resolve(realDest) && stat(bundleReceiptFile)?.isFile()) {
      fs.rmSync(bundleReceiptFile, { force: true });
    }
  }
  return { mode: 'copied', destination: realDest, revision: bundle.revision, version: bundle.version };
}

if (require.main===module) {
  update(path.resolve(process.argv[2]),path.resolve(__dirname,'..'),process.argv[3],undefined,{releaseDigest:null})
    .catch(error=>{console.error(error.message);process.exitCode=1;});
}
module.exports={verifyInstallation,verifyStartup,inspect,update,registerBundle,recoverUpdate,parseBundleInfo,installBundle};
