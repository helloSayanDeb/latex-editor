const assert = require('node:assert/strict');
const { chromium } = require(process.env.VEZQUILL_PLAYWRIGHT_PATH || 'playwright');

const base = process.env.VEZQUILL_TEST_URL || 'http://127.0.0.1:2306';
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base), 'VEZQUILL_TEST_URL must be loopback 127.0.0.1');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1580, height: 960 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);

  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));

  const createdSessionIds = new Set();
  let projectId = '';
  const projectName = `ChatHistoryPaper ${Date.now()}`;

  try {
    // Mock local AI endpoint deterministically (no external API keys required).
    await page.route('**/api/ai/local**', async route => {
      if (route.request().method() === 'GET') {
        return route.fulfill({
          json: {
            models: ['history-test-model'],
            modelDetails: [
              { id: 'history-test-model', label: 'History Test Model', vision: 'text', loaded: true },
            ],
          },
        });
      }
      const body = route.request().postDataJSON() || {};
      const prompt = String(body.prompt || '');
      const webOn = Boolean(body.webResearch?.enabled);
      return route.fulfill({
        json: {
          text: webOn ? `Web reply [S1] for: ${prompt.slice(0, 60)}` : `Mock reply for: ${prompt.slice(0, 60)}`,
          ...(webOn
            ? {
                sources: [
                  { id: 'S1', url: 'https://example.org/lagrange-proof', title: 'Lagrange Proof Notes' },
                ],
              }
            : {}),
        },
      });
    });

    // Track any chat session IDs saved during the test so cleanup removes only our test sessions.
    page.on('response', async res => {
      if (res.url().includes('/api/ai/history') && res.request().method() === 'POST') {
        try {
          const data = await res.json();
          if (data?.session?.id) createdSessionIds.add(data.session.id);
        } catch {}
      }
    });

    // Ensure session cookie exists and create a disposable project.
    const sysPromise = page.waitForResponse(r => r.url() === base + '/api/system');
    await page.goto(base + '/vezquill/workbench');
    const sysData = await (await sysPromise).json();
    if (!sysData.setupAcknowledged) {
      await page.getByRole('button', { name: 'Continue editing only' }).click();
      await page.getByRole('dialog', { name: 'Welcome to Vezquill' }).waitFor({ state: 'hidden' });
    }

    const createRes = await context.request.post(base + '/api/projects', {
      data: {
        name: projectName,
        files: {
          'main.tex': '\\documentclass{article}\n\\begin{document}\n\\section{Intro}\nChat history isolation test.\n\\end{document}',
        },
      },
    });
    const created = await createRes.json();
    assert.equal(created.ok, true, 'Disposable project must be created');
    projectId = created.id;

    await page.goto(base + '/vezquill/workbench?project=' + encodeURIComponent(projectId));
    await page.locator('.cm-content').waitFor();

    // Open Vezquill Assist and configure LM Studio mock provider.
    await page.getByRole('button', { name: /Vezquill Assist/ }).first().click();
    const drawer = page.locator('#vezquill-assist-panel');
    await drawer.waitFor();

    await drawer.getByRole('button', { name: 'Assistant menu' }).click();
    await drawer.getByRole('menuitem', { name: 'Assistant settings' }).click();
    await drawer.getByRole('button', { name: 'Provider', exact: true }).click();
    await page.getByRole('option', { name: /LM Studio/ }).click();
    await drawer.getByRole('button', { name: 'Local model', exact: true }).click();
    await page.getByRole('option', { name: /History Test Model/ }).click();
    await drawer.getByRole('button', { name: 'Save Provider Configuration' }).click();

    // Verify top-bar has single clean row: Close pill on left, right controls have Settings, + New chat, Assistant menu.
    assert.equal(await drawer.getByRole('button', { name: 'Clear conversation' }).count(), 0, 'Redundant top-bar Clear conversation Trash2 button must be removed');
    const webToggle = drawer.locator('.assist-web-toggle');
    await webToggle.waitFor();
    assert.equal(await webToggle.getAttribute('aria-pressed'), 'false', 'Assist Web research toggle must default OFF');
    // Verify header buttons align in one neat row without awkward vertical wrapping
    const headerWrapCheck = await drawer.locator('.assist-header-controls button').evaluateAll(btns => {
      const rects = btns.map(b => b.getBoundingClientRect());
      if (!rects.length) return true;
      const top = rects[0].top;
      return rects.every(r => Math.abs(r.top - top) < 8);
    });
    assert.equal(headerWrapCheck, true, 'Assist header buttons should align cleanly without wrapping');
    const headerOrder = await drawer.locator('.assist-header-controls button').evaluateAll(btns =>
      btns.map(b => b.getAttribute('aria-label') || b.textContent?.trim() || '')
    );
    assert.deepEqual(headerOrder, ['Assistant settings', 'New chat', 'Assistant menu'], `Expected clean 1-line header buttons, got: ${JSON.stringify(headerOrder)}`);

    const composer = drawer.getByRole('textbox', { name: 'Message Vezquill Assist' });
    await composer.waitFor();

    assert.equal(await drawer.locator('.assist-more').count(), 0, 'Duplicate More > settings button must be removed');
    assert.equal(await drawer.locator('.assistant-header .assist-temp-indicator').count(), 0, 'Header must remain static with zero shifting mode badge');

    // 1. Verify Save this chat menu item + bottom-bar status pill (.assist-mode-pill) and Temporary non-persistence.
    const openAssistMenu = async () => {
      await drawer.getByRole('button', { name: 'Assistant menu' }).click();
      return drawer.getByRole('menu', { name: 'Assistant options' });
    };
    const modePill = drawer.locator('.assist-edit-mode .assist-mode-pill');
    await modePill.waitFor();
    assert.equal(((await modePill.textContent()) || '').trim(), 'Saved');
    let menu = await openAssistMenu();
    let saveItem = menu.getByRole('menuitemcheckbox', { name: /Save this chat/ });
    assert.equal(await saveItem.getAttribute('aria-checked'), 'true');

    await saveItem.click();
    assert.equal(((await modePill.textContent()) || '').trim(), 'Temporary');
    assert.equal(await drawer.locator('.assistant-header .assist-temp-indicator').count(), 0, 'Header stays static in Temporary mode');
    const closeBounds = await drawer.evaluate(el => {
      const box = el.getBoundingClientRect();
      const close = el.querySelector('button[aria-label="Close Drawer"]')?.getBoundingClientRect();
      return close ? { rightOk: close.right <= box.right + 1, leftOk: close.left >= box.left } : null;
    });
    assert(closeBounds?.rightOk && closeBounds?.leftOk, 'Close Drawer button must stay unclipped inside header');

    await composer.fill('Temporary ephemeral prompt');
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByText('Mock reply for: Temporary ephemeral prompt').waitFor();

    const afterTemp = await (await context.request.get(base + '/api/ai/history?projectId=' + encodeURIComponent(projectId))).json();
    assert.equal(afterTemp.ok, true);
    assert.equal(afterTemp.sessions.length, 0, 'Temporary mode must not persist threads to /api/ai/history');

    // Start a fresh chat before returning to Saved mode so the temporary message is not retroactively saved.
    await drawer.getByRole('button', { name: 'New chat' }).click();
    menu = await openAssistMenu();
    saveItem = menu.getByRole('menuitemcheckbox', { name: /Save this chat/ });
    await saveItem.click();
    assert.equal(((await modePill.textContent()) || '').trim(), 'Saved');

    // 2. Verify GlobalSettingsModal "Save chat history locally" syncs live with AIAssistantDrawer.
    menu = await openAssistMenu();
    await menu.getByRole('menuitem', { name: 'Assistant settings' }).click();
    await drawer.getByRole('button', { name: 'All Settings…' }).click();
    const settingsDialog = page.getByRole('dialog', { name: 'Vezquill Settings' });
    await settingsDialog.waitFor();
    const saveHistCheckbox = settingsDialog.getByRole('checkbox', { name: 'Save chat history locally' });
    assert.equal(await saveHistCheckbox.isChecked(), true);
    await saveHistCheckbox.uncheck();
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();
    await settingsDialog.waitFor({ state: 'hidden' });

    await drawer.getByRole('button', { name: 'Back to chat' }).click();
    assert.equal(((await modePill.textContent()) || '').trim(), 'History off');
    assert.equal(await drawer.locator('.assistant-header .assist-temp-indicator').count(), 0, 'Header stays static when History off');

    // Clicking "History off" pill or "Save this chat" opens Global Settings directly on AI tab.
    await modePill.click();
    await settingsDialog.waitFor();
    await settingsDialog.getByRole('checkbox', { name: 'Save chat history locally' }).check();
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();
    await settingsDialog.waitFor({ state: 'hidden' });
    assert.equal(((await modePill.textContent()) || '').trim(), 'Saved');

    // 3. Send first saved prompt -> auto-title + persistence.
    const prompt1 = 'Derive the Euler-Lagrange equation cleanly';
    await composer.fill(prompt1);
    const save1Promise = page.waitForResponse(
      r => r.url().includes('/api/ai/history') && r.request().method() === 'POST'
    );
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByText('Mock reply for: ' + prompt1.slice(0, 60)).waitFor();
    const save1Data = await (await save1Promise).json();
    assert.equal(save1Data.ok, true);
    assert.equal(save1Data.session.title, prompt1);
    assert.equal(save1Data.session.projectId, projectId);
    const session1Id = save1Data.session.id;

    // 4. + New chat -> send second saved prompt.
    await drawer.getByRole('button', { name: 'New chat' }).click();
    assert.equal(await drawer.getByText(prompt1).count(), 0, '+ New chat clears active thread view');

    const prompt2 = 'Explain Stokes theorem for manifolds';
    await composer.fill(prompt2);
    const save2Promise = page.waitForResponse(
      r =>
        r.url().includes('/api/ai/history') &&
        r.request().method() === 'POST' &&
        Boolean(r.request().postData()?.includes(prompt2))
    );
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByText('Mock reply for: ' + prompt2.slice(0, 60)).waitFor();
    const save2Data = await (await save2Promise).json();
    assert.equal(save2Data.ok, true);
    const session2Id = save2Data.session.id;
    assert.notEqual(session2Id, session1Id);

    // 4b. Toggle Web research ON (and configure Crawl4AI token in session memory) -> verify sources render safely, persist in History, and NEVER leak crawlerToken to history JSON.
    const testCrawlToken = 'crawl_secret_token_never_save_in_history_12345';
    await (await openAssistMenu()).getByRole('menuitem', { name: 'Assistant settings' }).click();
    await drawer.getByLabel('Crawler access token').fill(testCrawlToken);
    await drawer.getByRole('button', { name: 'Save Provider Configuration' }).click();
    await webToggle.click();
    assert.equal(await webToggle.getAttribute('aria-pressed'), 'true');
    const webPrompt = 'Find proof outline with Web research enabled';
    await composer.fill(webPrompt);
    const saveWebPromise = page.waitForResponse(
      r =>
        r.url().includes('/api/ai/history') &&
        r.request().method() === 'POST' &&
        Boolean(r.request().postData()?.includes(webPrompt))
    );
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByText('Web reply [S1] for: ' + webPrompt.slice(0, 60)).waitFor();
    await drawer.locator('.assist-source-chip', { hasText: 'S1: Lagrange Proof Notes' }).waitFor();
    const saveWebData = await (await saveWebPromise).json();
    assert.equal(saveWebData.ok, true);
    assert.equal(JSON.stringify(saveWebData).includes(testCrawlToken), false, 'crawlerToken must never persist in saved chat history');
    await webToggle.click();
    assert.equal(await webToggle.getAttribute('aria-pressed'), 'false');

    // 5. Reload page -> verify auto-restore of latest thread on disposable project.
    await page.reload();
    await page.locator('.cm-content').waitFor();
    await page.getByRole('button', { name: /Vezquill Assist/ }).first().click();
    await drawer.waitFor();
    await drawer.getByText('Mock reply for: ' + prompt2.slice(0, 60)).waitFor();

    // 6. Verify Chat history & Paper review live cleanly inside Assistant menu and open AIChatHistoryModal.
    menu = await openAssistMenu();
    const menuItems = await menu.locator('[role^="menuitem"]').evaluateAll(els => els.map(el => el.textContent?.trim() || ''));
    assert(menuItems.some(t => t.includes('Chat history')) && menuItems.some(t => t.includes('Paper review')), `Expected Chat history & Paper review in Assistant menu, got: ${JSON.stringify(menuItems)}`);

    await menu.getByRole('menuitem', { name: 'Chat history' }).click();
    const historyDialog = page.getByRole('dialog', { name: 'AI Chat History' });
    await historyDialog.waitFor();

    // Zero export buttons invariant.
    assert.equal(
      await historyDialog.getByRole('button', { name: /export|download/i }).count(),
      0,
      'AIChatHistoryModal must have zero export buttons'
    );

    // Verify This paper tab shows our 2 sessions.
    const thisPaperBtn = historyDialog.getByRole('button', { name: 'This paper', exact: true });
    assert.equal(await thisPaperBtn.getAttribute('aria-pressed'), 'true');
    await historyDialog.locator('.chat-history-row').filter({ hasText: prompt1 }).waitFor();
    await historyDialog.locator('.chat-history-row').filter({ hasText: prompt2 }).waitFor();

    // Search filter
    const searchInput = historyDialog.getByLabel('Search chat history');
    await searchInput.fill('Euler-Lagrange');
    await page.waitForFunction(() => document.querySelectorAll('.chat-history-row').length === 1);
    assert.equal(await historyDialog.locator('.chat-history-row').filter({ hasText: prompt1 }).count(), 1);
    await historyDialog.getByRole('button', { name: 'Clear search' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.chat-history-row').length >= 2);

    // Provider filter
    await historyDialog.getByRole('button', { name: 'Provider filter' }).click();
    await page.getByRole('option', { name: 'Google Gemini' }).click();
    await historyDialog.getByText('No saved conversations').waitFor();
    await historyDialog.getByRole('button', { name: 'Provider filter' }).click();
    await page.getByRole('option', { name: 'All providers' }).click();
    await historyDialog.locator('.chat-history-row').filter({ hasText: prompt1 }).waitFor();

    // Inline rename
    const row1 = historyDialog.locator('.chat-history-row').filter({ hasText: prompt1 });
    await row1.getByRole('button', { name: 'Rename conversation' }).click();
    const renamedTitle = `Renamed Euler ${Date.now()}`;
    await historyDialog.getByLabel('Rename conversation title').fill(renamedTitle);
    await historyDialog.getByRole('button', { name: 'Save title', exact: true }).click();
    const renamedRow = historyDialog.locator('.chat-history-row').filter({ hasText: renamedTitle });
    await renamedRow.waitFor();

    // Pin / Unpin
    await renamedRow.getByRole('button', { name: 'Pin conversation' }).click();
    await historyDialog.locator('section[aria-label="Pinned"] .chat-history-row').filter({ hasText: renamedTitle }).waitFor();
    await historyDialog.locator('.chat-history-row').filter({ hasText: renamedTitle }).getByRole('button', { name: 'Unpin conversation' }).click();
    await historyDialog.locator('section[aria-label="Pinned"]').waitFor({ state: 'hidden' });

    // Select renamed thread and test per-message Copy button + Resume in chat.
    await historyDialog.locator('.chat-history-row').filter({ hasText: renamedTitle }).click();
    await historyDialog.locator('.chat-history-detail-title h3', { hasText: renamedTitle }).waitFor();
    const copyMsgBtn = historyDialog.locator('.chat-history-msg', { hasText: 'Mock reply for: Derive the Euler-Lagrange' }).getByRole('button', { name: 'Copy assistant message' });
    await copyMsgBtn.click();
    await historyDialog.locator('.chat-history-copy-btn', { hasText: 'Copied' }).waitFor();
    const copiedClip = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(copiedClip, /Mock reply for: Derive the Euler-Lagrange/);

    await historyDialog.getByRole('button', { name: 'Resume in chat' }).click();
    await historyDialog.waitFor({ state: 'hidden' });
    await drawer.getByText(prompt1, { exact: true }).waitFor();

    // 7. Delete the disposable paper from Documents -> thread remains under All papers!
    await page.goto(base + '/');
    await page.getByRole('button', { name: 'Documents', exact: true }).first().click();
    const docsDialog = page.locator('dialog.documents[open]');
    await docsDialog.waitFor();
    await docsDialog.getByRole('button', { name: `Actions for ${projectName}` }).click();
    await docsDialog.locator('.doc-menu').getByText('Move to recycle bin', { exact: true }).click();
    const binConfirm = page.locator('dialog.app-dialog[open]');
    await binConfirm.waitFor();
    await binConfirm.getByRole('button', { name: 'Move to bin', exact: true }).click();
    await docsDialog.locator('article').filter({ hasText: projectName }).waitFor({ state: 'hidden' });
    await docsDialog.getByRole('button', { name: 'Recycle bin', exact: true }).click();
    const binArticle = docsDialog.locator('article').filter({ hasText: projectName });
    await binArticle.waitFor();
    await binArticle.getByRole('button', { name: 'Delete permanently', exact: true }).click();
    const purgeConfirm = page.locator('dialog.app-dialog[open]');
    await purgeConfirm.waitFor();
    await purgeConfirm.getByRole('button', { name: 'Delete permanently', exact: true }).click();
    await binArticle.waitFor({ state: 'hidden' });
    await docsDialog.getByRole('button', { name: 'Close documents' }).click();

    // Open default workspace -> History -> This paper (0 for deleted) vs All papers (still has renamedTitle!).
    await page.goto(base + '/vezquill/workbench');
    await page.locator('.cm-content').waitFor();
    await page.getByRole('button', { name: /Vezquill Assist/ }).first().click();
    await drawer.waitFor();
    await (await openAssistMenu()).getByRole('menuitem', { name: 'Chat history' }).click();
    await historyDialog.waitFor();

    assert.equal(await historyDialog.locator('.chat-history-row').filter({ hasText: renamedTitle }).count(), 0);
    await historyDialog.getByRole('button', { name: 'All papers', exact: true }).click();
    await historyDialog.locator('.chat-history-row').filter({ hasText: renamedTitle }).waitFor();
    await historyDialog.locator('.chat-history-row').filter({ hasText: prompt2 }).waitFor();

    // 8. Single delete confirmation in AIChatHistoryModal.
    const row2 = historyDialog.locator('.chat-history-row').filter({ hasText: prompt2 });
    await row2.getByRole('button', { name: 'Delete conversation' }).click();
    const confirmSingle = historyDialog.locator('dialog.app-dialog[open]');
    await confirmSingle.waitFor();
    await confirmSingle.getByRole('button', { name: 'Delete conversation' }).click();
    await row2.waitFor({ state: 'hidden' });
    createdSessionIds.delete(session2Id);

    // 9. Delete all confirmation via GlobalSettingsModal.
    await historyDialog.getByRole('button', { name: 'Close chat history' }).click();
    await historyDialog.waitFor({ state: 'hidden' });
    await (await openAssistMenu()).getByRole('menuitem', { name: 'Assistant settings' }).click();
    await drawer.getByRole('button', { name: 'All Settings…' }).click();
    await settingsDialog.waitFor();
    await settingsDialog.getByRole('button', { name: 'Delete all chat history' }).click();
    const confirmAll = page.locator('dialog.app-dialog[open]');
    await confirmAll.waitFor();
    await confirmAll.getByRole('button', { name: 'Delete all chat history' }).click();
    await settingsDialog.getByText(/Deleted \d+ saved conversation/).waitFor();
    createdSessionIds.clear();

    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();
    await settingsDialog.waitFor({ state: 'hidden' });

    const remainingAll = await (await context.request.get(base + '/api/ai/history')).json();
    assert.equal(remainingAll.sessions.length, 0, 'Delete all must clear all saved sessions');

    assert.deepEqual(pageErrors, [], 'No uncaught page errors expected');
    console.log('PASS AI chat history Saved/Temporary toggle, live Settings sync, +New chat, auto-title, reload auto-restore, modal search/filter/rename/pin/copy/resume, delete-paper decoupling, single & delete-all confirmations');
  } finally {
    for (const sid of createdSessionIds) {
      await context.request.delete(base + '/api/ai/history/' + encodeURIComponent(sid)).catch(() => {});
    }
    if (projectId) {
      await context.request.delete(base + '/api/projects/' + encodeURIComponent(projectId)).catch(() => {});
    }
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
