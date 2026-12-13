const {download}=require('./maintenance.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vezquill-release-'));
const file=path.join(dir,'update.zip');
const realFetch=global.fetch;
async function test(){
  const data=Buffer.from('sample archive');
  const asset={browser_download_url:'https://example.invalid/archive',size:data.length,
    digest:'sha256:'+require('node:crypto').createHash('sha256').update(data).digest('hex')};
  fs.writeFileSync(file,data.subarray(0,3));
  global.fetch=async (url,opts)=>{
    assert.equal(opts.headers.Range,'bytes=3-');
    const result=new Response(data.subarray(3),{status:206,headers:{'content-range':'bytes 3-13/14'}});
    Object.defineProperty(result,'url',{value:url});
    return result;
  };
  await download(asset,file);
  assert.deepEqual(fs.readFileSync(file),data);
  fs.writeFileSync(file,Buffer.alloc(data.length));
  await assert.rejects(download(asset,file),/checksum mismatch/);
  assert(!fs.existsSync(file));
  console.log('PASS release resume and corrupt archive rejection');
}
test().finally(()=>{global.fetch=realFetch;fs.rmSync(dir,{recursive:true,force:true});}).catch(e=>{console.error(e);process.exitCode=1;});
