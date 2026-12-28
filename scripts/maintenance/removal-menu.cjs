const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const ledger = require('../install-ledger.cjs');
const {removeSource} = require('./bootstrap-source.cjs');
const {choose,chooseMany,question,confirmChoice,showNote,showOutro,logWarn,logInfo} = require('../setup-terminal.cjs');

const KNOWN_ROOT_DIRS = new Set([
  'projects','chat-history','.github','docs','scripts','public','src','tests','tools','cache',
  'node_modules','.next','tmp','temp','out','toolchains',
]);
const KNOWN_ROOT_FILES = new Set([
  '.vezquill-install.json','.vezquill-source.sha256','.vezquill-shortcuts.json','.vezquill-server.log',
  'vezquill-settings.json','tsconfig.tsbuildinfo','next-env.d.ts','Vezquill Setup.lnk','.DS_Store',
]);

function readManifestTopEntries(root) {
  const manifestFile = path.join(root, '.vezquill-source.sha256');
  const set = new Set();
  const st = fs.lstatSync(manifestFile, { throwIfNoEntry: false });
  if (!st?.isFile()) return set;
  try {
    for (const line of fs.readFileSync(manifestFile, 'utf8').split(/\r?\n/)) {
      const m = /^[a-f0-9]{64}\s+\.\/(.+)$/.exec(line.trim());
      if (!m) continue;
      const top = m[1].split(/[\\/]/)[0];
      if (top) set.add(top);
    }
  } catch { /* Ignore unreadable manifest */ }
  return set;
}

function findUnrecognizedRootItems(root) {
  if (!directoryExists(root)) return [];
  const manifestTops = readManifestTopEntries(root);
  const extras = [];
  for (const name of fs.readdirSync(root)) {
    if (manifestTops.has(name) || KNOWN_ROOT_DIRS.has(name) || KNOWN_ROOT_FILES.has(name)) continue;
    const full = path.join(root, name);
    const st = fs.lstatSync(full, { throwIfNoEntry: false });
    if (!st) continue;
    extras.push({ name, path: full, isDir: st.isDirectory(), isLink: st.isSymbolicLink() });
  }
  return extras.sort((a, b) => a.name.localeCompare(b.name));
}

