const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { selectEngine } = require('./select-engine.cjs');
const root = path.resolve(__dirname, '..');
const mode = process.argv[2];
if (!['dev', 'start'].includes(mode)) throw new Error('Choose dev or start.');
const port = process.env.VEZQUILL_PORT || '2303';
if (!/^\d+$/.test(port) || Number(port) < 1024 || Number(port) > 65535) throw new Error('Invalid local port.');
async function launch() {
let args = [require.resolve('next/dist/bin/next'), 'dev', '-H', '127.0.0.1', '-p', port];
if (mode === 'start') {
  const standalone = path.join(root, '.next', 'standalone');
  const server = path.join(standalone, 'server.js');
  if (!fs.existsSync(server)) throw new Error('Run npm run build before npm start.');
  fs.cpSync(path.join(root, 'public'), path.join(standalone, 'public'), { recursive: true });
  fs.cpSync(path.join(root, '.next', 'static'), path.join(standalone, '.next', 'static'), { recursive: true });
  args = [server];
}
await selectEngine();
const allowUninstall = mode === 'start' && process.platform === 'win32' && process.env.VEZQUILL_WINDOWS_LAUNCHER === '1';
const receipt=require('./install-ledger.cjs').read(root);
const managed=mode==='start' && Boolean(receipt.sourceManifestHash) && !fs.existsSync(path.join(root,'.git')) && receipt.components.some(item=>item.id==='workspace'&&item.status==='installed');
const toolPaths=[];
for(const item of receipt.components.filter(c=>c.kind==='directory')){
  try{toolPaths.push(require('./install-ledger.cjs').assertOwned(root,item));}catch{/* Missing or unmanaged component. */}
}
let maintenance;
let uninstallRequested = false;
const child = spawn(process.execPath, args, {
  cwd: root,
  stdio: allowUninstall || managed ? ['inherit','inherit','inherit','ipc'] : 'inherit', windowsHide: true,
  env: { ...process.env, VEZQUILL_REVISION:receipt.revision||"", VEZQUILL_TOOLS:JSON.stringify(toolPaths), VEZQUILL_MANAGED:managed?'1':'0', HOSTNAME: '127.0.0.1', PORT: port, VEZQUILL_PORT: port, VEZQUILL_DATA_DIR: process.env.VEZQUILL_DATA_DIR || root, VEZQUILL_INSTALL_ID: require('./install-ledger.cjs').read(root).id, VEZQUILL_SESSION_TOKEN: randomBytes(32).toString('hex'), VEZQUILL_RUN_ID: randomBytes(16).toString('hex'), VEZQUILL_SETUP_ACKNOWLEDGED: process.argv.includes('--setup-verified') ? '1' : '0' },
});
const stop=()=>child.kill();
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal,stop);
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('message', message => {
  if(maintenance || uninstallRequested)return;
  if(managed && message?.action==='maintain'){
    maintenance=message;
    setTimeout(()=>child.kill(),900);
    return;
  }
  if(!allowUninstall)return;
  if (message !== 'vezquill:open-uninstaller' || uninstallRequested) return;
  uninstallRequested = true;
  setTimeout(() => child.kill(), 750);
});
child.once('exit', async code => {
  for(const signal of ['SIGINT','SIGTERM']) process.off(signal,stop);
  if(maintenance){
    try{
      await require('./maintenance.cjs').maintain(root,maintenance.version);
      console.log('Maintenance complete. Restarting Vezquill on http://127.0.0.1:'+port+'/ ...');
      const next=spawn(process.execPath,[__filename,...process.argv.slice(2)],{
        cwd:root,stdio:'inherit',windowsHide:true,env:process.env,
      });
      const forward=()=>next.kill();
      for(const signal of ['SIGINT','SIGTERM']) process.once(signal,forward);
      next.once('error',error=>{
        for(const signal of ['SIGINT','SIGTERM']) process.off(signal,forward);
        console.error('Restart failed:',error.message);
        process.exit(1);
      });
      next.once('exit',nextCode=>{
        for(const signal of ['SIGINT','SIGTERM']) process.off(signal,forward);
        process.exit(nextCode??0);
      });
    }catch(error){console.error('Maintenance or restart failed:',error.message);process.exit(1);}
    return;
  }
  process.exitCode = uninstallRequested ? 42 : code || 0; });
}
launch().catch(error => { console.error(error.message); process.exitCode = 1; });
