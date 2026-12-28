import {readRequestText} from './request-limits';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { unzipSync } from 'fflate';
import { redactAIError } from './ai-providers';
import { sanitizedChildEnv } from './vezquill-environment';

const CRAWL4AI_DOCKER_IMAGE = 'unclecode/crawl4ai:0.9.6@sha256:4603d7c4d69769673dfa1214fa9abbcac2a874d4d9af07d784782af528b65c68';
const UV_RELEASE_PREFIX = 'https://github.com/astral-sh/uv/releases/download/';
const MAX_UV_DOWNLOAD_BYTES = 100 * 1024 * 1024;

const execFileAsync = promisify(execFile);

export type Crawl4AIProgressEvent =
  | {
      type: 'progress';
      stage: string;
      stepIndex: number;
      totalSteps: number;
      percent: number;
      downloadedBytes?: number;
      totalBytes?: number;
      message: string;
    }
  | { type: 'log'; line: string }
  | {
      type: 'done';
      result: {
        mode: 'local' | 'docker';
        endpoint: string;
        token?: string;
        installDir?: string;
        message: string;
      };
    }
  | {
      type: 'error';
      code?: 'REBOOT_REQUIRED' | 'DOCKER_ONBOARDING' | 'UNSUPPORTED' | 'CANCELLED' | 'FAILED';
      message: string;
    };

export type Crawl4AIStatus = {
  platform: NodeJS.Platform;
  arch: string;
  bridgeEndpoint: string;
  dockerEndpoint: string;
  privateInstall: {
    installed: boolean;
    dir: string | null;
    uvReady: boolean;
    pythonReady: boolean;
    venvReady: boolean;
    crawl4aiReady: boolean;
  };
  bridge: {
    running: boolean;
    pid: number | null;
    healthy: boolean;
    hasSavedToken: boolean;
  };
  wsl: {
    supported: boolean;
    available: boolean;
    defaultVersion: number | null;
    needsInstall: boolean;
    summary: string;
  };
  docker: {
    installed: boolean;
    running: boolean;
    desktopPath: string | null;
    version: string | null;
    containerExists: boolean;
    containerRunning: boolean;
    healthy: boolean;
    error: string | null;
  };
};

type LedgerModule = {
  read: (root: string) => { id: string; root: string; components: Array<{ id: string; kind: string; path?: string; status: string }> };
  claim: (root: string, id: string) => string;
  complete: (root: string, id: string, extra?: Record<string, unknown>) => void;
  assertOwned: (root: string, item: { id: string; kind: string; path?: string }) => string;
  forget: (root: string, id: string) => void;
  toolBase: (root: string) => string;
};

let ledgerMod: LedgerModule | null = null;
function loadLedger(): LedgerModule {
  if (ledgerMod) return ledgerMod;
  const appRoot = resolveAppRoot();
  const req = createRequire(path.join(appRoot, 'package.json'));
  const ledgerPath = path.join(appRoot, 'scripts', 'install-ledger.cjs');
  ledgerMod = req(/*turbopackIgnore: true*/ ledgerPath) as LedgerModule;
  return ledgerMod;
}

export function resolveAppRoot(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.env.VEZQUILL_APP_ROOT || process.cwd());
}

function getManagedCrawlDir(createIfMissing: boolean): string | null {
  const customHome = process.env.VEZQUILL_CRAWL4AI_HOME?.trim();
  if (customHome) {
    const dir = path.resolve(customHome);
    if (createIfMissing) {
      fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
    }
    return fs.existsSync(/*turbopackIgnore: true*/ dir) || createIfMissing ? dir : null;
  }
  const appRoot = resolveAppRoot();
  const ledger = loadLedger();
  const receipt = ledger.read(appRoot);
  const existing = receipt.components.find(item => item.id === 'crawl4ai' && item.kind === 'directory');
  if (existing?.path) {
    try {
      return ledger.assertOwned(appRoot, existing);
    } catch {
      return null;
    }
  }
  if (!createIfMissing) {
    const candidate = path.join(ledger.toolBase(appRoot), 'crawl4ai');
    return fs.existsSync(/*turbopackIgnore: true*/ candidate) ? candidate : null;
  }
  return ledger.claim(appRoot, 'crawl4ai');
}

function uvAssetForHost(): string {
  const { platform, arch } = process;
  if (platform === 'win32') {
    return arch === 'arm64' ? 'uv-aarch64-pc-windows-msvc.zip' : 'uv-x86_64-pc-windows-msvc.zip';
  }
  if (platform === 'darwin') {
    return arch === 'arm64' ? 'uv-aarch64-apple-darwin.tar.gz' : 'uv-x86_64-apple-darwin.tar.gz';
  }
  if (platform === 'linux') {
    return arch === 'arm64' ? 'uv-aarch64-unknown-linux-gnu.tar.gz' : 'uv-x86_64-unknown-linux-gnu.tar.gz';
  }
  throw new Error(`Unsupported platform for automated Crawl4AI install: ${platform}/${arch}`);
}

