const assert=require('node:assert/strict');
const {chromium}=require(process.env.VEZQUILL_PLAYWRIGHT_PATH||'playwright');
const base=process.env.VEZQUILL_TEST_URL;
assert(process.env.VEZQUILL_TEST_DISPOSABLE==='yes'&&/^http:\/\/127\.0\.0\.1:\d+$/.test(base),'Use a disposable local installation with a fresh compiler.');
const source=String.raw`\documentclass{article}
\usepackage{amsmath,booktabs,multirow,geometry}
\geometry{margin=22mm}
\begin{document}
\section{Flux estimates}
\begin{tabular}{llr}
\toprule Region & Method & Flux\\
\midrule
\multirow{2}{*}{North} & Linear & 0.53\\
 & Cubic & 0.41\\
\bottomrule
\end{tabular}
\begin{align}
 Q &= \int_0^1 x^2\,dx\\
   &= \frac13
\end{align}
\end{document}`;
(async()=>{
 const b=await chromium.launch(),p=await b.newPage({viewport:{width:1600,height:1000}});
 p.setDefaultTimeout(30000);
 const operations=[];
 p.on('request',r=>{if(r.url().endsWith('/api/packages'))operations.push(r.postDataJSON().action);});
 p.on('pageerror',e=>console.log(e.message));
 let id;
 try{
   await p.goto(base);
   await p.getByRole('button',{name:'Settings',exact:true}).click();
   await p.getByLabel(/Ask before searching/).check();
   id=(await (await p.request.post(base+'/api/projects',{data:{name:'Flux '+Date.now(),files:{'main.tex':source}}})).json()).id;
   assert(id);
   await p.goto(base+'/vezquill/workbench?project='+id);
   await p.locator('.cm-content').waitFor();
   await p.getByRole('button',{name:'Compile document'}).first().click();
   const modal=p.locator('.package-recovery');
   await modal.waitFor();
   const names=['booktabs','multirow','geometry'];
   for(const name of names)assert((await modal.innerText()).includes(name+'.sty'));
   assert.deepEqual(operations,['check']);
   await modal.getByRole('button',{name:'Find packages'}).click();
   const approval=modal.getByRole('button',{name:/Install packages.*retry/i});
   await approval.waitFor();
   assert.equal(operations.includes('install'),false);
   const done=p.waitForResponse(r=>r.url().endsWith('/api/compile'),{timeout:240000});
   await approval.click();
   const pdf=await done;
   assert.equal(pdf.headers()['content-type'],'application/pdf');
   await p.locator('.pdf-page-card canvas').first().waitFor();
   assert.equal(operations.filter(op=>op==='install').length,1);
   console.log('PASS preflight, manual lookup, single approved group and rendered PDF',operations);
   await p.getByTitle('Set zoom percentage').click();
   const zoomDialog=p.getByRole('dialog',{name:'PDF zoom percentage'});
   await zoomDialog.waitFor();
   await zoomDialog.getByRole('spinbutton').fill('121');
   await zoomDialog.getByRole('button',{name:'Apply'}).click();
   await zoomDialog.waitFor({state:'hidden'});
   await p.getByText('121%',{exact:true}).waitFor();
   await p.locator('.pdf-page-card[data-rendered-scale="1.21"]').first().waitFor();
   await p.getByLabel('Highlight PDF changes').click();
   await p.locator('.cm-content').click();
   await p.keyboard.press('Control+Home');
   for(let n=0;n<5;n++)await p.keyboard.press('ArrowDown');
   await p.keyboard.insertText('Additional result. ');
   await p.getByRole('button',{name:'Compile document'}).first().click();
   await p.locator('.pdf-delta').first().waitFor();
   console.log('PASS precise zoom and visible changed PDF regions');
 }catch(error){console.log((await p.locator('body').innerText()).slice(-850));throw error;}
 finally{if(id)await p.request.delete(base+'/api/projects/'+id);await b.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
