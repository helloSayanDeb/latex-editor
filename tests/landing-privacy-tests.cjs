const assert = require('node:assert/strict');
const { chromium, devices } = require(process.env.VEZQUILL_PLAYWRIGHT_PATH || 'playwright');
const server = process.env.VEZQUILL_TEST_URL || 'http://127.0.0.1:2306/';

async function check(browser, mobile) {
  const context = await browser.newContext(mobile ? devices['Pixel 5'] : {});
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const requests = [];
  // Serve the local build under a public-looking origin without external traffic.
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://showcase.test') {
      requests.push(url.href);
      return route.abort();
    }
    const response = await context.request.get(new URL(url.pathname + url.search, server).href);
    await route.fulfill({response});
  });
  await page.goto('https://showcase.test/?showcase');
  const nav = page.locator('.landing-nav-actions');
  const button = (root,name) => root.getByRole('button',{name,exact:true});
  if (mobile) {
    await button(nav,'Try live demo').click();
    await page.getByText(/PDF ready/).waitFor();
    await nav.locator('.landing-setup-btn').click();
    await page.getByText(/requires a desktop computer/).waitFor();
    assert.equal(await page.locator('.os-detected-badge').count(),0);
  } else {
    await button(nav,'Open workspace').click();
    const modal = page.getByRole('dialog');
    assert.equal(await modal.getByRole('link',{name:'Open local workspace'}).getAttribute('href'),'http://localhost:2303/');
    await button(modal,'Install Vezquill').click();
    await page.locator('.os-detected-badge').waitFor();
    await button(page,'Close setup modal').click();
    await button(nav,'Open workspace').click();
    await button(modal,'Try live demo').click();
    await page.getByText(/PDF ready/).waitFor();
  }
  await page.waitForTimeout(8500);
  assert.deepEqual(requests,[]);
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await Promise.all([check(browser,false),check(browser,true)]);
    console.log('PASS desktop and mobile showcase without background connections');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
