// Interactive, destructive lifecycle check for a disposable hosted Windows runner.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {setTimeout: delay} = require('node:timers/promises');
assert(process.platform === 'win32' && process.env.RUNNER_ENVIRONMENT === 'github-hosted');
const pty = require(path.join(process.env.RUNNER_TEMP, 'terminal/node_modules/node-pty'));
const root = process.cwd();
const env = {...process.env, NO_COLOR:'1'};
const privateNode = env.RUNTIME_KIND === 'private';
const pathKey = Object.keys(env).find(key => key.toLowerCase() === 'path');
if (privateNode) env[pathKey] = env[pathKey].split(';').filter(dir => !fs.existsSync(path.join(dir,'node.exe'))).join(';');
const ps = command => execFileSync('powershell.exe',['-NoProfile','-Command',command],{encoding:'utf8'}).trim();
const setup = () => {
  const term = pty.spawn('cmd.exe',['/d','/c','Lemmata Setup.cmd'],{cwd:root,env,cols:120,rows:48});
  let buffer = '', exitCode;
  let history = '';
  term.onData(chunk => {
    const output = require('node:util').stripVTControlCharacters(chunk);
    buffer = (buffer + output).slice(-200000);
    history = (history + output).slice(-200000);
  });
  term.onExit(event => { exitCode = event.exitCode; });
  const diagnostic=()=>history.split(/[\r\n]+/).map(line=>line.trim())
    .filter(line=>/[a-z]{3}/i.test(line)).slice(-45).join('\n');
  return {
    async answer(text, keys, timeout = 600000) {
      const deadline = Date.now()+timeout;
      const matched=()=>typeof text==='string'?buffer.includes(text):text.test(buffer);
      while (!matched()) {
        if (exitCode!==undefined || Date.now()>deadline) throw Error('Expected '+text+' (exit '+(exitCode??'pending')+').\n'+diagnostic());
        await delay(200);
      }
      const seen=buffer;
      buffer = '';
      term.write(keys);
      return seen;
    },
    async finish() {
      for(let n=0;n<300 && exitCode===undefined;n++) await delay(200);
      assert.equal(exitCode,0,diagnostic());
    },
    send: keys => term.write(keys),
    close: () => term.kill(),
  };
};
async function main(){
  const installer = setup();
  if(privateNode) await installer.answer('[y/N]', 'y\r');
  await installer.answer('Press Enter to continue','\r');
  await installer.answer('Install and run','\r'); // first option is Install
  await installer.answer('Choose a compiler installation','2\r'); // TinyTeX, private to this installation
  await installer.answer('Install selected distribution','\r');
  await installer.answer('Choose the default engine','\r');
  await installer.finish();
  const receipt=JSON.parse(fs.readFileSync('.lemmata-install.json','utf8').replace(/^\uFEFF/,''));
  const owned = receipt.components.filter(item=>item.path);
  assert(owned.some(item=>item.id==='tiny'));
  assert.equal(owned.some(item=>item.id==='node'),privateNode);
  const shortcuts=['Programs','DesktopDirectory'].map(folder=>path.join(ps("[Environment]::GetFolderPath('"+folder+"')"),'Lemmata.lnk'));
  assert(shortcuts.every(file=>fs.existsSync(file)));
  async function launchShortcut() {
  ps("Start-Process -WindowStyle Hidden -FilePath (Join-Path ([Environment]::GetFolderPath('Programs')) 'Lemmata.lnk')");
  for(let n=0;n<120;n++){
    let page;
    try {page=await fetch('http://127.0.0.1:2303/',{signal:AbortSignal.timeout(3000)});} catch {}
    if(page){
      await page.body?.cancel();
      if(page.ok){
        const cookie=page.headers.get('set-cookie')?.match(/lemmata_session=[a-f0-9]{64}/)?.[0];
        assert(cookie,'Workstation did not establish a local session');
        return cookie;
      }
    }
    await delay(1000);
  }
  throw Error('Start Menu shortcut did not open the workstation');
  }
  const cookie=await launchShortcut();
  const api='http://127.0.0.1:2303/api/projects';
  const source='\\documentclass{article}\n\\begin{document}Saved paper\\end{document}';
  const created=await (await fetch(api,{method:'POST',headers:{cookie,'Content-Type':'application/json',Origin:'http://127.0.0.1:2303'},body:JSON.stringify({name:'Windows round trip',files:{'main.tex':source}})})).json();
  assert(created.ok,created.error);
  ps("$server=Get-NetTCPConnection -LocalPort 2303 -State Listen; Stop-Process -Id $server.OwningProcess -Force");
  const remove=setup();
  await remove.answer('Press Enter to continue','\r');
  await remove.answer('3. Uninstall','3\r');
  // A machine with shared tools offers an additional, optional selection.
  const preview=await remove.answer(/press Enter to keep all|or A for individual options/i,'');
  assert(preview.includes('projects'),'Missing saved-paper location');
  if(preview.includes('keep all')){
    remove.send('\r');
    await remove.answer('or A for individual options','y\r');
  }else remove.send('y\r');
  await remove.finish();
  assert(shortcuts.every(file=>!fs.existsSync(file)));
  for(const item of owned) assert(!fs.existsSync(item.path),item.path);
  for(const output of ['node_modules','.next']) assert(!fs.existsSync(output),output);
  if(!privateNode) assert(fs.existsSync(process.execPath));
  const reopened=setup();
  if(privateNode) await reopened.answer('[y/N]','y\r');
  await reopened.answer('Press Enter to continue','\r');
  const menu=await reopened.answer('Install and run','');
  assert(!menu.includes('Reinstall'));
  reopened.send('\r');
  await reopened.answer('Choose a compiler installation','2\r');
  await reopened.answer('Install selected distribution','\r');
  await reopened.answer('Choose the default engine','\r');
  await reopened.finish();
  const newCookie=await launchShortcut();
  const restored=await (await fetch(api+'/'+created.id,{headers:{cookie:newCookie}})).json();
  assert(restored.ok,restored.error);
  assert.equal(restored.project.files['main.tex'],source);
  console.log('PASS Windows round trip with '+env.RUNTIME_KIND+' Node');
}
main().catch(error=>{console.error(error);process.exit(1);});
