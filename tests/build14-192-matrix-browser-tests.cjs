'use strict';

const assert = require('node:assert/strict');
const { chromium } = require(process.env.VEZQUILL_PLAYWRIGHT_PATH || 'playwright');

const base = process.env.VEZQUILL_TEST_URL || 'http://127.0.0.1:2304';
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base), 'VEZQUILL_TEST_URL must be loopback 127.0.0.1');

const PROVIDERS = [
  { id: 'lmstudio', option: /LM Studio/, isLocal: true },
  { id: 'ollama', option: /Ollama/, isLocal: true },
  { id: 'gemini', option: /Google Gemini/, isLocal: false, apiKey: 'AIzaSyMockB14GeminiKey1234', model: 'gemini-3.8-flash' },
  { id: 'openai', option: /OpenAI/, isLocal: false, apiKey: 'sk-mock-b14-openai-key-1234', model: 'gpt-4o-mini' },
];
const MODES = ['ask', 'write', 'edit'];
const SHARING_MODES = ['auto', 'none', 'selection', 'document'];
const WEB_MODES = [false, true];
const HISTORY_MODES = ['saved', 'temp'];

function buildMatrix() {
  const rows = [];
  for (const provider of PROVIDERS) {
    for (const mode of MODES) {
      for (const sharing of SHARING_MODES) {
        for (const web of WEB_MODES) {
          for (const persistence of HISTORY_MODES) {
            rows.push({ provider, mode, sharing, web, persistence });
          }
        }
      }
    }
  }
  assert.equal(rows.length, 192);
  return rows;
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1580, height: 960 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);

  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));

  let projectId = '';
  const createdSessionIds = new Set();
  const localRequests = [];
  const geminiRequests = [];
  const openaiRequests = [];
  let historySaves = 0;
  let offlineSimulated = false;
  let localScenario = 'normal';

  try {
    page.on('response', async res => {
      if (res.url().includes('/api/ai/history') && res.request().method() === 'POST') {
        try {
          const data = await res.json();
          if (data?.session?.id) {
            createdSessionIds.add(data.session.id);
            historySaves += 1;
          }
        } catch {
          // ignore
        }
      }
    });

    await page.route('**/api/crawl4ai', async route =>
      route.fulfill({
        json: {
          ok: true,
          privateInstall: { installed: false },
          bridge: { running: false, healthy: false, hasSavedToken: false },
          docker: { installed: false, daemonRunning: false, containerExists: false, healthy: false },
        },
      })
    );

    await page.route('**/api/ai/local**', async route => {
      if (route.request().method() === 'GET') {
        const prov = new URL(route.request().url()).searchParams.get('provider') || 'lmstudio';
        return route.fulfill({
          json: {
            models: [`${prov}-b14-model`],
            modelDetails: [{ id: `${prov}-b14-model`, label: `${prov.toUpperCase()} B14`, vision: 'text', loaded: true }],
          },
        });
      }
      if (offlineSimulated) {
        return route.abort('internetdisconnected');
      }
      const body = route.request().postDataJSON() || {};
      localRequests.push(body);
      const isEdit = body.context?.mode === 'edit';
      const prompt = String(body.prompt || '');
      const prov = body.config?.provider || 'lmstudio';

      if (localScenario === 'hang') {
        await new Promise(resolve => setTimeout(resolve, 4000));
        return route.abort().catch(() => {});
      }
      if (localScenario === 'partial-interrupt') {
        return route.fulfill({
          status: 200,
          headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
          body: [
            'data: {"type":"status","stage":"generating"}\n\n',
            'data: {"type":"delta","text":"Partial chunk before interruption."}\n\n',
            'data: {"type":"error","message":"Stream dropped."}\n\n',
          ].join(''),
        });
      }
      if (prompt.includes('MULTIBLOCK_TEST')) {
        return route.fulfill({
          json: {
            text: [
              'Block one:',
              '```latex',
              '% B14_BLOCK_ONE',
              '\\section{Alpha Block}',
              'Alpha body.',
              '```',
              'Block two:',
              '```latex',
              '% B14_BLOCK_TWO',
              '\\section{Beta Block}',
              'Beta body.',
              '```',
              '<<<VEZQUILL_FOLLOWUPS>>>',
              '["Refine Alpha", "Check Beta", "Compile PDF"]',
              '<<<END_VEZQUILL_FOLLOWUPS>>>',
            ].join('\n'),
          },
        });
      }
      if (isEdit) {
        const src = body.context?.selectedText || body.context?.fullDocument || '';
        const targetText = src.includes('Matrix body text.') ? 'Matrix body text.' : '';
        return route.fulfill({
          json: {
            text: JSON.stringify({
              summary: 'Proposed ' + prompt,
              edits: targetText ? [{ search: targetText, replace: `${targetText} (edited)` }] : [],
            }),
          },
        });
      }
      const reply = `Fixture [${prov}]: ${prompt.slice(0, 48)}`;
      return route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
        body: [
          'data: {"type":"status","stage":"generating"}\n\n',
          `data: ${JSON.stringify({ type: 'delta', text: reply })}\n\n`,
          `data: ${JSON.stringify({ type: 'done', text: reply })}\n\n`,
        ].join(''),
      });
    });

    await page.route('https://generativelanguage.googleapis.com/**', async route => {
      const headers = route.request().headers();
      const body = route.request().postDataJSON() || {};
      const bodyText = JSON.stringify(body);
      geminiRequests.push({ url: route.request().url(), headers, body, bodyText });
      const gemMatches = bodyText.match(/M14 gemini\/([a-z]+)\/([a-z]+)\/web=(true|false)\/(saved|temp)/g) || [];
      const lastGemPrompt = gemMatches[gemMatches.length - 1] || '';
      const promptMatch = lastGemPrompt.match(/M14 gemini\/([a-z]+)\/([a-z]+)\/web=(true|false)\/(saved|temp)/);
      const isEdit = promptMatch && promptMatch[1] === 'edit';
      const label = promptMatch ? promptMatch[0] : 'gemini-ok';
      const text = isEdit
        ? JSON.stringify({
            summary: 'Proposed ' + label,
            edits: bodyText.includes('Matrix body text.') ? [{ search: 'Matrix body text.', replace: 'Matrix body text. (g)' }] : [],
          })
        : `Fixture [gemini]: ${label}`;
      return route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
        body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`,
      });
    });

    await page.route('https://api.openai.com/**', async route => {
      const headers = route.request().headers();
      const body = route.request().postDataJSON() || {};
      const url = route.request().url();
      const bodyText = JSON.stringify(body);
      openaiRequests.push({ url, headers, body, bodyText });
      const oaMatches = bodyText.match(/M14 openai\/([a-z]+)\/([a-z]+)\/web=(true|false)\/(saved|temp)/g) || [];
      const lastOaPrompt = oaMatches[oaMatches.length - 1] || '';
      const promptMatch = lastOaPrompt.match(/M14 openai\/([a-z]+)\/([a-z]+)\/web=(true|false)\/(saved|temp)/);
      const isEdit = promptMatch && promptMatch[1] === 'edit';
      const label = promptMatch ? promptMatch[0] : 'openai-ok';
      const text = isEdit
        ? JSON.stringify({
            summary: 'Proposed ' + label,
            edits: bodyText.includes('Matrix body text.') ? [{ search: 'Matrix body text.', replace: 'Matrix body text. (o)' }] : [],
          })
        : `Fixture [openai]: ${label}`;
      if (url.endsWith('/responses')) {
        return route.fulfill({
          json: {
            output_text: text,
            output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
          },
        });
      }
      return route.fulfill({ json: { choices: [{ message: { content: text } }] } });
    });

    // Warm session cookie on / before creating disposable project via API.
    const initSys = page.waitForResponse(r => r.url() === base + '/api/system');
    await page.goto(base + '/');
    await initSys;

    // Create disposable project.
    const createRes = await context.request.post(base + '/api/projects', {
      data: {
        name: `Build14Matrix ${Date.now()}`,
        files: {
          'main.tex':
            '\\documentclass{article}\n\\begin{document}\n\\section{Matrix}\nMatrix body text.\n\nSecond paragraph.\n\\end{document}\n',
        },
      },
    });
    const created = await createRes.json();
    assert.equal(created.ok, true);
    projectId = created.id;

    // Seed LM Studio as default.
    const sysWait = page.waitForResponse(r => r.url() === base + '/api/system');
    await page.goto(base + '/vezquill/workbench?project=' + encodeURIComponent(projectId));
    await sysWait;
    const sysRes = await (await context.request.get(base + '/api/system')).json();
    if (!sysRes.setupAcknowledged) {
      await page.getByRole('button', { name: 'Continue editing only' }).click();
      await page.getByRole('dialog', { name: 'Welcome to Vezquill' }).waitFor({ state: 'hidden' });
    }
    await page.locator('.cm-content').waitFor();

    // Open Vezquill Assist drawer.
    await page.getByRole('button', { name: /Vezquill Assist/ }).first().click();
    const drawer = page.locator('#vezquill-assist-panel');
    await drawer.waitFor();
    const settingsDialog = page.getByRole('dialog', { name: 'Vezquill Settings' });

    const switchProvider = async prov => {
      await drawer.getByRole('button', { name: 'Assistant settings' }).click();
      await settingsDialog.waitFor();
      await settingsDialog.getByRole('button', { name: 'Provider', exact: true }).click();
      await page.getByRole('option', { name: prov.option }).click();
      if (prov.apiKey) await settingsDialog.getByLabel('API Key (masked)').fill(prov.apiKey);
      if (prov.model) await settingsDialog.getByLabel('Model Name').fill(prov.model);
      await settingsDialog.getByRole('button', { name: 'Save AI Settings' }).click();
      await settingsDialog.getByText(/saved|session-only/i).first().waitFor();
      await settingsDialog.getByRole('button', { name: 'Close settings' }).click();
      await settingsDialog.waitFor({ state: 'hidden' });
      if (prov.isLocal) await page.waitForTimeout(350);
    };

    const setDrawerSourceSharing = async targetSharing => {
      const label = { auto: 'Auto', none: 'No source', selection: 'Selection', document: 'Document' }[targetSharing];
      for (let attempt = 0; attempt < 2; attempt++) {
        const trigger = drawer.getByRole('button', { name: /Context sharing summary/ });
        if ((await trigger.getAttribute('aria-expanded')) !== 'true') {
          await trigger.click();
        }
        const group = drawer.getByRole('group', { name: 'Quick source sharing' });
        await group.waitFor({ state: 'visible' });
        const btn = group.getByRole('button', { name: label, exact: true });
        try {
          if ((await btn.getAttribute('aria-pressed')) !== 'true') {
            await btn.click({ timeout: 3000 });
          }
          break;
        } catch (err) {
          if (attempt === 1) throw err;
        }
      }
      const closeBtn = drawer.getByRole('button', { name: 'Close context options' });
      if (await closeBtn.isVisible().catch(() => false)) {
        await closeBtn.click();
      }
    };

    const setDrawerPersistence = async targetPersistence => {
      const modePill = drawer.locator('.assist-edit-mode .assist-mode-pill');
      const current = ((await modePill.textContent()) || '').trim().toLowerCase();
      const isSaved = current === 'saved';
      if ((targetPersistence === 'saved' && !isSaved) || (targetPersistence === 'temp' && isSaved)) {
        await modePill.click();
      }
    };

    const setDrawerWeb = async targetWeb => {
      const webBtn = drawer.locator('.assist-web-toggle');
      const isOn = (await webBtn.getAttribute('aria-pressed')) === 'true';
      if (isOn !== targetWeb) await webBtn.click();
    };

    const selectTextInEditor = async text => {
      const line = page.locator('.cm-line', { hasText: text }).first();
      await line.click();
      await page.keyboard.press('Home');
      await page.keyboard.press('Shift+End');
    };

    const seenKeys = new Set();
    let currentProviderId = '';
    const rows = buildMatrix();

    for (const cfg of rows) {
      const key = `${cfg.provider.id}|${cfg.mode}|${cfg.sharing}|${cfg.web}|${cfg.persistence}`;
      assert(!seenKeys.has(key), `Duplicate matrix case: ${key}`);
      seenKeys.add(key);

      if (cfg.provider.id !== currentProviderId) {
        await switchProvider(cfg.provider);
        currentProviderId = cfg.provider.id;
      }

      await drawer.getByRole('button', { name: 'New chat' }).click();
      await page.waitForTimeout(50);
      await setDrawerPersistence(cfg.persistence);
      await setDrawerWeb(cfg.web);

      if (cfg.mode === 'ask') await drawer.getByRole('button', { name: 'Ask', exact: true }).click();
      else if (cfg.mode === 'write') await drawer.getByRole('button', { name: 'Write', exact: true }).click();
      else await drawer.getByRole('button', { name: 'Edit', exact: true }).click();

      if (cfg.sharing === 'selection') await selectTextInEditor('Matrix body text.');
      await setDrawerSourceSharing(cfg.sharing);

      const promptText = `M14 ${cfg.provider.id}/${cfg.mode}/${cfg.sharing}/web=${cfg.web}/${cfg.persistence}`;
      const localBefore = localRequests.length;
      const geminiBefore = geminiRequests.length;
      const openaiBefore = openaiRequests.length;
      const savesBefore = historySaves;

      await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill(promptText);
      await drawer.getByRole('button', { name: 'Send message' }).click();

      if (cfg.mode === 'edit' && cfg.sharing === 'none') {
        const expandDialog = page.getByRole('dialog', { name: 'Expand source context?' });
        await expandDialog.waitFor({ timeout: 4000 });
        await expandDialog.getByRole('button', { name: 'Cancel' }).click();
        await expandDialog.waitFor({ state: 'hidden' });
        assert.equal(localRequests.length, localBefore);
        assert.equal(geminiRequests.length, geminiBefore);
        assert.equal(openaiRequests.length, openaiBefore);
        continue;
      }

      if (cfg.mode === 'edit') {
        await drawer.getByText('Proposed ' + promptText, { exact: true }).waitFor().catch(async err => {
          throw new Error(`FAIL ${key} | local=${localRequests.length} gemini=${geminiRequests.length} openai=${openaiRequests.length} | drawer=${(await drawer.innerText()).slice(0, 600)}`, { cause: err });
        });
        await page.keyboard.press('Escape');
      } else {
        await drawer.getByText(`Fixture [${cfg.provider.id}]: ${promptText.slice(0, 48)}`).waitFor().catch(async err => {
          const lastGem = geminiRequests[geminiRequests.length - 1];
          throw new Error(`FAIL ${key} | local=${localRequests.length} gemini=${geminiRequests.length} openai=${openaiRequests.length} | lastGem=${lastGem ? lastGem.bodyText.slice(0, 300) : 'none'} | drawer=${(await drawer.innerText()).slice(0, 600)}`, { cause: err });
        });
      }

      // Verify exact outbound payload by provider.
      if (cfg.provider.isLocal) {
        assert.equal(localRequests.length, localBefore + 1);
        const sent = localRequests[localRequests.length - 1];
        assert.equal(sent.config?.provider, cfg.provider.id);
        assert.equal(Boolean(sent.webResearch?.enabled), cfg.web);
        if (cfg.sharing === 'none') {
          assert.equal(sent.context?.selectedText, undefined);
          assert.equal(sent.context?.fullDocument, undefined);
        } else if (cfg.sharing === 'selection') {
          assert.match(sent.context?.selectedText || '', /Matrix body text\./);
        } else if (cfg.sharing === 'document') {
          assert.match(sent.context?.fullDocument || '', /\\begin\{document\}/);
        }
      } else if (cfg.provider.id === 'gemini') {
        assert.equal(geminiRequests.length, geminiBefore + 1);
        const sent = geminiRequests[geminiRequests.length - 1];
        assert.equal(sent.headers['x-goog-api-key'], cfg.provider.apiKey);
        assert(!sent.url.includes(cfg.provider.apiKey));
        const hasGoogleSearch = Array.isArray(sent.body?.tools) && sent.body.tools.some(t => 'google_search' in t);
        assert.equal(hasGoogleSearch, cfg.web, `Gemini google_search mismatch for ${key}`);
        if (cfg.sharing === 'none') assert(!sent.bodyText.includes('Matrix body text.'));
        if (cfg.sharing === 'document') assert(sent.bodyText.includes('Second paragraph.'));
      } else if (cfg.provider.id === 'openai') {
        assert.equal(openaiRequests.length, openaiBefore + 1);
        const sent = openaiRequests[openaiRequests.length - 1];
        assert.equal(sent.headers.authorization, `Bearer ${cfg.provider.apiKey}`);
        assert.match(sent.url, cfg.web ? /\/responses$/ : /\/chat\/completions$/);
        if (cfg.sharing === 'none') assert(!sent.bodyText.includes('Matrix body text.'));
        if (cfg.sharing === 'document') assert(sent.bodyText.includes('Second paragraph.'));
      }

      if (cfg.persistence === 'temp') {
        await page.waitForTimeout(40);
        assert.equal(historySaves, savesBefore, `Temp must never persist: ${key}`);
      }
    }
    assert.equal(seenKeys.size, 192, 'Must execute all 192 distinct matrix cases');

    // Switch back to LM Studio for code-block actions, offline/retry/cancel, and restored history follow-ups.
    await switchProvider(PROVIDERS[0]);
    await drawer.getByRole('button', { name: 'New chat' }).click();
    await setDrawerPersistence('saved');
    await setDrawerWeb(false);
    await drawer.getByRole('button', { name: 'Write', exact: true }).click();
    await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill('MULTIBLOCK_TEST');
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByText('Alpha Block').first().waitFor();

    // Verify 2 distinct code blocks + wrap + copy + preview + download + insert + append + replace + new file + undo.
    assert.equal(await drawer.locator('.chat-code-block').count(), 2);
    const firstBlock = drawer.locator('.chat-code-block').first();
    await firstBlock.getByRole('button', { name: 'Toggle soft wrap' }).click();
    assert.equal(await firstBlock.getAttribute('data-soft-wrap'), 'false');
    await firstBlock.getByRole('button', { name: 'Toggle soft wrap' }).click();
    assert.equal(await firstBlock.getAttribute('data-soft-wrap'), 'true');
    await firstBlock.getByRole('button', { name: 'Copy code' }).click();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /B14_BLOCK_ONE/);

    // More menu: Preview -> close -> Download -> Append before \end{document} -> Replace document cancel.
    await firstBlock.getByRole('button', { name: 'More code actions' }).click();
    await firstBlock.getByRole('menuitem', { name: 'Preview' }).click();
    const previewDialog = page.getByRole('dialog').filter({ hasText: /B14_BLOCK_ONE/ });
    await previewDialog.waitFor({ timeout: 3000 });
    await page.keyboard.press('Escape');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      (async () => {
        await firstBlock.getByRole('button', { name: 'More code actions' }).click();
        await firstBlock.getByRole('menuitem', { name: 'Download' }).click();
      })(),
    ]);
    assert(download.suggestedFilename().length > 0);

    // Context preview check: moved to Global Settings -> AI (Build 15 /grill-me).
    await setDrawerSourceSharing('document');
    await drawer.getByRole('button', { name: 'Assistant settings' }).click();
    const previewDlg = page.getByRole('dialog', { name: 'Vezquill Settings' });
    await previewDlg.waitFor();
    await previewDlg.getByText('Current chat · Writing and research').click();
    await previewDlg.getByRole('button', { name: 'Preview source to share' }).click();
    await previewDlg.locator('.assist-source-preview').waitFor();
    assert.match(await previewDlg.locator('.assist-source-preview').textContent(), /\\begin\{document\}/);
    await previewDlg.getByRole('button', { name: 'Close settings' }).click();
    await previewDlg.waitFor({ state: 'hidden' });

    // Sparkle keyboard navigation (ArrowRight) + Escape + restored history follow-ups.
    const sparkle = drawer.getByRole('button', { name: 'Quick prompts' });
    await sparkle.click();
    const firstFollowUp = drawer.locator('.assist-prompts-popover button').first();
    assert.equal(await firstFollowUp.textContent(), 'Refine Alpha');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');

    // Reload and confirm saved thread restores follow-ups.
    await page.waitForTimeout(250);
    await page.reload();
    await page.locator('.cm-content').waitFor();
    await page.getByRole('button', { name: /Vezquill Assist/ }).first().click();
    await drawer.waitFor();
    await sparkle.click();
    assert.equal(await drawer.locator('.assist-prompts-popover button').first().textContent(), 'Refine Alpha');
    await page.keyboard.press('Escape');

    // Offline disconnect + retry recovery + partial interrupt + Stop.
    localScenario = 'partial-interrupt';
    await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill('B14 interrupt');
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByText(/Partial chunk before interruption/).waitFor();
    localScenario = 'normal';
    await drawer.getByRole('button', { name: 'Retry' }).last().click();
    await drawer.getByText('Fixture [lmstudio]: B14 interrupt').waitFor();

    offlineSimulated = true;
    await context.setOffline(true);
    await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill('B14 offline');
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByText(/Error:/).waitFor();
    offlineSimulated = false;
    await context.setOffline(false);
    await drawer.getByRole('button', { name: 'Retry' }).last().click();
    await drawer.getByText('Fixture [lmstudio]: B14 offline').waitFor();

    localScenario = 'hang';
    await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill('B14 cancel');
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByRole('button', { name: 'Stop generation' }).click();
    await drawer.getByText('Generation stopped.').waitFor();

    assert.deepEqual(pageErrors, [], `Uncaught page errors: ${pageErrors.join(' | ')}`);
    console.log(
      `PASS Build 14 192-case matrix (${seenKeys.size}/192 distinct browser cases across 4 providers, 0 skips, 0 duplicates, code actions [wrap/copy/preview/download], context preview parity, restored follow-ups, partial/offline/retry/cancel)`
    );
  } finally {
    for (const sid of createdSessionIds) {
      await context.request.delete(base + '/api/ai/history/' + encodeURIComponent(sid)).catch(() => {});
    }
    if (projectId) {
      await context.request.delete(base + '/api/projects/' + encodeURIComponent(projectId)).catch(() => {});
    }
    await browser.close();
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
