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
        mode: 'local';
        endpoint: string;
        token?: string;
        installDir?: string;
        message: string;
      };
    }
  | {
      type: 'error';
      code?: 'LINUX_MISSING_DEPS' | 'UNSUPPORTED' | 'CANCELLED' | 'FAILED';
      message: string;
      command?: string;
    };

export type Crawl4AIStatus = {
  platform: NodeJS.Platform;
  arch: string;
  bridgeEndpoint: string;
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
  linux: {
    systemChromiumPath: string | null;
    missingLibs: boolean;
    installDepsCommand: string | null;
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

function findLinuxSystemChromium(): string | null {
  if (process.platform !== 'linux') return null;
  const candidates = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/snap/bin/chromium',
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(/*turbopackIgnore: true*/ c)) return c;
    } catch { /* Ignore unreadable path. */ }
  }
  return null;
}

async function detectLinuxMissingChromiumLibs(venvPython: string | null, systemChromium: string | null): Promise<{ missingLibs: boolean; installDepsCommand: string | null }> {
  if (process.platform !== 'linux' || systemChromium) {
    return { missingLibs: false, installDepsCommand: null };
  }
  if (!venvPython || !fs.existsSync(/*turbopackIgnore: true*/ venvPython)) {
    return { missingLibs: false, installDepsCommand: null };
  }
  const cmd = `sudo "${venvPython}" -m playwright install-deps chromium`;
  try {
    await execFileAsync(
      venvPython,
      ['-c', 'from playwright.sync_api import sync_playwright; p=sync_playwright().start(); b=p.chromium.launch(headless=True); b.close(); p.stop()'],
      { timeout: 12000, env: sanitizedChildEnv() }
    );
    return { missingLibs: false, installDepsCommand: null };
  } catch (err) {
    const msg = `${(err as { stderr?: string }).stderr || ''} ${(err as Error).message || ''}`;
    if (/shared libraries|libnss3|libnspr4|libgbm|libasound|libatk|host system is missing dependencies/i.test(msg)) {
      return { missingLibs: true, installDepsCommand: cmd };
    }
    return { missingLibs: false, installDepsCommand: null };
  }
}

export function getManagedBridgeToken(): string {
  const dir = getManagedCrawlDir(false);
  if (!dir) return '';
  return readTokenFile(venvPaths(dir).tokenFile);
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
  let venvPython: string | null = null;

  if (dir) {
    const p = venvPaths(dir);
    venvPython = p.venvPython;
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

  const systemChromiumPath = findLinuxSystemChromium();
  const linuxLibState = crawl4aiReady
    ? await detectLinuxMissingChromiumLibs(venvPython, systemChromiumPath)
    : { missingLibs: false, installDepsCommand: null };

  return {
    platform: process.platform,
    arch: process.arch,
    bridgeEndpoint,
    privateInstall: {
      installed: crawl4aiReady,
      dir,
      uvReady,
      pythonReady,
      venvReady,
      crawl4aiReady,
    },
    bridge: { running, pid, healthy, hasSavedToken },
    linux: {
      systemChromiumPath,
      missingLibs: linuxLibState.missingLibs,
      installDepsCommand: linuxLibState.installDepsCommand,
    },
  };
}

const ANSI_ESCAPE_RE = new RegExp(`${String.fromCharCode(27)}\\[[0-?]*[ -/]*[@-~]`, 'g');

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
        const clean = redactAIError(raw.replace(ANSI_ESCAPE_RE, '').trim(), secrets);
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
        const clean = redactAIError(buffer.replace(ANSI_ESCAPE_RE, '').trim(), secrets);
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
  const sysChromium = findLinuxSystemChromium();
  if (sysChromium) env.VEZQUILL_CHROMIUM_PATH = sysChromium;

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
  const pipRes = await runLoggedCommand(paths.uvBin, ['pip', 'install', '--no-cache', '--python', paths.venvPython, '-U', 'crawl4ai'], { cwd: dir, env, signal }, log);
  if (pipRes.exitCode !== 0) throw new Error('Failed to install crawl4ai package.');

  const sysChromium = findLinuxSystemChromium();
  if (sysChromium) {
    env.VEZQUILL_CHROMIUM_PATH = sysChromium;
    log(`Detected system-wide Linux Chromium at ${sysChromium}; skipping Playwright browser download.`);
  } else {
    emit({
      type: 'progress',
      stage: 'browser',
      stepIndex: 2,
      totalSteps: 4,
      percent: 72,
      message: 'Installing headless Chromium shell inside private folder…',
    });
    let pwRes = await runLoggedCommand(paths.venvPython, ['-m', 'playwright', 'install', '--only-shell', 'chromium'], { cwd: dir, env, signal }, log);
    if (pwRes.exitCode !== 0) {
      log('Headless shell flag unavailable; falling back to standard Chromium install…');
      pwRes = await runLoggedCommand(paths.venvPython, ['-m', 'playwright', 'install', 'chromium'], { cwd: dir, env, signal }, log);
    }
    if (pwRes.exitCode !== 0) throw new Error('Failed to install Playwright Chromium for private Local Web Hub.');
  }

  if (process.platform === 'linux' && !sysChromium) {
    const libCheck = await detectLinuxMissingChromiumLibs(paths.venvPython, sysChromium);
    if (libCheck.missingLibs && libCheck.installDepsCommand) {
      emit({
        type: 'error',
        code: 'LINUX_MISSING_DEPS',
        command: libCheck.installDepsCommand,
        message: 'Private Chromium downloaded, but Linux system libraries (like libnss3) are missing. Run the command below in your terminal, then click Start Hub.',
      });
      fs.writeFileSync(/*turbopackIgnore: true*/ paths.markerFile, JSON.stringify({ installedAt: new Date().toISOString() }), 'utf8');
      if (!process.env.VEZQUILL_CRAWL4AI_HOME?.trim()) {
        loadLedger().complete(resolveAppRoot(), 'crawl4ai', { version: 'local-venv' });
      }
      return;
    }
  }

  const doctorBin = path.join(path.dirname(paths.venvPython), process.platform === 'win32' ? 'crawl4ai-doctor.exe' : 'crawl4ai-doctor');
  const docRes = fs.existsSync(/*turbopackIgnore: true*/ doctorBin)
    ? await runLoggedCommand(doctorBin, [], { cwd: dir, env, signal }, log)
    : { exitCode: -1, output: '' };
  if (docRes.exitCode !== 0) {
    if (docRes.exitCode >= 0) log('crawl4ai-doctor exited non-zero; checking live module import…');
    const modCheck = await runLoggedCommand(
      paths.venvPython,
      ['-c', 'import crawl4ai; print("Crawl4AI verified:", getattr(crawl4ai, "__version__", crawl4ai.__file__))'],
      { cwd: dir, env, signal },
      log
    );
    if (modCheck.exitCode !== 0) throw new Error('Crawl4AI verification check failed after install.');
  }

  fs.writeFileSync(/*turbopackIgnore: true*/ paths.markerFile, JSON.stringify({ installedAt: new Date().toISOString() }), 'utf8');
  if (!process.env.VEZQUILL_CRAWL4AI_HOME?.trim()) {
    loadLedger().complete(resolveAppRoot(), 'crawl4ai', { version: 'local-venv' });
  }
  try {
    fs.rmSync(/*turbopackIgnore: true*/ paths.uvCacheDir, { recursive: true, force: true });
    log('Cleaned temporary uv download cache.');
  } catch { /* Non-fatal cache cleanup. */ }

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
      message: 'Local Web Research Hub installed and running cleanly on 127.0.0.1:8769.',
    },
  });
}
