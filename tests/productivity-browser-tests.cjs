const assert = require('node:assert/strict');
const { chromium } = require(process.env.VEZQUILL_PLAYWRIGHT_PATH || 'playwright');

const base = process.env.VEZQUILL_TEST_URL || 'http://127.0.0.1:2306';
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base), 'VEZQUILL_TEST_URL must be loopback 127.0.0.1');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1580, height: 960 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);

  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));

  let projectId = '';
  let seededSessionId = '';
  const projectName = `Productivity ${Date.now()}`;

  try {
    // 1. Unified GlobalSettingsModal from Dashboard (single dialog, no nested dialogs, all 5 tabs).
    const sysPromise = page.waitForResponse(r => r.url() === base + '/api/system');
    await page.goto(base + '/');
    await sysPromise;

    await page.getByRole('button', { name: 'Settings' }).click();
    const settingsDialog = page.getByRole('dialog', { name: 'Vezquill Settings' });
    await settingsDialog.waitFor();
    assert.equal(await page.getByRole('dialog').count(), 1, 'GlobalSettingsModal must not open nested dialogs');

    assert.equal(
      await settingsDialog.getByRole('tab', { name: 'TeX Engines & Appearance' }).getAttribute('aria-selected'),
      'true'
    );
    await settingsDialog.getByRole('button', { name: 'Go to AI Settings' }).click();
    assert.equal(
      await settingsDialog.getByRole('tab', { name: 'AI Assistant & History' }).getAttribute('aria-selected'),
      'true'
    );
    assert.equal(await page.getByRole('dialog').count(), 1);

    await settingsDialog.getByRole('tab', { name: 'Editor & Productivity' }).click();
    await settingsDialog.getByRole('group', { name: 'Live Inline Math Preview' }).waitFor();
    await settingsDialog.getByRole('group', { name: 'Floating Quick-AI Selection Pill' }).waitFor();
    await settingsDialog.getByRole('group', { name: 'Spreadsheet / CSV Table Paste' }).waitFor();
    await settingsDialog.getByRole('group', { name: 'Zen Reading Width' }).waitFor();

    await settingsDialog.getByRole('tab', { name: 'Right-Click Controls' }).click();
    await settingsDialog.getByRole('checkbox', { name: /Documents & Folders/ }).waitFor();

    await settingsDialog.getByRole('tab', { name: 'Backups & Storage' }).click();
    await settingsDialog.getByText('Personal AI Chat History Storage').waitFor();

    // Clean drag-out (selection inside modal ending on backdrop) MUST NOT close, and clean single click on backdrop MUST close!
    const cleanTextBox = await settingsDialog.boundingBox();
    assert(cleanTextBox);
    await page.mouse.move(cleanTextBox.x + 80, cleanTextBox.y + 80);
    await page.mouse.down();
    await page.mouse.move(4, 4);
    await page.mouse.up();
    assert.equal(await settingsDialog.isVisible(), true, 'Dragging from inside modal onto backdrop must not close');
    await page.mouse.click(4, 4);
    await settingsDialog.waitFor({ state: 'hidden' });

    // Reopen Settings -> AI tab -> test NumberStepper, Crawl4AI guide portal, and dirty backdrop AppDialog guard!
    await page.getByRole('button', { name: 'Settings' }).click();
    await settingsDialog.waitFor();
    await settingsDialog.getByRole('tab', { name: 'AI Assistant & History' }).click();
    await settingsDialog.getByLabel('Request timeout in seconds').waitFor();

    // Crawl4AI setup guide opens cleanly via portal without closing Settings, switches tabs, closes cleanly
    await settingsDialog.getByRole('button', { name: 'Crawl4AI setup guide' }).click();
    const crawlGuide = page.getByRole('dialog', { name: 'Crawl4AI Setup Guide' });
    await crawlGuide.waitFor();
    assert.equal(await crawlGuide.getByRole('tab', { name: 'System Python (venv)' }).getAttribute('aria-selected'), 'true');
    await crawlGuide.getByRole('tab', { name: 'Docker Container' }).click();
    await crawlGuide.getByText(/docker run/).waitFor();
    await crawlGuide.getByRole('button', { name: 'Done' }).click();
    await crawlGuide.waitFor({ state: 'hidden' });

    // NumberStepper steps value AND marks aiDirty -> dirty backdrop click shows AppDialog guard -> Discard closes cleanly
    const timeoutStepper = settingsDialog.locator('.vq-stepper[data-stepper="Request timeout in seconds"]');
    await timeoutStepper.getByRole('button', { name: 'Increase value' }).click();
    await timeoutStepper.getByRole('button', { name: 'Decrease value' }).click();
    await page.mouse.click(4, 4);
    const unsavedAiDlg = page.locator('dialog.app-dialog[open]');
    await unsavedAiDlg.waitFor();
    assert.match(await unsavedAiDlg.innerText(), /Unsaved AI settings/);
    await unsavedAiDlg.getByRole('button', { name: 'Discard', exact: true }).click();
    await settingsDialog.waitFor({ state: 'hidden' });

    // Create disposable multi-file project.
    const created = await (
      await context.request.post(base + '/api/projects', {
        data: {
          name: projectName,
          files: {
            'main.tex':
              '\\documentclass{article}\n\\begin{document}\n\\section{Introduction}\\label{sec:intro}\nInline math $E=mc^2$ and prose.\n\n\\section{Analysis}\\label{sec:analysis}\nMore academic text here.\n\\end{document}',
            'appendix.tex': '\\section{Appendix}\\label{sec:app}\nExtra material.\n',
          },
        },
      })
    ).json();
    assert.equal(created.ok, true);
    projectId = created.id;

    // Seed a disposable saved AI chat session for WorkspaceNavigator AI Chats test.
    const seedRes = await (
      await context.request.post(base + '/api/ai/history', {
        data: {
          action: 'save',
          session: {
            schema: 1,
            title: 'Navigator Resume Thread',
            autoTitled: false,
            pinned: false,
            projectId,
            projectName,
            provider: 'lmstudio',
            model: 'qol-model',
            messages: [
              { id: 'u1', sender: 'user', content: 'Review section analysis', isAcademic: true, timestamp: '10:00 AM' },
              { id: 'a1', sender: 'assistant', content: 'Resumed navigator reply body.', isAcademic: true, timestamp: '10:01 AM' },
            ],
          },
        },
      })
    ).json();
    assert.equal(seedRes.ok, true);
    seededSessionId = seedRes.session.id;

    await page.goto(base + '/vezquill/workbench?project=' + encodeURIComponent(projectId));
    const sysRes = await (await context.request.get(base + '/api/system')).json();
    if (!sysRes.setupAcknowledged) {
      await page.getByRole('button', { name: 'Continue editing only' }).click();
      await page.getByRole('dialog', { name: 'Welcome to Vezquill' }).waitFor({ state: 'hidden' });
    }
    await page.locator('.cm-content').waitFor();

    const openEditorSettings = async () => {
      await page.locator('.tools-menu summary').click();
      await page.locator('.tools-menu-panel').getByRole('button', { name: 'Global settings' }).click();
      await settingsDialog.waitFor();
      await settingsDialog.getByRole('tab', { name: 'Editor & Productivity' }).click();
    };

    // 2. Live Inline KaTeX Math Preview (Auto -> Off -> On-demand Alt+M -> Auto).
    const mathLine = page.locator('.cm-line', { hasText: '$E=mc^2$' }).first();
    await mathLine.click();
    await page.keyboard.press('Home');
    for (let i = 0; i < 14; i++) await page.keyboard.press('ArrowRight');

    const mathPopover = page.locator('[data-testid="math-preview-popover"]');
    await mathPopover.waitFor();
    assert(await mathPopover.locator('.katex').count() > 0, 'Math preview popover must render KaTeX');

    // Off disables math preview live.
    await openEditorSettings();
    await settingsDialog.getByRole('group', { name: 'Live Inline Math Preview' }).getByRole('button', { name: 'Off' }).click();
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();
    await mathPopover.waitFor({ state: 'hidden' });

    // On-demand stays hidden on cursor move, opens on Alt+M.
    await openEditorSettings();
    await settingsDialog.getByRole('group', { name: 'Live Inline Math Preview' }).getByRole('button', { name: 'On-demand' }).click();
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();
    await mathLine.click();
    await page.keyboard.press('Home');
    for (let i = 0; i < 14; i++) await page.keyboard.press('ArrowRight');
    assert.equal(await mathPopover.count(), 0, 'On-demand mode must not auto-open on caret move');
    await page.keyboard.press('Alt+m');
    await mathPopover.waitFor();
    assert(await mathPopover.locator('.katex').count() > 0);
    await page.keyboard.press('Escape');
    await mathPopover.waitFor({ state: 'hidden' });

    // Restore Auto.
    await openEditorSettings();
    await settingsDialog.getByRole('group', { name: 'Live Inline Math Preview' }).getByRole('button', { name: 'Auto' }).click();
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();

    // 3. Multi-File Editor Tabs (.file-chip, close/reopen, multiFileTabs: false hides extra tabs).
    await page.getByRole('button', { name: 'Toggle sidebar' }).click();
    await page.locator('[data-context-zone="files"] [data-file-name="appendix.tex"]').click();
    await page.waitForFunction(() => document.querySelectorAll('.editor-tabs-strip .file-chip').length === 2);

    await page.getByRole('button', { name: 'Close appendix.tex' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.editor-tabs-strip .file-chip').length === 1);

    await page.locator('[data-context-zone="files"] [data-file-name="appendix.tex"]').click();
    await page.waitForFunction(() => document.querySelectorAll('.editor-tabs-strip .file-chip').length === 2);

    await openEditorSettings();
    const multiTabToggle = settingsDialog.locator('.gs-setting-item', { hasText: 'Multi-File Editor Tabs' }).getByRole('checkbox');
    await multiTabToggle.uncheck();
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();
    assert.equal(await page.locator('.editor-tabs-strip .file-chip').count(), 1, 'multiFileTabs: false shows only active tab');

    await openEditorSettings();
    await multiTabToggle.check();
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();
    assert.equal(await page.locator('.editor-tabs-strip .file-chip').count(), 2);

    // Switch back to main.tex and collapse sidebar.
    await page.locator('.editor-tabs-strip [data-tab-file="main.tex"] button.editor-tab-select').click();
    await page.getByRole('button', { name: 'Toggle sidebar' }).click();

    // 4. CSV/TSV Paste -> LaTeX tabular (prompt banner + booktabs Convert + Undo, then auto + Revert).
    const analysisProse = page.locator('.cm-line', { hasText: 'More academic text here.' }).first();
    await analysisProse.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');

    const source = String.raw`\documentclass[11pt,a4paper]{article}
\begin{document}
First,second
Third,fourth
\end{document}`;
    await page.locator('.cm-content').evaluate((el, text) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, source);
    assert.equal(await page.locator('[data-testid="table-paste-banner"]').count(), 0);
    assert.ok((await page.locator('.cm-content').textContent()).includes(source.replace(/\n/g,'')));
    await page.keyboard.press('Control+z');
    const csvText = 'Name,Score\r\nAlice,95\r\nBob,88';
    await page.locator('.cm-content').evaluate((el, text) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, csvText);

    const pasteBanner = page.locator('[data-testid="table-paste-banner"]');
    await pasteBanner.waitFor();
    assert.match(await pasteBanner.innerText(), /Detected 3×2 table/);
    assert.equal(await pasteBanner.getByRole('checkbox').isChecked(), false);
    await pasteBanner.getByRole('checkbox').check();
    await pasteBanner.getByRole('button', { name: 'Convert' }).click();
    await pasteBanner.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => {
      const txt = document.querySelector('.cm-content')?.textContent || '';
      return txt.includes('\\begin{tabular}') && txt.includes('\\toprule') && txt.includes('Alice & 95');
    });

    const afterTable = await page.locator('.cm-content').textContent();
    assert.ok(afterTable.includes('\\documentclass{article}') && afterTable.includes('\\end{document}'));
    // Undo restores plain pasted CSV.
    await page.keyboard.press('Control+z');
    await page.waitForFunction(() => {
      const txt = document.querySelector('.cm-content')?.textContent || '';
      return !txt.includes('\\begin{tabular}') && txt.includes('Name,Score');
    });
    // Undo plain paste too so document returns cleanly.
    await page.keyboard.press('Control+z');

    // Switch CSV Paste to Auto -> direct convert + Revert to plain paste.
    await openEditorSettings();
    await settingsDialog.getByRole('group', { name: 'Spreadsheet / CSV Table Paste' }).getByRole('button', { name: 'Auto' }).click();
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();

    await analysisProse.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.locator('.cm-content').evaluate((el, text) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, csvText);

    await pasteBanner.waitFor();
    await page.waitForFunction(() => {
      const txt = document.querySelector('.cm-content')?.textContent || '';
      return txt.includes('\\begin{tabular}') && txt.includes('\\hline');
    });
    await pasteBanner.getByRole('button', { name: 'Revert to plain paste' }).click();
    await pasteBanner.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => {
      const txt = document.querySelector('.cm-content')?.textContent || '';
      return !txt.includes('\\begin{tabular}') && txt.includes('Name,Score');
    });
    await page.keyboard.press('Control+z');

    // Restore Prompt mode.
    await openEditorSettings();
    await settingsDialog.getByRole('group', { name: 'Spreadsheet / CSV Table Paste' }).getByRole('button', { name: 'Prompt' }).click();
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();

    // 5. Zen / Focus Writing Mode (Alt+Shift+Z, data-zen-width, styled Exit focus button) + NumberStepper in BuildSettings -> StatusBar pill + global custom TooltipProvider.
    await page.locator('.cm-content').click();
    await page.keyboard.press('Alt+Shift+z');
    await page.locator('.workspace.writing-only[data-zen-width="comfortable"]').waitFor();
    const exitFocusBtn = page.locator('.workspace-exit-focus');
    await exitFocusBtn.waitFor();
    assert.equal(await exitFocusBtn.locator('svg.lucide-minimize2').count(), 1, 'Exit focus button must include Minimize2 icon');
    const exitFocusStyle = await exitFocusBtn.evaluate(el => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, border: parseFloat(cs.borderTopWidth), radius: parseFloat(cs.borderTopLeftRadius) };
    });
    assert(exitFocusStyle.bg !== 'rgba(0, 0, 0, 0)' && exitFocusStyle.border >= 1 && exitFocusStyle.radius >= 4, 'Exit focus button must be styled: ' + JSON.stringify(exitFocusStyle));
    // Verify global TooltipProvider shows custom .vq-tooltip without native title leak and hides on pointer click
    await exitFocusBtn.hover();
    const vqTip = page.locator('.vq-tooltip[data-visible="true"]');
    await vqTip.waitFor();
    assert.equal(await exitFocusBtn.evaluate(el => el.hasAttribute('title')), false, 'TooltipProvider must stash native title attribute while hovered');
    await exitFocusBtn.click();
    await page.locator('.workspace.writing-only').waitFor({ state: 'hidden' });
    await page.locator('.workspace').hover({ position: { x: 10, y: 10 } });

    await page.keyboard.press('Alt+Shift+z');
    await page.locator('.workspace.writing-only[data-zen-width="comfortable"]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.workspace.writing-only').waitFor({ state: 'hidden' });

    // Clean backdrop click closes BuildSettings; dirty backdrop prompts styled AppDialog guard
    await page.getByRole('button', { name: 'Project & build settings' }).click();
    const buildDialog = page.getByRole('dialog', { name: 'Project & build settings' });
    await buildDialog.waitFor();
    await page.mouse.click(4, 4);
    await buildDialog.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Project & build settings' }).click();
    await buildDialog.waitFor();
    const wordTargetInput = buildDialog.getByLabel('Word target (optional)');
    const wordIncreaseBtn = buildDialog.locator('.vq-stepper[data-stepper="Word target (optional)"]').getByRole('button', { name: 'Increase value' });
    await wordIncreaseBtn.click();
    assert.equal(await wordTargetInput.inputValue(), '1000');
    await wordIncreaseBtn.click();
    assert.equal(await wordTargetInput.inputValue(), '1250');
    const spinnerHidden = await wordTargetInput.evaluate(el => getComputedStyle(el).appearance === 'textfield' || getComputedStyle(el, '::-webkit-inner-spin-button').appearance === 'none');
    assert(spinnerHidden || (await buildDialog.locator('.vq-stepper').count()) > 0);
    // Dirty backdrop prompts AppDialog guard, Keep editing stays open, then fill 4000 and Save!
    await page.mouse.click(4, 4);
    const unsavedBuildDlg = page.locator('dialog.app-dialog[open]');
    await unsavedBuildDlg.waitFor();
    assert.match(await unsavedBuildDlg.innerText(), /Unsaved project settings/);
    await unsavedBuildDlg.getByRole('button', { name: 'Keep editing', exact: true }).click();
    await wordTargetInput.fill('4000');
    await buildDialog.getByRole('button', { name: 'Save project settings' }).click();
    await buildDialog.waitFor({ state: 'hidden' });

    const wordPill = page.locator('footer .status-word-count');
    await wordPill.waitFor();
    assert.match(await wordPill.innerText(), /^\d[\d,]* \/ 4,000 words$/);

    // 6. Floating Quick-AI Selection Pill -> Academic polish opens AIAssistantDrawer with selection prompt.
    await analysisProse.click();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+End');
    const quickPill = page.locator('[data-testid="quick-ai-pill"]');
    await quickPill.waitFor();
    await quickPill.getByRole('button', { name: 'Academic polish' }).click();

    const drawer = page.locator('#vezquill-assist-panel');
    await drawer.waitFor();
    assert.equal(await drawer.getByRole('button', { name: 'Edit source', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.match(await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).inputValue(), /Polish the selected LaTeX passage/);
    await drawer.locator('button[title="Close Drawer"]').click();
    await drawer.waitFor({ state: 'hidden' });

    // 7. ProblemsPanel one-click "Fix with Assist" opens AIAssistantDrawer with error context.
    await page.route('**/api/compile', route =>
      route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, log: 'main.tex:4: Undefined control sequence.' }),
      })
    );
    await page.getByRole('button', { name: 'Compile document' }).click();
    const problemsRegion = page.getByRole('region', { name: 'Problems' });
    await problemsRegion.waitFor();
    const fixBtn = problemsRegion.locator('.problem-fix-assist').first();
    await fixBtn.waitFor();
    await fixBtn.click();

    await drawer.waitFor();
    assert.equal(await drawer.getByRole('button', { name: 'Edit source', exact: true }).getAttribute('aria-pressed'), 'true');
    const fixPromptVal = await drawer.getByRole('textbox', { name: 'Message Vezquill Assist' }).inputValue();
    assert.match(fixPromptVal, /main\.tex:4/);
    assert.match(fixPromptVal, /Undefined control sequence/);
    await drawer.locator('button[title="Close Drawer"]').click();
    await drawer.waitFor({ state: 'hidden' });
    await problemsRegion.getByRole('button', { name: 'Close Problems' }).click();

    // 8. WorkspaceNavigator (Ctrl+K) Outline tab & AI Chats tab.
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+k');
    const navDialog = page.getByRole('dialog', { name: 'Workspace navigator' });
    await navDialog.waitFor();

    // Outline tab lists sections across project and jumps to target line.
    await navDialog.getByRole('button', { name: 'Outline', exact: true }).click();
    const analysisOpt = navDialog.getByRole('option', { name: /Analysis/ });
    await analysisOpt.waitFor();
    await navDialog.getByRole('option', { name: /Appendix/ }).waitFor();
    await analysisOpt.click();
    await navDialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.querySelector('footer')?.textContent?.includes('Ln 6'));

    // AI Chats tab searches and resumes saved thread.
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+k');
    await navDialog.waitFor();
    await navDialog.getByRole('button', { name: 'AI Chats', exact: true }).click();
    await navDialog.getByRole('combobox', { name: 'Search AI chats' }).fill('Navigator Resume Thread');
    const chatOpt = navDialog.getByRole('option', { name: /Navigator Resume Thread/ });
    await chatOpt.waitFor();
    await chatOpt.click();
    await navDialog.waitFor({ state: 'hidden' });

    await drawer.waitFor();
    await drawer.getByText('Resumed navigator reply body.').waitFor();

    assert.deepEqual(pageErrors, [], 'No uncaught page errors expected');
    console.log('PASS GlobalSettingsModal 5 tabs, live Auto/On-demand/Off sync, KaTeX math preview, multi-file tabs, CSV paste Convert/Undo & Auto/Revert, Zen mode + wordGoal StatusBar, Quick-AI pill, ProblemsPanel Fix with Assist, and Ctrl+K Outline & AI Chats');
  } finally {
    if (seededSessionId) {
      await context.request.delete(base + '/api/ai/history/' + encodeURIComponent(seededSessionId)).catch(() => {});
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