function venvPaths(dir: string) {
  const binDir = path.join(dir, 'bin');
  const venvDir = path.join(dir, 'venv');
  const pythonDir = path.join(dir, 'python');
  const browsersDir = path.join(dir, 'browsers');
  const uvCacheDir = path.join(dir, 'uv-cache');
  const uvBin = path.join(binDir, process.platform === 'win32' ? 'uv.exe' : 'uv');
  const venvPython = path.join(venvDir, process.platform === 'win32' ? 'Scripts' : 'bin', process.platform === 'win32' ? 'python.exe' : 'python');
  return {
    binDir,
    venvDir,
    pythonDir,
    browsersDir,
    uvCacheDir,
    uvBin,
    venvPython,
    tokenFile: path.join(dir, 'bridge.token'),
    pidFile: path.join(dir, 'bridge.pid'),
    markerFile: path.join(dir, 'crawl4ai.ready.json'),
  };
}

function sanitizedSubprocessEnv(dir: string): NodeJS.ProcessEnv {
  const paths = venvPaths(dir);
  return sanitizedChildEnv({
    UV_PYTHON_INSTALL_DIR: paths.pythonDir,
    UV_CACHE_DIR: paths.uvCacheDir,
    UV_NO_CONFIG: '1',
    PLAYWRIGHT_BROWSERS_PATH: paths.browsersDir,
    PYTHONUTF8: '1',
    PYTHONDONTWRITEBYTECODE: '1',
  });
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readBridgePid(pidFile: string): number | null {
  try {
    const st = fs.lstatSync(/*turbopackIgnore: true*/ pidFile, { throwIfNoEntry: false });
    if (!st?.isFile() || st.isSymbolicLink()) return null;
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ pidFile, 'utf8').trim();
    if (!raw) return null;
    let pid: number;
    if (raw.startsWith('{')) {
      const parsed = JSON.parse(raw) as { pid?: unknown };
      pid = typeof parsed.pid === 'number' ? parsed.pid : Number.NaN;
    } else {
      pid = Number(raw);
    }
    return Number.isInteger(pid) && pid > 1 && pid !== process.pid ? pid : null;
  } catch {
    return null;
  }
}

