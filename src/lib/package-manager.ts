import {texliveIndex,invalidateIndex} from './texlive-index';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import crypto from 'node:crypto';
import { resolveCompanionTool, resolveTool } from './vezquill-environment';
import { compilerEnvironment } from './compile-policy';
import { PACKAGE_BATCH_SIZE, PACKAGE_FILE, PACKAGE_ID, manifestFilePackages, miktexFilePackages, texliveFilePackages } from './package-catalog';
const execute = promisify(execFile);
type Manager = { kind: 'MiKTeX' | 'TeX Live'; enginePath: string; file: string; prefix: string[] };
type Ticket = { manager: Manager; legacy: boolean; engine: string; packages: string[]; matches: Record<string, string[]>; expires: number };
const tickets = new Map<string, Ticket>();
function cleanTickets() { for (const [id, ticket] of tickets) if (ticket.expires < Date.now()) tickets.delete(id); }
export async function selectedManager(engine: string): Promise<Manager> {
  if (!['pdflatex','xelatex','lualatex'].includes(engine)) throw new Error('Choose a supported engine.');
  const enginePath = resolveTool(engine); if (!enginePath) throw new Error('Selected compiler was not found. Open Vezquill setup.');
  const env = compilerEnvironment(process.env, os.tmpdir());
  const { stdout, stderr } = await execute(enginePath, ['--version'], { env, windowsHide:true, timeout:8000, maxBuffer:256*1024 });
  const bin = path.dirname(enginePath);
  if (/MiKTeX/i.test(stdout + stderr)) {
    const file = path.join(bin, 'miktex' + (process.platform === 'win32' ? '.exe' : ''));
    if (fs.existsSync(file)) return { kind:'MiKTeX', enginePath, file, prefix:['--disable-installer', 'packages'] };
    throw new Error('MiKTeX package manager is missing beside the selected compiler. Repair it using MiKTeX Console.');
  }
  if (!/TeX Live/i.test(stdout + stderr)) throw new Error('This compiler distribution has no supported package manager. Install the named package using its vendor tools.');
  if (process.platform === 'win32') {
    const root = path.resolve(bin, '../..'), file = path.join(root, 'tlpkg','tlperl','bin','perl.exe'), script = path.join(root,'texmf-dist','scripts','texlive','tlmgr.pl');
    if (fs.existsSync(file) && fs.existsSync(script)) return { kind:'TeX Live', enginePath, file, prefix:[script] };
  } else {
    const file = path.join(bin,'tlmgr'); if (fs.existsSync(file)) return { kind:'TeX Live', enginePath, file, prefix:[] };
  }
  throw new Error('tlmgr was not found in the selected distribution. Use TeX Live Utility or your operating system package manager.');
}
const permissionHelp = 'This distribution requires administrator permissions. Use the selected distribution manager, then recompile in Vezquill.';
const permissionError = /permission denied|not writable|access.{0,20}denied|insufficient privileges|administrator permissions/i;
const unsupportedPackageCommand = /packages:\s*unknown topic/i;
const updateRequired = /tlmgr (?:itself )?needs to be updated|update --self.*(?:before|first)/i;
export type Progress={message:string;current?:number;total?:number;package?:string};
type Report=(progress:Progress)=>void;
export function packageProgress(line:string):Progress|undefined{
  const tl=/\[\s*(\d+)\/(\d+)[^\]]*\]\s+(?:re)?install:\s+([\w.+-]+)(?:.*?\[(\d+)k\])?/i.exec(line);
  if(tl && +tl[1]>0 && +tl[1]<=+tl[2] && PACKAGE_ID.test(tl[3])){
    return {message:'Installing '+tl[3]+' ('+tl[1]+' of '+tl[2]+')'+(tl[4]?' - '+tl[4]+' KiB':''),current:+tl[1],total:+tl[2],package:tl[3]};
  }
  const mi=/\b(downloading|installing)\s+(?:package\s+)?(?:https?:\/\/\S+\/)?([\w.+-]+)/i.exec(line);
  const id=mi?.[2].replace(/\.+$|\.tar\.(?:xz|lzma|bz2)$/i,'');
  if(mi&&id&&PACKAGE_ID.test(id))return {message:mi[1]+' '+id,package:id};
}
async function run(manager: Manager, args: string[], install = false, report?:Report, signal?:AbortSignal, onUnsigned?:()=>void): Promise<string> {
  let result: { stdout: string; stderr: string };
  try {
    const job = execute(manager.file, [...manager.prefix, ...args], { env: compilerEnvironment(process.env, os.tmpdir()), cwd:os.tmpdir(), windowsHide:true, timeout:install?480000:5*60_000, maxBuffer:32*1024*1024, signal });
    if(report){
      for(const stream of [job.child?.stdout,job.child?.stderr]){
        let pending='';
        stream?.on('data',chunk=>{
          const lines=(pending+chunk.toString()).split(/[\r\n]+/);
          pending=(lines.pop()||'').slice(-2048);
          for(const line of lines){
            const progress=packageProgress(line);
            if(progress)report(progress);
          }
        });
      }
    }
    result=await job;
  } catch (error) {
    const detail=error as Error & {stderr?:string;stdout?:string;killed?:boolean};
    const log = [detail.stdout, detail.stderr].filter(Boolean).join('\n') || detail.message;
    throw packageError(log, detail.killed);
  }
  const log = result.stdout + '\n' + result.stderr;
  if (permissionError.test(log) || updateRequired.test(log) || unsupportedPackageCommand.test(log)) throw packageError(log);
  if (/not verified:\s*gpg unavailable/i.test(log)) onUnsigned?.();
  return result.stdout;
}
function packageError(log: string, timedOut?: boolean): Error {
  let help = 'Check your connection, repository and distribution package database, then retry.';
  if (timedOut || /timed? out|ETIMEDOUT/i.test(log)) help = 'Package manager timed out. Check the repository connection or choose another mirror and retry.';
  else if (/could not resolve|connection refused|ENOTFOUND|ECONNRESET|network is unreachable|cannot initialize from/i.test(log)) help='Cannot reach the package repository. Check internet access and the configured mirror, then retry.';
  else if (permissionError.test(log)) help = permissionHelp;
  else if (unsupportedPackageCommand.test(log)) help = 'This MiKTeX version lacks the package command used by Vezquill. Open MiKTeX Console, check for updates, then choose Find packages again. You can also install the missing package in MiKTeX Console and recompile.';
  else if (/older than remote|cross.release|different release/i.test(log)) help = 'The installed TeX Live year differs from the repository. Upgrade the distribution or select a repository for the installed year.';
  else if (updateRequired.test(log)) help = 'Update TeX Live Manager for the installed release using TeX Live Utility on macOS or tlmgr update --self for a writable installation. Then choose Find packages again.';
  return new Error(help + '\n\n' + log.slice(-5000));
}
async function probe(file: string, query: string): Promise<string> {
  const cwd = os.tmpdir();
  const { stdout } = await execute(file, [query], { cwd, env: compilerEnvironment(process.env, cwd), windowsHide: true, timeout: 8000, maxBuffer: 256 * 1024 });
  return stdout.trim();
}
export async function missingStyles(engine:string,input:unknown){
  if(!Array.isArray(input)||!input.length||input.length>PACKAGE_BATCH_SIZE||input.some(f=>typeof f!=='string'||!PACKAGE_FILE.test(f)))throw Error(`Enter one to ${PACKAGE_BATCH_SIZE} support filenames.`);
  const manager=await selectedManager(engine);
  const tool=resolveCompanionTool(manager.enginePath,'kpsewhich');
  if(!tool)throw Error('Package checks require kpsewhich.');
  const files=[...new Set(input as string[])];
  const found=await Promise.all(files.map(async file=>{
    try{return await probe(tool,file);}
    catch(error){if((error as {code?:number}).code===1)return '';throw error;}
  }));
  return files.filter((_,i)=>!found[i]);
}

