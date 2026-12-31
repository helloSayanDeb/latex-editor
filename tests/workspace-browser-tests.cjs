 
const assert = require('node:assert/strict'), path = require('node:path'), fs = require('node:fs');
const { chromium } = require(process.env.VEZQUILL_PLAYWRIGHT_PATH || 'playwright');
const base = process.env.VEZQUILL_TEST_URL || 'http://127.0.0.1:2306';
function pdfFixture() {
  const text = 'BT /F1 18 Tf 80 700 Td (Vezquill navigation fixture) Tj ET';
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${text.length} >>\nstream\n${text}\nendstream`];
  let output='%PDF-1.4\n'; const offsets=[0];
  objects.forEach((object,index)=>{offsets.push(Buffer.byteLength(output));output+=`${index+1} 0 obj\n${object}\nendobj\n`;});
  const xref=Buffer.byteLength(output); output+=`xref\n0 7\n0000000000 65535 f \n`+offsets.slice(1).map(offset=>`${String(offset).padStart(10,'0')} 00000 n \n`).join('')+`trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(output);
}
(async()=>{
  const browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:1500,height:1000}}), page=await context.newPage();
  const errors=[]; page.on('pageerror',error=>errors.push(error.message));
  let id;
  try {
    const initialSystem = page.waitForResponse(response => response.url() === base + '/api/system');
    await page.goto(base + '/vezquill/workbench');
    if (!(await (await initialSystem).json()).setupAcknowledged) { await page.getByRole('button',{name:'Continue editing only'}).click({timeout:60000}); await page.getByRole('dialog',{name:'Welcome to Vezquill'}).waitFor({state:'hidden'}); }
    const response=await context.request.post(base+'/api/projects',{data:{name:'Workspace browser test '+Date.now(),files:{
      'main.tex':'\\documentclass{article}\n\\begin{document}\n\\section{Alpha}\\label{sec:alpha}\nIntro MAGIC_NEEDLE\n\\end{document}',
      'parts/results.tex':'\\section{Results}\\label{sec:results}\nMore MAGIC_NEEDLE\n\\eqref{eq:missing}',
      'references.bib':'@article{smith2024, author={Jane Smith}, title={A Study}, year={2024}}',
      'image.png':'data:image/png;base64,'+Buffer.from('MAGIC_NEEDLE').toString('base64'),
    }}}); const created=await response.json(); assert.equal(created.ok,true); id=created.id;
    await page.reload(); await page.locator('.cm-content').waitFor();
    await page.locator('.cm-content').waitFor();
    await page.keyboard.press('Control+Shift+p');
    await page.getByRole('combobox',{name:'Find command'}).fill('Search across'); await page.keyboard.press('Enter');
    await page.getByRole('combobox',{name:'Search project',exact:true}).fill('MAGIC_NEEDLE');
    await page.locator('.navigator-results button').first().waitFor(); assert.equal(await page.locator('.navigator-results button').count(),2);
    await page.locator('.navigator-results button').filter({hasText:'parts/results.tex:2'}).click();
    await page.waitForFunction(()=>document.querySelector('.cm-content')?.textContent?.includes('More MAGIC_NEEDLE'));
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent?.includes('Ln 2'));
    await page.keyboard.press('Control+p'); await page.getByRole('combobox',{name:'Find file'}).fill('main.tex'); await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.querySelector('.cm-content')?.textContent?.includes('Intro MAGIC_NEEDLE'));
    await page.locator('.cm-content').click(); await page.keyboard.press('Control+End'); await page.keyboard.type('\n\\cite{sm'); await page.keyboard.press('Control+Space');
    await page.getByRole('option',{name:/smith2024/}).waitFor(); await page.waitForTimeout(100); await page.keyboard.press('Enter');
    assert.match(await page.locator('.cm-content').textContent(),/\\cite\{smith2024/);
    await page.keyboard.press('Escape'); await page.keyboard.type('}\n\\ref{sec:r'); await page.keyboard.press('Control+Space');
    await page.getByRole('option',{name:/sec:results/}).waitFor(); await page.waitForTimeout(100); await page.keyboard.press('Enter'); await page.keyboard.type('}');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Shift+m');
    await page.getByRole('region',{name:'Problems'}).waitFor();
    await page.locator('.problem-row').filter({hasText:"Label 'eq:missing'"}).click();
    await page.waitForFunction(()=>document.querySelector('.cm-content')?.textContent?.includes('More MAGIC_NEEDLE'));
    await page.route('**/api/compile',route=>route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({success:false,log:'parts/results.tex:2: Undefined control sequence.'})}));
    await page.getByRole('button',{name:/^Compile/}).first().click();
    await page.locator('.problem-row').filter({hasText:'Undefined control sequence'}).waitFor();
    await page.getByRole('button',{name:'Errors',exact:true}).click(); assert.equal(await page.locator('.problem-row').count(),1);
    await page.locator('.problem-row').click(); await page.waitForFunction(()=>document.querySelector('footer')?.textContent?.includes('Ln 2'));
    await page.getByRole('button',{name:'Close Problems'}).click();
    await page.unroute('**/api/compile');
    await page.route('**/api/compile',route=>route.fulfill({status:200,headers:{'content-type':'application/pdf','X-Compile-Engine':'pdflatex'},body:pdfFixture()}));
    await page.keyboard.press('Control+Shift+p'); await page.getByRole('combobox',{name:'Find command'}).fill('no-such-command');
    await page.getByText('No matches.',{exact:true}).waitFor(); await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog',{name:'Workspace navigator'}).count(),0);
    await page.getByRole('button',{name:/Vezquill Assist/}).first().click();
    await page.getByRole('button',{name:'Assistant menu'}).click();await page.getByRole('menuitem',{name:'Paper review'}).click();
    const review=page.getByRole('dialog',{name:'Paper review'});
    await review.waitFor();
    assert.equal(await review.getByRole('checkbox',{name:'Enable web research'}).isChecked(),false);
    assert.equal(await review.getByRole('button',{name:'Run paper review'}).isDisabled(),true);
    await review.getByLabel('Model',{exact:true}).fill('test-review-model');
    await review.getByLabel(/API key/).fill('test-review-key');
    await review.getByRole('checkbox',{name:/I approve sending/}).check();
    let reviewCalls=0;
    await page.route('**/api/review',route=>{
      const body=route.request().postDataJSON();assert.equal(body.consent,true);assert.equal(body.web,false);assert.equal(body.sources.length,1);assert.equal(body.sources[0].file,'parts/results.tex');reviewCalls++;
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({provider:'gemini',researchUsed:false,evidence:[{id:'S1',url:'https://example.com/',title:'Example source'}],findings:[{file:'parts/results.tex',line:2,quote:'More MAGIC_NEEDLE',category:'clarity',severity:'info',explanation:'Explain the result.',suggestion:'Add context.',sourceIds:['S1'],locationValid:true}]})});
    });
    await review.getByRole('button',{name:'Run paper review'}).click();
    await review.getByText('Explain the result.',{exact:true}).waitFor();assert.equal(reviewCalls,1);
    await review.getByRole('button',{name:/parts\/results.tex:2.*Show source/}).click();
    await page.waitForFunction(()=>document.querySelector('footer')?.textContent?.includes('Ln 2'));
    await page.getByRole('button',{name:'Assistant menu'}).click();await page.getByRole('menuitem',{name:'Paper review'}).click();await review.waitFor();
    assert.equal(await review.getByText('Explain the result.',{exact:true}).count(),1);
    await review.getByRole('button',{name:'S1: Example source'}).click();
    await page.getByRole('dialog',{name:'Open research source?'}).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog',{name:'Open research source?'}).count(),0);
    assert.equal(await review.count(),1);
    if(process.env.VEZQUILL_TEST_SCREENSHOT)await page.screenshot({path:process.env.VEZQUILL_TEST_SCREENSHOT.replace('.png','-review.png')});
    await review.getByRole('button',{name:'Close paper review'}).click();
    await page.locator('.cm-content').click();await page.keyboard.type(' edited after review');
    await page.getByRole('button',{name:'Assistant menu'}).click();await page.getByRole('menuitem',{name:'Paper review'}).click();
    assert.equal(await review.getByRole('button',{name:'Run paper review'}).isDisabled(),true);
    assert.equal(await review.getByRole('button',{name:'Source changed — rerun review'}).isDisabled(),true);
    await review.getByRole('button',{name:'Close paper review'}).click();
    if(process.env.VEZQUILL_TEST_SCREENSHOT){ fs.mkdirSync(path.dirname(process.env.VEZQUILL_TEST_SCREENSHOT),{recursive:true}); await page.screenshot({path:process.env.VEZQUILL_TEST_SCREENSHOT}); }
    // Verify layout proportions (100% single view, 50/50 split with fixed 20.5% [320..360px] Assist -> 350px on 1707px and zero assistant-divider) & runId-scoped split persistence
    await page.setViewportSize({width:1280,height:720});
    assert.equal(await page.locator('.assistant-divider').count(),0,'Assist panel must be fixed width without manual drag handle');
    const measureLayout=()=>page.evaluate(()=>{
      const wb=document.querySelector('.workspace-main')?.getBoundingClientRect();
      const src=document.querySelector('.source-pane')?.getBoundingClientRect();
      const pdf=document.querySelector('.preview-pane')?.getBoundingClientRect();
      const assist=document.querySelector('.assistant-shell')?.getBoundingClientRect();
      const closeBtn=document.querySelector('#vezquill-assist-panel button[aria-label="Close Drawer"]')?.getBoundingClientRect();
      const modeBtns=Array.from(document.querySelectorAll('.assist-edit-mode button')).map(el=>el.getBoundingClientRect());
      const modeRightOk=assist?modeBtns.every(r=>r.left>=assist.left-1&&r.right<=assist.right+1):false;
      return {wbW:wb?.width||0,srcW:src?.width||0,pdfW:pdf?.width||0,assistW:assist?.width||0,closeRightOk:Boolean(closeBtn&&assist&&closeBtn.right<=assist.right+1),modeRightOk};
    });
    await page.waitForFunction(()=>document.querySelector('.assistant-shell')?.getBoundingClientRect().width===320);
    const narrowAssistCheck=await measureLayout();
    assert.equal(narrowAssistCheck.assistW,320,'At 1280px workbench width, Assist must stay fixed at 320px minimum: '+JSON.stringify(narrowAssistCheck));
    assert(narrowAssistCheck.closeRightOk,'Close Drawer must stay unclipped at 320px fixed width: '+JSON.stringify(narrowAssistCheck));
    assert(narrowAssistCheck.modeRightOk,'Assist composer mode bar must stay inside 320px panel: '+JSON.stringify(narrowAssistCheck));
    await page.setViewportSize({width:1707,height:920});
    await page.waitForFunction(()=>document.querySelector('.assistant-shell')?.getBoundingClientRect().width===350);
    const assistOpenCheck=await measureLayout();
    assert.equal(assistOpenCheck.assistW,350,'At 1707px Chrome workbench width, Assist must sit at 350px: '+JSON.stringify(assistOpenCheck));
    assert(Math.abs(assistOpenCheck.srcW-assistOpenCheck.pdfW)<=4,'Split view must stay 50/50 even when Assist is open: '+JSON.stringify(assistOpenCheck));
    await page.getByRole('button',{name:'Editor only',exact:true}).click();
    const editorOnlyBox=await measureLayout();
    assert(editorOnlyBox.srcW>=editorOnlyBox.wbW-assistOpenCheck.assistW-4&&editorOnlyBox.pdfW===0,'Editor only must occupy 100% of remaining space');
    await page.getByRole('button',{name:'Split view',exact:true}).click();
    const divider=page.getByRole('separator',{name:'Resize editor and PDF'});
    await divider.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const afterResize=await measureLayout();
    assert(afterResize.srcW>afterResize.pdfW+40,'Keyboard resize must adjust Code/PDF proportion');
    const [sameRunSys]=await Promise.all([
      page.waitForResponse(r=>r.url().includes('/api/system')&&r.request().method()==='GET'),
      page.reload(),
    ]);
    assert.equal(sameRunSys.status(),200);
    await page.locator('.cm-content').waitFor();
    await page.waitForTimeout(80);
    const afterReloadSameRun=await measureLayout();
    assert(afterReloadSameRun.srcW>afterReloadSameRun.pdfW+40,'Custom Code/PDF proportion must persist across page reload during the same server run: '+JSON.stringify(afterReloadSameRun));
    const restartedRun='mock-restarted-run-id-2';
    await page.route('**/api/system',route=>route.request().method()==='GET'?route.fulfill({json:{ok:true,runId:restartedRun,setupAcknowledged:true,engines:{pdflatex:true,xelatex:true,lualatex:true},settings:{}}}):route.continue());
    await Promise.all([
      page.waitForResponse(r=>r.url().includes('/api/system')&&r.request().method()==='GET'),
      page.reload(),
    ]);
    await page.locator('.cm-content').waitFor();
    await page.waitForTimeout(80);
    const afterServerRestart=await measureLayout();
    assert(Math.abs(afterServerRestart.srcW-afterServerRestart.pdfW)<=4,'Fresh server runId must reset Code/PDF split back to default 50/50: '+JSON.stringify(afterServerRestart));
    await page.unroute('**/api/system');
    await page.setViewportSize({width:1500,height:1000});
    // Verify Paper review & Persistent notes inputs/textareas never overflow horizontally across viewports or palettes.
    const longFile='sections/very_long_nested_directory_path_without_breaks_for_testing_overflow.tex';
    const overflowProject=await (await context.request.post(base+'/api/projects',{data:{name:'Review overflow test '+Date.now(),files:{
      'main.tex':'\\documentclass{article}\n\\begin{document}\nIntro claim.\n\\end{document}',
      [longFile]:'\\section{Long}\n'+'LongUnbrokenLatexContent'.repeat(16),
    }}})).json();
    assert.equal(overflowProject.ok,true);
    const overflowId=overflowProject.id;
    try {
      await page.goto(base+'/vezquill/workbench?project='+overflowId);
      await page.locator('.cm-content').waitFor();
      await page.keyboard.press('Control+p');
      await page.getByRole('combobox',{name:'Find file'}).fill(longFile);
      await page.keyboard.press('Enter');
      await page.waitForFunction(()=>document.querySelector('.cm-content')?.textContent?.includes('LongUnbrokenLatexContent'));
      await page.getByRole('button',{name:/Vezquill Assist/}).first().click();
      await page.getByRole('button',{name:'Assistant menu'}).click();await page.getByRole('menuitem',{name:'Paper review'}).click();
      await review.waitFor();
      await review.getByRole('button',{name:'Review provider'}).click();
      await page.getByRole('option',{name:/LM Studio/}).click();
      await review.getByRole('checkbox',{name:'Enable web research'}).check();
      await review.getByText('Preview exactly what will be shared',{exact:true}).click();
      await review.getByText('Import structured findings without making an AI request',{exact:true}).click();
      await review.locator('.review-crawler textarea').fill('https://example.com/'+'path/'.repeat(35));
      await review.getByRole('textbox',{name:'Review JSON'}).fill('{"findings":[{"quote":"'+'z'.repeat(220)+'"}]}');

      const assertReviewNoHorizontalOverflow=async(stageLabel)=>{
        const problems=await review.evaluate(()=>{
          const issues=[];
          if(document.documentElement.scrollWidth>window.innerWidth+1){
            issues.push(`document overflow ${document.documentElement.scrollWidth}>${window.innerWidth}`);
          }
          const containers=['.paper-review-panel','.review-columns','.review-settings','.review-findings','.review-crawler','.review-notebook','.notebook-note','.notebook-reply-form'];
          for(const selector of containers){
            for(const el of document.querySelectorAll(selector)){
              if(!el.getClientRects().length)continue;
              if(el.scrollWidth>el.clientWidth+1){
                issues.push(`${selector} horizontal overflow ${el.scrollWidth}>${el.clientWidth}`);
              }
            }
          }
          const controls=document.querySelectorAll('.paper-review-panel textarea.input-dark, .paper-review-panel input.input-dark, .review-notebook textarea.input-dark, .review-notebook input.input-dark');
          for(const el of controls){
            if(!el.getClientRects().length)continue;
            const rect=el.getBoundingClientRect();
            if(el.tagName==='TEXTAREA'&&el.scrollWidth>el.clientWidth+1){
              issues.push(`${el.tagName} control scrollWidth ${el.scrollWidth}>${el.clientWidth}`);
            }
            if(el.tagName==='TEXTAREA'&&getComputedStyle(el).resize!=='vertical'){
              issues.push(`textarea resize=${getComputedStyle(el).resize} expected vertical`);
            }
            const parents=[];
            for(const sel of ['.review-crawler','.notebook-reply-form','.notebook-note','.review-notebook','.review-settings','details','label','.paper-review-panel']){
              const host=el.closest(sel);
              if(host)parents.push({sel,rect:host.getBoundingClientRect()});
            }
            for(const {sel,rect:parentRect} of parents){
              if(rect.right>parentRect.right+0.5||rect.left<parentRect.left-0.5){
                issues.push(`${el.tagName} (${el.getAttribute('aria-label')||el.placeholder||el.className}) bounds [${rect.left.toFixed(1)},${rect.right.toFixed(1)}] exceed ${sel} [${parentRect.left.toFixed(1)},${parentRect.right.toFixed(1)}]`);
              }
            }
          }
          return issues;
        });
        assert.deepEqual(problems,[],`Horizontal overflow at ${stageLabel}: ${problems.join('; ')}`);
      };

      for(const palette of ['amber','metallic','cyan']){
        await page.evaluate(p=>{document.documentElement.dataset.palette=p;},palette);
        for(const size of [{width:1500,height:1000},{width:1024,height:768},{width:820,height:800},{width:390,height:844},{width:320,height:640}]){
          await page.setViewportSize(size);
          await page.waitForTimeout(80);
          const mobileContinue=page.getByRole('button',{name:'Continue here',exact:false});
          if(await mobileContinue.isVisible().catch(()=>false))await mobileContinue.click();
          await assertReviewNoHorizontalOverflow(`AI tab ${palette} ${size.width}x${size.height}`);
        }
      }

      await page.setViewportSize({width:1500,height:1000});
      await review.getByRole('button',{name:'Persistent notes',exact:true}).click();
      const noteInput=review.getByLabel(/Add a note at/);
      await noteInput.fill('UnbrokenNote_'+'n'.repeat(240));
      await assertReviewNoHorizontalOverflow('Persistent notes draft before save');
      await review.getByRole('button',{name:'Save note',exact:true}).click();
      await review.getByText(/UnbrokenNote_/).waitFor();
      await review.getByRole('textbox',{name:'Review reply'}).fill('UnbrokenReply_'+'r'.repeat(180));
      await assertReviewNoHorizontalOverflow('Persistent notes reply draft before submit');
      await review.getByRole('button',{name:'Reply',exact:true}).click();
      await review.getByText(/UnbrokenReply_/).waitFor();

      for(const palette of ['amber','metallic','cyan']){
        await page.evaluate(p=>{document.documentElement.dataset.palette=p;},palette);
        for(const size of [{width:1500,height:1000},{width:1024,height:768},{width:820,height:800},{width:390,height:844},{width:320,height:640}]){
          await page.setViewportSize(size);
          await page.waitForTimeout(80);
          const mobileContinue=page.getByRole('button',{name:'Continue here',exact:false});
          if(await mobileContinue.isVisible().catch(()=>false))await mobileContinue.click();
          await assertReviewNoHorizontalOverflow(`Persistent notes ${palette} ${size.width}x${size.height}`);
        }
      }
      await page.evaluate(()=>{delete document.documentElement.dataset.palette;});
      await page.setViewportSize({width:1500,height:1000});
      await review.getByRole('button',{name:'Close paper review'}).click();
    } finally {
      await context.request.delete(base+'/api/projects/'+overflowId).catch(()=>{});
    }
    assert.deepEqual(errors,[]);
    console.log('PASS browser command palette, project search/file-line jumps, citation/label completion, Problems filtering/navigation, modal dismissal');
    console.log('PDF/SyncTeX responses are controlled fixtures: this verifies UI wiring, not a native TeX installation.');
    console.log('PASS built-in paper review consent, web-off default, exact scope, finding navigation, in-memory report retention, link confirmation and stale-source invalidation');
  } finally {
    // Allow this test's debounced save to settle before deleting its own project.
    if(id) { await page.waitForTimeout(1000).catch(()=>{}); await page.close(); await context.request.delete(base+'/api/projects/'+id); }
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
