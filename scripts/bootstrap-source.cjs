const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const ledger=require('./install-ledger.cjs');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');

function removeSource(root){
 const receipt=ledger.read(root);
 if(!receipt.sourceManifestHash)return false;
 if(receipt.components.some(item=>item.id!=='workspace'))throw new Error('Source cleanup is waiting for recorded tools to finish removal.');
 if(fs.realpathSync(root)!==path.resolve(root))throw new Error('Linked installation root.');
 const manifest=require('./brand-path.cjs')(root,'.vezquill-source.sha256');
 if(!fs.lstatSync(manifest).isFile())throw new Error('Source manifest must be a regular file.');
 const bytes=fs.readFileSync(manifest);
 if(hash(bytes)!==receipt.sourceManifestHash)throw new Error('Source manifest changed. Preserve the installation for review.');
 const files=[],dirs=new Set();
 for(const line of bytes.toString('utf8').split(/\r?\n/).filter(Boolean)){
  const match=/^([a-f0-9]{64})  \.\/(.+)$/.exec(line);
  if(!match||match[2].split('/').some(part=>!part||part==='.'||part==='..'||/[\\:\x00-\x1f]/.test(part)))throw new Error('Invalid source manifest entry.');
  const file=path.join(root,match[2]);
  for(let parent=path.dirname(file);parent!==root;parent=path.dirname(parent)){
   if(fs.lstatSync(parent,{throwIfNoEntry:false})?.isSymbolicLink())throw new Error('Source directory was replaced: '+parent);
   dirs.add(parent);
  }
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if(!stat)continue;
  if(!stat.isFile()||hash(fs.readFileSync(file))!==match[1])throw new Error('Source changed after installation. Move the edited file to a safe location and retry: '+file);
  files.push(file);
 }
 for(const file of files)fs.unlinkSync(file);
 for(const dir of [...dirs].sort((a,b)=>b.length-a.length)){
  if(fs.existsSync(dir)&&!fs.readdirSync(dir).length)fs.rmdirSync(dir);
 }
 fs.unlinkSync(manifest);
 fs.unlinkSync(require('./brand-path.cjs')(root,'.vezquill-install.json'));
 return true;
}
module.exports={removeSource};
