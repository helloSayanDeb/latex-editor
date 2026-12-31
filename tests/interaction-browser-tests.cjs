 
const assert = require('node:assert/strict');
const { chromium } = require(process.env.VEZQUILL_PLAYWRIGHT_PATH || 'playwright');
const base = process.env.VEZQUILL_TEST_URL || 'http://127.0.0.1:2306';
(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1651, height: 918 } });
  const page = await context.newPage(); let id;
  try {
    const startup = page.waitForResponse(response => response.url() === base + '/api/system');
    await page.goto(base + '/vezquill/workbench'); const system = await (await startup).json();
    if (!system.setupAcknowledged) { await page.getByRole('button', { name: 'Continue editing only' }).click(); await page.getByRole('dialog', { name: 'Welcome to Vezquill' }).waitFor({ state: 'hidden' }); }
    const status = await (await context.request.get(base + '/api/system')).json(); assert.equal(status.setupAcknowledged, true);
    const source = '\\documentclass{article}\n\\begin{document}\nOriginal claim.\n' + 'A long explanation '.repeat(60) + '\n\\end{document}';
    const created = await (await context.request.post(base + '/api/projects', { data: { name: 'Interaction test ' + Date.now(), files: { 'main.tex': source } } })).json(); id = created.id; assert(id);
    await page.reload();
    await page.locator('.cm-content').waitFor();
    await page.waitForFunction(() => document.querySelector('.cm-content')?.textContent?.includes('Original claim.'));
    await page.waitForTimeout(500); assert.equal(await page.getByRole('dialog', { name: 'Welcome to Vezquill' }).count(), 0);
    const wrap = page.getByRole('button', { name: 'Word wrap', exact: true });
    assert.equal(await wrap.getAttribute('aria-pressed'), 'true'); assert.equal(await page.locator('.cm-lineWrapping').count(), 1);
    await wrap.click(); assert.equal(await page.locator('.cm-lineWrapping').count(), 0);
    await wrap.click(); assert.equal(await page.locator('.cm-lineWrapping').count(), 1);
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+f');
    const findInput = page.getByPlaceholder('Find in document...');
    const replaceInput = page.getByPlaceholder('Replace with...');
    const clearFindBtn = page.getByRole('button', { name: 'Clear find text', exact: true });
    const clearReplaceBtn = page.getByRole('button', { name: 'Clear replace text', exact: true });
    await findInput.waitFor();
    assert.equal(await clearFindBtn.count(), 0);
    assert.equal(await clearReplaceBtn.count(), 0);
    await findInput.fill('explanation');
    await clearFindBtn.waitFor();
    assert.equal(await clearReplaceBtn.count(), 0);
    await page.waitForFunction(() => document.querySelectorAll('.cm-find-match').length === 60);
    const findLayout = await findInput.evaluate((input) => {
      const box = input.getBoundingClientRect();
      const counter = input.parentElement?.querySelector('span');
      const btn = input.parentElement?.querySelector('button[aria-label="Clear find text"]');
      const cr = counter?.getBoundingClientRect();
      const br = btn?.getBoundingClientRect();
      return {
        pr: parseFloat(getComputedStyle(input).paddingRight),
        counterText: counter?.textContent?.trim(),
        inside: Boolean(cr && br && cr.right <= br.left && br.right <= box.right && cr.left >= box.right - parseFloat(getComputedStyle(input).paddingRight) - 1),
      };
    });
    assert(findLayout.pr >= 68, `Expected generous right padding on Find input, got ${findLayout.pr}`);
    assert.match(findLayout.counterText || '', /^\d+\/60$/);
    assert.equal(findLayout.inside, true, 'Find counter and clear button fit inside padded right edge without overlapping');
    await replaceInput.fill('clarification');
    await clearReplaceBtn.waitFor();
    const replaceLayout = await replaceInput.evaluate((input) => {
      const box = input.getBoundingClientRect();
      const btn = input.parentElement?.querySelector('button[aria-label="Clear replace text"]');
      const br = btn?.getBoundingClientRect();
      return {
        pr: parseFloat(getComputedStyle(input).paddingRight),
        inside: Boolean(br && br.right <= box.right && br.left >= box.right - parseFloat(getComputedStyle(input).paddingRight) - 1),
      };
    });
    assert(replaceLayout.pr >= 28, `Expected right padding on Replace input, got ${replaceLayout.pr}`);
    assert.equal(replaceLayout.inside, true, 'Replace clear button fits inside padded right edge');
    await clearFindBtn.click();
    assert.equal(await findInput.inputValue(), '');
    assert.equal(await clearFindBtn.count(), 0);
    assert.equal(await replaceInput.inputValue(), 'clarification');
    assert.equal(await clearReplaceBtn.isVisible(), true);
    assert.equal(await findInput.isVisible(), true);
    assert.equal(await findInput.evaluate(el => el === document.activeElement), true);
    await page.waitForFunction(() => document.querySelectorAll('.cm-find-match').length === 0);
    await page.keyboard.type('no_match_probe');
    assert.equal(await findInput.inputValue(), 'no_match_probe');
    await page.getByText('0/0', { exact: true }).waitFor();
    await clearReplaceBtn.click();
    assert.equal(await replaceInput.inputValue(), '');
    assert.equal(await clearReplaceBtn.count(), 0);
    assert.equal(await findInput.inputValue(), 'no_match_probe');
    assert.equal(await clearFindBtn.isVisible(), true);
    assert.equal(await findInput.isVisible(), true);
    assert.equal(await replaceInput.evaluate(el => el === document.activeElement), true);
    await page.keyboard.type('typed after clear');
    assert.equal(await replaceInput.inputValue(), 'typed after clear');
    await clearFindBtn.click();
    await clearReplaceBtn.click();
    assert.equal(await findInput.inputValue(), '');
    assert.equal(await replaceInput.inputValue(), '');
    await findInput.fill('Original');
    await clearFindBtn.waitFor();
    await findInput.focus();
    await page.keyboard.press('Tab');
    assert.equal(await clearFindBtn.evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Enter');
    assert.equal(await findInput.inputValue(), '');
    assert.equal(await findInput.isVisible(), true);
    assert.equal(await findInput.evaluate(el => el === document.activeElement), true);
    // Verify >= 1000 match counter padding expansion, regex error clear, and palette parity
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('Control+f');
    await page.getByRole('checkbox', { name: /Regex/ }).check();
    await findInput.fill('[a-z]');
    await clearFindBtn.waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.cm-find-match').length >= 1000);
    await findInput.focus();
    await page.keyboard.press('Shift+Enter');
    await page.waitForFunction(() => /^\d{4,}\/\d{4,}$/.test(document.querySelector('button[aria-label="Clear find text"]')?.parentElement?.querySelector('span')?.textContent?.trim() || ''));
    const largeCountLayout = await findInput.evaluate((input) => {
      const box = input.getBoundingClientRect();
      const counter = input.parentElement?.querySelector('span');
      const btn = input.parentElement?.querySelector('button[aria-label="Clear find text"]');
      const cr = counter?.getBoundingClientRect();
      const br = btn?.getBoundingClientRect();
      const pr = parseFloat(getComputedStyle(input).paddingRight);
      return {
        pr,
        counterText: counter?.textContent?.trim(),
        inside: Boolean(cr && br && cr.right <= br.left && br.right <= box.right && cr.left >= box.right - pr + 4),
      };
    });
    assert.match(largeCountLayout.counterText || '', /^\d{4,}\/\d{4,}$/);
    assert.equal(largeCountLayout.inside, true, `Large >=1000 match counter (${largeCountLayout.counterText}) fits inside padded right edge with clearance (pr=${largeCountLayout.pr})`);
    await findInput.fill('[unclosed');
    const regexAlert = page.locator('p[role="alert"]', { hasText: /Invalid regular expression/ });
    await regexAlert.waitFor();
    await clearFindBtn.click();
    assert.equal(await regexAlert.count(), 0);
    assert.equal(await findInput.inputValue(), '');
    assert.equal(await findInput.evaluate(el => el === document.activeElement), true);
    await page.getByRole('checkbox', { name: /Regex/ }).uncheck();
    await page.keyboard.press('Escape');
    await findInput.waitFor({ state: 'hidden' });
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await page.getByRole('button', { name: /Vezquill Assist/ }).first().click();
    await page.getByRole('button', { name: 'Assistant menu' }).click();
    await page.getByRole('menuitem', { name: 'Assistant settings' }).click();
    await page.getByPlaceholder('Enter API Key...').fill('controlled-fixture-key');
    await page.getByRole('button', { name: 'Back to chat' }).click();
    await page.getByRole('log', { name: 'Assistant conversation' }).waitFor();
    let mode = 'ask', calls = 0;
    await page.route('https://generativelanguage.googleapis.com/**', route => {
      const body = route.request().postDataJSON(), text = body.contents.at(-1).parts[0].text;
      assert.match(text, mode === 'ask' ? /ASK MODE/ : /EDIT SOURCE MODE/); calls++;
      const result = mode === 'ask' ? 'Explain the claim carefully. A small example:\n```latex\n\\textbf{A claim}\n```' : JSON.stringify({ summary: 'Clarified the claim.', edits: [{ search: 'Original claim.', replace: 'Revised claim.' }] });
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: result }] } }] }) });
    });
    await page.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill('Explain the idea.');
    await page.getByRole('button', { name: 'Send message' }).click();
    await page.getByText('Explain the claim carefully.', { exact: false }).waitFor();
    assert.equal(await page.getByRole('button', { name: /Insert at Cursor|Preview in editor/ }).count(), 0);
    assert.equal(await page.locator('.cm-ai-review').count(), 0);
    mode = 'edit'; await page.getByRole('button', { name: 'Edit source', exact: true }).click();
    await page.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill('Improve the claim only.');
    await page.getByRole('button', { name: 'Send message' }).click();
    await page.locator('.cm-ai-review').waitFor();
    const proposal = await page.locator('.cm-ai-proposed-code').textContent(); assert.match(proposal, /Revised claim/); assert(!proposal.includes('documentclass'));
    await page.getByRole('button', { name: /^Reject/ }).click();
    assert.match(await page.locator('.cm-content').textContent(), /Original claim/); assert.equal(calls, 2);
    await page.screenshot({ path: 'tmp/interaction-workspace.png' });
    console.log('PASS word wrap toggle, Find/Replace clear buttons with focus preservation, refresh retains engine setup acknowledgment, clear settings return, Ask without editor actions and focused inline Edit/Reject');
  } finally {
    if (id) { await page.waitForTimeout(1000).catch(() => {}); await page.close(); await context.request.delete(base + '/api/projects/' + id); }
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
