const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { selectEngine } = require('./select-engine.cjs');
const { isPortAvailable } = require('./setup-core.cjs');
const root = path.resolve(__dirname, '..');
const mode = process.argv[2];
if (!['dev', 'start'].includes(mode)) throw new Error('Choose dev or start.');
const port = process.env.VEZQUILL_PORT || '2303';
if (!/^\d+$/.test(port) || Number(port) < 1024 || Number(port) > 65535) throw new Error('Invalid local port.');

function readGitRevision(repoRoot) {
  try {
    let gitDir = path.join(repoRoot, '.git');
    const st = fs.lstatSync(gitDir, { throwIfNoEntry: false });
    if (!st) return '';
    if (st.isFile()) {
      const pointer = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(gitDir, 'utf8'));
      if (!pointer) return '';
      gitDir = path.resolve(repoRoot, pointer[1].trim());
    } else if (!st.isDirectory()) {
      return '';
    }
    const head = fs.readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim();
    if (/^[a-f0-9]{40}$/.test(head)) return head;
    if (!head.startsWith('ref: ')) return '';
    const ref = head.slice(5).trim();
    if (!ref || ref.includes('..') || path.isAbsolute(ref) || !/^[A-Za-z0-9_./-]+$/.test(ref)) return '';
    const loose = path.join(gitDir, ref);
    if (fs.existsSync(loose)) {
      const sha = fs.readFileSync(loose, 'utf8').trim();
      if (/^[a-f0-9]{40}$/.test(sha)) return sha;
    }
    const packedPath = path.join(gitDir, 'packed-refs');
    if (fs.existsSync(packedPath)) {
      for (const line of fs.readFileSync(packedPath, 'utf8').split(/\r?\n/)) {
        if (!line || line.startsWith('#') || line.startsWith('^')) continue;
        const space = line.indexOf(' ');
        if (space === 40 && line.slice(41) === ref && /^[a-f0-9]{40}$/.test(line.slice(0, 40))) {
          return line.slice(0, 40);
        }
      }
    }
  } catch { /* Ignore unreadable git metadata. */ }
  return '';
}

function openServerLog(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const logFile = path.join(dataDir, '.vezquill-server.log');
  const st = fs.lstatSync(logFile, { throwIfNoEntry: false });
  if (st?.isSymbolicLink()) throw new Error('Refusing symlinked server log: ' + logFile);
  if (st?.isFile() && st.size > 512 * 1024) {
    const keepBytes = 128 * 1024;
    const fd = fs.openSync(logFile, 'r');
    try {
      const buf = Buffer.alloc(keepBytes);
      const read = fs.readSync(fd, buf, 0, keepBytes, st.size - keepBytes);
      fs.writeFileSync(logFile, Buffer.concat([Buffer.from('--- log rotated ---\n'), buf.subarray(0, read)]), { mode: 0o600 });
    } finally { fs.closeSync(fd); }
  }
  return fs.openSync(logFile, 'a', 0o600);
}

async function spawnDetachedSupervisor() {
  if (mode !== 'start') throw new Error('--detached is only supported with start.');
  const server = path.join(root, '.next', 'standalone', 'server.js');
  if (!fs.existsSync(server)) throw new Error('Run npm run build before npm start.');
  if (!await isPortAvailable(Number(port))) {
    throw new Error(`Port ${port} is already in use. Stop the existing server or choose VEZQUILL_PORT.`);
  }
  const dataDir = process.env.VEZQUILL_DATA_DIR || root;
  const logFd = openServerLog(dataDir);
  try {
    const childArgs = [__filename, ...process.argv.slice(2).filter(arg => arg !== '--detached'), '--supervisor'];
    const supervisor = spawn(process.execPath, childArgs, {
      cwd: root,
      detached: true,
      windowsHide: true,
      stdio: ['ignore', logFd, logFd],
      env: process.env,
    });
    await new Promise((resolve, reject) => {
      supervisor.once('spawn', resolve);
      supervisor.once('error', reject);
    });
    supervisor.unref();
  } finally {
    fs.closeSync(logFd);
  }
}

