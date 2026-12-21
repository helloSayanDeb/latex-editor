import { purgePreviews } from '@/lib/preview-retention';
import { acquireJob, readRequestJSON } from '@/lib/request-limits';
import { SESSION_COOKIE, validSession } from '@/lib/local-access';
import { getLifecycleManager } from '@/lib/server-lifecycle';
import { settingsFile } from '@/lib/settings-file';
import { NextRequest, NextResponse } from 'next/server';
import { inspectTool, configureCompilerEnvironment, resolveTool, sanitizedChildEnv } from '@/lib/vezquill-environment';
import { publicErrorMessage } from '@/lib/security';
import os from 'os';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { PROJECTS_DIR } from '@/lib/data-path';
import fs from 'fs';
import path from 'path';
import { POST as compileDocument } from '../compile/route';
import { WELCOME_LATEX_CONTENT } from '@/lib/welcome-document';
import { chatHistoryDir, getChatHistoryStorageBytes } from '@/lib/chat-history-store';
const PROCESS_RUN_ID = process.env.VEZQUILL_RUN_ID || randomUUID();
const settingsPath = () => settingsFile(process.env.VEZQUILL_DATA_DIR || process.cwd());

function settings() { try { return JSON.parse(fs.readFileSync(settingsPath(), 'utf8')); } catch { return {}; } }
let pendingVersions: Promise<Awaited<ReturnType<typeof inspectTool>>[]> | null = null;

function canOpenUninstaller() {
  return ((process.platform === 'win32' && process.env.VEZQUILL_WINDOWS_LAUNCHER === '1') ||
    (process.platform === 'darwin' && process.env.VEZQUILL_MAC_LAUNCHER === '1')) &&
    process.connected && typeof process.send === 'function';
}

function canStopServer() {
  return Boolean(
    process.connected &&
    typeof process.send === 'function' &&
    (process.env.VEZQUILL_MANAGED === '1' ||
      process.env.VEZQUILL_IDLE_SHUTDOWN === '1' ||
      process.env.VEZQUILL_WINDOWS_LAUNCHER === '1' ||
      process.env.VEZQUILL_CAN_STOP_SERVER === '1')
  );
}

function checkMutationBoundary(req: NextRequest): { status: number; error: string } | null {
  const token = process.env.VEZQUILL_SESSION_TOKEN;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    return { status: 503, error: 'Start Vezquill using npm run dev or npm start.' };
  }
  if (!validSession(req.headers.get('x-vezquill-token') || req.cookies.get(SESSION_COOKIE)?.value, token)) {
    return { status: 401, error: 'Local session expired. Reload the workstation page.' };
  }
  const host = req.headers.get('host');
  const origin = req.headers.get('origin');
  const site = req.headers.get('sec-fetch-site');
  if (origin && (!host || origin !== 'http://' + host)) {
    return { status: 403, error: 'Cross-origin requests are not allowed.' };
  }
  if (site && !['same-origin', 'none'].includes(site)) {
    return { status: 403, error: 'Cross-site requests are not allowed.' };
  }
  return null;
}

function isSameOrSubpath(candidate: string, root: string): boolean {
  const normCandidate = process.platform === 'win32' ? candidate.toLowerCase() : candidate;
  const normRoot = process.platform === 'win32' ? root.toLowerCase() : root;
  return normCandidate === normRoot || normCandidate.startsWith(normRoot.endsWith(path.sep) ? normRoot : normRoot + path.sep);
}

