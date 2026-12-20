const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const TAR_BIN = process.platform === 'win32'
  ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
  : '/usr/bin/tar';

function inspectPackageArchive(file) {
 const listing = execFileSync(TAR_BIN,['-tf',file],{encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024});
 for (const rawLine of listing.split(/\r?\n/)) {
  const line = rawLine.trim();
  if (!line || line === 'pax_global_header' || line === '.' || line === './') continue;
  if (line.startsWith('/') || line.startsWith('\\') || /^[A-Za-z]:/.test(line) || /[\x00-\x1f]/.test(line)) {
   throw new Error('Unsafe path in package archive: '+path.basename(file));
  }
  const clean = line.replace(/^\.\//,'');
  if (clean.split(/[\\/]+/).filter(Boolean).some(part => part === '..' || part === '.')) {
   throw new Error('Invalid traversal path in package archive: '+path.basename(file));
  }
 }
 const verbose = execFileSync(TAR_BIN,['-tvf',file],{encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024});
 for (const rawLine of verbose.split(/\r?\n/)) {
  const line = rawLine.trim();
  if (line && /^[lhcbps]/i.test(line)) {
   throw new Error('Refusing package archive containing links or special files: '+path.basename(file));
  }
 }
 return listing;
}

// Audit the actual offline repository before passing it to the installer.
// The zzdb archives describe the entire catalog, including unselected packages.
async function inventory(repository, selected, onItem) {
 const archives = selected ?? fs.readdirSync(repository).filter(name => /\.(tar\.(lzma|xz|bz2)|cab)$/i.test(name)).sort();
 if (archives.some(name => !/^[a-z0-9][a-z0-9_.+-]*\.(?:tar\.(?:lzma|xz|bz2)|cab)$/i.test(name))) throw new Error('Invalid package archive name.');
 const editor = archives.find(name => /texworks/i.test(name));
 if (editor) throw new Error('Repository includes TeXworks: '+editor);
 if (!archives.some(name => /^miktex-pdftex-bin-x64/i.test(name))) throw new Error('Missing Windows pdfTeX package.');
 const lock = {};
 for (const [index, name] of archives.entries()) {
  onItem?.(index + 1, archives.length, name);
  const file = path.join(repository,name);
  if (!fs.lstatSync(file).isFile()) throw new Error('Unexpected package entry: '+name);
  const listing = inspectPackageArchive(file);
  if (listing.split(/\r?\n/).some(entry => /(?:^|[\\/])(?:miktex-)?texworks(?:\.exe|[\\/]|$)/i.test(entry))) {
   throw new Error('TeXworks payload in '+name);
  }
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  lock[name] = hash.digest('hex');
 }
 return lock;
}
function windowsCompilerArchives(repository) {
 const names = fs.readdirSync(repository);
 const selected = names.filter(name => /^miktex-.+-bin-x64(?:-2\.9)?\.tar\.lzma$/.test(name)
  && !/^miktex-(texworks|console|yap)-/.test(name)).sort();
 for (const tool of ['pdftex','xetex','luatex','runtime','mpmcli']) {
  if (!selected.includes('miktex-'+tool+'-bin-x64-2.9.tar.lzma')) throw new Error('Missing compiler component: '+tool);
 }
 return selected;
}
function windowsPackageLock(){
 return {...require('../miktex-windows-binaries.lock.json'),...require('../miktex-windows-config.lock.json'),...require('../miktex-windows-latex.lock.json')};
}
async function extractWindowsBinaries(repository,destination,hooks={}) {
 const expected=windowsPackageLock();
 const names=Object.keys(expected);
 hooks.onPhase?.('Verifying '+names.length+' MiKTeX archive checksums...');
 const actual=await inventory(repository,names,(i,total,name)=>hooks.onVerify?.(i,total,name));
 for(const name of names) {
  if(actual[name]!==expected[name])throw new Error('MiKTeX archive checksum mismatch: '+name);
 }
 fs.mkdirSync(destination);
 hooks.onPhase?.('Extracting '+names.length+' MiKTeX archives...');
 for(const [index,name] of names.entries()){
  hooks.onExtract?.(index+1,names.length,name);
  const isCatalog=name==='miktex-zzdb3-2.9.tar.lzma';
  const folder=isCatalog?path.join(destination,'texmf','miktex','config'):destination;
  const archiveFile = path.join(repository,name);
  inspectPackageArchive(archiveFile);
  execFileSync(TAR_BIN,['-xf',archiveFile,'-C',folder,...(isCatalog?['package-manifests.ini']:[])],{windowsHide:true});
 }
 hooks.onPhase?.('Configuring portable MiKTeX...');
 const {bin}=require('../miktex-portable.cjs').configurePortableRoot(destination);
 require('../miktex-portable.cjs').configureFonts(destination);
 for(const action of ['--set-config-value=[MPM]AutoInstall=0','--update-fndb','--mklinks']){
  hooks.onPhase?.('Running initexmf '+action+'...');
  execFileSync(path.join(bin,'initexmf.exe'),[action],{cwd:destination,windowsHide:true,timeout:120000});
 }
 return bin;
}
module.exports = {inventory,windowsCompilerArchives,extractWindowsBinaries,windowsPackageLock};
