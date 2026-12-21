const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const core=require('../scripts/setup-core.cjs');
const ledger=require('../scripts/install-ledger.cjs');
const miktex=require('../scripts/installer/miktex-setup.cjs');
const {removeComponent}=require('../scripts/uninstall-wizard.cjs');

async function main(){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'vq-private-test-'));
 const original=global.fetch;
 process.env.LOCALAPPDATA=process.env.HOME=process.env.USERPROFILE=tmp;
 try{
  const mirrors=[];
  const response=async url=>({url,ok:true});
  await miktex.withRepository(response,async url=>{
   mirrors.push(url);
   if(mirrors.length===1)throw Error('Simulated stalled mirror');
  });
  assert.equal(new Set(mirrors).size,2);
  let attempts=0;
  await assert.rejects(miktex.withRepository(response,async()=>{attempts++;throw Error('Setup cancelled');}),/cancelled/);
  assert.equal(attempts,1);
  for(const platform of ['linux','darwin','win32']){
   for(const arch of ['arm64','x64']){
    const ids=core.distributions(platform,arch).map(d=>d.value);
    assert.deepEqual(ids,platform==='win32'?(arch==='arm64'?['texlive']:['miktex','tiny','texlive']):['tiny','texlive']);
   }
  }
  assert.deepEqual(core.distributions('linux','ia32'),[]);
  for(const id of ['mactex','basictex'])await assert.rejects(core.install(id,tmp),/unavailable/);
  const tree=fs.realpathSync(fs.mkdtempSync(path.join(tmp,'portable-')));
  const report='Configuration: Portable\nSharedSetup: no\nRoot0: '+tree;
  miktex.checkPortable(report,tree);
  assert.throws(()=>miktex.checkPortable(report+'\nRoot1: '+tmp,tree),/portable/);
  assert.throws(()=>miktex.checkPortable(report.replace('no','yes'),tree),/portable/);
  await assert.rejects(miktex.install(tree,tree,{download:async(_,f)=>fs.writeFileSync(f,'corrupt')}),/SHA-256 mismatch/);
  for(const windows of [true,false]){
   const name=windows?'install-tl.zip':'install-tl-unx.tar.gz';
   global.fetch=async url=>{
    assert.equal(url,'https://mirrors.ctan.org/systems/texlive/tlnet/'+name+'.sha512');
    return new Response('0'.repeat(128)+'  wrong.zip');
   };
   await assert.rejects(core.downloadTeXLiveInstaller(tree,windows),/Invalid TeX Live/);
  }
  global.fetch=async()=>{throw Error('Simulated connection loss');};
  for(const {value:id} of core.distributions()){
   await assert.rejects(core.install(id,tmp,tmp,'minimal'),/Simulated connection loss/);
   const component=ledger.read(tmp).components.find(item=>item.id===id);
   const base=ledger.assertOwned(tmp,component);
   assert.equal(component.status,'installing');
   assert.equal(fs.readdirSync(base,{recursive:true}).some(n=>n.includes('installer-')),false);
   await removeComponent(tmp,component);
   assert(!fs.existsSync(base));
  }
  console.log('PASS private compiler choices, verification, interruption and uninstall');
 }finally{
  global.fetch=original;
  fs.rmSync(tmp,{recursive:true,force:true});
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
