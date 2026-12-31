const assert = require('node:assert/strict');
const { chromium } = require(process.env.VEZQUILL_PLAYWRIGHT_PATH || 'playwright');

const base = process.env.VEZQUILL_TEST_URL || 'http://127.0.0.1:2306';
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base), 'VEZQUILL_TEST_URL must be loopback 127.0.0.1');

function pdfFixture() {
  const text = 'BT /F1 18 Tf 80 700 Td (Vezquill context menu PDF) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
  ];
  let output = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(output));
    output += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(output);
  output +=
    `xref\n0 6\n0000000000 65535 f \n` +
    offsets
      .slice(1)
      .map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`)
      .join('') +
    `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(output);
}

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

  let projectId = '';
  const projectName = `CtxMenu ${Date.now()}`;

  try {
    await page.addInitScript(() => {
      window.__ctxEvents = [];
      document.addEventListener(
        'contextmenu',
        e => {
          window.__ctxEvents.push({
            defaultPrevented: e.defaultPrevented,
            tag: e.target && e.target.tagName ? e.target.tagName : '',
          });
        },
        false
      );
    });

    // 1. Verify native Chrome contextmenu is suppressed across all routes.
    for (const route of ['/', '/?showcase', '/guide', '/changes', '/troubleshooting', '/vezquill']) {
      if (route === '/vezquill') {
        const sysRes = await Promise.all([
          page.waitForResponse(r => r.url() === base + '/api/system'),
          page.goto(base + route),
        ]);
        const sysData = await sysRes[0].json();
        const welcome = page.getByRole('dialog', { name: 'Welcome to Vezquill' });
        if (!sysData.setupAcknowledged || await welcome.isVisible().catch(() => false)) {
          await page.getByRole('button', { name: 'Continue editing only' }).click();
          await welcome.waitFor({ state: 'hidden' });
        }
        await page.locator('.cm-content').waitFor();
      } else {
        await page.goto(base + route);
        await page.locator('h1, main').first().waitFor();
      }
      const prevCount = await page.evaluate(() => window.__ctxEvents.length);
      await page.mouse.click(24, 24, { button: 'right' });
      const latest = await page.evaluate(idx => window.__ctxEvents.slice(idx), prevCount);
      assert(latest.length >= 1, `Expected contextmenu event on ${route}`);
      assert.equal(latest.at(-1).defaultPrevented, true, `Native contextmenu must be prevented on ${route}`);
      assert.equal(await page.locator('[data-testid="vezquill-context-menu"]').count(), 0, `Blank area on ${route} opens no custom menu`);
    }

    // Create disposable multi-file project.
    const created = await (
      await context.request.post(base + '/api/projects', {
        data: {
          name: projectName,
          files: {
            'main.tex': '\\documentclass{article}\n\\begin{document}\nHello world\n$E=mc^2$\n\\end{document}',
            'chapter.tex': '\\section{Chapter One}\nSecondary chapter text.',
          },
        },
      })
    ).json();
    assert.equal(created.ok, true);
    projectId = created.id;

    // 2. Zone 1: Documents & Folders + inline rename input + disabled zone + left-click '...' fallback.
    await page.goto(base + '/');
    await page.getByRole('button', { name: 'Documents', exact: true }).first().click();
    const docsDialog = page.locator('dialog.documents[open]');
    await docsDialog.waitFor();

    const paperCard = docsDialog.locator('article').filter({ hasText: projectName });
    await paperCard.waitFor();
    await paperCard.click({ button: 'right' });
    await docsDialog.locator('.doc-menu').waitFor();

    // Inline rename input inside Documents must open 'inputs' menu, NOT '.doc-menu'.
    await docsDialog.locator('.doc-menu').getByText('Rename', { exact: true }).click();
    const renameInput = docsDialog.getByLabel('Paper title');
    await renameInput.waitFor();
    await renameInput.click({ button: 'right' });
    assert.equal(await docsDialog.locator('.doc-menu').count(), 0, 'Inline rename input must not open .doc-menu');
    const dialogInputsMenu = docsDialog.locator('[data-testid="vezquill-context-menu"][data-context-menu-zone="inputs"]');
    await dialogInputsMenu.waitFor();
    assert.equal(await dialogInputsMenu.getByRole('menuitem', { name: /Cut/ }).count(), 1);
    assert.equal(await dialogInputsMenu.getByRole('menuitem', { name: /Copy/ }).count(), 1);
    assert.equal(await dialogInputsMenu.getByRole('menuitem', { name: /Paste/ }).count(), 1);
    assert.equal(await dialogInputsMenu.getByRole('menuitem', { name: /Select All/ }).count(), 1);
    await page.keyboard.press('Escape');
    await dialogInputsMenu.waitFor({ state: 'hidden' });

    // Zone 7 inside open <dialog>: Search papers input in Documents modal.
    const searchPapers = docsDialog.getByLabel('Search papers');
    await searchPapers.fill('CtxMenu');
    await searchPapers.click({ button: 'right' });
    await dialogInputsMenu.waitFor();
    await page.keyboard.press('Escape');
    await searchPapers.fill('');

    await docsDialog.getByRole('button', { name: 'Close documents' }).click();
    await docsDialog.waitFor({ state: 'hidden' });

    // Disable 'documents' zone in GlobalSettingsModal -> right-click suppressed, left-click '...' still works!
    await page.getByRole('button', { name: 'Settings' }).click();
    const settingsDialog = page.getByRole('dialog', { name: 'Vezquill Settings' });
    await settingsDialog.waitFor();
    await settingsDialog.getByRole('tab', { name: 'Right-Click Controls' }).click();
    const docsCheckbox = settingsDialog.getByRole('checkbox', { name: /Documents & Folders/ });
    await docsCheckbox.uncheck();
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();
    await settingsDialog.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Documents', exact: true }).first().click();
    await docsDialog.waitFor();
    const prevDocCtx = await page.evaluate(() => window.__ctxEvents.length);
    await docsDialog.locator('article').filter({ hasText: projectName }).click({ button: 'right' });
    const afterDocCtx = await page.evaluate(idx => window.__ctxEvents.slice(idx), prevDocCtx);
    assert.equal(afterDocCtx.at(-1).defaultPrevented, true, 'Native contextmenu still prevented when documents zone is disabled');
    assert.equal(await docsDialog.locator('.doc-menu').count(), 0, 'Disabled documents zone must not open .doc-menu on right-click');

    // Left-clicking '...' still opens .doc-menu.
    await docsDialog.getByRole('button', { name: `Actions for ${projectName}` }).click();
    await docsDialog.locator('.doc-menu').waitFor();
    await docsDialog.getByRole('button', { name: 'Close documents' }).click();

    // Reset defaults in GlobalSettingsModal.
    await page.getByRole('button', { name: 'Settings' }).click();
    await settingsDialog.getByRole('tab', { name: 'Right-Click Controls' }).click();
    await settingsDialog.getByRole('button', { name: 'Reset defaults' }).click();
    assert.equal(await docsCheckbox.isChecked(), true);
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();

    // 3. Navigate to editor for zones 2..7 + keyboard nav + clamping + live zone toggle.
    await page.goto(base + '/vezquill/workbench?project=' + encodeURIComponent(projectId));
    await page.locator('.cm-content').waitFor();

    // Zone 2: Code Editor + LaTeX Quick-Wrap submenu -> Bold \textbf{} wraps selected text.
    const helloLine = page.locator('.cm-line', { hasText: 'Hello world' }).first();
    await helloLine.click();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+End');
    await helloLine.click({ button: 'right' });

    const editorMenu = page.locator('[data-testid="vezquill-context-menu"][data-context-menu-zone="editor"]');
    await editorMenu.waitFor();

    // Verify ArrowDown moves focus and Escape dismisses.
    const initialFocusedId = await page.evaluate(() => document.activeElement?.getAttribute('data-menu-item-id'));
    await page.keyboard.press('ArrowDown');
    const nextFocusedId = await page.evaluate(() => document.activeElement?.getAttribute('data-menu-item-id'));
    assert.notEqual(nextFocusedId, initialFocusedId, 'ArrowDown must advance focus across menu items');
    await page.keyboard.press('Escape');
    await editorMenu.waitFor({ state: 'hidden' });

    // Reopen and use LaTeX Quick-Wrap -> Bold \textbf{}.
    await helloLine.click({ button: 'right' });
    await editorMenu.waitFor();
    await editorMenu.locator('[data-menu-item-id="editor-quick-wrap"]').hover();
    const submenu = page.locator('[data-testid="vezquill-context-submenu"]');
    await submenu.waitFor();
    await submenu.locator('[data-menu-item-id="wrap-bold"]').click();
    await page.waitForFunction(() => document.querySelector('.cm-content')?.textContent?.includes('\\textbf{Hello world}'));

    // Zone 5: File Tree & Zone 3: Open File Tabs.
    await page.getByRole('button', { name: 'Toggle sidebar' }).click();
    const mainTreeRow = page.locator('[data-context-zone="files"] [data-file-name="main.tex"]');
    const chapterTreeRow = page.locator('[data-context-zone="files"] [data-file-name="chapter.tex"]');
    await mainTreeRow.waitFor();
    await chapterTreeRow.waitFor();

    // main.tex Delete file is disabled.
    await mainTreeRow.click({ button: 'right' });
    const filesMenu = page.locator('[data-testid="vezquill-context-menu"][data-context-menu-zone="files"]');
    await filesMenu.waitFor();
    assert.equal(await filesMenu.locator('[data-menu-item-id="delete-file"]').getAttribute('aria-disabled'), 'true');
    await page.keyboard.press('Escape');
    await filesMenu.waitFor({ state: 'hidden' });

    // chapter.tex context menu -> Open file.
    await chapterTreeRow.click({ button: 'right' });
    await filesMenu.waitFor();
    for (const label of ['Open file', 'New file', 'Copy filename', 'Delete file']) {
      assert.equal(await filesMenu.getByRole('menuitem', { name: label }).count(), 1, `FileTree menu missing ${label}`);
    }
    assert.equal(await filesMenu.locator('[data-menu-item-id="delete-file"]').getAttribute('aria-disabled'), null);
    await filesMenu.locator('[data-menu-item-id="open-file"]').click();
    await page.waitForFunction(() => document.querySelector('.cm-content')?.textContent?.includes('Secondary chapter text'));

    // Zone 3: Open File Tabs -> Close tab.
    const chapterTab = page.locator('[data-context-zone="tabs"] [data-tab-file="chapter.tex"]');
    await chapterTab.waitFor();
    await chapterTab.click({ button: 'right' });
    const tabsMenu = page.locator('[data-testid="vezquill-context-menu"][data-context-menu-zone="tabs"]');
    await tabsMenu.waitFor();
    for (const label of ['Close tab', 'Close other tabs', 'Copy filename']) {
      assert.equal(await tabsMenu.getByRole('menuitem', { name: label }).count(), 1, `Tabs menu missing ${label}`);
    }
    await tabsMenu.locator('[data-menu-item-id="close-tab"]').click();
    await chapterTab.waitFor({ state: 'hidden' });

    // Zone 4: PDF Preview + Viewport clamping near bottom-right corner.
    await page.route('**/api/compile', route =>
      route.fulfill({
        status: 200,
        headers: { 'content-type': 'application/pdf', 'X-Compile-Engine': 'pdflatex' },
        body: pdfFixture(),
      })
    );
    await page.getByRole('button', { name: 'Compile document' }).click();
    await page.locator('.pdf-page-count').waitFor();

    const pdfZone = page.locator('[data-context-zone="pdf"]');
    const zoomBtn = pdfZone.locator('button[title="Set zoom percentage"]');
    const zoomBefore = await zoomBtn.innerText();
    const pdfBox = await pdfZone.boundingBox();
    assert(pdfBox);
    // Right-click near bottom-right corner of PDF pane to test viewport clamping.
    await page.mouse.click(pdfBox.x + pdfBox.width - 12, pdfBox.y + pdfBox.height - 12, { button: 'right' });
    const pdfMenu = page.locator('[data-testid="vezquill-context-menu"][data-context-menu-zone="pdf"]');
    await pdfMenu.waitFor();
    const menuBox = await pdfMenu.boundingBox();
    assert(menuBox);
    const vp = page.viewportSize();
    assert(
      menuBox.x >= 8 && menuBox.y >= 8 && menuBox.x + menuBox.width <= vp.width - 7 && menuBox.y + menuBox.height <= vp.height - 7,
      `Context menu must clamp inside viewport: ${JSON.stringify(menuBox)} vs ${JSON.stringify(vp)}`
    );
    for (const label of ['Jump to Source Line (SyncTeX)', 'Zoom In', 'Zoom Out', 'Fit Width']) {
      assert.equal(await pdfMenu.getByRole('menuitem', { name: label }).count(), 1, `PDF menu missing ${label}`);
    }
    await pdfMenu.locator('[data-menu-item-id="pdf-zoom-in"]').click();
    await page.waitForFunction(prev => document.querySelector('button[title="Set zoom percentage"]')?.textContent !== prev, zoomBefore);

    // Zone 6: AI Assist Chat + Zone 7: Password input omits Copy + Clipboard fallback toast.
    await page.route('**/api/ai/local**', route => route.fulfill({ json: { models: ['ctx-model'], modelDetails: [] } }));
    await page.getByRole('button', { name: /Vezquill Assist/ }).first().click();
    const drawer = page.locator('#vezquill-assist-panel');
    await drawer.waitFor();

    const welcomeBubble = drawer.locator('[data-chat-msg-id="welcome"]');
    await welcomeBubble.click({ button: 'right' });
    const chatMenu = page.locator('[data-testid="vezquill-context-menu"][data-context-menu-zone="chat"]');
    await chatMenu.waitFor();
    for (const label of ['Copy message', 'Copy selected text', 'Insert quote into Assist']) {
      assert.equal(await chatMenu.getByRole('menuitem', { name: label }).count(), 1, `Chat menu missing ${label}`);
    }
    await chatMenu.locator('[data-menu-item-id="chat-insert-quote"]').click();
    const assistComposer = drawer.getByRole('textbox', { name: 'Message Vezquill Assist' });
    assert.match(await assistComposer.inputValue(), /^> /);

    // Password input omits Copy.
    await drawer.getByRole('button', { name: 'Assistant menu' }).click();
    await page.getByRole('menuitem', { name: 'Assistant settings' }).click();
    const passwordInput = drawer.locator('input[type="password"]').first();
    await passwordInput.waitFor();
    await passwordInput.scrollIntoViewIfNeeded();
    await page.waitForTimeout(60);
    await passwordInput.click({ button: 'right' });
    const inputsMenu = page.locator('[data-testid="vezquill-context-menu"][data-context-menu-zone="inputs"]');
    await inputsMenu.waitFor();
    assert.equal(await inputsMenu.locator('[data-menu-item-id="inputs-copy"]').count(), 0, 'Password input must omit Copy');
    assert.equal(await inputsMenu.locator('[data-menu-item-id="inputs-cut"]').count(), 1);
    assert.equal(await inputsMenu.locator('[data-menu-item-id="inputs-paste"]').count(), 1);
    assert.equal(await inputsMenu.locator('[data-menu-item-id="inputs-select-all"]').count(), 1);
    await page.keyboard.press('Escape');
    await drawer.getByRole('button', { name: 'Back to chat' }).click();

    // Clipboard permission denied -> shows themed fallback toast.
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          readText: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')),
          writeText: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')),
        },
      });
    });
    await assistComposer.click({ button: 'right' });
    await inputsMenu.waitFor();
    await inputsMenu.locator('[data-menu-item-id="inputs-paste"]').click();
    const toast = page.locator('[data-testid="vezquill-context-toast"]');
    await toast.waitFor();
    assert.match(await toast.innerText(), /Use Ctrl\+V \/ Cmd\+V or allow clipboard permission/);

    // Live toggling via GlobalSettingsModal Right-Click Controls (disable editor -> suppressed, Reset defaults -> restored).
    await page.locator('.tools-menu summary').click();
    await page.locator('.tools-menu-panel').getByRole('button', { name: 'Global settings' }).click();
    await settingsDialog.waitFor();
    await settingsDialog.getByRole('tab', { name: 'Right-Click Controls' }).click();
    await settingsDialog.getByRole('checkbox', { name: /Code Editor/ }).uncheck();
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();
    await settingsDialog.waitFor({ state: 'hidden' });

    const prevEditorCtx = await page.evaluate(() => window.__ctxEvents.length);
    await page.locator('.cm-content').click({ button: 'right' });
    const afterEditorCtx = await page.evaluate(idx => window.__ctxEvents.slice(idx), prevEditorCtx);
    assert.equal(afterEditorCtx.at(-1).defaultPrevented, true, 'Native menu remains suppressed when editor zone disabled');
    assert.equal(await page.locator('[data-testid="vezquill-context-menu"]').count(), 0, 'Disabled editor zone shows no custom menu');

    await page.locator('.tools-menu summary').click();
    await page.locator('.tools-menu-panel').getByRole('button', { name: 'Global settings' }).click();
    await settingsDialog.waitFor();
    await settingsDialog.getByRole('tab', { name: 'Right-Click Controls' }).click();
    await settingsDialog.getByRole('button', { name: 'Reset defaults' }).click();
    await settingsDialog.getByRole('button', { name: 'Close settings' }).click();
    await settingsDialog.waitFor({ state: 'hidden' });

    await page.locator('.cm-content').click({ button: 'right' });
    await editorMenu.waitFor();
    await page.keyboard.press('Escape');

    assert.deepEqual(pageErrors, [], 'No uncaught page errors expected');
    console.log('PASS native contextmenu suppression across all routes, 7 custom zones, LaTeX Quick-Wrap, password input Copy omission, clipboard fallback toast, keyboard nav, viewport clamping, and live Right-Click Controls toggling');
  } finally {
    if (projectId) {
      await context.request.delete(base + '/api/projects/' + encodeURIComponent(projectId)).catch(() => {});
    }
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