function detectUnrecordedSystemPackages(receipt) {
  if (process.platform !== 'win32') return [];
  const recordedIds = new Set((receipt.components || []).filter(c => c.kind === 'winget').map(c => c.packageId));
  const candidates = ['MiKTeX.MiKTeX', 'OpenJS.NodeJS.LTS', 'OpenJS.NodeJS'];
  const found = [];
  for (const pkgId of candidates) {
    if (recordedIds.has(pkgId)) continue;
    try {
      const out = cp.execFileSync('winget', ['list', '--exact', '--id', pkgId, '--accept-source-agreements'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 4000,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      if (out && out.includes(pkgId)) found.push(pkgId);
    } catch { /* WinGet absent or package missing */ }
  }
  return found;
}

function directoryExists(folder) {
  const stat = fs.lstatSync(folder, {throwIfNoEntry:false});
  if (!stat) return false;
  if (!stat.isDirectory() || fs.realpathSync(folder) !== folder)
    throw new Error('Refusing to remove a linked or unexpected folder at ' + folder);
  return true;
}

function safeIsDirNoLink(folder) {
  try {
    const stat = fs.lstatSync(folder, { throwIfNoEntry: false });
    return Boolean(stat?.isDirectory() && !stat.isSymbolicLink() && fs.realpathSync(folder) === path.resolve(folder));
  } catch { return false; }
}

function removeEmpty(folder) {
  if (directoryExists(folder) && !fs.readdirSync(folder).length) fs.rmdirSync(folder);
}

function finishFolders(plan, erase) {
  try {
    removeEmpty(plan.root);
    if (plan.local !== plan.root) removeEmpty(plan.local);
  } catch (error) {
    if (!erase || !plan.windows || !['EBUSY','EPERM','EACCES'].includes(error.code)) throw error;
    // A parent terminal can hold the working directory until the launcher exits.
    // Retry only nonrecursive deletion of these two fixed, empty directories.
    process.exitCode = 49;
    return 'retry';
  }
}

function planRemoval(root, data, home = os.homedir(), platform = process.platform) {
  const receipt = ledger.read(root);
  const windows = platform === 'win32';
  const local = windows ? path.resolve(process.env.LOCALAPPDATA || path.join(home,'AppData','Local'),'Vezquill')
    : path.join(home,'.local','share','Vezquill');
  const mac = platform === 'darwin';
  const standard = windows ? path.join(local,'source') : mac ? path.join(home,'Applications','Vezquill') : local;
  const chatBase = mac ? root : local;
  const canErase = Boolean(receipt.sourceManifestHash && root === standard && path.resolve(data) === root &&
    !fs.existsSync(path.join(root,'.git')) && !process.env.VEZQUILL_CHAT_HISTORY_DIR &&
    (windows || mac || !process.env.XDG_DATA_HOME || path.resolve(process.env.XDG_DATA_HOME) === path.dirname(local)));
  const personal = [...new Set([path.join(root,'projects'),path.join(root,'chat-history'),path.join(chatBase,'chat-history')])];
  const tools = mac ? ledger.macToolDirectory(root,receipt.id,home) : path.join(local,'toolchains',receipt.id);
  return {root,local:mac ? path.dirname(path.dirname(tools)) : local,personal,tools,chatBase,canErase,windows,id:receipt.id};
}

function validate(plan, erase) {
  if (!directoryExists(plan.root)) throw new Error('Installation folder missing.');
  if (erase) {
    if (!plan.canErase) throw new Error('Full removal requires a standard managed installation.');
    if (ledger.read(plan.root).id !== plan.id || fs.existsSync(path.join(plan.root,'.git')))
      throw new Error('Installation changed. Start uninstall again.');
    for (const folder of plan.personal) directoryExists(folder);
  }
}

function removeMarkers(plan, erase) {
  const parent = path.dirname(plan.tools);
  if (!directoryExists(parent)) return;
  if (parent === path.join(plan.root,'toolchains')) {
    for (const dir of [parent,plan.tools]) {
      if (!directoryExists(dir)) continue;
      const finder = path.join(dir,'.DS_Store');
      if (fs.lstatSync(finder,{throwIfNoEntry:false})?.isFile()) fs.unlinkSync(finder);
    }
  }
  const ids = erase ? fs.readdirSync(parent) : [plan.id];
  for (const id of ids) {
    if (!/^[a-f0-9-]{36}$/.test(id)) continue;
    const folder = path.join(parent,id);
    if (!fs.lstatSync(folder,{throwIfNoEntry:false})?.isDirectory() || !directoryExists(folder)) continue;
    const marker = path.join(folder,'.vezquill-root');
    if (fs.readdirSync(folder).length === 1 && fs.lstatSync(marker,{throwIfNoEntry:false})?.isFile()
        && fs.readFileSync(marker,'utf8').trim() === plan.root) {
      fs.unlinkSync(marker);
      removeEmpty(folder);
    }
  }
  removeEmpty(parent);
}

// Legacy builds generated these demo assets outside the download manifest.
// Preserve edited files and never walk through linked folders.
function cleanLegacyBuild(root) {
  const hashes = {
    "article.gz": "8a4dd57dd0abc99a7c20338868bf7b5edc00b81709fef25b18a0f7558d2079e4",
    "LICENSE": "504eabd132c7cba321079c6dfba9bef2a9bd6ec688dcfa123172291e81ec88f7",
    "pdftex-worker.js": "878beb1420343ee26d26da37bfbcf2e38870288ccc031f18223e696f4cc2a812"
  };
  function prune(relative) {
    const dir = path.join(root, relative);
    if (!safeIsDirNoLink(dir)) return;
    if (relative === 'public/vendor/tex-demo') {
      for (const [name,digest] of Object.entries(hashes)) {
        const file = path.join(dir,name);
        const info = fs.lstatSync(file,{throwIfNoEntry:false});
        if (info?.isFile() && info.size < 5000000 &&
            require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex') === digest)
          fs.unlinkSync(file);
      }
    }
    if (relative === 'scripts/__pycache__') {
      if (safeIsDirNoLink(path.join(root, 'scripts')) && safeIsDirNoLink(dir)) {
        fs.rmSync(dir, { recursive: true, maxRetries: 3 });
      }
      return;
    }
    removeEmpty(dir);
  }
  for (const dir of ['public/vendor/tex-demo','.github/workflows','.github','docs','scripts/fixtures','scripts/__pycache__','scripts']) prune(dir);
}

function clearDirectoryContents(dir) {
  if (!directoryExists(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const target = path.join(dir, name);
    const stat = fs.lstatSync(target, { throwIfNoEntry: false });
    if (!stat) continue;
    if (stat.isSymbolicLink()) fs.unlinkSync(target);
    else if (stat.isDirectory()) fs.rmSync(target, { recursive: true, force: true, maxRetries: 3 });
    else fs.unlinkSync(target);
  }
}

function finishRemoval(plan, erase, removeSet = null, data = plan.root, orphans = []) {
  validate(plan,erase);
  const {root,personal,local,chatBase} = plan;
  if (erase) {
    removeMarkers(plan,true);
    for (const folder of personal) {
      if (directoryExists(folder)) fs.rmSync(folder,{recursive:true,maxRetries:3});
    }
    if (chatBase !== root && chatBase !== local) removeEmpty(chatBase);
    clearDirectoryContents(root);
    return finishFolders(plan,true);
  }
  const wants = key => !removeSet || removeSet.has(key);
  let downloaded = false;
  const remainingTools = ledger.read(root).components.some(item => item.id !== 'workspace');
  if (wants('source') && !remainingTools) {
    removeMarkers(plan,false);
    downloaded = removeSource(root);
    cleanLegacyBuild(root);
  }
  if (wants('projects')) {
    const projectsDir = path.join(data,'projects');
    if (directoryExists(projectsDir)) fs.rmSync(projectsDir,{recursive:true,maxRetries:3});
  }
  if (wants('chats')) {
    for (const chatDir of new Set([path.join(root,'chat-history'),path.join(chatBase,'chat-history')])) {
      if (directoryExists(chatDir)) fs.rmSync(chatDir,{recursive:true,maxRetries:3});
    }
    if (chatBase !== root && chatBase !== local) removeEmpty(chatBase);
  }
  if (wants('settings')) {
    const settingsFile = path.join(data,'vezquill-settings.json');
    const st = fs.lstatSync(settingsFile,{throwIfNoEntry:false});
    if (st?.isFile()) fs.unlinkSync(settingsFile);
  }
  for (const orphan of orphans) {
    if (wants('orphan:'+orphan.id)) {
      try { ledger.removeOrphanToolchain(orphan.path, [root]); } catch { /* Refuse linked or active */ }
    }
  }
  if (removeSet) {
    for (const key of removeSet) {
      if (!key.startsWith('extra:')) continue;
      const name = key.slice('extra:'.length);
      if (!name || name.includes('/') || name.includes('\\') || name === '..' || name === '.') continue;
      const target = path.join(root, name);
      const st = fs.lstatSync(target, { throwIfNoEntry: false });
      if (!st || st.isSymbolicLink()) continue;
      if (st.isDirectory() && directoryExists(target)) fs.rmSync(target, { recursive: true, maxRetries: 3 });
      else if (st.isFile()) fs.unlinkSync(target);
    }
  }
  if (downloaded) {
    removeEmpty(path.join(root,'cache'));
    removeEmpty(path.join(root,'public','vendor'));
    removeEmpty(path.join(root,'public'));
    const finder = path.join(root,'.DS_Store');
    if (fs.lstatSync(finder,{throwIfNoEntry:false})?.isFile()) fs.unlinkSync(finder);
    return finishFolders(plan,false);
  }
  if (local !== root) removeEmpty(local);
}

function buildSelectiveInventory(plan, data) {
  const { root, chatBase } = plan;
  const receipt = ledger.read(root);
  const items = [];
  const defaultRemove = [];

  const projectsDir = path.resolve(data, 'projects');
  if (safeIsDirNoLink(projectsDir)) {
    items.push({ value: 'projects', label: 'Saved papers & projects', hint: projectsDir });
  }
  const chatDir = [path.join(chatBase, 'chat-history'), path.join(root, 'chat-history')].find(d => safeIsDirNoLink(d));
  if (chatDir) {
    items.push({ value: 'chats', label: 'AI chat history (may be shared)', hint: chatDir });
  }
  const settingsFile = path.join(path.resolve(data), 'vezquill-settings.json');
  if (fs.lstatSync(settingsFile, { throwIfNoEntry: false })?.isFile()) {
    items.push({ value: 'settings', label: 'Application settings', hint: settingsFile });
  }
  if (receipt.sourceManifestHash && fs.existsSync(path.join(root, '.vezquill-source.sha256'))) {
    items.push({ value: 'source', label: 'App source & launcher files (clears scripts/__pycache__)', hint: root });
    defaultRemove.push('source');
  }
  const hasGenerated = Boolean(receipt.outputs) ||
    ['node_modules','.next','tmp','temp','out','.vezquill-server.log'].some(n => fs.existsSync(path.join(data, n)) || fs.existsSync(path.join(root, n)));
  if (hasGenerated) {
    items.push({ value: 'generated', label: 'Generated build outputs, node_modules & server log', hint: root });
    defaultRemove.push('generated');
  }
  const hasShortcuts = fs.existsSync(path.join(root, '.vezquill-shortcuts.json')) ||
    (process.platform === 'darwin' && fs.existsSync(path.join(os.homedir(), 'Applications', 'Vezquill.app')));
  if (hasShortcuts) {
    items.push({ value: 'shortcuts', label: process.platform === 'darwin' ? 'macOS Vezquill.app launcher' : 'Desktop & Start Menu shortcuts', hint: 'Points to this install' });
    defaultRemove.push('shortcuts');
  }
  for (const comp of receipt.components || []) {
    if (comp.id === 'workspace') continue;
    const isCompiler = ['tiny','texlive','miktex','basictex','mactex'].includes(comp.id);
    const label = isCompiler
      ? `Managed TeX compiler: ${comp.id}`
      : comp.id === 'crawl4ai'
      ? 'Private Crawl4AI & Chromium browser'
      : comp.id === 'node'
      ? 'Private Node.js runtime'
      : comp.id === 'npm-cache'
      ? 'Managed npm cache'
      : `Managed component: ${comp.id}`;
    items.push({ value: 'component:' + comp.id, label, hint: comp.path || comp.packageId || comp.status });
    defaultRemove.push('component:' + comp.id);
  }
  const orphans = ledger.findOrphanToolchains([root]);
  for (const orphan of orphans) {
    items.push({
      value: 'orphan:' + orphan.id,
      label: `Orphaned toolchain (${ledger.formatBytes(orphan.sizeBytes)})`,
      hint: `${orphan.components.join(', ') || orphan.id} · ${orphan.reason}`,
    });
  }
  for (const extra of findUnrecognizedRootItems(root)) {
    if (extra.isLink) continue;
    items.push({
      value: 'extra:' + extra.name,
      label: `Other file/folder: ${extra.name}`,
      hint: extra.isDir ? 'Unrecognized folder in source/' : 'Unrecognized file in source/',
    });
  }
  return { items, defaultRemove, orphans, receipt };
}

async function confirmExactPhrase(label, phrase) {
  const validate = value => {
    if (String(value ?? '').trim() === phrase) return undefined;
    return `Incorrect confirmation. Please type ${phrase} in uppercase. Press Esc to cancel.`;
  };
  for (;;) {
    let answer;
    try {
      answer = await question(label, { placeholder: phrase, silentCancel: true, validate });
    } catch (error) {
      if (error?.clackCancelled) return false;
      throw error;
    }
    if (answer === null) return false;
    const problem = validate(answer);
    if (!problem) return true;
    await logWarn(problem);
  }
}

async function uninstallManaged(root,data,removeInstallation) {
  const plan = planRemoval(root,data);
  const choice = await choose('What would you like to remove?', [
    {value:'select',label:'Uninstall selectively',detail:'Choose exactly which existing papers, chats, settings, app files, shortcuts, caches, and private toolchains to remove or keep.'},
    ...(plan.canErase ? [{value:'erase',label:'Remove everything',detail:'Permanently delete the entire installation folder (including modified or added files inside it), tools, settings, papers, recycle bin, snapshots, reviews and saved chats.'}] : []),
    {value:'cancel',label:'Cancel',detail:'Keep everything.'},
  ]);
  if (choice === 'cancel') return showOutro('Nothing was removed.');
  const erase = choice === 'erase';
  validate(plan,erase);

  let removeSet = null;
  let orphans = [];
  let items = [];
  if (!erase) {
    const inv = buildSelectiveInventory(plan, data);
    items = inv.items;
    orphans = inv.orphans;
    const shared = detectUnrecordedSystemPackages(inv.receipt);
    if (shared.length) {
      await logInfo('Shared system programs detected (untouched): ' + shared.join(', '));
    }
    if (!items.length) return showOutro('No removable items found.');
    let picked;
    try {
      picked = await chooseMany('Select items to REMOVE (checked = deleted, unchecked = kept)', items, inv.defaultRemove);
    } catch (error) {
      if (error?.clackCancelled) return showOutro('Nothing was removed.');
      throw error;
    }
    removeSet = new Set(picked);
    if (!removeSet.size) return showOutro('Nothing was selected. Nothing was removed.');
    const keptTools = (inv.receipt.components || []).filter(c => c.id !== 'workspace' && !removeSet.has('component:' + c.id));
    if (removeSet.has('source') && keptTools.length) {
      removeSet.delete('source');
      await logInfo('Keeping app source & receipt so kept managed tool(s) remain tracked: ' + keptTools.map(c => c.id).join(', '));
    }
    if (!removeSet.size) return showOutro('Nothing removable remained selected. Nothing was removed.');
  }

  const deletingPersonal = !erase && (removeSet.has('projects') || removeSet.has('chats') || [...removeSet].some(k => k.startsWith('extra:')));
  let details;
  if (erase) {
    details = 'Permanently delete the entire installation folder (' + root + '), including any modified or manually added files inside it, plus all papers, snapshots, reviews and chats. Saved chats may be shared with other Vezquill installations. Choose "Uninstall selectively" to keep items.\n' + plan.personal.join('\n');
  } else {
    const delLines = items.filter(i => removeSet.has(i.value)).map(i => '  ✗ ' + i.label);
    const keepLines = items.filter(i => !removeSet.has(i.value)).map(i => '  ✓ ' + i.label);
    details = 'Will be permanently deleted:\n' + delLines.join('\n') +
      (keepLines.length ? '\n\nWill be kept:\n' + keepLines.join('\n') : '');
  }
  await showNote('Uninstall from ' + root + '\nKeep independently installed software and browser data.\n\n' + details,'Review removal');
  const confirmed = erase || deletingPersonal
    ? await confirmExactPhrase('Type DELETE to permanently remove the selected items. This cannot be undone.', 'DELETE')
    : await confirmChoice('Proceed with selective uninstall?',{initialValue:false});
  if (!confirmed) return showOutro('Nothing was removed.');
  process.chdir(plan.windows && plan.canErase ? path.dirname(plan.local) : path.dirname(root));
  const settingsMode = erase || removeSet.has('settings') ? 'overwrite' : 'keep';
  await removeInstallation(root,data,{settingsMode,selected:removeSet ? [...removeSet] : undefined});
  const result = finishRemoval(plan,erase,removeSet,data,orphans);
  const folder = plan.windows && plan.canErase ? plan.local : root;
  await showOutro('Vezquill uninstalled.' + (result==='retry'
    ? ' Close terminals in the installation folder. Windows will retry removing empty folders for one minute.'
    : fs.existsSync(folder) ? ' Remaining files kept in ' + folder : ' Installation folder removed.'));
  // Keep the result readable in a terminal opened by the dashboard.
  if (process.stdout.isTTY) await new Promise(resolve => setTimeout(resolve, 5000));
  return true;
}

module.exports = {planRemoval,validate,removeMarkers,cleanLegacyBuild,finishRemoval,buildSelectiveInventory,uninstallManaged};
