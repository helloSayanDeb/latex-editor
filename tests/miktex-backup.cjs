const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {fetchArchive,download,miktexSnapshot}=require('../scripts/setup-core.cjs');
const lock=require('../scripts/installer/miktex-archives.cjs').windowsPackageLock();

async function test(){
 const cache=fs.mkdtempSync(path.join(os.tmpdir(),'vezquill-backup-'));
 try{
  const tag=miktexSnapshot(lock);
  assert.equal(tag,miktexSnapshot(Object.fromEntries(Object.entries(lock).reverse())));
  assert.notEqual(tag,miktexSnapshot({...lock,changed:'new'}));
  const urls=[];
  const hash=crypto.createHash('sha256').update('valid').digest('hex');
  const transfer=async(url,file)=>{
   urls.push(url);
   fs.writeFileSync(file,url.startsWith('https://github.com/')?'valid':'different');
  };
  await fetchArchive(cache,'sample.cab',hash,{},transfer);
  assert.equal(urls.length,4);
  assert.equal(urls[3],'https://github.com/helloSayanDeb/vezquill-toolchains/releases/download/'+tag+'/sample.cab');
  assert.equal(await fetchArchive(cache,'sample.cab',hash,{},transfer),false);
  assert.equal(urls.length,4);
  await assert.rejects(fetchArchive(cache,'wrong.cab',hash,{},async(_,file)=>fs.writeFileSync(file,'broken')),/backup: MiKTeX archive checksum mismatch/);
  assert.deepEqual(fs.readdirSync(cache),['sample.cab']);
  if(process.argv.includes('--live')){
   for(const name of ['miktex-misc.tar.lzma','miktex-zzdb3-2.9.tar.lzma','l3kernel.tar.lzma']){
    await fetchArchive(cache,name,lock[name],{},async(url,...args)=>{
     if(new URL(url).hostname!=='github.com')throw Error('Simulated CTAN outage');
     return download(url,...args);
    });
    console.log('Verified live fallback',name);
   }
  }
  console.log('PASS pinned MiKTeX fallback, cache reuse and rejection of corrupt backups');
 }finally{fs.rmSync(cache,{recursive:true,force:true});}
}
test().catch(error=>{console.error(error);process.exitCode=1;});
