const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const filename=root=>require('./brand-path.cjs')(root,'.vezquill-install.json');
function read(root){try{const data=JSON.parse(fs.readFileSync(filename(root),'utf8').replace(/^\uFEFF/,''));if(data.schema!==1||data.root!==path.resolve(root)||!/^[-a-f0-9]{36}$/.test(data.id)||!Array.isArray(data.components)||data.components.some(item=>!['tiny','texlive','node','miktex','basictex','mactex','workspace','npm-cache'].includes(item.id)))throw new Error('Invalid installation record.');return data;}catch(error){if(error.code!=='ENOENT')throw error;return{schema:1,id:crypto.randomUUID(),root:path.resolve(root),components:[]};}}
function save(root,data){
 const target=filename(root), temporary=target+'.'+crypto.randomUUID()+'.tmp';
 try{
  fs.writeFileSync(temporary,JSON.stringify(data,null,2),{flag:'wx',mode:0o600,flush:true});
  fs.renameSync(temporary,target);
 }finally{fs.rmSync(temporary,{force:true});}
}
function record(root,component){const data=read(root);const previous=data.components.find(item=>item.id===component.id);if(previous)Object.assign(previous,component);else data.components.push({...component,createdAt:new Date().toISOString()});save(root,data);}
function toolBase(root) {
 const data = read(root);
 save(root, data);
 const local = process.platform === 'win32'
  ? process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
  : path.join(os.homedir(), '.local', 'share');
 const legacy = path.join(local, 'Lemmata', 'toolchains', data.id);
 return fs.existsSync(legacy) ? legacy : path.join(local, 'Vezquill', 'toolchains', data.id);
}
function claim(root,id){
 if(!['tiny','texlive','miktex','node','npm-cache'].includes(id))throw new Error('Invalid managed component.');
 const target=path.join(toolBase(root),id);
 const previous=read(root).components.find(item=>item.id===id);
 if(previous && fs.existsSync(target)){
  if(id==='npm-cache')return assertOwned(root,previous);
  throw new Error('A managed tool folder already exists. Reuse it or uninstall it first.');
 }
 if(fs.existsSync(target))throw new Error('Unrecognized managed tool directory.');
 record(root,{id,kind:'directory',path:target,status:'installing'});
 fs.mkdirSync(target,{recursive:true});
 fs.writeFileSync(require('./brand-path.cjs')(target,'.vezquill-owner'),read(root).id,{flag:'wx'});
 return target;
}
function assertOwned(root,component){const data=read(root),base=toolBase(root),expected=path.join(base,component.id);if(fs.realpathSync(base)!==path.resolve(base))throw new Error('Linked toolchain parent; refusing removal.');if(component.kind!=='directory'||path.resolve(component.path)!==path.resolve(expected)||fs.lstatSync(component.path).isSymbolicLink()||fs.readFileSync(require('./brand-path.cjs')(component.path,'.vezquill-owner'),'utf8')!==data.id)throw new Error('Ownership check failed; refusing removal.');return expected;}
function complete(root,id,extra={}){record(root,{id,status:'installed',...extra});}
function compilerAttempt(root,id){
 if(!['miktex','tiny','texlive'].includes(id))throw new Error('Invalid private compiler.');
 const previous=read(root).components.find(item=>item.id===id);
 const reuse=previous?.kind==='directory'&&previous.status==='installing'&&fs.existsSync(previous.path);
 const owned=reuse?assertOwned(root,previous):claim(root,id);
 // Each retry extracts into an empty tree. Failed attempts stay owned by the
 // same receipt and are removed together when the compiler is uninstalled.
 return fs.mkdtempSync(path.join(owned,'attempt-'));
}
function forget(root,id){const data=read(root);data.components=data.components.filter(item=>item.id!==id);save(root,data);}
module.exports={read,save,record,claim,compilerAttempt,assertOwned,complete,forget,toolBase};