function writeBridgePid(pidFile: string, pid: number): void {
  if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) return;
  const st = fs.lstatSync(/*turbopackIgnore: true*/ pidFile, { throwIfNoEntry: false });
  if (st?.isSymbolicLink()) throw new Error('Refusing symlinked bridge PID file.');
  const tmp = `${pidFile}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(/*turbopackIgnore: true*/ tmp, JSON.stringify({ pid, startedAt: new Date().toISOString() }), { mode: 0o600, flag: 'wx' });
    fs.renameSync(/*turbopackIgnore: true*/ tmp, pidFile);
  } finally {
    fs.rmSync(/*turbopackIgnore: true*/ tmp, { force: true });
  }
}

async function isBridgeProcess(pid: number): Promise<boolean> {
  if (!isPidAlive(pid)) return false;
  try {
    if (process.platform === 'win32') {
      const shell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const { stdout } = await execFileAsync(
        shell,
        ['-NoProfile', '-NonInteractive', '-Command', "(Get-CimInstance Win32_Process -Filter ('ProcessId=' + $env:VQ_PID)).CommandLine"],
        { timeout: 3000, windowsHide: true, env: sanitizedChildEnv({ VQ_PID: String(pid) }) }
      );
      return stdout.includes('crawl4ai-bridge.py');
    }
    if (process.platform === 'linux') {
      const procPath = `/proc/${pid}/cmdline`;
      if (fs.existsSync(procPath)) {
        return fs.readFileSync(procPath, 'utf8').replaceAll('\0', ' ').includes('crawl4ai-bridge.py');
      }
    }
    const { stdout } = await execFileAsync('/bin/ps', ['-p', String(pid), '-o', 'command='], {
      timeout: 3000,
      windowsHide: true,
      env: sanitizedChildEnv(),
    });
    return stdout.includes('crawl4ai-bridge.py');
  } catch {
    return false;
  }
}

function readTokenFile(tokenFile: string): string {
  try {
    const st = fs.lstatSync(/*turbopackIgnore: true*/ tokenFile, { throwIfNoEntry: false });
    if (st?.isFile() && !st.isSymbolicLink()) {
      return fs.readFileSync(/*turbopackIgnore: true*/ tokenFile, 'utf8').trim();
    }
  } catch { /* Unreadable or absent token file. */ }
  return '';
}

function writeTokenFile(tokenFile: string, token: string): void {
  const tmp = `${tokenFile}.${randomBytes(6).toString('hex')}.tmp`;
  if(fs.lstatSync(/*turbopackIgnore: true*/ tokenFile,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('Invalid token file.');
  fs.writeFileSync(/*turbopackIgnore: true*/ tmp, token, { mode: 0o600, flag: 'wx' });
  try { fs.renameSync(/*turbopackIgnore: true*/ tmp, tokenFile); } finally {fs.rmSync(/*turbopackIgnore: true*/ tmp,{force:true});}
}

async function probeLoopbackHealth(url: string, token?: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(1800),
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function inspectWsl(): Promise<Crawl4AIStatus['wsl']> {
  if (process.platform !== 'win32') {
    return { supported: false, available: false, defaultVersion: null, needsInstall: false, summary: '' };
  }
  const wslExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wsl.exe');
  if (!fs.existsSync(/*turbopackIgnore: true*/ wslExe)) {
    return { supported: true, available: false, defaultVersion: null, needsInstall: true, summary: 'wsl.exe not found' };
  }
  try {
    const { stdout, stderr } = await execFileAsync(wslExe, ['--status'], {
      timeout: 4500,
      windowsHide: true,
      env: sanitizedChildEnv({ WSL_UTF8: '1' }),
    });
    const combined = `${stdout}\n${stderr}`.replaceAll('\0', '').trim();
    const matchVer = /Default Version:\s*(\d+)/i.exec(combined);
    const defaultVersion = matchVer ? Number(matchVer[1]) : 2;
    const needsInstall = /not installed|enable the "Virtual Machine Platform"|wsl\.exe --install/i.test(combined);
    return {
      supported: true,
      available: !needsInstall,
      defaultVersion: Number.isFinite(defaultVersion) ? defaultVersion : null,
      needsInstall,
      summary: combined.split(/\r?\n/).slice(0, 3).join(' · ').slice(0, 240),
    };
  } catch (err) {
    const text = String((err as { stdout?: string; stderr?: string; message?: string }).stdout || (err as Error).message || '')
      .replaceAll('\0', '')
      .trim();
    return {
      supported: true,
      available: false,
      defaultVersion: null,
      needsInstall: true,
      summary: text.split(/\r?\n/).slice(0, 2).join(' · ').slice(0, 240) || 'WSL2 not configured yet.',
    };
  }
}

function findDockerExecutable(): { cli: string | null; desktopPath: string | null } {
  const desktopCandidates =
    process.platform === 'win32'
      ? [
          path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Docker', 'Docker', 'Docker Desktop.exe'),
          path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Docker', 'Docker', 'Docker Desktop.exe'),
        ]
      : process.platform === 'darwin'
      ? ['/Applications/Docker.app/Contents/MacOS/Docker Desktop.app/Contents/MacOS/Docker Desktop', '/Applications/Docker.app']
      : ['/usr/bin/docker-desktop', '/opt/docker-desktop/bin/docker-desktop'];

  const desktopPath = desktopCandidates.find(candidate => fs.existsSync(/*turbopackIgnore: true*/ candidate)) || null;
  const cliCandidates =
    process.platform === 'win32'
      ? [
          path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Docker', 'Docker', 'resources', 'bin', 'docker.exe'),
          'docker.exe',
        ]
      : ['/usr/local/bin/docker', '/opt/homebrew/bin/docker', '/usr/bin/docker', 'docker'];

  const resolvedCli = cliCandidates.find(c => !path.isAbsolute(c) || fs.existsSync(/*turbopackIgnore: true*/ c)) || null;
  return { cli: resolvedCli, desktopPath };
}

async function inspectDocker(): Promise<Crawl4AIStatus['docker']> {
  const { cli, desktopPath } = findDockerExecutable();
  const dockerEndpoint = 'http://127.0.0.1:11235';
  if (!cli && !desktopPath) {
    return {
      installed: false,
      running: false,
      desktopPath: null,
      version: null,
      containerExists: false,
      containerRunning: false,
      healthy: false,
      error: null,
    };
  }
  const bin = cli || 'docker';
  let version: string | null = null;
  let installed = Boolean(desktopPath);
  try {
    const v = await execFileAsync(bin, ['--version'], { timeout: 3500, windowsHide: true, env: sanitizedChildEnv() });
    version = v.stdout.trim().slice(0, 120);
    installed = true;
  } catch {
    if (!desktopPath) {
      return {
        installed: false,
        running: false,
        desktopPath: null,
        version: null,
        containerExists: false,
        containerRunning: false,
        healthy: false,
        error: null,
      };
    }
  }

  let running = false;
  let error: string | null = null;
  try {
    await execFileAsync(bin, ['info', '--format', '{{.ServerVersion}}'], { timeout: 4500, windowsHide: true, env: sanitizedChildEnv() });
    running = true;
  } catch (err) {
    error = ((err as { stderr?: string; message?: string }).stderr || (err as Error).message || 'Docker daemon is not running').split(/\r?\n/)[0].slice(0, 220);
  }

  let containerExists = false;
  let containerRunning = false;
  if (running) {
    try {
      const ps = await execFileAsync(bin, ['ps', '-a', '--filter', 'name=^vezquill-crawl4ai$', '--format', '{{.State}}'], {
        timeout: 3500,
        windowsHide: true,
        env: sanitizedChildEnv(),
      });
      const state = ps.stdout.trim().toLowerCase();
      containerExists = Boolean(state);
      containerRunning = state === 'running';
    } catch { /* Ignore ps check error. */ }
  }
  // Crawl4AI v0.9+ exposes /health publicly without bearer auth (all crawl/md endpoints still require CRAWL4AI_API_TOKEN).
  const healthy = containerRunning ? await probeLoopbackHealth(`${dockerEndpoint}/health`) : false;
  return {
    installed,
    running,
    desktopPath,
    version,
    containerExists,
    containerRunning,
    healthy,
    error,
  };
}

export async function getCrawl4AIStatus(): Promise<Crawl4AIStatus> {
  const dir = getManagedCrawlDir(false);
  const bridgeEndpoint = 'http://127.0.0.1:8769';
  let uvReady = false;
  let pythonReady = false;
  let venvReady = false;
  let crawl4aiReady = false;
  let pid: number | null = null;
  let running = false;
  let healthy = false;
  let hasSavedToken = false;

  if (dir) {
    const p = venvPaths(dir);
    uvReady = fs.existsSync(/*turbopackIgnore: true*/ p.uvBin);
    pythonReady = fs.existsSync(/*turbopackIgnore: true*/ p.pythonDir) && fs.readdirSync(/*turbopackIgnore: true*/ p.pythonDir).length > 0;
    venvReady = fs.existsSync(/*turbopackIgnore: true*/ p.venvPython);
    crawl4aiReady = venvReady && fs.existsSync(/*turbopackIgnore: true*/ p.markerFile);
    const savedToken = readTokenFile(p.tokenFile);
    hasSavedToken = savedToken.length >= 24;
    const parsedPid = readBridgePid(p.pidFile);
    if (parsedPid && await isBridgeProcess(parsedPid)) {
      pid = parsedPid;
      running = true;
    }
    if (running && savedToken) {
      healthy = await probeLoopbackHealth(`${bridgeEndpoint}/health`, savedToken);
    }
  }

  const [wsl, docker] = await Promise.all([inspectWsl(), inspectDocker()]);
  return {
    platform: process.platform,
    arch: process.arch,
    bridgeEndpoint,
    dockerEndpoint: 'http://127.0.0.1:11235',
    privateInstall: {
      installed: crawl4aiReady,
      dir,
      uvReady,
      pythonReady,
      venvReady,
      crawl4aiReady,
    },
    bridge: { running, pid, healthy, hasSavedToken },
    wsl,
    docker,
  };
}

async function runLoggedCommand(
  cmd: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; signal?: AbortSignal },
  onLine: (line: string) => void,
  secrets: string[] = []
): Promise<{ exitCode: number; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: options.cwd,
      env: options.env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let buffer = '';
    const flushLines = (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      output = (output + text).slice(-262144);
      buffer += text;
      const parts = buffer.split(/\r?\n|\r/);
      buffer = parts.pop() || '';
      for (const raw of parts) {
        const clean = redactAIError(raw.trim(), secrets);
        if (clean) onLine(clean);
      }
    };
    const abortHandler = () => {
      try { child.kill(); } catch { /* Already stopped. */ }
    };
    if (options.signal) {
      if (options.signal.aborted) abortHandler();
      else options.signal.addEventListener('abort', abortHandler, { once: true });
    }
    child.stdout?.on('data', flushLines);
    child.stderr?.on('data', flushLines);
    child.once('error', err => {
      options.signal?.removeEventListener('abort', abortHandler);
      reject(err);
    });
    child.once('close', code => {
      options.signal?.removeEventListener('abort', abortHandler);
      if (buffer.trim()) {
        const clean = redactAIError(buffer.trim(), secrets);
        if (clean) onLine(clean);
      }
      resolve({ exitCode: code ?? 1, output });
    });
  });
}

async function downloadUv(dir: string, signal: AbortSignal, emit: (ev: Crawl4AIProgressEvent) => void): Promise<string> {
  const paths = venvPaths(dir);
  fs.mkdirSync(/*turbopackIgnore: true*/ paths.binDir, { recursive: true });
  const assetName = uvAssetForHost();

  emit({
    type: 'progress',
    stage: 'runtime',
    stepIndex: 0,
    totalSteps: 4,
    percent: 4,
    message: `Fetching release metadata for ${assetName}…`,
  });

  const relRes = await fetch('https://api.github.com/repos/astral-sh/uv/releases/latest', {
    redirect: 'error',
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Vezquill-Crawl4AI-Setup' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!relRes.ok) throw new Error(`Could not resolve Astral uv release (${relRes.status}).`);
  const relData = (await relRes.json()) as { tag_name?: string; assets?: Array<{ name: string; browser_download_url: string }> };
  const archiveAsset = relData.assets?.find(a => a.name === assetName);
  const shaAsset = relData.assets?.find(a => a.name === `${assetName}.sha256`);
  if (!archiveAsset || !shaAsset) throw new Error(`Release missing expected asset ${assetName}.`);
  if (
    typeof archiveAsset.browser_download_url !== 'string' ||
    typeof shaAsset.browser_download_url !== 'string' ||
    !archiveAsset.browser_download_url.startsWith(UV_RELEASE_PREFIX) ||
    !shaAsset.browser_download_url.startsWith(UV_RELEASE_PREFIX)
  ) {
    throw new Error('Unexpected uv release asset download URL.');
  }

  const shaRes = await fetch(shaAsset.browser_download_url, {
    headers: { 'User-Agent': 'Vezquill-Crawl4AI-Setup' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!shaRes.url.startsWith('https:') || !shaRes.ok) throw new Error(`Failed to fetch SHA-256 checksum for ${assetName}.`);
  const expectedSha = (await readRequestText(shaRes,4096)).trim().split(/\s+/)[0].toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expectedSha)) throw new Error('Invalid SHA-256 checksum returned for uv.');

  const binRes = await fetch(archiveAsset.browser_download_url, {
    headers: { 'User-Agent': 'Vezquill-Crawl4AI-Setup' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
  });
  if (!binRes.url.startsWith('https:') || !binRes.ok || !binRes.body) throw new Error(`Download failed for ${assetName} (${binRes.status}).`);

  const totalBytes = Number(binRes.headers.get('content-length') || '0') || undefined;
  if (totalBytes && totalBytes > MAX_UV_DOWNLOAD_BYTES) {
    throw new Error('uv archive exceeds the 100 MB download limit.');
  }
  const archivePath = path.join(dir, assetName);
  const hash = createHash('sha256');
  const chunks: Buffer[] = [];
  let downloadedBytes = 0;
  let lastEmit = 0;

  const reader = binRes.body.getReader();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const buf = Buffer.from(value);
    downloadedBytes += buf.length;
    if (downloadedBytes > MAX_UV_DOWNLOAD_BYTES) {
      await reader.cancel();
      throw new Error('uv archive exceeds the 100 MB download limit.');
    }
    chunks.push(buf);
    hash.update(buf);
    const now = Date.now();
    if (now - lastEmit >= 120) {
      lastEmit = now;
      const pct = totalBytes ? Math.min(22, 6 + Math.round((downloadedBytes / totalBytes) * 16)) : 14;
      emit({
        type: 'progress',
        stage: 'runtime',
        stepIndex: 0,
        totalSteps: 4,
        percent: pct,
        downloadedBytes,
        totalBytes,
        message: `Downloading private runtime helper (${relData.tag_name || 'latest'})…`,
      });
    }
  }

  const archiveBuf = Buffer.concat(chunks);
  if (hash.digest('hex') !== expectedSha) throw new Error('SHA-256 verification failed for downloaded uv archive.');
  fs.writeFileSync(/*turbopackIgnore: true*/ archivePath, archiveBuf);

  const extractTmp = path.join(dir, 'uv-extract');
  fs.rmSync(/*turbopackIgnore: true*/ extractTmp, { recursive: true, force: true });
  fs.mkdirSync(/*turbopackIgnore: true*/ extractTmp, { recursive: true });
  try {
    if (assetName.endsWith('.zip')) {
      const targetName = process.platform === 'win32' ? 'uv.exe' : 'uv';
      let entryCount = 0;
      let totalExpanded = 0;
      const unzipped = unzipSync(new Uint8Array(archiveBuf), {
        filter(entry) {
          if (++entryCount > 64) throw new Error('uv archive contains too many entries.');
          totalExpanded += entry.originalSize;
          if (entry.originalSize > MAX_UV_DOWNLOAD_BYTES || totalExpanded > 150 * 1024 * 1024) {
            throw new Error('uv archive exceeds expanded size limit.');
          }
          return path.posix.basename(entry.name) === targetName;
        },
      });
      const entryKey = Object.keys(unzipped).find(k => path.posix.basename(k) === targetName);
      if (!entryKey) throw new Error(`Archive missing ${targetName}.`);
      if (unzipped[entryKey].byteLength > MAX_UV_DOWNLOAD_BYTES) throw new Error('uv binary exceeds size limit.');
      fs.writeFileSync(/*turbopackIgnore: true*/ paths.uvBin, Buffer.from(unzipped[entryKey]));
    } else {
      const listing=await execFileAsync('/usr/bin/tar',['-tvf',archivePath],{timeout:20000,env:sanitizedChildEnv()});
      if(listing.stdout.trim().split(/\r?\n/).some(line=>!/^[-d]/.test(line)||/\s\/|(?:\s|\/)\.\.(?:\/|$)/.test(line)))throw Error('Unsafe uv archive.');
      await execFileAsync('/usr/bin/tar', ['--no-same-owner', '--no-same-permissions', '-xzf', archivePath, '-C', extractTmp], { timeout: 20000, windowsHide: true, env: sanitizedChildEnv() });
      const stack = [extractTmp];
      let found: string | null = null;
      while (stack.length && !found) {
        const cur = stack.pop()!;
        for (const ent of fs.readdirSync(/*turbopackIgnore: true*/ cur, { withFileTypes: true })) {
          const full = path.join(cur, ent.name);
          if (ent.isDirectory()) stack.push(full);
          else if (ent.isFile() && ent.name === 'uv') found = full;
        }
      }
      if (!found) throw new Error('Extracted tarball did not contain uv binary.');
      fs.copyFileSync(/*turbopackIgnore: true*/ found, paths.uvBin);
      fs.chmodSync(/*turbopackIgnore: true*/ paths.uvBin, 0o755);
    }
  } finally {
    fs.rmSync(/*turbopackIgnore: true*/ extractTmp, { recursive: true, force: true });
    fs.rmSync(/*turbopackIgnore: true*/ archivePath, { force: true });
  }
  return paths.uvBin;
}

export async function startPrivateBridge(explicitToken?: string): Promise<{ endpoint: string; token: string; pid: number }> {
  const dir = getManagedCrawlDir(false);
  if (!dir) throw new Error('Private Crawl4AI runtime is not installed yet.');
  const paths = venvPaths(dir);
  if (!fs.existsSync(/*turbopackIgnore: true*/ paths.venvPython)) {
    throw new Error('Private Python virtual environment is missing. Run Install & Start Locally.');
  }

  let token = explicitToken?.trim() || readTokenFile(paths.tokenFile);
  if (token.length < 24) {
    token = randomBytes(24).toString('base64url');
  }
  writeTokenFile(paths.tokenFile, token);

  const endpoint = 'http://127.0.0.1:8769';
  if (await probeLoopbackHealth(`${endpoint}/health`, token)) {
    const pid = readBridgePid(paths.pidFile) || 0;
    return { endpoint, token, pid };
  }

  const oldPid = readBridgePid(paths.pidFile);
  if (oldPid && await isBridgeProcess(oldPid)) {
    try { process.kill(oldPid); } catch { /* Ignore dead handle. */ }
    await new Promise(resolve => setTimeout(resolve, 180));
  }

  const bridgeScript = path.join(resolveAppRoot(), 'scripts', 'crawl4ai-bridge.py');
  if (!fs.existsSync(/*turbopackIgnore: true*/ bridgeScript)) {
    throw new Error('Bundled scripts/crawl4ai-bridge.py not found in application directory.');
  }

  const env = sanitizedSubprocessEnv(dir);
  env.VEZQUILL_CRAWL_TOKEN = token;

  const child = spawn(paths.venvPython, ['-B', bridgeScript, '--port', '8769'], {
    cwd: dir,
    env,
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
  });
  await new Promise<void>((resolve, reject) => {
    child.once('spawn', () => resolve());
    child.once('error', err => reject(err));
  });
  if (child.pid) {
    writeBridgePid(paths.pidFile, child.pid);
  }
  child.unref();

  for (let i = 0; i < 30; i++) {
    if (await probeLoopbackHealth(`${endpoint}/health`, token)) {
      return { endpoint, token, pid: child.pid || 0 };
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Bridge started but did not answer /health on http://127.0.0.1:8769 in time.');
}

export async function stopPrivateBridge(): Promise<void> {
  const dir = getManagedCrawlDir(false);
  if (!dir) return;
  const { pidFile } = venvPaths(dir);
  const pid = readBridgePid(pidFile);
  if (pid && await isBridgeProcess(pid)) {
    try { process.kill(pid); } catch { /* Already closed. */ }
  }
  if (fs.lstatSync(/*turbopackIgnore: true*/ pidFile, { throwIfNoEntry: false })) {
    fs.rmSync(/*turbopackIgnore: true*/ pidFile, { force: true });
  }
}

export async function uninstallPrivateCrawl4AI(): Promise<void> {
  await stopPrivateBridge();
  const dir = getManagedCrawlDir(false);
  if (!dir) return;
  if (process.env.VEZQUILL_CRAWL4AI_HOME?.trim()) {
    fs.rmSync(/*turbopackIgnore: true*/ dir, { recursive: true, force: true, maxRetries: 3 });
    return;
  }
  const appRoot = resolveAppRoot();
  const ledger = loadLedger();
  const receipt = ledger.read(appRoot);
  const comp = receipt.components.find(item => item.id === 'crawl4ai' && item.kind === 'directory');
  if (comp) {
    const verified = ledger.assertOwned(appRoot, comp);
    fs.rmSync(/*turbopackIgnore: true*/ verified, { recursive: true, force: true, maxRetries: 3 });
    ledger.forget(appRoot, 'crawl4ai');
  } else {
    fs.rmSync(/*turbopackIgnore: true*/ dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

export async function installLocalCrawl4AI(
  signal: AbortSignal,
  emit: (ev: Crawl4AIProgressEvent) => void
): Promise<void> {
  const dir = getManagedCrawlDir(true);
  if (!dir) throw new Error('Could not initialize private Crawl4AI directory.');
  const paths = venvPaths(dir);
  const env = sanitizedSubprocessEnv(dir);
  const log = (line: string) => emit({ type: 'log', line });

  if (!fs.existsSync(/*turbopackIgnore: true*/ paths.uvBin)) {
    await downloadUv(dir, signal, emit);
  }
  emit({
    type: 'progress',
    stage: 'python',
    stepIndex: 1,
    totalSteps: 4,
    percent: 28,
    message: 'Installing private Python 3.12 runtime & virtual environment…',
  });
  const pyInstall = await runLoggedCommand(paths.uvBin, ['python', 'install', '3.12'], { cwd: dir, env, signal }, log);
  if (pyInstall.exitCode !== 0) throw new Error('Failed to install private Python 3.12 runtime.');

  if (!fs.existsSync(/*turbopackIgnore: true*/ paths.venvPython)) {
    const venvCreate = await runLoggedCommand(paths.uvBin, ['venv', paths.venvDir, '--python', '3.12'], { cwd: dir, env, signal }, log);
    if (venvCreate.exitCode !== 0) throw new Error('Failed to create private virtual environment.');
  }

  emit({
    type: 'progress',
    stage: 'packages',
    stepIndex: 2,
    totalSteps: 4,
    percent: 52,
    message: 'Installing Crawl4AI package into private environment…',
  });
  const pipRes = await runLoggedCommand(paths.uvBin, ['pip', 'install', '--python', paths.venvPython, '-U', 'crawl4ai'], { cwd: dir, env, signal }, log);
  if (pipRes.exitCode !== 0) throw new Error('Failed to install crawl4ai package.');

  emit({
    type: 'progress',
    stage: 'browser',
    stepIndex: 2,
    totalSteps: 4,
    percent: 72,
    message: 'Installing headless Chromium browser inside private folder…',
  });
  const pwRes = await runLoggedCommand(paths.venvPython, ['-m', 'playwright', 'install', 'chromium'], { cwd: dir, env, signal }, log);
  if (pwRes.exitCode !== 0) throw new Error('Failed to install Playwright Chromium for private Crawl4AI.');

  const docRes = await runLoggedCommand(paths.venvPython, ['-m', 'crawl4ai.doctor'], { cwd: dir, env, signal }, log);
  if (docRes.exitCode !== 0) {
    log('crawl4ai-doctor exited non-zero; checking live module import fallback…');
    const modCheck = await runLoggedCommand(paths.venvPython, ['-c', 'import crawl4ai; print(crawl4ai.__file__)'], { cwd: dir, env, signal }, log);
    if (modCheck.exitCode !== 0) throw new Error('Crawl4AI verification check failed after install.');
  }

  fs.writeFileSync(/*turbopackIgnore: true*/ paths.markerFile, JSON.stringify({ installedAt: new Date().toISOString() }), 'utf8');
  if (!process.env.VEZQUILL_CRAWL4AI_HOME?.trim()) {
    loadLedger().complete(resolveAppRoot(), 'crawl4ai', { version: 'local-venv' });
  }

  emit({
    type: 'progress',
    stage: 'bridge',
    stepIndex: 3,
    totalSteps: 4,
    percent: 90,
    message: 'Generating bearer token & starting local loopback bridge…',
  });

  const started = await startPrivateBridge();
  emit({
    type: 'progress',
    stage: 'bridge',
    stepIndex: 3,
    totalSteps: 4,
    percent: 100,
    message: 'Private Crawl4AI ready on 127.0.0.1:8769.',
  });
  emit({
    type: 'done',
    result: {
      mode: 'local',
      endpoint: started.endpoint,
      token: started.token,
      installDir: dir,
      message: 'Private Crawl4AI installed cleanly inside Vezquill AppData and bridge is running.',
    },
  });
}

async function launchDockerDesktopIfStopped(
  cli: string,
  desktopPath: string | null,
  signal: AbortSignal,
  emit: (ev: Crawl4AIProgressEvent) => void
): Promise<boolean> {
  try {
    await execFileAsync(cli, ['info'], { timeout: 3000, windowsHide: true, env: sanitizedChildEnv() });
    return true;
  } catch { /* Engine not ready yet. */ }

  emit({
    type: 'progress',
    stage: 'docker-engine',
    stepIndex: 0,
    totalSteps: 4,
    percent: 8,
    message: 'Starting Docker Desktop engine…',
  });

  if (process.platform === 'win32') {
    if (desktopPath && fs.existsSync(/*turbopackIgnore: true*/ desktopPath)) {
      const proc = spawn(desktopPath, [], { detached: true, stdio: 'ignore', windowsHide: true, env: sanitizedChildEnv() });
      proc.unref();
    } else {
      await runLoggedCommand(cli, ['desktop', 'start'], { signal, env: sanitizedChildEnv() }, line => emit({ type: 'log', line })).catch(() => {});
    }
  } else if (process.platform === 'darwin') {
    const proc = spawn('/usr/bin/open', ['-a', 'Docker'], { detached: true, stdio: 'ignore', env: sanitizedChildEnv() });
    proc.unref();
  } else {
    await runLoggedCommand('systemctl', ['--user', 'start', 'docker-desktop'], { signal, env: sanitizedChildEnv() }, line => emit({ type: 'log', line })).catch(() => {});
  }

  for (let i = 0; i < 45; i++) {
    if (signal.aborted) throw new Error('Cancelled while waiting for Docker Engine.');
    try {
      await execFileAsync(cli, ['info', '--format', '{{.ServerVersion}}'], { timeout: 3500, windowsHide: true, env: sanitizedChildEnv() });
      return true;
    } catch {
      const pct = Math.min(24, 10 + Math.round((i / 45) * 14));
      emit({
        type: 'progress',
        stage: 'docker-engine',
        stepIndex: 0,
        totalSteps: 4,
        percent: pct,
        message: 'Waiting for Docker Engine daemon to accept requests…',
      });
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
  emit({
    type: 'error',
    code: 'DOCKER_ONBOARDING',
    message: 'Docker Desktop was launched, but the engine did not respond within 90s. Check if Docker requires accepting terms or signing in, then click Retry.',
  });
  return false;
}

export async function startDockerCrawl4AI(
  signal: AbortSignal,
  emit: (ev: Crawl4AIProgressEvent) => void,
  explicitToken?: string
): Promise<void> {
  const { cli, desktopPath } = findDockerExecutable();
  if (!cli && !desktopPath) {
    throw new Error('Docker Desktop is not installed on this machine.');
  }
  const dockerBin = cli || 'docker';
  if(!await launchDockerDesktopIfStopped(dockerBin, desktopPath, signal, emit))return;

  emit({
    type: 'progress',
    stage: 'docker-pull',
    stepIndex: 1,
    totalSteps: 4,
    percent: 28,
    message: `Pulling ${CRAWL4AI_DOCKER_IMAGE} container image…`,
  });

  const layerStates = new Map<string, string>();
  const pullRes = await runLoggedCommand(
    dockerBin,
    ['pull', CRAWL4AI_DOCKER_IMAGE],
    { signal, env: sanitizedChildEnv() },
    line => {
      emit({ type: 'log', line });
      const m = /^([a-f0-9]{6,16}):\s*(Downloading|Extracting|Pull complete|Already exists)/i.exec(line);
      if (m) {
        layerStates.set(m[1], m[2].toLowerCase());
        const total = Math.max(layerStates.size, 6);
        const doneCount = Array.from(layerStates.values()).filter(v => v === 'pull complete' || v === 'already exists').length;
        const pct = Math.min(74, 30 + Math.round((doneCount / total) * 44));
        emit({
          type: 'progress',
          stage: 'docker-pull',
          stepIndex: 1,
          totalSteps: 4,
          percent: pct,
          message: `Pulling Crawl4AI layers (${doneCount}/${layerStates.size})…`,
        });
      }
    }
  );
  if (pullRes.exitCode !== 0) throw new Error(`docker pull ${CRAWL4AI_DOCKER_IMAGE} failed.`);

  emit({
    type: 'progress',
    stage: 'docker-run',
    stepIndex: 2,
    totalSteps: 4,
    percent: 78,
    message: 'Configuring token & starting loopback Crawl4AI container…',
  });

  const token = explicitToken?.trim() && explicitToken.trim().length >= 24 ? explicitToken.trim() : randomBytes(24).toString('base64url');
  await runLoggedCommand(dockerBin, ['rm', '-f', 'vezquill-crawl4ai'], { signal, env: sanitizedChildEnv() }, () => {}, [token]).catch(() => {});

  const runRes = await runLoggedCommand(
    dockerBin,
    [
      'run',
      '-d',
      '-p',
      '127.0.0.1:11235:11235',
      '--name',
      'vezquill-crawl4ai',
      '--shm-size=1g',
      '-e',
      'CRAWL4AI_API_TOKEN',
      CRAWL4AI_DOCKER_IMAGE,
    ],
    { signal, env: sanitizedChildEnv({ CRAWL4AI_API_TOKEN: token }) },
    line => emit({ type: 'log', line }),
    [token]
  );
  if (runRes.exitCode !== 0) throw new Error('Failed to start unclecode/crawl4ai Docker container.');

  const endpoint = 'http://127.0.0.1:11235';
  emit({
    type: 'progress',
    stage: 'docker-health',
    stepIndex: 3,
    totalSteps: 4,
    percent: 90,
    message: 'Verifying Crawl4AI container health on http://127.0.0.1:11235…',
  });

  for (let i = 0; i < 40; i++) {
    if (signal.aborted) throw new Error('Cancelled while waiting for container /health.');
    if (await probeLoopbackHealth(`${endpoint}/health`, token)) {
      emit({
        type: 'progress',
        stage: 'docker-health',
        stepIndex: 3,
        totalSteps: 4,
        percent: 100,
        message: 'Crawl4AI Docker container is ready on 127.0.0.1:11235.',
      });
      emit({
        type: 'done',
        result: {
          mode: 'docker',
          endpoint,
          token,
          message: 'Crawl4AI Docker container is running cleanly on http://127.0.0.1:11235.',
        },
      });
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 750));
  }
  throw new Error('Container started but http://127.0.0.1:11235/health did not respond in time.');
}

export async function installDockerDesktopAndStart(
  signal: AbortSignal,
  emit: (ev: Crawl4AIProgressEvent) => void
): Promise<void> {
  if (process.platform === 'win32') {
    emit({
      type: 'progress',
      stage: 'docker-install',
      stepIndex: 0,
      totalSteps: 4,
      percent: 5,
      message: 'Running winget install Docker.DockerDesktop (approve UAC prompt if shown)…',
    });
    const res = await runLoggedCommand(
      'winget',
      ['install', '-e', '--id', 'Docker.DockerDesktop', '--accept-package-agreements', '--accept-source-agreements'],
      { signal, env: sanitizedChildEnv() },
      line => {
        emit({ type: 'log', line });
        const pctMatch = /(\d{1,3})\s*%/.exec(line);
        if (pctMatch) {
          const val = Math.min(95, Number(pctMatch[1]));
          emit({
            type: 'progress',
            stage: 'docker-install',
            stepIndex: 0,
            totalSteps: 4,
            percent: Math.max(6, Math.round(val * 0.25)),
            message: `Installing Docker Desktop (${val}%)…`,
          });
        }
      }
    );
    const rebootHint = res.exitCode === 3010 || /restart|reboot/i.test(res.output);
    if (rebootHint) {
      emit({
        type: 'error',
        code: 'REBOOT_REQUIRED',
        message: 'Docker Desktop installed on Windows and requires a system reboot before WSL2 / Docker Engine can start. Reboot now, open Vezquill again, and click Resume Container Setup.',
      });
      return;
    }
    if (res.exitCode !== 0 && !/already installed/i.test(res.output)) {
      throw new Error(`winget exited with code ${res.exitCode}. If WSL2 is missing, run "wsl --install" in an elevated PowerShell first.`);
    }
    await startDockerCrawl4AI(signal, emit);
    return;
  }

  if (process.platform === 'darwin') {
    emit({
      type: 'progress',
      stage: 'docker-install',
      stepIndex: 0,
      totalSteps: 4,
      percent: 8,
      message: 'Installing Docker Desktop via Homebrew cask…',
    });
    const res = await runLoggedCommand('brew', ['install', '--cask', 'docker'], { signal, env: sanitizedChildEnv() }, line => emit({ type: 'log', line }));
    if (res.exitCode !== 0 && !/already installed/i.test(res.output)) {
      throw new Error('Homebrew Docker install failed. Download Docker Desktop for Mac from docker.com, move it to Applications, and retry.');
    }
    await startDockerCrawl4AI(signal, emit);
    return;
  }

  emit({
    type: 'error',
    code: 'UNSUPPORTED',
    message: 'Unattended Docker installation on Linux requires sudo package-manager access. Install Docker Engine or Docker Desktop using your distro package manager, then click Start Docker & Spin Up Crawl4AI.',
  });
}