async function launch() {
  const isSupervisor = process.argv.includes('--supervisor');
  const detached = process.argv.includes('--detached') && !isSupervisor;
  if (detached) {
    await spawnDetachedSupervisor();
    return;
  }

  let args = mode === 'start' ? [] : [require.resolve('next/dist/bin/next'), 'dev', '-H', '127.0.0.1', '-p', port];
  if (mode === 'start') {
    const record=require('./install-ledger.cjs').read(root);
    try {
      require('./update-source.cjs').verifyInstallation(root,record);
    } catch(error){
      throw Error('Installation verification failed. '+error.message+' Preserve local edits and rerun setup from a trusted release.');
    }
    const standalone = path.join(root, '.next', 'standalone');
    const server = path.join(standalone, 'server.js');
    if (!fs.existsSync(server)) throw new Error('Run npm run build before npm start.');
    fs.cpSync(path.join(root, 'public'), path.join(standalone, 'public'), { recursive: true });
    fs.cpSync(path.join(root, '.next', 'static'), path.join(standalone, '.next', 'static'), { recursive: true });
    args = [server];
  }
  await selectEngine();
  const idleShutdown = mode === 'start' && process.argv.includes('--idle-shutdown');
  const windowsUninstall = mode === 'start' && process.platform === 'win32' && process.env.VEZQUILL_WINDOWS_LAUNCHER === '1';
  const receipt = require('./install-ledger.cjs').read(root);
  const managed = mode === 'start' && Boolean(receipt.sourceManifestHash) && !fs.existsSync(path.join(root, '.git')) && receipt.components.some(item => item.id === 'workspace' && item.status === 'installed');
  const macUninstall = managed && process.platform === 'darwin' && fs.existsSync(path.join(root,'Vezquill Uninstall.command'));
  const allowUninstall = windowsUninstall || macUninstall;
  const allowStopServer = mode === 'start' && (isSupervisor || idleShutdown || allowUninstall || managed || process.argv.includes('--allow-stop'));
  const useIpc = allowUninstall || managed || allowStopServer;
  const toolPaths = [];
  for (const item of receipt.components.filter(c => c.kind === 'directory')) {
    try { toolPaths.push(require('./install-ledger.cjs').assertOwned(root, item)); } catch { /* Missing or unmanaged component. */ }
  }
  let maintenance;
  let uninstallRequested = false;
  let shutdownRequested = false;
  const child = spawn(process.execPath, args, {
    cwd: root,
    stdio: useIpc ? [isSupervisor ? 'ignore' : 'inherit', 'inherit', 'inherit', 'ipc'] : 'inherit',
    windowsHide: true,
    env: {
      ...process.env,
      VEZQUILL_REVISION: receipt.revision || readGitRevision(root),
      VEZQUILL_ASSET_DIGEST: receipt.releaseDigest || '',
      VEZQUILL_TOOLS: JSON.stringify(toolPaths),
      VEZQUILL_MAC_LAUNCHER: macUninstall ? '1' : '0',
      VEZQUILL_MANAGED: managed ? '1' : '0',
      VEZQUILL_CAN_STOP_SERVER: allowStopServer ? '1' : '0',
      VEZQUILL_IDLE_SHUTDOWN: idleShutdown ? '1' : '0',
      HOSTNAME: '127.0.0.1',
      PORT: port,
      VEZQUILL_PORT: port,
      VEZQUILL_APP_ROOT: root,
      VEZQUILL_DATA_DIR: process.env.VEZQUILL_DATA_DIR || root,
      VEZQUILL_INSTALL_ID: require('./install-ledger.cjs').read(root).id,
      VEZQUILL_SESSION_TOKEN: randomBytes(32).toString('hex'),
      VEZQUILL_RUN_ID: randomBytes(16).toString('hex'),
      VEZQUILL_SETUP_ACKNOWLEDGED: process.argv.includes('--setup-verified') ? '1' : '0',
    },
  });
  const stop = () => child.kill();
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
  child.on('error', error => { console.error(error.message); process.exitCode = 1; });
  child.on('message', message => {
    if (maintenance || uninstallRequested || shutdownRequested) return;
    if (managed && message?.action === 'maintain') {
      maintenance = message;
      setTimeout(() => child.kill(), 900);
      return;
    }
    if (allowStopServer && message?.action === 'shutdown') {
      shutdownRequested = true;
      console.log('[vezquill] Shutdown requested from web UI.');
      setTimeout(() => child.kill(), 300);
      return;
    }
    if (idleShutdown && message?.action === 'idle-shutdown') {
      shutdownRequested = true;
      console.log('[vezquill] Idle auto-shutdown triggered (no open tabs or active jobs).');
      setTimeout(() => child.kill(), 150);
      return;
    }
    if (!allowUninstall) return;
    if (message !== 'vezquill:open-uninstaller' || uninstallRequested) return;
    uninstallRequested = true;
    setTimeout(() => child.kill(), 750);
  });
  child.once('exit', async code => {
    for (const signal of ['SIGINT', 'SIGTERM']) process.off(signal, stop);
    if (maintenance) {
      let nextEnv = { ...process.env };
      delete nextEnv.VEZQUILL_UPDATE_ERROR;
      try {
        await require('./maintenance.cjs').maintain(root, maintenance.version, maintenance.targetRevision);
        console.log('Maintenance complete. Restarting Vezquill on http://127.0.0.1:' + port + '/ ...');
      } catch (error) {
        const rawMsg = (error && error.message ? error.message : String(error || 'Maintenance failed'));
        const cleanMsg = rawMsg
          .replace(/[\r\n\t]+/g, ' ')
          .replace(/[A-Za-z]:\\[^\s'"]+/g, '[path]')
          .replace(/\/(?:Users|home|private|var|tmp|etc|usr|opt)\/[^\s'"]+/g, '[path]')
          .replace(/(https?:\/\/)([^/\s@]+@)?([^\s?#]+)(\?[^\s]*)?/gi, '$1$3')
          .trim()
          .slice(0, 300) || 'Update failed. Check the local server log for details.';
        console.error('Maintenance or restart failed:', cleanMsg);
        nextEnv.VEZQUILL_UPDATE_ERROR = cleanMsg;
        if (!isSupervisor && require('./install-ledger.cjs').read(root).pendingUpdate) { process.exit(1); return; }
      }
      if (isSupervisor) {
        const next = spawn(process.execPath, [__filename, ...process.argv.slice(2)], {
          cwd: root, detached: true, stdio: 'inherit', windowsHide: true, env: nextEnv,
        });
        next.once('error', error => { console.error('Restart failed:', error.message); process.exit(1); });
        next.once('spawn', () => { next.unref(); process.exit(0); });
        return;
      }
      const next = spawn(process.execPath, [__filename, ...process.argv.slice(2)], {
        cwd: root, stdio: 'inherit', windowsHide: true, env: nextEnv,
      });
      const forward = () => next.kill();
      for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, forward);
      next.once('error', error => {
        for (const signal of ['SIGINT', 'SIGTERM']) process.off(signal, forward);
        console.error('Restart failed:', error.message);
        process.exit(1);
      });
      next.once('exit', nextCode => {
        for (const signal of ['SIGINT', 'SIGTERM']) process.off(signal, forward);
        process.exit(nextCode ?? 0);
      });
      return;
    }
    if (uninstallRequested) {
      if (macUninstall) {
        try {
          require('node:child_process').execFileSync('/usr/bin/open', ['-a','Terminal',path.join(root,'Vezquill Uninstall.command')]);
        } catch (error) {
          console.error('Open Vezquill Uninstall.command in Finder to continue.', error.message);
          process.exitCode = 1;
        }
        return;
      }
      if (isSupervisor && process.platform === 'win32') {
        const uninstallScript = path.join(root, 'scripts', 'uninstall-windows.ps1');
        const psExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
        try {
          const launcher = spawn(psExe, [
            '-NoProfile', '-WindowStyle', 'Hidden', '-Command',
            "$quoted = '\"' + $env:VQ_UNINSTALL.Replace('\"','') + '\"'; Start-Process -FilePath $env:VQ_PS -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',$quoted)"
          ], { cwd: root, detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, VQ_UNINSTALL: uninstallScript, VQ_PS: psExe } });
          launcher.unref();
        } catch (error) { console.error('Could not open uninstaller window:', error.message); }
        process.exitCode = 0;
        return;
      }
      process.exitCode = 42;
      return;
    }
    process.exitCode = shutdownRequested ? 0 : code || 0;
  });
}
launch().catch(error => { console.error(error.message); process.exitCode = 1; });
