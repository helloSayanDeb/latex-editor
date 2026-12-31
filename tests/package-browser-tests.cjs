const assert=require('node:assert/strict');
const {chromium}=require(process.env.VEZQUILL_PLAYWRIGHT_PATH||'playwright');
const base=process.env.VEZQUILL_TEST_URL||'http://127.0.0.1:2306';
(async()=>{
 const browser=await chromium.launch({headless:true});const context=await browser.newContext({viewport:{width:1500,height:1000}});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));let id;
 try {
  const setup=page.getByRole('button',{name:'Continue editing only'});
  const startup=page.waitForResponse(r=>r.url()===base+'/api/system');
  await page.addInitScript(()=>localStorage.setItem('vezquill-timed-install','off'));
  await page.goto(base + '/vezquill/workbench');
  if(!(await(await startup).json()).setupAcknowledged)await setup.click();
  await page.locator('.cm-content').waitFor();
  const source='\\documentclass{article}\n\\usepackage{esint}\n\\begin{document}\nMissing package recovery test: $\\oiint_A f$.\n\\end{document}';
  const created=await(await context.request.post(base+'/api/projects',{data:{name:'Package recovery QA '+Date.now(),files:{'main.tex':source}}})).json();assert(created.ok);id=created.id;
  const failure=await context.request.post(base+'/api/compile',{data:{engine:'pdflatex',projectId:id,files:{'main.tex':source}}});
  if(failure.ok())throw Error('The esint test package is already installed; use a fresh test distribution or adjust the explicit fixture.');
  const payload=await failure.json();assert(payload.missingPackages.includes('esint.sty'));assert(payload.log.includes('esint.sty'));
  await page.goto(base+'/vezquill/workbench?project='+encodeURIComponent(id));if(await setup.isVisible())await setup.click();await page.locator('.cm-content').waitFor();await page.getByRole('button',{name:/^Compile/}).first().click();
  const dialog=page.getByRole('dialog',{name:'This document needs extra packages'});await dialog.waitFor({timeout:5*60_000});assert(await dialog.getByText('esint.sty',{exact:true}).isVisible());
  let installs=0;page.on('request',r=>{if(r.url().endsWith('/api/packages')&&r.postDataJSON()?.action==='install')installs++;});
  const installButton=dialog.getByRole('button',{name:'Install packages & retry'});
  const lookupError=dialog.getByRole('alert');
  await installButton.or(lookupError).first().waitFor({timeout:5*60_000});
  if(await lookupError.isVisible())throw new Error('Package lookup failed: '+await lookupError.innerText());
  assert.equal(installs,0);assert(await dialog.getByText('esint',{exact:true}).isVisible());
  await page.screenshot({path:'tmp/package-recovery.png'});
  if(process.argv.includes('--expect-permission-error')){
   let retries=0;
   page.on('request',request=>{if(request.url().endsWith('/api/compile'))retries++;});
   await dialog.getByRole('button',{name:'Install packages & retry'}).click();
   const alert=dialog.getByRole('alert');
   await alert.waitFor();
   assert.match(await alert.innerText(),/administrator permissions/);
   assert.match(await alert.innerText(),/esint/);
   await dialog.getByRole('button',{name:'Back to editor'}).click();
   assert.equal(installs,1);
   assert.equal(retries,0);
  } else if(process.argv.includes('--install')) {
   await dialog.getByRole('button',{name:'Install packages & retry'}).click();await dialog.waitFor({state:'hidden',timeout:480000});await page.locator('[data-page-num="1"] canvas').waitFor({timeout:90000});assert.equal(installs,1);assert(await page.getByText(/Compiled with pdflatex/).isVisible());
  } else await dialog.getByRole('button',{name:'Back to editor'}).click();
  // Unknown custom classes should explain the missing file without inventing an installable package.
  const response=await context.request.post(base+'/api/packages',{data:{action:'lookup',engine:'pdflatex',files:['vezquill-nonexistent-fixture.cls']}});assert(response.ok());const unknown=await response.json();assert.deepEqual(unknown.packages,[]);
  const rejected=await context.request.post(base+'/api/packages',{data:{action:'install',token:unknown.token,packages:['pgf'],approved:true}});assert.equal(rejected.status(),400);
  assert(['TeX Live','MiKTeX'].includes(unknown.distribution));
  assert.deepEqual(errors,[]);
  console.log('PASS '+unknown.distribution+' missing-package diagnostics, browser prompt, catalog lookup, no download before approval, '+(process.argv.includes('--install')?'approved installation and automatic PDF retry, ':'')+'unknown custom class and invalid installation refusal');
 } finally {if(id)await context.request.delete(base+'/api/projects/'+id);await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
