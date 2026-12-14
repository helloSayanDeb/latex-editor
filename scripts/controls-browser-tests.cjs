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
    await p.goto(base);
    await button('Check for updates').click();
    await click('Release notes');
    await p.locator('dialog table tbody tr').first().waitFor();
    assert.equal(await p.locator('dialog table tbody tr').count(),3);
    await p.keyboard.press('Escape');
    await click('Scheduled ZIP backups');
    const frequency=button('Backup frequency');
    await frequency.click();
    assert.equal(await frequency.getAttribute('aria-expanded'),'true');
    await p.keyboard.press('ArrowUp');
    await p.keyboard.press('Enter');
    assert.match(await frequency.innerText(),/30 minutes/);
    await click('Backups and packages');
    await p.getByPlaceholder('geometry, booktabs.sty').fill(' , , ');
    assert(await button('Find packages').isDisabled());
    await click('Diagnostics and storage');
    await click('Run diagnostics');
    await p.locator('.diagnostic-report .engine-line').first().waitFor({timeout:20000});
    await click('Settings');
    await click('Cyber cyan');
    await p.keyboard.press('Escape');
    await p.reload();
    await p.waitForSelector('html[data-palette=cyan]');
    const files={'main.tex':'Original text'};
    id=(await (await p.request.post(base+'/api/projects',{data:{name:'Controls '+Date.now(),files}})).json()).id;
    assert(id);
    await p.goto(base+'/vezquill?project='+id);
    const editor=p.locator('.cm-content').first();
    await editor.getByText('Original text').waitFor();
    await click('Templates');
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
