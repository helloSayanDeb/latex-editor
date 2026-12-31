const {chromium}=require(process.env.VEZQUILL_PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const base=process.env.VEZQUILL_TEST_URL||'http://127.0.0.1:2306';
(async()=>{
  const b=await chromium.launch(),p=await b.newPage({viewport:{width:1540,height:960}});
  let id;
  p.setDefaultTimeout(10000);
  const cmd=async name=>{
    await p.getByRole('button',{name:'Search commands and files'}).click();
    await p.getByLabel('Find command').fill(name);
    await p.getByRole('option',{name:new RegExp(name,'i')}).first().click();
  };
  try{
    await p.goto(base);
    const files={'main.tex':'\\documentclass{article}\n\\begin{document}\nAlpha \\ref{test}\n\\input{chapter}\n\\end{document}','chapter.tex':'\\section{Alpha}\\label{test}'};
    id=(await (await p.request.post(base+'/api/projects',{data:{name:'Tools '+Date.now(),files}})).json()).id;
    assert(id);
    await p.goto(base+'/vezquill/workbench?project='+id);
    await p.locator('.cm-content').waitFor();
    await cmd('Replace across project');
    await p.getByRole('textbox',{name:'Find',exact:true}).fill('Alpha');
    await p.getByLabel('Replace with').fill('Beta');
    await p.getByText('Apply 2 replacements').click();
    await p.waitForFunction(()=>document.querySelector('.cm-content')?.textContent.includes('Beta'));
    await cmd('Customize keyboard shortcuts');
    await p.getByRole('button',{name:/distraction-free/i}).click();
    await p.getByRole('option',{name:'J',exact:true}).click();
    await p.locator('.work-tools button').first().click();
    await p.keyboard.press('Alt+Shift+j');
    await p.getByText('Exit focus').waitFor();
    await p.keyboard.press('Escape');
    await p.locator('.cm-content').click();
    await p.keyboard.press('Control+Home');
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('End');
    await p.keyboard.press('ArrowLeft');
    await p.keyboard.press('F12');
    await p.waitForFunction(()=>document.querySelector('.cm-content')?.textContent.includes('section{Beta}'));
    await p.waitForTimeout(1300);
    await p.reload();
    await p.waitForFunction(()=>document.querySelector('.cm-content')?.textContent.includes('section{Beta}'));
    assert.equal(await p.locator('.file-chip').count(),2);
    for(const route of ['guide','troubleshooting','changes']){
      const response=await p.goto(base+'/'+route);
      assert.equal(response.status(),200);
      await p.locator('h1').waitFor();
    }
    await p.goto(base+'/?showcase');
    await p.getByRole('button',{name:'Gaussian',exact:true}).click();
    const link=p.getByRole('link',{name:'Download source',exact:true});
    assert.match(decodeURIComponent(await link.getAttribute('href')),/\\int_\{?0\}?/);
    await p.setViewportSize({width:390,height:844});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    console.log('PASS multi-file replace, shortcut, focus, tabs, guides, demo and mobile width');
  }catch(e){console.log((await p.locator('body').innerText()).slice(-450));throw e;}
  finally{
    if(id)await p.request.delete(base+'/api/projects/'+id);
    await b.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
