// Package a clean commit. Developer ZIPs and clones keep the full tree.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {included, desktopText, installers} = require('../../scripts/maintenance/distribution.cjs');
const {parseBundleInfo} = require('../../scripts/update-source.cjs');
const {validateRelease} = require('./validate.cjs');

process.chdir(path.resolve(__dirname, '../..'));
const git = (...args) => execFileSync('git', args, {encoding:'utf8'});
const tar = (...args) => execFileSync('tar', args, {encoding:'utf8'});
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
assert(!git('status','--porcelain').trim(), 'Commit changes before packaging.');
const revision = git('rev-parse','HEAD').trim();
const {version,vezquillBuild} = JSON.parse(git('show',revision+':package.json'));
assert(Number.isSafeInteger(vezquillBuild) && vezquillBuild>0 && vezquillBuild<1e8);
assert.match(version,/^\d+\.\d+\.\d+$/);
fs.mkdirSync('tmp',{recursive:true});
const dir = fs.mkdtempSync('tmp/release-');
const source = dir+'/source';
const output = dir+'/assets';
fs.mkdirSync(source);
fs.mkdirSync(output);
git('archive','-o',dir+'/base.tar',revision);
tar('-xf',dir+'/base.tar','-C',source);
const tracked = git('ls-tree','-rz','--name-only',revision).split('\0').filter(Boolean);
for (const file of tracked.filter(name=>name.startsWith('scripts/'))) {
  assert(Object.keys(installers).some(os=>included(file,os)), 'Classify new runtime file: '+file);
}
const generated = ['package.json','README.md','START-HERE.txt'];
const manifest = '.vezquill-source.sha256';
for (const name of ['package.json','README.md']) {
  const file = source+'/'+name;
  fs.writeFileSync(file,desktopText(name,fs.readFileSync(file,'utf8'),version));
}
const targets = [
  ['win32','Windows','zip','Vezquill Setup.cmd','Double-click Vezquill Setup.cmd.'],
  ['darwin','macOS','tar.gz','Vezquill Setup.command','Open Vezquill Setup.command or run bash ./setup.sh.'],
  ['linux','Linux','tar.gz','setup.sh','Install Node.js 22.13+ and npm, then run bash ./setup.sh.'],
];
const sums = [];
for (const [platform,label,format,launcher,instruction] of targets) {
  const root = 'Vezquill-'+version+'-'+label;
  const file = root+'.'+format;
  const archive = output+'/'+file;
  const paths = tracked.filter(name => included(name,platform) && !generated.includes(name));
  fs.writeFileSync(source+'/START-HERE.txt',[
    'Vezquill '+version,'Source revision '+revision,'Build '+vezquillBuild,'',
    'Extract the entire archive, including hidden files, to a writable folder.',
    instruction,'Choose Install and run. Setup requires internet access.',
    'See README.md for updates, storage and uninstallation.','',
  ].join('\n'));
  const names = [...paths,...generated].sort();
  fs.writeFileSync(source+'/'+manifest,names.map(name=>hash(source+'/'+name)+'  ./'+name+'\n').join(''));
  git('archive','--prefix='+root+'/',...[...generated,manifest].map(name=>'--add-file='+source+'/'+name),
    '-o',archive,revision,'--',...paths);
  const entries = tar('-tf',archive).split(/\r?\n/).filter(name=>name && !name.endsWith('/'));
  assert.deepEqual(entries.sort(),[...names,manifest].map(name=>root+'/'+name).sort());
  tar('-xf',archive,'-C',dir);
  const folder = path.resolve(dir,root);
  const info = parseBundleInfo(folder);
  assert.equal(info.revision,revision);
  assert.equal(info.version,version);
  for (const name of installers[platform]) assert(info.files.has(name),'Missing '+name);
  for (const name of info.files.keys()) {
    if (platform !== 'win32') assert(!/\.cmd$|\.ps1$|\/miktex-|\/setup-shortcut\./i.test(name),name);
    if (platform !== 'darwin') assert(!/\.command$|\.jxa$|\/mac-/i.test(name),name);
    if (platform === 'win32') assert(!/\.sh$|\/uninstall-managed\.cjs$/i.test(name),name);
  }
  for (const name of [launcher,'scripts/maintenance/removal-menu.cjs','LICENSE','package-lock.json','scripts/maintenance.cjs',
    'scripts/launch-local.cjs','scripts/maintenance/bootstrap-source.cjs','scripts/uninstall-wizard.cjs',
    'scripts/sync-pdf-assets.cjs','scripts/setup-core.cjs','src/app/page.tsx','public/favicon.svg',
    ...(platform==='win32'?['bootstrap.ps1','scripts/setup-windows.ps1','scripts/uninstall-windows.ps1',
      'scripts/installer/setup-shortcut.cjs']:['bootstrap.sh','setup.sh','scripts/uninstall-unix.sh']),
    ...(platform==='darwin'?['Vezquill Uninstall.command','scripts/installer/mac-tools.sh','scripts/installer/mac-launcher.cjs','scripts/installer/mac-package-state.cjs']:[]),
  ]) assert(info.files.has(name),'Missing '+name);
  assert(!names.some(name=>/^(tools|tests|docs|\.github)\//.test(name)));
  if (platform==='win32') {
    assert(info.files.has('scripts/installer/miktex-setup.cjs'));
  } else {
    for (const name of new Set([launcher,'setup.sh',...(platform==='darwin'?['Vezquill Uninstall.command']:[])])) {
      assert.match(tar('-tvf',archive,root+'/'+name),/^-..x/);
    }
  }
  sums.push(hash(archive)+'  '+file);
  console.log('Verified',file,names.length,'files plus manifest');
}
fs.writeFileSync(output+'/SHA256SUMS.txt',sums.join('\n')+'\n');
const check=validateRelease({
  assetsDir:output,
  revision,
  version,
  build:vezquillBuild,
  tag:'v'+version,
  requireTagMatch:false,
  requireGithub:false,
});
assert(check.ok,'Release asset validation failed:\n'+check.errors.map(e=>' - '+e).join('\n'));
console.log('Release assets:',output);
