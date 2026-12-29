'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const ts = require('typescript');
const { chromium } = require(process.env.VEZQUILL_PLAYWRIGHT_PATH || 'playwright');

const base = process.env.VEZQUILL_TEST_URL || 'http://127.0.0.1:2312';
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base), 'VEZQUILL_TEST_URL must be loopback 127.0.0.1');

const repoRoot = path.resolve(__dirname, '..');
function loadTS(file) {
  const filename = path.resolve(repoRoot, file);
  const m = new Module(filename, module);
  m.filename = filename;
  m.paths = module.paths;
  m.require = name =>
    name.startsWith('.')
      ? loadTS(path.resolve(path.dirname(filename), name + '.ts'))
      : name.startsWith('@/')
      ? loadTS(path.resolve(repoRoot, 'src', name.slice(2) + '.ts'))
      : require(name);
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  m._compile(compiled.outputText, filename);
  return m.exports;
}

const { applyPerMessageOverrides, DEFAULT_AI_STORED_PREFERENCES } = loadTS('src/lib/ai-config.ts');

const MODES = ['ask', 'write', 'edit'];
const SHARING_MODES = ['auto', 'none', 'selection', 'document'];
const WEB_MODES = [false, true];
const HISTORY_MODES = ['saved', 'temp'];

function build48Matrix() {
  const matrix = [];
  for (const mode of MODES) {
    for (const sharing of SHARING_MODES) {
      for (const web of WEB_MODES) {
        for (const persistence of HISTORY_MODES) {
          matrix.push({ mode, sharing, web, persistence });
        }
      }
    }
  }
  assert.equal(matrix.length, 48);
  return matrix;
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1580, height: 960 } });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);

  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));

  let projectId = '';
  const createdSessionIds = new Set();
  const projectName = `Build12Matrix ${Date.now()}`;

  try {
    // Track history saves to verify Saved vs Temp isolation and clean up afterwards.
    let historySaves = 0;
    page.on('response', async res => {
      if (res.url().includes('/api/ai/history') && res.request().method() === 'POST') {
        try {
          const data = await res.json();
          if (data?.session?.id) {
            createdSessionIds.add(data.session.id);
            historySaves += 1;
          }
        } catch {
          // Ignore non-JSON
        }
      }
    });

    // Mock Crawl4AI status cleanly.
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

    // Provider fixture state for LM Studio & Ollama (/api/ai/local) + Gemini + OpenAI.
    let localScenario = 'normal';
    const localRequests = [];
    const geminiRequests = [];
    const openaiRequests = [];

    await page.route('**/api/ai/local**', async route => {
      if (route.request().method() === 'GET') {
        const prov = new URL(route.request().url()).searchParams.get('provider') || 'lmstudio';
        return route.fulfill({
          json: {
            models: [`${prov}-fixture-model`],
            modelDetails: [
              { id: `${prov}-fixture-model`, label: `${prov.toUpperCase()} Fixture`, vision: 'text', loaded: true },
            ],
          },
        });
      }
      const body = route.request().postDataJSON() || {};
      localRequests.push(body);
      const isEdit = body.context?.mode === 'edit';
      const webOn = Boolean(body.webResearch?.enabled);

      if (localScenario === 'hang') {
        await new Promise(resolve => setTimeout(resolve, 4000));
        return route.abort().catch(() => {});
      }
      if (localScenario === 'partial-interrupt') {
        const sse = [
          'data: {"type":"status","stage":"connecting"}\n\n',
          'data: {"type":"status","stage":"generating"}\n\n',
          'data: {"type":"delta","text":"Partial streamed chunk before disconnect."}\n\n',
          'data: {"type":"error","message":"Stream interrupted mid-reply."}\n\n',
        ].join('');
        return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream; charset=utf-8' }, body: sse });
      }
      if (isEdit) {
        const src = body.context?.selectedText || body.context?.fullDocument || '';
        const targetText = src.includes('Matrix body text.') ? 'Matrix body text.' : 'Second paragraph.';
        const jsonReply = JSON.stringify({
          summary: 'Focused matrix edit proposed.',
          edits: src.includes(targetText) ? [{ search: targetText, replace: `${targetText} (edited)` }] : [],
        });
        return route.fulfill({
          json: {
            text: jsonReply,
            ...(webOn ? { sources: [{ id: 'S1', url: 'https://example.org/edit-ref', title: 'Edit Reference' }] } : {}),
          },
        });
      }
      const sse = [
        'data: {"type":"status","stage":"connecting"}\n\n',
        ...(webOn ? ['data: {"type":"sources","sources":[{"id":"S1","url":"https://example.org/local-web","title":"Local Web Source"}]}\n\n'] : []),
        'data: {"type":"status","stage":"generating"}\n\n',
        `data: ${JSON.stringify({ type: 'delta', text: `Fixture reply [${body.config?.provider}]: ${String(body.prompt || '').slice(0, 40)}` })}\n\n`,
        `data: ${JSON.stringify({ type: 'done', text: `Fixture reply [${body.config?.provider}]: ${String(body.prompt || '').slice(0, 40)}` })}\n\n`,
      ].join('');
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream; charset=utf-8' }, body: sse });
    });

    await page.route('https://generativelanguage.googleapis.com/**', async route => {
      const headers = route.request().headers();
      const body = route.request().postDataJSON() || {};
      geminiRequests.push({ url: route.request().url(), headers, body });
      const hasWeb = Array.isArray(body.tools) && body.tools.some(t => 'google_search' in t);
      const sse = [
        `data: ${JSON.stringify({
          candidates: [{
            content: { parts: [{ text: `Gemini fixture reply${hasWeb ? ' with web' : ''}.` }] },
            ...(hasWeb ? { groundingMetadata: { groundingChunks: [{ web: { uri: 'https://example.org/gemini-web', title: 'Gemini Grounding' } }] } } : {}),
          }],
        })}\n\n`,
      ].join('');
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream; charset=utf-8' }, body: sse });
    });

    await page.route('https://api.openai.com/**', async route => {
      const headers = route.request().headers();
      const body = route.request().postDataJSON() || {};
      const url = route.request().url();
      openaiRequests.push({ url, headers, body });
      if (url.endsWith('/responses')) {
        return route.fulfill({
          json: {
            output_text: 'OpenAI responses web reply.',
            output: [{
              type: 'message',
              content: [{
                type: 'output_text',
                text: 'OpenAI responses web reply.',
                annotations: [{ type: 'url_citation', url: 'https://example.org/openai-web', title: 'OpenAI Web Ref' }],
              }],
            }],
          },
        });
      }
      return route.fulfill({
        json: { choices: [{ message: { content: 'OpenAI chat fixture reply.' } }] },
      });
    });

    // 1. Seed legacy v1 preferences + accent + layout, load Dashboard, and verify safe migration & 7-group Settings UI.
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('b12_seeded')) {
        sessionStorage.setItem('b12_seeded', '1');
        localStorage.setItem('vezquill-accent', 'emerald');
        localStorage.setItem('vezquill_workbench_layout', 'flush');
        localStorage.setItem(
          'vezquill_ai_config',
          JSON.stringify({
            provider: 'gemini',
            apiKey: 'AIzaSySeededLegacyPlaintext',
            modelName: 'gemini-1.5-flash',
            defaultSourceSharing: 'none',
            timeoutSeconds: 600,
          })
        );
      }
    });

    const sysPromise = page.waitForResponse(r => r.url() === base + '/api/system');
    await page.goto(base + '/');
    await sysPromise;

    await page.getByRole('button', { name: 'Settings' }).click();
    const settingsDialog = page.getByRole('dialog', { name: 'Vezquill Settings' });
    await settingsDialog.waitFor();
    await settingsDialog.getByRole('tab', { name: 'AI Assistant & History' }).click();

    // Verify all 7 Build 12 AI Settings group headings are visible.
    for (const heading of [
      'Provider & Models',
      'Generation',
      'Source & Context',
      'Web Research',
      'Performance',
      'Writing',
      'Privacy & Storage',
    ]) {
      await settingsDialog.getByRole('heading', { name: heading, exact: true }).waitFor();
    }

    // Verify legacy migration stripped plaintext apiKey, migrated gemini-1.5-flash -> gemini-3.8-flash, and preserved accent/layout.
    const migratedStorage = await page.evaluate(() => ({
      aiConfig: localStorage.getItem('vezquill_ai_config'),
      accent: localStorage.getItem('vezquill-accent'),
      layout: localStorage.getItem('vezquill_workbench_layout'),
    }));
    assert.equal(migratedStorage.accent, 'emerald');
    assert.equal(migratedStorage.layout, 'flush');
    assert(!migratedStorage.aiConfig.includes('AIzaSySeededLegacyPlaintext'), 'Legacy plaintext key must be scrubbed');
    assert(migratedStorage.aiConfig.includes('gemini-3.8-flash'), 'Deprecated gemini-1.5-flash should migrate');

    // Verify advanced <details> sections start collapsed.
    const openDetailsCount = await settingsDialog.locator('details.gs-advanced[open]').count();
    assert.equal(openDetailsCount, 0, 'Advanced AI Settings sections must start collapsed by default');

    // Verify provider-specific controls and masked credentials.
    assert.equal(await settingsDialog.getByLabel('API Key (masked)').getAttribute('type'), 'password');
    await settingsDialog.locator('details.gs-advanced').first().locator('summary').click();
    assert.equal(await settingsDialog.getByLabel('Base URL / Endpoint').count(), 0, 'Gemini must hide Base URL');
    await settingsDialog.getByRole('button', { name: 'Provider', exact: true }).click();
    await page.getByRole('option', { name: /OpenAI/ }).click();
    assert.equal(await settingsDialog.getByLabel('API Key (masked)').getAttribute('type'), 'password');
    assert.equal(await settingsDialog.getByLabel('Base URL / Endpoint').count(), 1, 'OpenAI shows Base URL in Advanced');
    await settingsDialog.getByRole('button', { name: 'Provider', exact: true }).click();
    await page.getByRole('option', { name: /LM Studio/ }).click();
    assert.equal(await settingsDialog.getByLabel('API Key (masked)').count(), 0, 'LM Studio must hide API Key');
    assert.equal(await settingsDialog.getByLabel('Local model', { exact: true }).count(), 1);
    await settingsDialog.getByRole('button', { name: 'Save AI Settings' }).click();
    await settingsDialog.getByText('AI provider settings saved.').waitFor();
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();
    await settingsDialog.waitFor({ state: 'hidden' });

    // Create disposable project for matrix & edge-case testing.
    const createRes = await context.request.post(base + '/api/projects', {
      data: {
        name: projectName,
        files: {
          'main.tex':
            '\\documentclass{article}\n\\begin{document}\n\\section{Matrix}\nMatrix body text.\n\nSecond paragraph.\n\\end{document}',
        },
      },
    });
    const created = await createRes.json();
    assert.equal(created.ok, true);
    projectId = created.id;

    await page.goto(base + '/vezquill?project=' + encodeURIComponent(projectId));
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

    // Detect UI capability level (allows clean validation in wt-b12 AND full 48-config live execution once stacked onto b11).
    const hasWriteButton = (await drawer.getByRole('button', { name: 'Write', exact: true }).count()) > 0;
    const sharingCheck = await drawer.evaluate(() => {
      const txt = document.body.innerText;
      return txt.includes('Auto');
    });
    const matrix = build48Matrix();
    let liveUiExecuted = 0;
    let contractVerified = 0;

    const selectTextInEditor = async text => {
      const line = page.locator('.cm-line', { hasText: text }).first();
      await line.click();
      await page.keyboard.press('Home');
      await page.keyboard.press('Shift+End');
    };

    const setDrawerSourceSharing = async targetSharing => {
      if (targetSharing === 'auto' && !sharingCheck) return false;
      const menuBtn = drawer.getByRole('button', { name: 'Assistant menu' });
      await menuBtn.click();
      await drawer.getByRole('menuitem', { name: 'Assistant settings' }).click();
      const dd = drawer.getByRole('button', { name: 'Source context', exact: true });
      await dd.click();
      const optLabel =
        targetSharing === 'auto'
          ? /Auto/
          : targetSharing === 'none'
          ? /No source/
          : targetSharing === 'selection'
          ? /Selection/
          : /Active document/;
      const opt = page.getByRole('option', { name: optLabel });
      if ((await opt.count()) === 0) {
        await page.keyboard.press('Escape');
        await drawer.getByRole('button', { name: 'Back to chat' }).click();
        return false;
      }
      await opt.click();
      await drawer.getByRole('button', { name: 'Back to chat' }).click();
      return true;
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

    // Execute all live UI configs supported by the current tree, and contract-verify any unmerged b08/b09 modes.
    for (const cfg of matrix) {
      const effectiveContract = applyPerMessageOverrides(DEFAULT_AI_STORED_PREFERENCES, {
        mode: cfg.mode,
        sourceSharing: cfg.sharing,
        webResearchEnabled: cfg.web,
        temporary: cfg.persistence === 'temp',
      });
      assert.equal(effectiveContract.mode, cfg.mode);
      assert.equal(effectiveContract.sourceSharing, cfg.sharing);
      assert.equal(effectiveContract.webResearchEnabled, cfg.web);
      assert.equal(effectiveContract.temporary, cfg.persistence === 'temp');
      contractVerified += 1;

      const modeSupportedInUi = cfg.mode !== 'write' || hasWriteButton;
      const sharingSupportedInUi = cfg.sharing !== 'auto' || sharingCheck;
      if (!modeSupportedInUi || !sharingSupportedInUi) continue;

      // Start fresh thread per config so history state is isolated.
      await drawer.getByRole('button', { name: 'New chat' }).click();
      await setDrawerPersistence(cfg.persistence);
      await setDrawerWeb(cfg.web);

      if (cfg.mode === 'ask') {
        await drawer.getByRole('button', { name: 'Ask', exact: true }).click();
      } else if (cfg.mode === 'write') {
        await drawer.getByRole('button', { name: 'Write', exact: true }).click();
      } else {
        await drawer.getByRole('button', { name: /Edit/ }).click();
      }

      if (cfg.sharing === 'selection') {
        await selectTextInEditor('Matrix body text.');
      }
      await setDrawerSourceSharing(cfg.sharing);

      const reqBefore = localRequests.length;
      const savesBefore = historySaves;
      const promptText = `Matrix ${cfg.mode}/${cfg.sharing}/web=${cfg.web}/${cfg.persistence}`;
      await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill(promptText);
      await drawer.getByRole('button', { name: 'Send message' }).click();

      if (cfg.mode === 'edit' && cfg.sharing === 'none') {
        // Expect Build 8 confirm-before-expand dialog (or inline target prompt) instead of sending without source.
        const expandDialog = page.getByRole('dialog', { name: 'Expand source context?' });
        if (await expandDialog.waitFor({ state: 'visible', timeout: 4000 }).then(() => true, () => false)) {
          assert.equal(localRequests.length, reqBefore, 'Edit + No source must not send before explicit confirmation');
          await expandDialog.getByRole('button', { name: 'Cancel' }).click();
          await expandDialog.waitFor({ state: 'hidden' });
        } else {
          await drawer.getByText(/Choose Selection or Active document|Select.*source/i).waitFor();
        }
        assert.equal(localRequests.length, reqBefore, 'Edit + No source must not send without target');
      } else {
        // Wait for reply & verify transmitted payload + persistence + permitted actions.
        if (cfg.mode === 'edit') {
          await drawer.getByText('Focused matrix edit proposed.').waitFor();
          // Reject pending edit so the editor stays clean for the next matrix iteration.
          await page.keyboard.press('Escape');
        } else {
          await drawer.getByText(`Fixture reply [lmstudio]: ${promptText.slice(0, 40)}`).waitFor();
          assert.equal(await drawer.getByRole('button', { name: /Accept/i }).count(), 0, 'Ask/Write must not auto-open Edit accept');
        }
        assert.equal(localRequests.length, reqBefore + 1);
        const sent = localRequests[localRequests.length - 1];
        assert.equal(Boolean(sent.webResearch?.enabled), cfg.web);
        if (cfg.sharing === 'none') {
          assert.equal(sent.context?.selectedText, undefined);
          assert.equal(sent.context?.fullDocument, undefined);
        } else if (cfg.sharing === 'selection') {
          assert.match(sent.context?.selectedText || '', /Matrix body text\./);
          assert.equal(sent.context?.fullDocument, undefined);
        } else if (cfg.sharing === 'document') {
          assert.match(sent.context?.fullDocument || '', /\\begin\{document\}/);
        }
        if (cfg.persistence === 'temp') {
          await page.waitForTimeout(100);
          assert.equal(historySaves, savesBefore, 'Temporary mode must never persist');
        } else {
          await page.waitForTimeout(150);
          await drawer.getByRole('button', { name: 'New chat' }).click();
        }
      }
      liveUiExecuted += 1;
    }

    assert(liveUiExecuted >= 12, `Expected at least 12 live UI matrix configs (48 when stacked on b11), ran ${liveUiExecuted}`);
    assert.equal(contractVerified, 48, 'All 48 configurations must pass contract verification');

    // Verify per-message overrides in drawer did NOT alter saved Global Settings defaults!
    const storedAfterMatrix = await page.evaluate(() => JSON.parse(localStorage.getItem('vezquill_ai_config') || '{}'));
    assert.equal(storedAfterMatrix.provider, 'lmstudio');
    assert.equal(storedAfterMatrix.defaultMode, 'ask');

    // 2. Test all remaining 3 providers via fixture adapters: Ollama, Gemini, OpenAI + edge scenarios.
    const switchProviderInDrawer = async (provName, opts = {}) => {
      const isLocalTarget = /Ollama|LM Studio/i.test(String(provName));
      await drawer.getByRole('button', { name: 'Assistant menu' }).click();
      await drawer.getByRole('menuitem', { name: 'Assistant settings' }).click();
      const modelsReady = isLocalTarget
        ? page.waitForResponse(r => r.url().includes('/api/ai/local') && r.request().method() === 'GET').catch(() => null)
        : null;
      await drawer.getByRole('button', { name: 'Provider', exact: true }).click();
      await page.getByRole('option', { name: provName }).click();
      if (modelsReady) {
        await modelsReady;
        await page.waitForTimeout(150);
      }
      if (opts.apiKey) await drawer.locator('#assist-api-key').fill(opts.apiKey);
      if (opts.model) await drawer.locator('#assist-model-name').fill(opts.model);
      await drawer.getByRole('button', { name: 'Save Provider Configuration' }).click();
      if (await drawer.getByRole('button', { name: 'Back to chat' }).count()) {
        await drawer.getByRole('button', { name: 'Back to chat' }).click();
      }
      if (isLocalTarget) await page.waitForTimeout(450);
    };

    // Ollama fixture
    await switchProviderInDrawer(/Ollama/);
    await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill('Ollama check');
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByText(/Fixture reply \[ollama\]: Ollama check/).waitFor();

    // Gemini fixture (with web research ON to check google_search + header key)
    await switchProviderInDrawer(/Google Gemini/, { apiKey: 'AIzaSyMockGeminiFixture1234', model: 'gemini-3.8-flash' });
    await setDrawerWeb(true);
    await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill('Gemini web check');
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByText('Gemini fixture reply with web.').waitFor();
    assert.equal(geminiRequests.length, 1);
    assert.equal(geminiRequests[0].headers['x-goog-api-key'], 'AIzaSyMockGeminiFixture1234');
    assert(!geminiRequests[0].url.includes('AIzaSyMockGeminiFixture1234'));

    // OpenAI fixture (web OFF -> /chat/completions, web ON -> /responses)
    await switchProviderInDrawer(/OpenAI/, { apiKey: 'sk-mock-openai-fixture-1234', model: 'gpt-4o-mini' });
    await setDrawerWeb(false);
    await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill('OpenAI chat check');
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByText('OpenAI chat fixture reply.').waitFor();
    await setDrawerWeb(true);
    await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill('OpenAI web check');
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByText('OpenAI responses web reply.').waitFor();
    assert.equal(openaiRequests.length, 2);
    assert.match(openaiRequests[0].url, /\/chat\/completions$/);
    assert.match(openaiRequests[1].url, /\/responses$/);

    // 3. Edge scenarios on LM Studio fixture: streaming interruption + partial text + retry + cancellation + offline + reopened chat.
    await switchProviderInDrawer(/LM Studio/);
    await setDrawerWeb(false);
    await setDrawerPersistence('saved');

    // Streaming interruption keeps partial text, then Retry succeeds without duplicating prompt.
    localScenario = 'partial-interrupt';
    await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill('Edge interrupt prompt');
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByText(/Partial streamed chunk before disconnect/).waitFor();
    localScenario = 'normal';
    await drawer.getByRole('button', { name: 'Retry' }).last().click();
    await drawer.getByText('Fixture reply [lmstudio]: Edge interrupt prompt').waitFor();
    assert.equal(await drawer.getByText('Edge interrupt prompt', { exact: true }).count(), 1, 'Retry must not duplicate user turn');

    // Cancellation via Stop generation
    localScenario = 'hang';
    await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill('Edge cancel prompt');
    await drawer.getByRole('button', { name: 'Send message' }).click();
    const stopBtn = drawer.getByRole('button', { name: 'Stop generation' });
    await stopBtn.waitFor();
    await stopBtn.click();
    await drawer.getByText('Generation stopped.').waitFor();
    localScenario = 'normal';

    // Offline mode error & recovery
    await context.setOffline(true);
    await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).fill('Offline check prompt');
    await drawer.getByRole('button', { name: 'Send message' }).click();
    await drawer.getByText(/Error:/).waitFor();
    await context.setOffline(false);

    // Reopened chat restores saved thread after reload
    await page.reload();
    await page.locator('.cm-content').waitFor();
    await page.getByRole('button', { name: /Vezquill Assist/ }).first().click();
    await drawer.waitFor();
    await drawer.getByText('Fixture reply [lmstudio]: Edge interrupt prompt').waitFor();

    assert.deepEqual(pageErrors, [], 'No uncaught page errors expected');
    console.log(
      `PASS Build 12 acceptance matrix (${liveUiExecuted} live UI configs, ${contractVerified}/48 contract configs, 4 provider fixtures [lmstudio/ollama/gemini/openai], offline, partial stream, retry, cancel, reopened chat, 7-group settings)`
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