export async function lookupPackages(engine: string, input: unknown, refresh = false, signal?:AbortSignal) {
  if (!Array.isArray(input) || input.length < 1 || input.length > PACKAGE_BATCH_SIZE || input.some(file => typeof file !== 'string' || !PACKAGE_FILE.test(file))) throw new Error('Choose valid missing package filenames.');
  const requested = [...new Set(input as string[])], manager = await selectedManager(engine);
  if (refresh) {
    if (manager.kind !== 'MiKTeX') throw new Error('Database refresh is offered for MiKTeX only. TeX Live searches the configured online repository.');
  }
  const dependencies:Record<string,string[]>={};
  // A dependency installed in the preceding round may already supply this file.
  const tool=resolveCompanionTool(manager.enginePath,'kpsewhich');
  const available=await Promise.all(requested.map(async file=>tool && Boolean(await probe(tool,file).catch(()=>''))));
  signal?.throwIfAborted();
  const present=requested.filter((_,i)=>available[i]);
  const files=requested.filter((_,i)=>!available[i]);
  let online=false, unsigned=false;
  let matches: Record<string,string[]>;
  const sizes:Record<string,number>={};
  let legacy = false;
  if (!files.length) matches={};
  else if (manager.kind === 'MiKTeX') {
    try {
      if (refresh) await run(manager, ['update-package-database']);
      const catalog=await run(manager,['list','--template','{id}|{size}|{runFiles}\n'],false,undefined,signal).catch(error=>{
        if(!/argument not found|invalid template|unknown field/i.test(error.message))throw error;
        return run(manager,['list','--template','{id}|{runFiles}\n'],false,undefined,signal);
      });
      const normalized=catalog.replace(/^([^|\r\n]+)\|(\d+)\|/gm,(_,id,bytes)=>{
        if(PACKAGE_ID.test(id))sizes[id]=Number(bytes);
        return id+'|';
      });
      matches=miktexFilePackages(normalized,files);
    } catch (error) {
      if (process.platform !== 'darwin' || !(error instanceof Error) || !unsupportedPackageCommand.test(error.message)) throw error;
      const bin = path.dirname(manager.enginePath);
      const mpm = {...manager,file:path.join(bin,'mpm'),prefix:[]};
      if (!fs.existsSync(/* turbopackIgnore: true */ mpm.file)) throw error;
      if (refresh) await run(mpm,['--update-db']);
      const report = await probe(path.join(bin,'initexmf'),'--report');
      const roots = Array.from(report.matchAll(/^(?:UserInstall|Root\d+):[ \t]*(.+)$/gm), match => match[1].trim());
      const manifest = roots.filter(root => path.isAbsolute(root))
        .map(root => path.join(root,'miktex/config/package-manifests.ini'))
        .find(file => fs.existsSync(file));
      if (!manifest) throw new Error('The selected MiKTeX installation has no local package catalog. Refresh its package database in MiKTeX Console.');
      matches = manifestFilePackages(await fs.promises.readFile(manifest,'utf8'),files);
      legacy = true;
    }
  }
  else {
    // Resolve directory aliases such as /Library/TeX/texbin before walking up.
    const bin=path.dirname(manager.enginePath);
    const index=await fs.promises.realpath(bin).then(dir=>texliveIndex(path.resolve(dir,'../..'))).catch(()=>null);
    signal?.throwIfAborted();
    matches={};
    const unresolved:string[]=[];
    for(const file of files){
      const ids=index?.owners.get(file);
      if(ids?.length)matches[file]=ids;
      else unresolved.push(file);
    }
    if(unresolved.length){
      online=true;
      const names = unresolved.map(file => file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const pattern = names.length === 1 ? names[0] : '(?:'+names.join('|')+')';
      const catalog = await run(manager, ['search','--global','--file','/'+pattern+'$'],false,undefined,signal,()=>{unsigned=true;});
      for(const file of unresolved){
        const ids=texliveFilePackages(catalog,file);
        matches[file]=ids;
        if(ids.length && index && index.owners.size<200000)index.owners.set(file,ids);
      }
    }
    for(const id of Object.values(matches).flat()){
      sizes[id]=index?.sizes.get(id)??0;
      dependencies[id]=index?.dependencies.get(id)??[];
    }
  }
  const packages = [...new Set(Object.values(matches).flat())];
  cleanTickets(); if (tickets.size >= 32) tickets.delete(tickets.keys().next().value!);
  const token = crypto.randomUUID(); tickets.set(token, { manager, legacy, engine, packages, matches, expires:Date.now()+10*60*1000 });
  return { token, dependencies, present, distribution:manager.kind, matches, packages, sizes:Object.fromEntries(packages.filter(id=>sizes[id]>0).map(id=>[id,sizes[id]])), note:manager.kind==='MiKTeX'?'Using the local MiKTeX package catalog. Refresh it if a package is not found.':unsigned?'TeX Live Manager reported that GPG was unavailable. It could not verify the repository signature.':online?'Checked the configured repository with tlmgr.':'Checked locally without contacting a repository.', packageArgumentPrefix:legacy?'--install=':'', command:legacy?'mpm':manager.kind==='MiKTeX'?'miktex packages install':'tlmgr install' };
}
export async function installPackages(token: unknown, input: unknown, report?:Report) {
  cleanTickets(); const ticket=typeof token==='string'?tickets.get(token):undefined;
  if (!ticket) throw new Error('Package lookup expired or server restarted. Find the packages again.');
  if (!Array.isArray(input) || input.length < 1 || input.length > 16 || input.some(id=>typeof id!=='string'||!PACKAGE_ID.test(id)||!ticket.packages.includes(id))) throw new Error('Install only packages from the approved lookup.');
  const manager=await selectedManager(ticket.engine);
  if (manager.enginePath!==ticket.manager.enginePath || manager.file!==ticket.manager.file) throw new Error('Compiler installation changed. Find packages again.');
  tickets.delete(token as string);
  const packages=[...new Set(input as string[])];
  const kpsewhich = resolveCompanionTool(manager.enginePath, 'kpsewhich');
  if (!kpsewhich) throw new Error('Cannot verify package installation. Repair the selected distribution to restore kpsewhich, or install the packages with its vendor tools.');
  if (manager.kind === 'TeX Live') {
    const root = await probe(kpsewhich, '-var-value=TEXMFROOT');
    if (!path.isAbsolute(root)) throw new Error('Cannot determine the selected TeX Live installation directory. Check the distribution using its vendor tools.');
    try {
      await fs.promises.access(path.join(root, 'tlpkg'), fs.constants.W_OK);
      await fs.promises.access(path.join(root, 'texmf-dist'), fs.constants.W_OK);
    } catch (error) {
      if (['EACCES', 'EPERM', 'EROFS'].includes((error as NodeJS.ErrnoException).code ?? '')) {
        throw new Error(permissionHelp + '\n\nSelected installation: ' + root + '\nPackages to install: ' + packages.join(', '));
      }
      throw new Error('Cannot access the package directories in the selected TeX Live installation: ' + root);
    }
  }
  try {
    if (ticket.legacy) {
      const mpm = {...manager,file:path.join(path.dirname(manager.enginePath),'mpm'),prefix:[]};
      await run(mpm,packages.map(id=>'--install='+id),true,report);
    } else await run(manager, ['install', ...packages], true,report);
  } catch (error) {
    if(manager.kind==='TeX Live')invalidateIndex();
    if (error instanceof Error && error.message.startsWith(permissionHelp)) {
      throw new Error(error.message + '\n\nPackages to install: ' + packages.join(', '));
    }
    throw error;
  }
  report?.({message:'Verifying installed files...'});
  const missing = [];
  for (const [file, ids] of Object.entries(ticket.matches)) {
    if (!ids.some(id => packages.includes(id))) continue;
    if (!await probe(kpsewhich, file).catch(() => '')) missing.push(file);
  }
  if(missing.length)invalidateIndex();
  if (missing.length) throw new Error('The selected compiler still cannot find: ' + missing.join(', ') + '. Check the installation in your distribution’s package manager, then recompile manually.');
  return { installed:packages, distribution:manager.kind };
}
