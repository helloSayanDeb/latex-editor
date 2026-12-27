const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ledger = require('../install-ledger.cjs');
const {removeSource} = require('./bootstrap-source.cjs');
const {choose,question,confirmChoice,showNote,showOutro,logWarn} = require('../setup-terminal.cjs');

function directoryExists(folder) {
  const stat = fs.lstatSync(folder, {throwIfNoEntry:false});
  if (!stat) return false;
  if (!stat.isDirectory() || fs.realpathSync(folder) !== folder)
    throw new Error('Refusing to remove a linked or unexpected folder at ' + folder);
  return true;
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
    const stat = fs.lstatSync(dir,{throwIfNoEntry:false});
    if (!stat?.isDirectory() || fs.realpathSync(dir) !== dir) return;
    if (relative === 'public/vendor/tex-demo') {
      for (const [name,digest] of Object.entries(hashes)) {
        const file = path.join(dir,name);
        const info = fs.lstatSync(file,{throwIfNoEntry:false});
        if (info?.isFile() && info.size < 5000000 &&
            require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex') === digest)
          fs.unlinkSync(file);
      }
    }
    removeEmpty(dir);
  }
  for (const dir of ['public/vendor/tex-demo','.github/workflows','.github','docs','scripts/fixtures','scripts']) prune(dir);
}

function finishRemoval(plan, erase) {
  validate(plan,erase);
  const {root,personal,local,chatBase} = plan;
  removeMarkers(plan,erase);
  const downloaded = removeSource(root);
  if (erase && downloaded) {
    for (const folder of personal) {
      if (directoryExists(folder)) fs.rmSync(folder,{recursive:true,maxRetries:3});
    }
    if (chatBase !== root && chatBase !== local) removeEmpty(chatBase);
  }
  if (downloaded) {
    cleanLegacyBuild(root);
    removeEmpty(path.join(root,'cache'));
    removeEmpty(path.join(root,'public','vendor'));
    removeEmpty(path.join(root,'public'));
    const finder = path.join(root,'.DS_Store');
    if (fs.lstatSync(finder,{throwIfNoEntry:false})?.isFile()) fs.unlinkSync(finder);
    return finishFolders(plan,erase);
  }
  if (local !== root) removeEmpty(local);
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
    {value:'keep',label:'Uninstall and keep my work',detail:'Remove the app and its private tools. Keep papers, snapshots, reviews and saved chats.'},
    ...(plan.canErase ? [{value:'erase',label:'Remove everything',detail:'Permanently delete the app, its tools, settings, papers, recycle bin, snapshots, reviews and saved chats.'}] : []),
    {value:'cancel',label:'Cancel',detail:'Keep everything.'},
  ]);
  if (choice === 'cancel') return showOutro('Nothing was removed.');
  const erase = choice === 'erase';
  validate(plan,erase);
  const details = erase
    ? 'Permanently delete all papers, including archived and deleted papers, snapshots, reviews and chats. Saved chats may be shared with other Vezquill installations.\n' + plan.personal.join('\n')
    : 'Keep your papers in ' + path.resolve(data,'projects') + ' and keep saved chats.';
  await showNote('Uninstall from ' + root + '\nRemove tools installed by Vezquill. Keep independently installed software, browser data and unrelated files.\n' + details,'Review removal');
  const confirmed = erase
    ? await confirmExactPhrase('Type DELETE to permanently remove this work. This cannot be undone.', 'DELETE')
    : await confirmChoice('Uninstall and keep my work?',{initialValue:false});
  if (!confirmed) return showOutro('Nothing was removed.');
  process.chdir(plan.windows && plan.canErase ? path.dirname(plan.local) : path.dirname(root));
  if (erase) require('../update-source.cjs').inspect(root,ledger.read(root).sourceManifestHash);
  const changed = require('../install-settings.cjs').inspectSettings(root,data) === 'changed';
  await removeInstallation(root,data,{settingsMode:erase?'overwrite':changed?'keep':'strict'});
  const result = finishRemoval(plan,erase);
  const folder = plan.windows && plan.canErase ? plan.local : root;
  await showOutro('Vezquill uninstalled.' + (result==='retry'
    ? ' Close terminals in the installation folder. Windows will retry removing empty folders for one minute.'
    : fs.existsSync(folder) ? ' Remaining files kept in ' + folder : ' Installation folder removed.'));
  // Keep the result readable in a terminal opened by the dashboard.
  if (process.stdout.isTTY) await new Promise(resolve => setTimeout(resolve, 5000));
  return true;
}

module.exports = {planRemoval,finishRemoval,uninstallManaged};
