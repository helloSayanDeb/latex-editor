const fs=require('node:fs'),path=require('node:path');
const {logInfo}=require('../setup-terminal.cjs');
async function createShortcut(root){
 if(process.platform!=='win32')return;
 const png=await require('sharp')(path.join(root,'public','favicon.svg')).resize(256,256).png().toBuffer();
 const header=Buffer.alloc(22);header.writeUInt16LE(1,2);header.writeUInt16LE(1,4);header.writeUInt16LE(1,10);header.writeUInt16LE(32,12);header.writeUInt32LE(png.length,14);header.writeUInt32LE(22,18);
 const icon=path.join(root,'public','vezquill.ico');fs.writeFileSync(icon,Buffer.concat([header,png]));
 const script=path.join(root,'scripts','setup-shortcut.ps1');
 const psExe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
 await require('../setup-core.cjs').runWithTaskLog('Creating Desktop and Start Menu shortcuts',psExe,['-NoProfile','-ExecutionPolicy','Bypass','-File',script,'-Root',root],{},{successMessage:'Created Desktop and Start Menu shortcuts'});
 await logInfo('To pin Vezquill, find it in Start and choose Pin to taskbar.');
}

function openUninstaller(root,execute=require('node:child_process').execFileSync){
  const uninstallScript = path.join(root, 'scripts', 'uninstall-windows.ps1');
  const psExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  // Start the interactive console outside the directory being removed.
  // EncodedCommand preserves quoting through both PowerShell processes.
  const interactive = [
    "$ErrorActionPreference='Stop'",
    "try { & $env:VQ_UNINSTALL; if ($LASTEXITCODE) { throw 'Uninstall did not finish.' } }",
    "catch { Write-Host $_.Exception.Message; Read-Host 'Press Enter to close' }",
  ].join('\n');
  const encoded = Buffer.from(interactive,'utf16le').toString('base64');
  const open = "$ErrorActionPreference='Stop'; Start-Process -WindowStyle Normal -WorkingDirectory $env:SystemRoot -FilePath $env:VQ_PS -ArgumentList '-NoProfile -ExecutionPolicy Bypass -EncodedCommand " + encoded + "'";
  execute(psExe, [
    '-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(open,'utf16le').toString('base64')
  ], { cwd:path.dirname(psExe), windowsHide:true, timeout:15000,
    env:{...process.env,VQ_UNINSTALL:uninstallScript,VQ_PS:psExe} });
}
module.exports={createShortcut,openUninstaller};
