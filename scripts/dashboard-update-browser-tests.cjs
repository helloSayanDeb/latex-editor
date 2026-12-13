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
    await page.waitForFunction(()=>!document.querySelector('.home-actions button').disabled);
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
    console.log('PASS offline and manual dashboard checks, editor and showcase isolation, preset round trip');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
