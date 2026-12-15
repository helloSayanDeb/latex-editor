const assert = require('node:assert/strict');
const {chromium}=require(process.env.VEZQUILL_PLAYWRIGHT_PATH || 'playwright');
const base=process.env.VEZQUILL_TEST_URL || 'http://127.0.0.1:2306';
(async()=>{
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage({viewport:{width:1440,height:920}});
    page.setDefaultTimeout(10000);
    let checks=0;
    await page.route('**/api/updates',route=>{
      checks++;
      return route.fulfill({json:{ok:true,available:'2.1.0',newer:true}});
    });
    await page.goto(base);
    const check=page.getByRole('button',{name:'Check for updates'});
    await check.waitFor();
    await page.waitForFunction(()=>!document.querySelector('.dashboard-updates button').disabled);
    assert.equal(checks,0);
    await page.context().setOffline(true);
    await page.getByText(/Offline .*connect to check releases/).waitFor();
    assert(await check.isDisabled());
    await page.context().setOffline(false);
    await check.click();
    await page.getByText(/Latest release v2.1.0/).waitFor();
    await page.goto(base+'/vezquill');
    assert.equal(await check.count(),0);
    await page.locator('.tools-menu summary').click();
    await page.getByRole('button',{name:/Journal templates/}).click();
    await page.getByText('Journal presets').click();
    await page.getByLabel('Preset name').fill('Conference');
    const required=page.getByPlaceholder(/cover-letter/);
    await required.fill('cover.tex');
    await page.getByText('Save preset',{exact:true}).click();
    await required.fill('other.tex');
    await page.getByRole('button',{name:'Conference',exact:true}).click();
    assert.equal(await required.inputValue(),'cover.tex');
    await page.getByText('Delete preset',{exact:true}).click();
    await page.goto(base+'/?showcase');
    assert.equal(await check.count(),0);
    assert.equal(checks,1);

    // Same-version refresh (differentBuild) and X-Vezquill-Run auto-reconnect
    const p2=await browser.newPage({viewport:{width:1440,height:920}});
    p2.setDefaultTimeout(10000);
    let currentRun='run-1';
    let maintenancePayloads=[];
    let headCount=0;
    await p2.route(base+'/',async route=>{
      if(route.request().method()==='HEAD'){
        headCount++;
        if(headCount>=2)currentRun='run-2';
        return route.fulfill({status:200,headers:{'x-vezquill-installation':'install-abc','x-vezquill-run':currentRun}});
      }
      return route.continue();
    });
    await p2.route('**/api/system',async route=>{
      const req=route.request();
      if(req.method()==='GET'){
        return route.fulfill({json:{ok:true,managed:true,engines:{pdflatex:true,xelatex:true,lualatex:true},settings:{},runId:'run-1',canOpenUninstaller:false,platform:'win32',uninstallCommand:null}});
      }
      const body=req.postDataJSON();
      if(body?.action==='maintenance'){
        maintenancePayloads.push(body);
        return route.fulfill({json:{ok:true}});
      }
      return route.fulfill({json:{ok:true,removed:0}});
    });
    await p2.route('**/api/updates',route=>route.fulfill({json:{ok:true,available:'2.0.5',newer:false,differentBuild:true,notes:'Refreshed 2.0.5'}}));
    await p2.goto(base);
    await p2.getByRole('button',{name:'Check for updates'}).click();
    await p2.getByText(/Published archive differs from this installation/).waitFor();
    const installPublished=p2.getByRole('button',{name:'Install published build'});
    await installPublished.waitFor();
    p2.once('dialog',d=>d.accept());
    const reloaded=p2.waitForNavigation({waitUntil:'load'});
    await installPublished.click();
    await p2.getByText(/Rebuilding Vezquill/).waitFor();
    await reloaded;
    assert.equal(maintenancePayloads.length,1);
    assert.equal(maintenancePayloads[0].version,'2.0.5');
    assert.equal(maintenancePayloads[0].confirmStop,true);
    await p2.close();

    console.log('PASS offline/manual checks, same-version differentBuild refresh, X-Vezquill-Run auto-reconnect, editor/showcase isolation and preset round trip');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
