const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function configurePortableRoot(destination) {
 const root = fs.realpathSync(destination);
 const tree = path.join(root, 'texmf');
 const config = path.join(tree, 'miktex', 'config');
 fs.mkdirSync(config, {recursive:true});
 const ini = ['[Auto]', 'Config=Portable', '[Paths]',
  'UserInstall='+tree, 'UserData='+path.join(root,'data'), 'UserConfig='+path.join(root,'config'),
  'CommonInstall='+tree, 'CommonData='+path.join(root,'data'), 'CommonConfig='+path.join(root,'config'), ''];
 fs.writeFileSync(path.join(config,'miktexstartup.ini'),ini.join('\n'),{flag:'wx'});
 const bin=path.join(tree,'miktex','bin','x64');
 const report=execFileSync(path.join(bin,'initexmf.exe'),['--report'],{
  cwd:root, windowsHide:true, timeout:15000, encoding:'utf8',
 });
 const roots=Array.from(report.matchAll(/^Root\d+:\s*(.+)$/gm),match=>path.resolve(match[1].trim()));
 if(!roots.length || roots.some(folder=>!folder.toLowerCase().startsWith(root.toLowerCase()+path.sep))) {
  throw new Error('MiKTeX registered a tree outside the private installation or reported no roots.');
 }
 return {bin,roots};
}
function configureFonts(destination){
 const root=fs.realpathSync(destination);
 const paths={CONFIG:path.join(root,'config'),DATA:path.join(root,'data'),INSTALL:path.join(root,'texmf')};
 const xml=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const dir=path.join(paths.CONFIG,'fontconfig','config');
 fs.mkdirSync(dir,{recursive:true});
 const template=fs.readFileSync(path.join(paths.INSTALL,'fontconfig','config','fonts.conf.in'),'utf8');
 fs.writeFileSync(path.join(dir,'fonts.conf'),template.replace(/@MIKTEX_(CONFIG|DATA|INSTALL)@/g,(_,key)=>xml(paths[key])));
 const directories=[path.join(process.env.SystemRoot,'Fonts'),path.join(paths.INSTALL,'fonts','opentype')];
 fs.writeFileSync(path.join(dir,'localfonts.conf'),'<fontconfig>'+directories.map(value=>'<dir>'+xml(value)+'</dir>').join('')+'</fontconfig>');
}
module.exports={configurePortableRoot,configureFonts};
