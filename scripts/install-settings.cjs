const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ledger = require('./install-ledger.cjs');

function contents(file) {
 const stat = fs.lstatSync(file,{throwIfNoEntry:false});
 if (!stat) return null;
 if (!stat.isFile()) throw new Error('Expected a regular settings file: '+file);
 return fs.readFileSync(file);
}
function digest(bytes) {
 return bytes === null ? null : crypto.createHash('sha256').update(bytes).digest('hex');
}
function replace(file,bytes) {
 const temporary=file+'.'+crypto.randomUUID()+'.tmp';
 try {
  fs.writeFileSync(temporary,bytes,{flag:'wx',mode:0o600,flush:true});
  fs.renameSync(temporary,file);
 } finally { fs.rmSync(temporary,{force:true}); }
}
function write(root,data,patch) {
 fs.mkdirSync(data,{recursive:true});
 const file=require('./brand-path.cjs')(fs.realpathSync(data),'vezquill-settings.json');
 const previous=contents(file);
 const settings=previous===null?{}:JSON.parse(previous.toString('utf8').replace(/^\uFEFF/,''));
 const next=Buffer.from(JSON.stringify({...settings,...patch},null,2));
 const receipt=ledger.read(root);
 const entry=receipt.settings??={file,original:previous?.toString('base64')??null,installed:digest(previous)};
 if(entry.file!==file)throw new Error('Setup settings directory changed: '+entry.file);
 // Capture user edits made between setup runs as the new restore point.
 if(digest(previous)!==entry.installed && digest(previous)!==entry.pending)entry.original=previous?.toString('base64')??null;
 entry.pending=digest(next);
 ledger.save(root,receipt);
 replace(file,next);
 entry.installed=entry.pending;
 delete entry.pending;
 ledger.save(root,receipt);
}
function inspectSettings(root,data) {
 const receipt=ledger.read(root), entry=receipt.settings;
 if(!entry)return 'none';
 if(!fs.existsSync(data)||require('./brand-path.cjs')(fs.realpathSync(data),'vezquill-settings.json')!==entry.file)throw new Error('Choose the recorded settings directory: '+path.dirname(entry.file));
 const current=digest(contents(entry.file));
 const original=entry.original===null?null:Buffer.from(entry.original,'base64');
 if(current===digest(original) || current===entry.installed || current===entry.pending)return 'clean';
 return 'changed';
}
function restore(root,data,options={}) {
 const mode=options?.mode??'strict';
 if(!['strict','keep','overwrite'].includes(mode))throw new Error('Invalid settings restore mode: '+mode);
 const receipt=ledger.read(root), entry=receipt.settings;
 if(!entry)return;
 if(!fs.existsSync(data)||require('./brand-path.cjs')(fs.realpathSync(data),'vezquill-settings.json')!==entry.file)throw new Error('Choose the recorded settings directory: '+path.dirname(entry.file));
 const current=digest(contents(entry.file));
 if(mode==='keep'){
  delete receipt.settings;
  ledger.save(root,receipt);
  return;
 }
 const original=entry.original===null?null:Buffer.from(entry.original,'base64');
 if(current!==digest(original)){
  if(mode==='strict' && current!==entry.installed && current!==entry.pending)throw new Error('Settings changed after setup. Back them up and resolve the saved version before retrying: '+entry.file);
  if(original===null){if(current!==null)fs.unlinkSync(entry.file);}
  else replace(entry.file,original);
 }
 delete receipt.settings;
 ledger.save(root,receipt);
}
module.exports={write,restore,inspectSettings};
