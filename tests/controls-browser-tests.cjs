const assert=require('node:assert/strict');
const {chromium}=require(process.env.VEZQUILL_PLAYWRIGHT_PATH||'playwright');
const base=process.env.VEZQUILL_TEST_URL||'http://127.0.0.1:2306';
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base));
(async()=>{
  const browser=await chromium.launch();
  const p=await browser.newPage();
  p.setDefaultTimeout(7000);
  const button=name=>p.getByRole('button',{name,exact:true});
  const click=text=>p.getByText(text,{exact:true}).first().click();
  let id;
  try{
    await p.route('**/api/updates',r=>r.fulfill({json:{
      ok:true,available:'2.0.5',newer:false,notes:require('node:fs').readFileSync('docs/RELEASE_NOTES.md','utf8')
    }}));
    const openToolsModal=async label=>{
      await p.locator('nav[aria-label="Workspace dock"] .dock-btn[aria-expanded]').nth(1).click();
      await p.getByRole('button',{name:new RegExp(label)}).click();
    };
    await p.goto(base);
    await openToolsModal('Updates & repair');
    await button('Check for updates').click();
    await click('Release notes');
    await p.locator('dialog table tbody tr').first().waitFor();
    assert.equal(await p.locator('dialog table tbody tr').count(),3);
    await p.keyboard.press('Escape');
    await button('Done').click();
    await openToolsModal('Backups & packages');
    await click('Scheduled ZIP backups');
    const frequency=button('Backup frequency');
    await frequency.click();
    assert.equal(await frequency.getAttribute('aria-expanded'),'true');
    await p.keyboard.press('ArrowUp');
    await p.keyboard.press('Enter');
    assert.match(await frequency.innerText(),/30 minutes/);
    await p.getByPlaceholder('geometry, booktabs.sty').fill(' , , ');
    assert(await button('Find packages').isDisabled());
    let releaseLookup, releaseInstall;
    await p.route('**/api/packages', async route => {
      const body = route.request().postDataJSON();
      if (body.action === 'check') return route.fulfill({ json: { ok: true, missing: ['esint.sty'] } });
      if (body.action === 'lookup') {
        await new Promise(resolve => { releaseLookup = resolve; });
        return route.fulfill({ json: { token: 'controls-pkg-token', distribution: 'MiKTeX', matches: { 'esint.sty': ['esint'] }, packages: ['esint'], sizes: { esint: 65536 }, note: 'Using local catalog', command: 'miktex packages install' } });
      }
      if (body.action === 'install') {
        await new Promise(resolve => { releaseInstall = resolve; });
        return route.fulfill({ json: { installed: ['esint'], distribution: 'MiKTeX' } });
      }
      return route.continue();
    });
    await p.getByPlaceholder('geometry, booktabs.sty').fill('esint');
    await button('Find packages').click();
    const pkgDialog = p.getByRole('dialog', { name: 'Manage packages' });
    await pkgDialog.waitFor();
    const progressCard = pkgDialog.locator('.package-recovery-progress-card');
    await progressCard.waitFor();
    assert.equal(await pkgDialog.locator('progress').count(), 0);
    assert.equal(await progressCard.locator('svg.package-recovery-progress-ring .package-recovery-progress-ring-arc').count(), 1);
    assert(await pkgDialog.evaluate(el => el.contains(document.activeElement)), 'Focus stays inside package dialog while busy');
    assert.equal(await progressCard.getAttribute('data-phase'), 'lookup');
    const progressBar = pkgDialog.getByRole('progressbar');
    assert.equal(await progressBar.getAttribute('aria-valuenow'), null);
    assert.match(await progressBar.getAttribute('aria-valuetext') || '', /Searching for missing files/);
    assert.match(await pkgDialog.getByRole('status').innerText(), /Searching for missing files/);
    await p.keyboard.press('Escape');
    assert(await pkgDialog.isVisible(), 'Escape must not close package dialog while busy');
    releaseLookup();
    await progressCard.waitFor({ state: 'hidden' });
    assert.equal(await p.evaluate(() => document.activeElement?.textContent?.trim()), 'Install packages', 'Focus moves to footer primary action after lookup');
    const pkgDropdown = pkgDialog.getByRole('button', { name: 'esint.sty' });
    await pkgDropdown.click();
    await pkgDropdown.focus();
    await p.keyboard.press('Escape');
    assert(await pkgDialog.isVisible(), 'Escape closes open package dropdown without closing modal');
    await pkgDialog.getByRole('button', { name: 'Install packages' }).click();
    await progressCard.waitFor();
    assert(await pkgDialog.evaluate(el => el.contains(document.activeElement)), 'Focus stays inside package dialog during install');
    assert.equal(await progressCard.getAttribute('data-phase'), 'install');
    assert.equal(await progressCard.locator('.package-recovery-steps li').nth(0).getAttribute('data-state'), 'done');
    assert.equal(await progressCard.locator('.package-recovery-steps li').nth(1).getAttribute('data-state'), 'active');
    assert(await progressCard.locator('.package-recovery-target-pill').getByText('esint', { exact: true }).isVisible());
    await p.setViewportSize({ width: 320, height: 640 });
    await p.waitForTimeout(100);
    const mobileLayout = await progressCard.evaluate(el => {
      const status = el.querySelector('.package-recovery-progress')?.getBoundingClientRect();
      const card = el.getBoundingClientRect();
      return { overflow: el.scrollWidth > el.clientWidth, wideStatus: Boolean(status && status.width >= card.width - 48) };
    });
    assert(!mobileLayout.overflow && mobileLayout.wideStatus, 'Narrow mobile layout wraps status full-width without overflow');
    await p.setViewportSize({ width: 1280, height: 720 });
    await p.emulateMedia({ reducedMotion: 'reduce' });
    const beamBox = await progressCard.locator('.package-recovery-meter-beam').boundingBox();
    const trackBox = await progressCard.locator('.package-recovery-meter').boundingBox();
    assert(beamBox && trackBox && beamBox.width >= trackBox.width - 2, 'Reduced-motion beam fills track');
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    releaseInstall();
    await pkgDialog.waitFor({ state: 'hidden' });
    await p.getByText('Verified esint.sty', { exact: true }).waitFor();
    await p.unroute('**/api/packages');
    await button('Done').click();
    await openToolsModal('Diagnostics & storage');
    await click('Run diagnostics');
    await p.locator('.diagnostic-report .engine-line').first().waitFor({timeout:20000});
    await button('Done').click();
    await button('Settings').click();
    await click('Cyber cyan');
    await p.keyboard.press('Escape');
    await p.reload();
    await p.waitForSelector('html[data-palette=cyan]');
    const files={'main.tex':'Original text'};
    id=(await (await p.request.post(base+'/api/projects',{data:{name:'Controls '+Date.now(),files}})).json()).id;
    assert(id);
    await p.goto(base+'/vezquill/workbench?project='+id);
    const editor=p.locator('.cm-content').first();
    await editor.getByText('Original text').waitFor();
    await button('Templates').click();
    await p.keyboard.press('Escape');
    await click('Tools');
    await click('Journal templates & submission check');
    await click('Journal presets');
    await p.keyboard.press('Escape');
    await p.locator('.journal-panel').waitFor({state:'hidden'});
    for(const width of [320,390,768,1440]){
      await p.setViewportSize({width,height:820});
      await p.waitForTimeout(200);
      const box=await button('PDF only').boundingBox();
      assert(box&&box.x+box.width<=width+1,'PDF layout clipped at '+width);
    }
    await editor.click();
    await p.keyboard.press('Control+End');
    await p.keyboard.insertText(' saved immediately');
    await p.locator('.dashboard-brand-link').click();
    await p.waitForURL(base+'/');
    assert.equal(p.context().pages().length,1);
    const saved=await (await p.request.get(base+'/api/projects/'+id)).json();
    assert(JSON.stringify(saved).includes('saved immediately'));
    console.log('Dashboard controls, diagnostics, dialogs, responsive layout and save before navigation passed.');
  }finally{
    if(id)await p.request.delete(base+'/api/projects/'+id);
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
