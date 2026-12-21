const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const ledger = require('../install-ledger.cjs');

const marker = path.join('Contents', 'Resources', 'vezquill-owner.json');
const apps = () => path.join(os.homedir(), 'Applications');

function owned(app, root) {
  const file = path.join(app, marker);
  const stat = fs.lstatSync(file, {throwIfNoEntry:false});
  if (!stat?.isFile() || fs.realpathSync(file) !== file) return false;
  const owner = JSON.parse(fs.readFileSync(file, 'utf8'));
  return owner.id === ledger.read(root).id && owner.root === root;
}

async function createMacLauncher(root, directory = root, run = execFileSync) {
  fs.mkdirSync(directory, {recursive:true});
  if (fs.realpathSync(directory) !== directory) throw new Error('Applications folder is linked.');
  const target = path.join(directory, 'Vezquill.app');
  if (fs.lstatSync(target, {throwIfNoEntry:false})) {
    if (!owned(target, root)) throw new Error('Another app already uses ' + target);
    return target;
  }
  const stage = fs.mkdtempSync(path.join(directory, '.vezquill-launch-'));
  try {
    const bundle = path.join(stage, 'Vezquill.app');
    const script = [
      'try',
      'set appFolder to ' + JSON.stringify(root),
      'set nodeFolder to ' + JSON.stringify(path.dirname(process.execPath)),
      'do shell script "cd " & quoted form of appFolder & " && PATH=" & quoted form of nodeFolder & ":/opt/homebrew/bin:/usr/local/bin:$PATH /bin/bash ./setup.sh --run"',
      'on error reason',
      'display alert "Vezquill could not start" message (reason & return & "Open Vezquill Setup.command in the installation folder to repair it.") as critical',
      'end try',
    ].join('\n');
    run('/usr/bin/osacompile', ['-o', bundle, '-e', script]);
    const icons = path.join(stage, 'Vezquill.iconset');
    fs.mkdirSync(icons);
    const sharp = require('sharp');
    for (const size of [16,32,128,256,512]) {
      for (const scale of [1,2]) {
        const name = 'icon_' + size + 'x' + size + (scale === 2 ? '@2x' : '') + '.png';
        await sharp(path.join(root, 'public', 'favicon.svg'), {density:600})
          .resize(size * scale, size * scale).png().toFile(path.join(icons, name));
      }
    }
    run('/usr/bin/iconutil', ['-c','icns','-o',path.join(bundle,'Contents','Resources','applet.icns'),icons]);
    fs.writeFileSync(path.join(bundle, marker), JSON.stringify({root,id:ledger.read(root).id}));
    run('/usr/bin/codesign', ['--force','--sign','-',bundle], {stdio:'pipe'});
    fs.renameSync(bundle, target);
    if (directory === root && root !== apps()) removeMacLauncher(root, apps());
    return target;
  } finally {
    fs.rmSync(stage, {recursive:true,force:true});
  }
}

function removeMacLauncher(root, directory) {
  if (!directory) {
    removeMacLauncher(root,root);
    removeMacLauncher(root,apps());
    return;
  }
  const app = path.join(directory, 'Vezquill.app');
  if (owned(app, root)) fs.rmSync(app, {recursive:true});
}

module.exports = {createMacLauncher,removeMacLauncher};
