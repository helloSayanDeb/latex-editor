const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {pipeline} = require('node:stream/promises');
const {run} = require('./setup-core.cjs');
const ledger = require('./install-ledger.cjs');
const {inspect,update} = require('./update-source.cjs');
const manifest = '.vezquill-source.sha256';
const api = 'https://api.github.com/repos/helloSayanDeb/latex-editor/releases/latest';

async function download(asset, file) {
  const size = asset.size;
  if(!Number.isSafeInteger(size)||size<1||size>512*1024*1024||!/^sha256:[a-f0-9]{64}$/.test(asset.digest)) throw Error('Invalid release metadata.');
  const stat=fs.lstatSync(file,{throwIfNoEntry:false});
  if(stat && (!stat.isFile() || stat.nlink!==1)) throw Error('Unexpected update cache entry.');
  let offset=stat?.size||0;
  if(offset!==size){
    const response=await fetch(asset.browser_download_url,{headers:offset && offset<size?{Range:'bytes='+offset+'-'}:{},signal:AbortSignal.timeout(300000)});
    if(!response.url.startsWith('https://') || !(response.status===200 || (response.status===206 && response.headers.get('content-range')==='bytes '+offset+'-'+(size-1)+'/'+size))) throw Error('Download failed. Retry to resume.');
    if(response.status===200)offset=0;
    await pipeline(response.body,async function*(source){
      for await(const chunk of source){
        offset+=chunk.length;
        if(offset>size)throw Error('Release exceeds declared size.');
        yield chunk;
      }
    },fs.createWriteStream(file,{flags:offset?'a':'w'}));
  }
  const bytes=fs.readFileSync(file);
  if(bytes.length<size)throw Error('Incomplete download. Retry to resume.');
  if(bytes.length!==size||'sha256:'+crypto.createHash('sha256').update(bytes).digest('hex')!==asset.digest){
    fs.unlinkSync(file);
    throw Error('Release checksum mismatch. Previous version kept.');
  }
}

async function maintain(root, version) {
  const receipt=ledger.read(root);
  const old=inspect(root,receipt.sourceManifestHash);
  const temp=fs.mkdtempSync(path.join(path.dirname(root),'.vezquill-stage-'));
  try {
    let stage=temp, revision=receipt.revision||old.digest.slice(0,40);
    if(!version){
      for(const name of [...old.files.keys(),manifest]){
        const dest=path.join(stage,name);
        fs.mkdirSync(path.dirname(dest),{recursive:true});
        fs.copyFileSync(path.join(root,name),dest);
      }
    }else{
      const installed=JSON.parse(fs.readFileSync(path.join(root,'package.json'))).version.split('.').map(Number);
      const diff=version.split('.').map((n,i)=>Number(n)-installed[i]).find(n=>n!==0)??0;
      if(diff<0)throw Error('Choose the current release or a newer version.');
      const response=await fetch(api,{redirect:'error',signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw Error('Release unavailable.');
      const release=await response.json();
      if(!/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(version)||![version,'v'+version].includes(release.tag_name))throw Error('Release changed. Check again.');
      const suffix={win32:'Windows.zip',darwin:'macOS.tar.gz',linux:'Linux.tar.gz'}[process.platform];
      const name='Vezquill-'+version+'-'+suffix;
      const asset=release.assets.find(item=>item.name===name);
      if(asset?.browser_download_url!=='https://github.com/helloSayanDeb/latex-editor/releases/download/'+release.tag_name+'/'+name)throw Error('Missing platform release.');
      const targetSha=typeof release.target_commitish==='string'&&/^[a-f0-9]{40}$/.test(release.target_commitish)?release.target_commitish:null;
      if(!diff&&(asset.digest?.slice(7,47)===receipt.revision||(targetSha&&targetSha===receipt.revision)))throw Error('This release build is already installed.');
      const cache=ledger.assertOwned(root,receipt.components.find(c=>c.id==='npm-cache'));
      const archive=path.join(cache,name);
      await download(asset,archive);
      await run('tar',['-xf',archive,'-C',temp]);
      fs.unlinkSync(archive);
      if(!fs.existsSync(path.join(stage,manifest))){
        const dirs=fs.readdirSync(temp,{withFileTypes:true}).filter(d=>d.isDirectory());
        if(dirs.length!==1)throw Error('Unexpected release layout.');
        stage=path.join(temp,dirs[0].name);
      }
      const fresh=inspect(stage);
      if(!fresh.files.has('package.json')||JSON.parse(fs.readFileSync(path.join(stage,'package.json'))).version!==version)throw Error('Unexpected release version.');
      revision=asset.digest.slice(7,47);
    }
    await update(root,stage,revision);
  }finally{fs.rmSync(temp,{recursive:true,force:true,maxRetries:3});}
}
module.exports={maintain,download};
