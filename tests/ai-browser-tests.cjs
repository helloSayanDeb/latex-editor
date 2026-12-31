const assert=require('node:assert/strict');
const {chromium}=require(process.env.VEZQUILL_PLAYWRIGHT_PATH||'playwright');
const base=process.env.VEZQUILL_TEST_URL||'http://127.0.0.1:2306';
(async()=>{
 const browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:1651,height:1000}});
 const page=await context.newPage(),requests=[];
 let scenario='json',running='text-fixture';
 let crawlInstalled=false;
 try{
  await page.route('**/api/crawl4ai',async route=>route.fulfill({json:{
   ok:true,
   privateInstall:{installed:crawlInstalled},
   bridge:{running:crawlInstalled,healthy:crawlInstalled,hasSavedToken:false},
   docker:{installed:false,daemonRunning:false,containerExists:false,healthy:false},
  }}));
  await page.route('**/api/ai/local**',async route=>{
   if(route.request().method()==='GET')return route.fulfill({json:{models:['vision-fixture','text-fixture'],modelDetails:[{id:'vision-fixture',label:'Vision fixture',vision:'vision',loaded:running==='vision-fixture'},{id:'text-fixture',label:'Text fixture',vision:'text',loaded:running==='text-fixture'}]}});
   const body=route.request().postDataJSON();
   requests.push(body);
   if(scenario==='sse'){
    const sse=[
     'data: {"type":"status","stage":"connecting"}\n\n',
     'data: {"type":"status","stage":"reasoning"}\n\n',
     'data: {"type":"reasoning","text":"Analyzing prompt carefully."}\n\n',
     'data: {"type":"status","stage":"generating"}\n\n',
     'data: {"type":"delta","text":"Streamed "}\n\n',
     'data: {"type":"delta","text":"answer."}\n\n',
     'data: {"type":"done","text":"Streamed answer."}\n\n',
    ].join('');
    return route.fulfill({status:200,headers:{'Content-Type':'text/event-stream; charset=utf-8'},body:sse});
   }
   if(scenario==='hang'){
    await new Promise(resolve=>setTimeout(resolve,4000));
    return route.abort().catch(()=>{});
   }
   if(scenario==='timeout-error'){
    return route.fulfill({status:200,headers:{'Content-Type':'text/event-stream; charset=utf-8'},body:'data: {"type":"error","message":"Request timed out after 15 min. Increase Request timeout in Assistant settings, try a shorter selection, or wait for the model to finish loading."}\n\n'});
   }
   return route.fulfill({json:{text:'**A formula** with *emphasis* and <u>underline</u>.\n\n- First\n- Second\n\n1. Step one\n2. Step two\n\n```latex\nx^2\n```\n\n$$A=\\pi r^2$$'}});
  });
  const startup=page.waitForResponse(r=>r.url()===base+'/api/system');
  await page.goto(base + '/vezquill/workbench');
  if(!(await(await startup).json()).setupAcknowledged)await page.getByRole('button',{name:'Continue editing only'}).click();
  await page.locator('.cm-content').waitFor();
  await page.getByRole('button',{name:/Vezquill Assist/}).first().click();
  await page.getByRole('button',{name:'Assistant menu'}).click();
  await page.getByRole('menuitem',{name:'Assistant settings'}).click();
  await page.getByRole('button',{name:'Provider',exact:true}).click();
  await page.getByRole('option',{name:/LM Studio/}).click();
  const pick=page.getByRole('button',{name:'Local model',exact:true});
  const refresh=page.locator('#vezquill-assist-panel').getByRole('button',{name:'Refresh',exact:true});
  await pick.filter({hasText:'Text fixture'}).waitFor();
  await page.getByRole('button',{name:'Provider',exact:true}).click();
  running='';
  await page.getByRole('option',{name:/Ollama/}).click();
  await pick.filter({hasText:'Choose a model'}).waitFor();
  await page.getByRole('button',{name:'Provider',exact:true}).click();
  running='text-fixture';
  await page.getByRole('option',{name:/LM Studio/}).click();
  await pick.click();
  await page.getByRole('option',{name:/Vision fixture/}).click();
  const refreshed=page.waitForResponse(r=>r.url().includes('/api/ai/local?'));
  await refresh.click();
  await refreshed;
  await pick.filter({hasText:'Vision fixture'}).waitFor();
  // Configure timeout in Assistant settings (default 600 -> clear input without jumping to 0 -> custom 900)
  const timeoutBox=page.getByLabel('Request timeout in seconds');
  assert.equal(await timeoutBox.inputValue(),'600');
  await page.getByRole('button',{name:'20 min',exact:true}).click();
  assert.equal(await timeoutBox.inputValue(),'1200');
  await timeoutBox.fill('');
  assert.equal(await timeoutBox.inputValue(),'');
  await timeoutBox.fill('900');
  await page.getByRole('button',{name:'Save Provider Configuration'}).click();
  const input=page.getByRole('textbox',{name:'Message Vezquill Assist'});
  await input.waitFor();
  assert.equal(await page.getByRole('button',{name:'Attach reference image'}).isEnabled(),true);

  // Dispatch a native ClipboardEvent with fixture bytes; leave the user's OS clipboard untouched.
  await input.evaluate(async el=>{const canvas=document.createElement('canvas');canvas.width=16;canvas.height=8;canvas.getContext('2d').fillRect(0,0,16,8);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));const data=new DataTransfer();data.items.add(new File([blob],'private-original-name.png',{type:'image/png'}));el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));});
  await page.getByRole('img',{name:'Reference ready to send'}).waitFor();
  await input.fill('Explain this reference image.');
  await page.getByRole('button',{name:'Send message'}).click();
  await page.locator('.chat-markdown strong').waitFor();
  assert.equal(requests.length,1);
  assert.equal(requests[0].config.timeoutSeconds,900);
  assert.equal(requests[0].images.length,1);
  assert.equal(requests[0].images[0].name,'Reference image');
  assert.equal(requests[0].context.selectedText,undefined);
  assert.equal(requests[0].context.fullDocument,undefined);
  for(const selector of ['strong','em','u','ul','ol','pre code','.katex'])assert(await page.locator('.chat-markdown '+selector).count(),selector);
  assert.equal(await page.getByRole('button',{name:/Insert at Cursor|Preview in editor/}).count(),0,'Ask exposes no source-edit actions');

  await input.fill('Explain your previous answer more simply.');
  await page.getByRole('button',{name:'Send message'}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.chat-markdown strong').length>=2);
  assert.equal(requests[1].images.length,0);
  assert.equal(requests[1].history.length,2);
  assert.match(requests[1].history[1].content,/A formula/);

  // Test SSE streaming with reasoning preview
  scenario='sse';
  await input.fill('Stream a quick derivation.');
  await page.getByRole('button',{name:'Send message'}).click();
  await page.getByText('Streamed answer.').waitFor();
  await page.getByText(/Reasoning \(27 chars\)/).waitFor();

  // Test Stop button cancellation + Retry
  scenario='hang';
  await input.fill('Slow prompt to cancel.');
  await page.getByRole('button',{name:'Send message'}).click();
  const stopBtn=page.getByRole('button',{name:'Stop generation'});
  await stopBtn.waitFor();
  await stopBtn.click();
  await page.getByText('Generation stopped.').waitFor();

  scenario='timeout-error';
  await page.getByRole('button',{name:'Retry'}).last().click();
  await page.getByText(/Request timed out after 15 min/).waitFor();
  assert.equal(await page.getByText(/Check the local server address/).count(),0);

  scenario='sse';
  await page.getByRole('button',{name:'Retry'}).last().click();
  await page.waitForFunction(()=>document.body.innerText.split('Streamed answer.').length-1>=2);
  assert.equal(await page.getByText('Slow prompt to cancel.').count(),1,'Retry must not duplicate the user message');

  await page.getByRole('button',{name:'Assistant menu'}).click();
  await page.getByRole('menuitem',{name:'Assistant settings'}).click();
  const timeoutNumInput=page.locator('#vezquill-assist-panel input[type="number"]').first();
  const timeoutFont=await timeoutNumInput.evaluate(el=>getComputedStyle(el).fontFamily);
  assert(!timeoutFont.toLowerCase().includes('mono'),'Request timeout NumberStepper should use UI sans font, not mono: '+timeoutFont);
  const genBtn=page.getByRole('button',{name:'Generate',exact:true});
  assert.equal(await genBtn.isDisabled(),true,'Generate must stay disabled until Crawl4AI is configured');
  crawlInstalled=true;
  await page.getByRole('button',{name:'Crawl4AI setup guide'}).click();
  const guideDialog=page.getByRole('dialog',{name:'Crawl4AI Setup Guide'});
  await guideDialog.waitFor();
  await guideDialog.getByRole('button',{name:'Windows'}).click();
  const preScroll=await guideDialog.locator('.crawl-guide-block pre').first().evaluate(el=>({overflowY:getComputedStyle(el).overflowY,flexShrink:getComputedStyle(el.closest('.crawl-guide-block')).flexShrink}));
  assert.equal(preScroll.overflowY,'auto','Crawl4AI code blocks must scroll cleanly');
  assert.equal(preScroll.flexShrink,'0','Crawl4AI step blocks must not collapse vertically');
  await guideDialog.getByRole('button',{name:'Done'}).click();
  await guideDialog.waitFor({state:'hidden'});
  await page.waitForFunction(()=>!Array.from(document.querySelectorAll('#vezquill-assist-panel button')).find(b=>b.textContent?.trim()==='Generate')?.disabled);
  await genBtn.click();
  const tokenInput=page.getByLabel('Crawler access token');
  assert((await tokenInput.inputValue()).length>=24,'Generate token should create a 24+ char token');
  assert.equal(await tokenInput.getAttribute('type'),'text','Generate should reveal token for copying');
  await page.getByRole('button',{name:'Hide crawler token'}).click();
  assert.equal(await tokenInput.getAttribute('type'),'password');
  await page.getByRole('button',{name:'Show crawler token'}).click();
  assert.equal(await tokenInput.getAttribute('type'),'text');
  const urlTextarea=page.getByPlaceholder(/Leave blank for automatic query discovery/);
  const urlMetrics=await urlTextarea.evaluate(el=>({rows:el.getAttribute('rows'),scrollH:el.scrollHeight,clientH:el.clientHeight}));
  assert(Number(urlMetrics.rows)>=4&&urlMetrics.scrollH<=urlMetrics.clientH+2,'Optional source URLs textarea must show full placeholder without scrolling');
  await page.getByRole('button',{name:'Local model',exact:true}).click();
  await page.getByRole('option',{name:/Text fixture/}).click();
  await page.getByRole('button',{name:'Save Provider Configuration'}).click();
  assert.equal(await page.getByRole('button',{name:'Attach reference image'}).isDisabled(),true);
  // Use a real loopback HTTP connection so aborting only the browser fetch cannot pass.
  await page.getByRole('button',{name:'Assistant menu'}).click();
  await page.getByRole('menuitem',{name:'Assistant settings'}).click();
  await page.unroute('**/api/ai/local**');
  const endpoint=require('node:http').createServer();
  try {
    await new Promise(resolve=>endpoint.listen(0,'127.0.0.1',resolve));
    let closed=false,requests=0;
    endpoint.on('request',(_req,res)=>{requests++;res.on('close',()=>{closed=true;});});
    const waitFor=async condition=>{
      for(let i=0;i<100&&!condition();i++)await new Promise(resolve=>setTimeout(resolve,30));
      assert(condition(),'Timed out waiting for local model connection');
    };
    await page.getByLabel('Base URL / Endpoint').fill('http://127.0.0.1:'+endpoint.address().port+'/v1');
    await waitFor(()=>requests>0);
    await page.getByRole('button',{name:'Back to chat'}).click();
    await page.getByRole('button',{name:'Close Drawer'}).click();
    await waitFor(()=>closed);
    assert.equal(requests,1);
    console.log('PASS closing Assist disconnects the local provider during discovery');
  } finally { endpoint.closeAllConnections();endpoint.close(); }
  console.log('PASS timeout config, SSE streaming with reasoning, Stop/Retry without duplicate prompts, paste normalization, capability-gated images and Ask/Edit separation');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
