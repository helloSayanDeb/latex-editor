const assert=require('node:assert/strict');
const {chromium}=require(process.env.VEZQUILL_PLAYWRIGHT_PATH||'playwright');
const base=process.env.VEZQUILL_TEST_URL;
assert(process.env.VEZQUILL_TEST_DISPOSABLE==='yes' && /^http:\/\/127\.0\.0\.1:\d+$/.test(base));
(async()=>{
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage({viewport:{width:1500,height:1000}});
    page.setDefaultTimeout(10000);
    const checks=[],lookups=[],installs=[];
    const ids=Array.from({length:127},(_,i)=>'pkg'+i);
    const source='\\documentclass{article}\n\\usepackage{'+ids.join(',')+'}\n\\begin{document}Test\\end{document}';
    let builds=0;
    await page.route('**/api/packages',route=>{
      const {action,files,packages}=route.request().postDataJSON();
      if(action==='check'){
        checks.push(...files);
        return route.fulfill({json:{missing:files.filter(f=>Number(f.slice(3,-4))>=96)}});
      }
      if(action==='install'){
        installs.push(packages.length);
        return route.fulfill({json:{installed:packages}});
      }
      lookups.push(files.length);
      // Installing the first batch also supplied the entire second batch.
      const present=lookups.length===2?files:[];
      const matches=Object.fromEntries(files.filter(f=>!present.includes(f)).map(f=>[f,[f.slice(0,-4)]]));
      return route.fulfill({json:{token:'test',distribution:'TeX Live',command:'tlmgr install',present,matches,packages:Object.values(matches).flat()}});
    });
    await page.route('**/api/compile',route=>{
      builds++;
      return route.fulfill({status:400,json:{log:'missing again',missingPackages:['pkg126.sty']}});
    });
    await page.goto(base + '/vezquill/workbench');
    const editor=page.locator('.cm-content').first();
    await editor.waitFor();
    const button=name=>page.getByRole('button',{name,exact:true}).first();
    if(await button('Continue editing only').isVisible())await button('Continue editing only').click();
    await editor.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(source);
    await button('Compile document').click();
    for(const n of [1,3,4]){
      await page.getByText('Package batch '+n+' of 4',{exact:true}).waitFor();
      assert.equal(builds,0);
      await button('Install now').click();
    }
    await page.getByText(/compiler still reports pkg126/).first().waitFor();
    assert.deepEqual(checks,ids.map(id=>id+'.sty'));
    assert.deepEqual(lookups,[10,10,10,1]);
    assert.deepEqual(installs,[10,10,1]);
    assert.equal(builds,1);
    console.log('PASS 127 declarations, four lookup batches, dependency skip, single compile and repeat guard');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
