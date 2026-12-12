const fs = require('node:fs');
const path = require('node:path');
const ledger = require('./install-ledger.cjs');

const outputs = ['node_modules','.next','tsconfig.tsbuildinfo','next-env.d.ts','public/vezquill.ico','public/vendor/pdf.min.mjs','public/vendor/pdf.worker.min.mjs','public/vendor/pdfjs','public/vendor/PDFJS-LICENSE'];
function paths(root, receipt, name) {
 const index=outputs.indexOf(name==='public/lemmata.ico'?'public/vezquill.ico':name);
 if (index<0) throw new Error('Unexpected installation output.');
 const target = path.join(root,name);
 const backup = path.join(require('./brand-path.cjs')(root,'.vezquill-backup-'+receipt.id),String(index));
 for (const file of [target,backup]) {
  let current=file;
  while(current!==root){
   const stat=fs.lstatSync(current,{throwIfNoEntry:false});
   if(stat?.isSymbolicLink())throw new Error('Linked installation path: '+current);
   current=path.dirname(current);
  }
 }
 return {target,backup};
}
function prepare(root){
 const receipt=ledger.read(root);
 if(!receipt.outputs){
  if(fs.existsSync(require('./brand-path.cjs')(root,'.vezquill-backup-'+receipt.id)))throw new Error('Installation backup directory already exists.');
  receipt.outputs=outputs.map(name=>({name,original:fs.existsSync(paths(root,receipt,name).target)}));
  ledger.save(root,receipt);
 }
 for(const item of receipt.outputs){
  if(!item.original||item.prepared)continue;
  const {target,backup}=paths(root,receipt,item.name);
  if(!fs.existsSync(backup)){
   fs.mkdirSync(path.dirname(backup),{recursive:true});
   fs.renameSync(target,backup);
  }
  item.prepared=true;
  ledger.save(root,receipt);
 }
}
function restore(root){
 const receipt=ledger.read(root);
 for(const item of receipt.outputs||[]){
  if(item.restored)continue;
  const {target,backup}=paths(root,receipt,item.name);
  if(item.original&&!fs.existsSync(backup)){
   if(item.prepared&&!item.restoring)throw new Error('Missing installation backup for '+item.name);
   if(!fs.existsSync(target))throw new Error('Missing original output: '+item.name);
  }else{
   item.restoring=true;
   ledger.save(root,receipt);
   fs.rmSync(target,{recursive:true,force:true,maxRetries:3});
   if(item.original)fs.renameSync(backup,target);
  }
  item.restored=true;
  ledger.save(root,receipt);
 }
 const folder=require('./brand-path.cjs')(root,'.vezquill-backup-'+receipt.id);
 if(receipt.outputs && fs.existsSync(folder))fs.rmdirSync(folder);
 delete receipt.outputs;
 ledger.save(root,receipt);
}
module.exports={outputs,prepare,restore};
