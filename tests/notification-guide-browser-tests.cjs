const assert = require('node:assert/strict');
const {chromium} = require(process.env.VEZQUILL_PLAYWRIGHT_PATH || 'playwright');
const base = process.env.VEZQUILL_TEST_URL;
assert(process.env.VEZQUILL_TEST_DISPOSABLE === 'yes' && /^http:\/\/127\.0\.0\.1:\d+$/.test(base));
const home = 'http://127.0.0.1:2303';
assert.notEqual(base,home);
(async()=>{
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    // Keep the real installation on 2303 untouched.
    await page.route(home+'/**',async route=>{
      const url = route.request().url().replace(home,base);
      const response = await route.fetch({url,headers:{origin:base,host:new URL(base).host}});
      await route.fulfill({response});
    });
    await page.addInitScript(()=>{
      window.Notification = class {
        static get permission(){return localStorage.permission || 'default';}
        static async requestPermission(){
          localStorage.requests=String(Number(localStorage.requests||0)+1);
          return this.permission;
        }
      };
    });
    const panel=page.locator('dialog.notification-guide[open]');
    await page.goto(home);
    await panel.waitFor();
    assert(await panel.evaluate(d=>d.matches(':modal')));
    await page.keyboard.press('Escape');
    assert(await panel.isVisible());
    assert.equal(await page.evaluate(()=>localStorage.requests),'1');
    await panel.getByText(/If Chrome shows/).waitFor({timeout:7000});
    await panel.waitFor({state:'hidden',timeout:6500});
    await page.reload();
    await panel.waitFor();
    assert.equal(await page.evaluate(()=>localStorage.requests),'1');
    await panel.getByText('Enable notifications').click();
    assert.equal(await page.evaluate(()=>localStorage.requests),'2');
    await page.evaluate(()=>localStorage.permission='denied');
    await page.reload();
    await panel.getByText('Notifications are blocked').waitFor();
    if(process.env.VEZQUILL_GUIDE_SCREENSHOT)await panel.screenshot({path:'tmp/phase2checks/guide.png'});
    await page.evaluate(()=>localStorage.permission='granted');
    await panel.waitFor({state:'hidden'});
    await page.reload();
    await page.getByRole('button',{name:'Settings',exact:true}).waitFor();
    assert.equal(await panel.count(),0);
    await page.evaluate(()=>localStorage.permission='default');
    await page.goto(home + '/vezquill/workbench');
    await page.locator('.cm-content').first().waitFor();
    assert.equal(await page.locator('.notification-guide').count(),0);
    await page.goto(base);
    await page.getByRole('button',{name:'Settings',exact:true}).waitFor();
    await page.waitForTimeout(400);
    assert.equal(await panel.count(),0);
    assert.equal(await page.evaluate(()=>localStorage.requests),undefined);
    console.log('PASS first request, quiet guide, timeout, reload, blocked, granted, editor and alternate port');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