function validateTexBinDirectory(rawDir: string): string {
  if (rawDir.startsWith('\\\\') || rawDir.startsWith('//') || !path.isAbsolute(rawDir)) {
    throw new Error('Enter an existing absolute TeX bin directory.');
  }
  const realDir = fs.realpathSync(/*turbopackIgnore: true*/ rawDir);
  if(!fs.statSync(/*turbopackIgnore: true*/ realDir).isDirectory()) throw Error("Expected a directory.");
  const realTmp = fs.realpathSync(/*turbopackIgnore: true*/ os.tmpdir());
  const realProjects = fs.existsSync(/*turbopackIgnore: true*/ PROJECTS_DIR)
    ? fs.realpathSync(/*turbopackIgnore: true*/ PROJECTS_DIR)
    : path.resolve(PROJECTS_DIR);
  if (isSameOrSubpath(realDir, realTmp) || isSameOrSubpath(realDir, realProjects)) {
    throw new Error('TeX bin directory cannot point inside temporary or project storage.');
  }
  const ext = process.platform === 'win32' ? '.exe' : '';
  const hasEngine = ['pdflatex', 'xelatex', 'lualatex'].map(engine => {
    const candidate = path.join(realDir, engine + ext);
    try {
      const file = fs.realpathSync(/*turbopackIgnore: true*/ candidate);
      if(isSameOrSubpath(file,realTmp)||isSameOrSubpath(file,realProjects)) return 'blocked';
      if(!fs.statSync(/*turbopackIgnore: true*/ file).isFile()) return false;
      fs.accessSync(/*turbopackIgnore: true*/ file, process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
  if (hasEngine.includes('blocked') || !hasEngine.includes(true)) {
    throw new Error('Selected directory does not contain pdflatex, xelatex, or lualatex.');
  }
  return realDir;
}

export async function GET() {
  configureCompilerEnvironment();
  getLifecycleManager().noteActivity();

  // Share concurrent checks from the navbar and setup screen; do not block the server.
  const health = await (pendingVersions ||= Promise.all(['pdflatex', 'xelatex', 'lualatex', 'bibtex', 'biber', 'synctex', 'git', 'makeindex'].map(inspectTool)).finally(() => { pendingVersions = null; }));
  const versions = health.map(item => item.version);
  const engineVersions = { pdflatex: versions[0], xelatex: versions[1], lualatex: versions[2] };
  const pdflatex = Boolean(engineVersions.pdflatex);
  const xelatex = Boolean(engineVersions.xelatex);
  const lualatex = Boolean(engineVersions.lualatex);
  const bibtex = Boolean(versions[3]);
  const biber = Boolean(versions[4]);
  const synctex = Boolean(versions[5]);
  const git = Boolean(versions[6]);

  return NextResponse.json({
    ok: true,
    runId: PROCESS_RUN_ID,
    setupAcknowledged: process.env.VEZQUILL_SETUP_ACKNOWLEDGED === '1',
    platform: process.platform,
    managed: process.env.VEZQUILL_MANAGED==='1' && process.connected,
    canStopServer: canStopServer(),
    idleShutdown: process.env.VEZQUILL_IDLE_SHUTDOWN === '1',
    canOpenUninstaller: Boolean(canOpenUninstaller()),
    uninstallCommand: process.platform === 'win32' && process.env.VEZQUILL_DATA_DIR
      ? "& '" + path.join(process.env.VEZQUILL_DATA_DIR, 'Vezquill Setup.cmd').replaceAll("'", "''") + "' --uninstall"
      : process.env.VEZQUILL_DATA_DIR ? "bash '"+path.join(process.env.VEZQUILL_DATA_DIR,'setup.sh').replaceAll("'","'\\''")+"' --uninstall" : null,
    arch: process.arch,
    nodeVersion: process.version,
    cpus: os.cpus().length,
    freeMem: Math.round(os.freemem() / (1024 * 1024)),
    totalMem: Math.round(os.totalmem() / (1024 * 1024)),
    engines: {
      pdflatex,
      xelatex,
      lualatex,
    },
    tools: {
      bibtex,
      biber,
      synctex,
      git,
      makeindex: Boolean(versions[7]),
    },
    engineVersions,
    engineProblems: Object.fromEntries(['pdflatex', 'xelatex', 'lualatex'].map((engine, index) => [engine, health[index].problem])),
    enginePaths: Object.fromEntries(['pdflatex', 'xelatex', 'lualatex'].map(engine => [engine, resolveTool(engine)])),
    chatHistoryDir: chatHistoryDir(),
    chatHistoryBytes: getChatHistoryStorageBytes(),
    lastUpdateError: process.env.VEZQUILL_UPDATE_ERROR ? publicErrorMessage(process.env.VEZQUILL_UPDATE_ERROR, 'Previous update failed.') : null,
    settings: settings(),
  });
}

let pendingProtection: Promise<string> | undefined;
function driveProtection() {
  if (process.platform !== 'win32') return Promise.resolve('unknown');
  // Resolve the volume containing the project tree, including mounted volumes.
  // No browser-supplied path, script or elevation request.
  return pendingProtection ??= new Promise<string>(resolve => {
    const shell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
    const script = `
      $ErrorActionPreference = 'Stop'
      $volume = Get-Volume -FilePath $env:VEZQUILL_PROJECT_PATH
      if (!$volume.DriveLetter) { exit 1 }
      $status = Get-BitLockerVolume -MountPoint ($volume.DriveLetter + ':')
      if ($status.ProtectionStatus -eq 'On' -and $status.VolumeStatus -eq 'FullyEncrypted') { 'on' }
      elseif ($status.ProtectionStatus -eq 'Off') { 'off' }
    `;
    execFile(shell, ['-NoProfile', '-NonInteractive', '-Command', script], {
      env: sanitizedChildEnv({ VEZQUILL_PROJECT_PATH: fs.realpathSync(PROJECTS_DIR) }),
      windowsHide: true, timeout: 8000, maxBuffer: 8192,
    }, (error, stdout) => {
      const value = stdout?.trim();
      resolve(!error && (value === 'on' || value === 'off') ? value : 'unknown');
    });
  }).catch(() => 'unknown').finally(() => { pendingProtection = undefined; });
}

export async function POST(req: NextRequest) {
  const boundaryError = checkMutationBoundary(req);
  if (boundaryError) return NextResponse.json({ ok: false, error: boundaryError.error }, { status: boundaryError.status });
  try {
    const body = await readRequestJSON(req,16384);
    if(!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({error:'Expected a JSON object.'},{status:400});
    if (body.action === 'heartbeat' || body.action === 'bye') {
      const lifecycle = getLifecycleManager();
      const result = body.action === 'heartbeat'
        ? lifecycle.heartbeat(body.clientId)
        : lifecycle.bye(body.clientId);
      return NextResponse.json({ ok: true, ...result });
    }
    if (body.action === 'shutdown') {
      if (!canStopServer()) {
        return NextResponse.json({ ok: false, error: 'Start Vezquill from the Desktop launcher or npm start to stop the server.' }, { status: 403 });
      }
      if (body.confirm !== true) {
        return NextResponse.json({ ok: false, error: 'Confirmation is required to stop the server.' }, { status: 400 });
      }
      if (!process.env.VEZQUILL_RUN_ID || body.runId !== process.env.VEZQUILL_RUN_ID) {
        return NextResponse.json({ ok: false, error: 'Server run mismatch. Reload and retry.' }, { status: 403 });
      }
      getLifecycleManager().markShuttingDown();
      process.send!({ action: 'shutdown' });
      return NextResponse.json({ ok: true, stopping: true });
    }
    getLifecycleManager().noteActivity();
    if (body.action === 'drive-protection') {
      return NextResponse.json({ok: true, protection: await driveProtection()});
    }
    if(body.action==='maintenance'){
      if(process.env.VEZQUILL_MANAGED!=='1'||!process.connected||!process.send||!process.env.VEZQUILL_RUN_ID||body.runId!==process.env.VEZQUILL_RUN_ID||
        req.headers.get('origin')!=='http://'+req.headers.get('host')||req.headers.get('sec-fetch-site')!=='same-origin'||body.confirmStop!==true)
        return NextResponse.json({error:'Restart from managed setup.'},{status:403});
      const version=body.version;
      if(version!==null && (typeof version!=='string'||!/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(version)))
        return NextResponse.json({error:'Invalid version.'},{status:400});
      const targetRevision=body.targetRevision ?? null;
      if(targetRevision!==null && (typeof targetRevision!=='string'||!/^[a-f0-9]{40}$/.test(targetRevision)))
        return NextResponse.json({error:'Invalid target revision.'},{status:400});
      if(targetRevision!==null) return NextResponse.json({error:'This change has no published installer. Check for a stable release. Your server is still running.'},{status:409});
      process.send({action:'maintain',version,targetRevision});
      return NextResponse.json({ok:true});
    }
    if(body.action==='purge-previews'){
      const release=acquireJob('compile',1);
      if(!release)return NextResponse.json({error:'Wait for compilation to finish.'},{status:429});
      try{
        const days=body.confirm===true?0:settings().previewDays;
        const removed=days===undefined?0:purgePreviews(PROJECTS_DIR,days);
        return NextResponse.json({ok:true,removed});
      }finally{release();}
    }
    if(body.action==='storage'){
      const base=process.env.VEZQUILL_DATA_DIR;
      if(!base)return NextResponse.json({error:'Start from setup.'},{status:400});
      const release=acquireJob('storage-scan',1);
      if(!release)return NextResponse.json({error:'A storage scan is already running.'},{status:429});
      try {
        const historyDir=chatHistoryDir();
        const chatHistoryBytes=getChatHistoryStorageBytes();
        const resolvedHistoryDir=path.resolve(historyDir);
        const size=async(folder:string, depth = 0):Promise<number>=>{
          if (depth > 32) return 0;
          const folderStat = await fs.promises.lstat(/*turbopackIgnore: true*/ folder).catch(() => null);
          if (!folderStat || folderStat.isSymbolicLink() || !folderStat.isDirectory()) return 0;
          let total=0;
          const dir=await fs.promises.opendir(/*turbopackIgnore: true*/ folder);
          for await(const entry of dir){
            if(entry.isSymbolicLink())continue;
            const file=path.join(folder,entry.name);
            if(path.resolve(file)===resolvedHistoryDir)continue;
            if(entry.isDirectory()) total+=await size(file, depth + 1);
            else if(entry.isFile())total+=(await fs.promises.lstat(/*turbopackIgnore: true*/ file).catch(()=>null))?.size ?? 0;
          }
          return total;
        };
        const disk=await fs.promises.statfs(/*turbopackIgnore: true*/ base);
        let tools=0;
        for(const dir of JSON.parse(process.env.VEZQUILL_TOOLS||'[]')) tools+=await size(dir);
        return NextResponse.json({ok:true,tools,workspace:await size(base),free:disk.bavail*disk.bsize,chatHistoryDir:historyDir,chatHistoryBytes});
      } finally {
        release();
      }
    }
    if (body.action === 'open-uninstaller') {
      if (!canOpenUninstaller() || !process.env.VEZQUILL_RUN_ID || body.runId !== process.env.VEZQUILL_RUN_ID ||
          req.headers.get('origin') !== 'http://' + req.headers.get('host') ||
          req.headers.get('sec-fetch-site') !== 'same-origin' || body.confirmStop !== true) {
        return NextResponse.json({error:'Use the setup command to uninstall.'},{status:403});
      }
      process.send!('vezquill:open-uninstaller');
      return NextResponse.json({ok:true});
    }
    if (body.action === 'acknowledge') {
      if (body.runId !== (process.env.VEZQUILL_RUN_ID || 'direct-server')) throw new Error('Server restarted. Reload the page.');
      process.env.VEZQUILL_SETUP_ACKNOWLEDGED = '1';
      return NextResponse.json({ ok: true });
    }
    if (body.action === 'configure') {
      const next = settings();
      if(body.previewDays!==undefined){
        if(![0,1,7,30].includes(body.previewDays))throw Error('Invalid preview interval.');
        if(body.previewDays===0)delete next.previewDays;
        else next.previewDays=body.previewDays;
      }
      if(body.backupMinutes!==undefined){
        if(![1,5,15,30].includes(body.backupMinutes))throw Error('Invalid backup interval.');
        next.backupMinutes=body.backupMinutes;
      }
      if (body.binDirectory !== undefined) {
        if (typeof body.binDirectory !== 'string') throw new Error('Enter an existing absolute TeX bin directory.');
        next.binDirectory = body.binDirectory ? validateTexBinDirectory(body.binDirectory) : '';
      }
      if (body.defaultEngine !== undefined) {
        if (!['pdflatex', 'xelatex', 'lualatex'].includes(body.defaultEngine)) throw new Error('Unsupported engine.');
        next.defaultEngine = body.defaultEngine;
      }
      const target = settingsPath();
      const parent = path.dirname(target);
      if (fs.lstatSync(/*turbopackIgnore: true*/ parent, { throwIfNoEntry: false })?.isSymbolicLink()) {
        throw new Error('Refusing symlinked settings directory.');
      }
      fs.mkdirSync(parent, { recursive: true });
      if (fs.lstatSync(/*turbopackIgnore: true*/ parent).isSymbolicLink() || fs.lstatSync(/*turbopackIgnore: true*/ target, { throwIfNoEntry: false })?.isSymbolicLink()) {
        throw new Error('Refusing symlinked settings path.');
      }
      const temp = `${target}.${randomUUID()}.tmp`;
      try {
        fs.writeFileSync(temp, JSON.stringify(next, null, 2), { flag: 'wx', mode: 0o600 });
        fs.renameSync(temp, target);
      } finally {
        fs.rmSync(temp, { force: true });
      }
      return NextResponse.json({ ok: true });
    }
    if (body.action !== 'verify' || !['pdflatex', 'xelatex', 'lualatex'].includes(body.engine)) throw new Error('Choose a supported engine to verify.');
    const source = body.probe === 'welcome' ? WELCOME_LATEX_CONTENT : '\\documentclass{article}\n\\begin{document}Vezquill engine verification.\\end{document}';
    const response = await compileDocument(new NextRequest('http://localhost/api/compile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ engine: body.engine, synctex: false, files: { 'main.tex': source } }) }));
    if (!response.ok) return NextResponse.json({ ok: false, ...(await response.json()) }, { status: response.status });
    await response.body?.cancel();
    return NextResponse.json({ ok: true, engine: body.engine, compiler: response.headers.get('X-Compile-Compiler'), probe: body.probe === 'welcome' ? 'welcome' : 'minimal' });
  } catch (error) { return NextResponse.json({ ok: false, error: publicErrorMessage(error, 'System operation failed.') }, { status: 400 }); }
}
