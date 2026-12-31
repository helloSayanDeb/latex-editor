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
    const openUpdates=async targetPage=>{
      await targetPage.locator('nav[aria-label="Workspace dock"] .dock-btn[aria-expanded]').nth(1).click();
      await targetPage.getByRole('button',{name:/Updates & repair/}).click();
    };
    await page.goto(base);
    await openUpdates(page);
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
    const startupSystem=page.waitForResponse(r=>r.url()===base+'/api/system'&&r.request().method()==='GET');
    await page.goto(base + '/vezquill/workbench');
    const sysInfo=await(await startupSystem).json();
    if(!sysInfo.setupAcknowledged){
      const welcome=page.getByRole('dialog',{name:'Welcome to Vezquill'});
      await welcome.waitFor({state:'visible'});
      await page.getByRole('button',{name:'Continue editing only'}).click();
      await welcome.waitFor({state:'hidden'});
    }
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
    await p2.route('**/api/updates',route=>route.fulfill({json:{ok:true,available:'2.0.5',newer:false,availableBuild:3,differentBuild:true,installable:true,notes:'Refreshed 2.0.5'}}));
    await p2.goto(base);
    await openUpdates(p2);
    await p2.getByRole('button',{name:'Check for updates'}).click();
    await p2.getByText(/New fixes available/).waitFor();
    await p2.getByText(/Latest release v2.0.5.*Build 3/).waitFor();
    const installPublished=p2.getByRole('button',{name:'Install latest fixes'});
    await installPublished.waitFor();
    await installPublished.click();
    const dlg2=p2.locator('dialog.app-dialog[open]');
    await dlg2.waitFor();
    assert((await dlg2.innerText()).includes('Keep this tab and the terminal open'));
    const [reloaded]=await Promise.all([
      p2.waitForNavigation({waitUntil:'load'}),
      (async()=>{
        await dlg2.getByRole('button',{name:'Install & restart'}).click();
        await p2.getByText(/Rebuilding Vezquill/).waitFor();
        const waitBtn = p2.getByRole('button',{name:/^Refresh in \d+:\d{2}$/});
        await waitBtn.waitFor();
        assert.equal(await waitBtn.isDisabled(), true, 'Manual refresh must stay disabled during the first 90s guard');
      })(),
    ]);
    void reloaded;
    assert.equal(maintenancePayloads.length,1);
    assert.equal(maintenancePayloads[0].version,'2.0.5');
    assert.equal(maintenancePayloads[0].confirmStop,true);
    await p2.close();

    // Unpublished commits remain informational + headless Keep this tab open copy
    const p3=await browser.newPage({viewport:{width:1440,height:920}});
    p3.setDefaultTimeout(10000);
    let run3='run-1';
    let mainPayloads=[];
    let head3=0;
    const fixSha='f'.repeat(40);
    await p3.route(base+'/',async route=>{
      if(route.request().method()==='HEAD'){
        head3++;
        if(head3>=2)run3='run-2';
        return route.fulfill({status:200,headers:{'x-vezquill-installation':'install-abc','x-vezquill-run':run3}});
      }
      return route.continue();
    });
    await p3.route('**/api/system',async route=>{
      const req=route.request();
      if(req.method()==='GET'){
        return route.fulfill({json:{ok:true,managed:true,idleShutdown:true,engines:{pdflatex:true,xelatex:true,lualatex:true},settings:{},runId:'run-1',canOpenUninstaller:false,platform:'win32',uninstallCommand:null}});
      }
      const body=req.postDataJSON();
      if(body?.action==='maintenance'){
        mainPayloads.push(body);
        return route.fulfill({json:{ok:true}});
      }
      return route.fulfill({json:{ok:true,removed:0}});
    });
    let published=false;
    await p3.route('**/api/updates',route=>route.fulfill({json:{ok:true,available:'2.0.5',newer:false,availableBuild:3,differentBuild:published,installable:published,mainUpdate:true,mainAheadBy:3,mainRevision:fixSha}}));
    await p3.goto(base);
    await openUpdates(p3);
    await p3.getByRole('button',{name:'Check for updates'}).click();
    await p3.getByText(/Up to date/).waitFor();
    assert.equal(await p3.getByRole('button',{name:/Install latest fix|Update now/}).count(),0);
    published=true;
    await p3.getByRole('button',{name:'Check for updates'}).click();
    await p3.getByText(/New fixes available/).waitFor();
    const viewCommits=p3.getByRole('link',{name:/Unreleased commits/});
    await viewCommits.waitFor();
    assert.equal(await viewCommits.getAttribute('href'),'https://github.com/helloSayanDeb/latex-editor/commits/main');
    assert.equal(await p3.getByRole('button',{name:'Install latest fix',exact:true}).count(),0);
    const installFix=p3.getByRole('button',{name:'Install latest fixes'});
    await installFix.waitFor();
    // Verify Cancel works cleanly on styled AppDialog before confirming Install & restart
    await installFix.click();
    const dlg3=p3.locator('dialog.app-dialog[open]');
    await dlg3.waitFor();
    const confirmMsg=await dlg3.innerText();
    assert(confirmMsg.includes('Keep this tab open'),confirmMsg);
    await dlg3.getByRole('button',{name:'Cancel'}).click();
    assert.equal(await p3.locator('dialog.app-dialog[open]').count(),0);
    assert.equal(mainPayloads.length,0);
    const [reloaded3]=await Promise.all([
      p3.waitForNavigation({waitUntil:'load'}),
      (async()=>{
        await installFix.click();
        await dlg3.waitFor();
        await dlg3.getByRole('button',{name:'Install & restart'}).click();
        const progressCard=p3.locator('.dashboard-update-progress');
        await progressCard.getByText(/Rebuilding Vezquill in the background/).waitFor();
        await progressCard.getByText(/Keep this tab open/).waitFor();
        await progressCard.getByText(/45–120s typical/).waitFor();
        const cardBox=await progressCard.boundingBox();
        const headerBox=await p3.locator('.modal-sheet .modal-head').boundingBox();
        const footerBox=await p3.locator('.modal-sheet .modal-foot').boundingBox();
        assert(cardBox&&headerBox&&footerBox&&(cardBox.y-(headerBox.y+headerBox.height))>=14&&(footerBox.y-(cardBox.y+cardBox.height))>=14,'Update progress card needs balanced top and bottom spacing inside modal');
      })(),
    ]);
    void reloaded3;
    assert.equal(mainPayloads.length,1);
    assert.equal(mainPayloads[0].version,'2.0.5');
    assert.equal(mainPayloads[0].targetRevision,undefined);
    assert.equal(mainPayloads[0].confirmStop,true);
    await p3.close();

    // Separate Check engines vs full Settings modal
    await page.goto(base);
    await page.locator('nav[aria-label="Workspace dock"] .dock-btn[aria-expanded]').nth(0).click();
    await page.getByRole('button', { name: 'Check engines', exact: true }).click();
    const engineDialog = page.getByRole('dialog', { name: 'TeX Engine Check' });
    await engineDialog.waitFor();
    assert.equal(await engineDialog.getByRole('tab').count(), 0, 'TeX Engine Check modal must omit settings tabs');
    await engineDialog.getByRole('button', { name: 'Close engine check' }).click();
    await engineDialog.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const settingsDialog = page.getByRole('dialog', { name: 'Vezquill Settings' });
    await settingsDialog.waitFor();
    assert.equal(await settingsDialog.getByRole('tab').count(), 5, 'Settings modal keeps all 5 tabs including TeX Engines');
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();

    const uninstall=await browser.newPage({viewport:{width:390,height:844}});
    const fallback="& 'C:\\Example User\\Vezquill Setup.cmd' --uninstall";
    let requested=false;
    await uninstall.route('**/api/system',route=>{
      const req=route.request();
      if(req.method()==='GET')return route.fulfill({json:{ok:true,managed:true,engines:{},settings:{},runId:'test',canOpenUninstaller:true,platform:'win32',uninstallCommand:fallback}});
      if(req.method()==='POST' && req.postDataJSON()?.action==='open-uninstaller')requested=true;
      return route.fulfill({json:{ok:true}});
    });
    uninstall.setDefaultTimeout(8000);
    await uninstall.goto(base);
    await uninstall.getByRole('button',{name:'Continue here'}).click();
    await uninstall.locator('nav[aria-label="Workspace dock"] .dock-btn[aria-expanded]').nth(1).click();
    await uninstall.getByRole('button',{name:/Uninstall Vezquill/}).click();
    await uninstall.getByRole('button',{name:'Open Windows uninstaller'}).click();
    await uninstall.getByRole('button',{name:'Stop and open uninstaller'}).click();
    await uninstall.getByRole('heading',{name:'Uninstall requested'}).waitFor();
    assert(requested);
    await uninstall.getByRole('button',{name:'Copy command'}).waitFor();
    assert.equal(await uninstall.locator('.uninstall-area code').textContent(),fallback);
    assert(await uninstall.locator('.uninstall-area code').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await uninstall.getByText(/This tab will try to close in 1[345] seconds\./).waitFor();
    await uninstall.getByText(/Other browser tabs and the uninstall window stay open\./).waitFor();
    await uninstall.close();
    console.log('PASS dashboard uninstall fallback and offline/manual checks, same-version differentBuild + mainUpdate refresh, X-Vezquill-Run auto-reconnect, 90s refresh guard, separate Engine Check modal, editor/showcase isolation and preset round trip');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
