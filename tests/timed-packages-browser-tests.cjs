const assert=require('node:assert/strict');
const {chromium}=require(process.env.VEZQUILL_PLAYWRIGHT_PATH||'playwright');
const base=process.env.VEZQUILL_TEST_URL;
assert(process.env.VEZQUILL_TEST_DISPOSABLE==='yes' && /^http:\/\/127\.0\.0\.1:\d+$/.test(base));
(async()=>{
  const browser=await chromium.launch();
  try{
    const context=await browser.newContext({viewport:{width:1550,height:950}});
    const p=await context.newPage();
    p.setDefaultTimeout(23000);
    let installs=0, builds=0;
    await p.addInitScript(()=>{
      window.alerts=[];
      window.Notification=class {
        static permission='granted';
        constructor(title,data){window.alerts.push(data.body);}
        close(){}
      };
      localStorage.setItem('vezquill-compile-alerts','on');
    });
    await p.route('**/api/compile',route=>{
      builds++;
      return route.fulfill({status:400,json:{log:'missing',missingPackages:[builds===1?'pagk8t.tfm':'second.sty']}});
    });
    await p.route('**/api/packages',route=>{
      const q=route.request().postDataJSON();
      if(q.action==='check')return route.fulfill({json:{missing:[]}});
      if(q.action==='install'){
        assert.deepEqual(q.packages,['avantgar']);
        installs++;
        return route.fulfill({contentType:'application/x-ndjson',body:JSON.stringify({progress:{message:'Installing avantgar',current:1,total:2}})+'\n'+JSON.stringify({result:{installed:q.packages}})+'\n'});
      }
      const packages=builds===1?['avantgar']:['one','two'];
      return route.fulfill({json:{token:'test',distribution:'TeX Live',matches:{[q.files[0]]:packages},packages,command:'tlmgr install'}});
    });
    await p.goto(base);
    const auto=p.getByLabel('Auto-install missing packages');
    assert.equal(await auto.count(),0);
    await p.getByRole('button',{name:'Settings',exact:true}).click();
    await auto.waitFor();
    assert(await auto.isChecked());
    await auto.uncheck();
    assert.equal(await p.evaluate(()=>localStorage.getItem('vezquill-timed-install')),'off');
    await auto.check();
    await p.goto(base + '/vezquill/workbench');
    await p.locator('.cm-content').first().waitFor();
    const button=name=>p.getByRole('button',{name,exact:true}).first();
    if(await button('Continue editing only').isVisible())await button('Continue editing only').click();
    await button('Compile document').click();
    await p.getByText(/Automatic installation starts in 10s/).waitFor();
    await button('Cancel countdown').click();
    await button('Install packages & retry').waitFor();
    assert.equal(installs,0);
    await button('Back to editor').click();
    builds=0;
    await button('Compile document').click();
    await button('Install now').waitFor();
    assert.deepEqual(await p.evaluate(()=>window.alerts),[]);
    await p.evaluate(()=>Object.defineProperty(document,'hidden',{value:true}));
    await p.getByText('second.sty',{exact:true}).first().waitFor();
    await button('Install packages & retry').waitFor();
    assert.equal(installs,1);
    assert.equal(builds,2);
    assert(await button('Install packages & retry').isDisabled());
    assert.equal(await p.evaluate(()=>window.alerts.length),1);
    assert.match(await p.evaluate(()=>window.alerts[0]),/Multiple packages match/);
    console.log('PASS cancel, timed install, retry, pause for multiple matches and background-only alert');
    const neighbor=await p.context().newPage();
    const opened=context.waitForEvent('page');
    await neighbor.evaluate(()=>{window.open('about:blank','_blank');});
    const popup=await opened;
    const regular=await context.newPage();
    for(const stop of [regular,popup]){
    await stop.route('**/api/system',r=>r.fulfill({json:{ok:true,managed:true,runId:'test',settings:{},engines:{}}}));
    await stop.goto(base);
    await stop.getByRole('button',{name:'Stop server',exact:true}).click();
    await stop.getByRole('button',{name:'Stop server',exact:true}).last().click();
    const card=stop.locator('.server-stopped-card');
    await card.waitFor({timeout:5000});
    const box=await card.boundingBox(), viewport=stop.viewportSize();
    assert(Math.abs(box.x+box.width/2-viewport.width/2)<2);
    assert(Math.abs(box.y+box.height/2-viewport.height/2)<2);
    if(stop===popup)await stop.waitForEvent('close',{timeout:8500});
    else await Promise.race([stop.waitForEvent('close',{timeout:8500}),stop.getByText(/Your browser kept this tab open/).waitFor({timeout:8500})]);
    }
    assert(!neighbor.isClosed()&&!p.isClosed());
    console.log('PASS centered shutdown, only the stopped tab closes');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
