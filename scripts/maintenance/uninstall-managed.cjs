const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ledger = require('../install-ledger.cjs');
const {removeSource} = require('./bootstrap-source.cjs');
const {choose,question,confirmChoice,showNote,showOutro} = require('../setup-terminal.cjs');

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

function planRemoval(root, data, home = os.homedir(), platform = process.platform) {
  const receipt = ledger.read(root);
  const local = path.join(home,'.local','share','Vezquill');
  const mac = platform === 'darwin';
  const standard = mac ? path.join(home,'Applications','Vezquill') : local;
  const chatBase = mac ? path.join(home,'Library','Application Support','Vezquill') : local;
  const canErase = Boolean(receipt.sourceManifestHash && root === standard && path.resolve(data) === root &&
    !fs.existsSync(path.join(root,'.git')) && !process.env.VEZQUILL_CHAT_HISTORY_DIR &&
    (mac || !process.env.XDG_DATA_HOME || path.resolve(process.env.XDG_DATA_HOME) === path.dirname(local)));
  const personal = [...new Set([path.join(root,'projects'),path.join(root,'chat-history'),path.join(chatBase,'chat-history')])];
  const tools = path.join(local,'toolchains',receipt.id);
  return {root,local,personal,tools,chatBase,canErase};
}

function validate(plan, erase) {
  if (!directoryExists(plan.root)) throw new Error('Installation folder missing.');
  if (erase) {
    if (!plan.canErase) throw new Error('Full removal requires a standard managed installation.');
    for (const folder of plan.personal) directoryExists(folder);
  }
}

function finishRemoval(plan, erase) {
  validate(plan,erase);
  const {root,personal,tools,local,chatBase} = plan;
  const downloaded = removeSource(root);
  if (erase && downloaded) {
    for (const folder of personal) {
      if (directoryExists(folder)) fs.rmSync(folder,{recursive:true,maxRetries:3});
    }
    if (chatBase !== root) removeEmpty(chatBase);
  }
  if (directoryExists(tools)) {
    const marker = path.join(tools,'.vezquill-root');
    if (fs.lstatSync(marker,{throwIfNoEntry:false})?.isFile() &&
        fs.readFileSync(marker,'utf8').trim() === root && fs.readdirSync(tools).length === 1) {
      fs.unlinkSync(marker);
      removeEmpty(tools);
    }
  }
  removeEmpty(path.dirname(tools));
  if (local !== root) removeEmpty(local);
  if (downloaded) {
    removeEmpty(path.join(root,'public','vendor'));
    removeEmpty(path.join(root,'public'));
    const finder = path.join(root,'.DS_Store');
    if (fs.lstatSync(finder,{throwIfNoEntry:false})?.isFile()) fs.unlinkSync(finder);
    removeEmpty(root);
  }
}

async function uninstallManaged(root,data,removeInstallation) {
  const plan = planRemoval(root,data);
  const choice = await choose('What would you like to remove?', [
    {value:'keep',label:'Uninstall Vezquill and keep my work',detail:'Remove the app and its private tools. Keep papers, snapshots, reviews and saved chats.'},
    ...(plan.canErase ? [{value:'erase',label:'Remove Vezquill and delete all my work',detail:'Permanently delete papers, the recycle bin, snapshots, reviews and saved chats.'}] : []),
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
    ? await question('Type DELETE to permanently remove this work. This cannot be undone.') === 'DELETE'
    : await confirmChoice('Uninstall and keep my work?',{initialValue:false});
  if (!confirmed) return showOutro('Nothing was removed.');
  process.chdir(path.dirname(root));
  const changed = require('../install-settings.cjs').inspectSettings(root,data) === 'changed';
  await removeInstallation(root,data,{settingsMode:erase?'overwrite':changed?'keep':'strict'});
  finishRemoval(plan,erase);
  await showOutro('Vezquill uninstalled.' + (fs.existsSync(root) ? ' Remaining files kept in ' + root : ' Installation folder removed.'));
}

module.exports = {planRemoval,finishRemoval,uninstallManaged};
