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
module.exports={createShortcut};
