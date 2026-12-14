const assert=require('node:assert/strict');
const {chromium}=require(process.env.VEZQUILL_PLAYWRIGHT_PATH||'playwright');
const {unzipSync}=require('fflate');
const base=process.env.VEZQUILL_TEST_URL||'http://127.0.0.1:2306';
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(base));
(async()=>{
 const browser=await chromium.launch(),p=await browser.newPage({viewport:{width:1580,height:950}});
 p.setDefaultTimeout(12000);
 const name='Study '+Date.now();
 const files={'main.tex':'\\documentclass{article}\n\\begin{document}\n\\section{Results}\nCNN and CNN models. \\cite{used} \\ref{absent}\n\\end{document}',
 'refs.bib':'@book{used,title={Study},author={Yu},year={2020}}\n@book{unused,title={More}}\n@book{unused,title={Copy}}','local.sty':'% style','fig.png':'data:image/png;base64,AQID'};
 const ids=[];
 const button=(name,scope=p)=>scope.getByRole('button',{name,exact:true});
 try{
   await p.addInitScript(()=>{window.showDirectoryPicker=()=>navigator.storage.getDirectory();
     const schedule=window.setInterval.bind(window);
     window.setInterval=(callback,ms,...args)=>{if(ms===3600000)window.runBackup=callback;return schedule(callback,ms,...args);};});
   await p.goto(base);
   const created=await(await p.request.post(base+'/api/projects',{data:{name,files}})).json();
   assert(created.id);const id=created.id;ids.push(id);
   const project=base+'/api/projects/'+id;
   assert((await p.request.post(project+'/snapshots',{data:{type:'manual',name:'First',files,activeFile:'main.tex'}})).ok());
   await p.reload();
   const card=p.locator('article').filter({has:p.getByText(name,{exact:true})});
   await card.getByText('Organize paper').click();
   await card.getByLabel('Folder').fill('Lab');await card.getByLabel(/Tags separated/).fill('notes, paper');
   await button('Save organization',card).click();
   await card.getByText(/Lab.*notes/).waitFor();
   await card.getByRole('button',{name:/Favorite/}).click();
   await card.locator('button[aria-pressed=true]').waitFor();
   await button('Favorites').click();
   await button('Archive',card).click();await card.waitFor({state:'hidden'});
   await button('Archived').click();await button('Unarchive',card).click();await card.waitFor({state:'hidden'});
   await button('Recent').click();
   await button('Duplicate',card).click();
   const copy=p.getByText(name+' (copy)',{exact:true});await copy.waitFor();
   const library=await(await p.request.get(base+'/api/library')).json();
   const second=library.projects.find(p=>p.name===name+' (copy)').id;ids.push(second);
   const duplicate=await(await p.request.get(base+'/api/projects/'+second)).json();
   assert.deepEqual(duplicate.project.files,files);
   if(!await button('Move to recycle bin',card).isVisible())await card.getByText('Organize paper').click();
   p.once('dialog',d=>d.accept());
   await button('Move to recycle bin',card).click();await card.waitFor({state:'hidden'});
   await button('Recycle bin').click();
   await p.locator('.paper-library p').filter({hasText:name}).getByText('Restore').click();
   await card.waitFor();
   assert.deepEqual((await(await p.request.get(project)).json()).project.files,files);
   assert.match(await(await p.request.get(project+'/snapshots')).text(),/First/);
   await p.getByText('Scheduled ZIP backups').click();
   await button('Choose folder and start').click();
   await p.getByText(/Saved \d+ source ZIPs/).waitFor();
   const data=await p.evaluate(async id=>{
     const root=await navigator.storage.getDirectory();
     for await(const [,folder] of root.entries()){
       const file=await(await folder.getFileHandle(id+'.zip')).getFile();
       return [...new Uint8Array(await file.arrayBuffer())];
     }
   },id);
   const contents=unzipSync(Uint8Array.from(data));
   assert.deepEqual(Object.keys(contents).sort(),Object.keys(files).sort());
   assert.deepEqual([...contents['fig.png']],[1,2,3]);
   await card.getByText(name,{exact:true}).click();
   await p.locator('.cm-content').waitFor();
   await p.evaluate(()=>window.runBackup());
   await p.waitForFunction(async id=>{
     const root=await navigator.storage.getDirectory();
     let copies=0;
     for await(const folder of root.values()){
       try{const f=await(await folder.getFileHandle(id+'.zip')).getFile();if(f.size)copies++;}catch{/* Pending write */}
     }
     return copies===2;
   },id);
   await p.goBack();await p.getByText('Scheduled ZIP backups').click();await button('Stop schedule').click();
   console.log('PASS labels, favorites, archive, duplicate, recovery with snapshots and source ZIP including styles and image bytes');
   await p.goto(base+'/vezquill?project='+id);
   await p.locator('.cm-content').waitFor();
   await p.locator('.tools-menu summary').click();await button('Paper tools').click();
   const panel=p.getByRole('dialog',{name:'Paper tools'});
   for(const text of [/Duplicate citation key/,/Possibly unused citation/,/absent.*not found/])await panel.getByText(text).first().waitFor();
   await button('Words',panel).click();await panel.getByText(/Results.*words/).waitFor();
   await button('Glossary',panel).click();await panel.getByText(/CNN.*2 uses/).waitFor();
   await button('Snippets',panel).click();
   await panel.getByLabel('Name',{exact:true}).fill('Saved idea');
   await panel.getByLabel('Reusable source').fill('Test snippet');
   await button('Save reusable source',panel).click();await panel.getByText(/Insert.*Saved idea/).waitFor();
   await button('Citations',panel).click();
   await panel.getByLabel('Find reference').fill('Yu');await panel.getByText(/Yu.*2020/).waitFor();
   await panel.getByLabel('BibTeX entry').fill('@book{used,title={Oops}}');
   await button('Add to bibliography',panel).click();await panel.getByText(/already exists/).waitFor();
   await panel.getByLabel('BibTeX entry').fill('@book{newkey,title={Research}}');
   await p.route('**/api/doi',route=>route.fulfill({json:{ok:true,bib:'@book{newkey,title={Research via DOI}}'}}));
   await panel.getByLabel('DOI',{exact:true}).fill('10.1038/nature12373');
   await button('Look up DOI online',panel).click();
   await p.waitForFunction(()=>document.querySelector('[aria-label="BibTeX entry"]')?.value.includes('via DOI'));
   const save=p.waitForResponse(r=>r.request().method()==='PUT'&&r.url()===project);
   await button('Add to bibliography',panel).click();
   assert((await save).ok());
   assert.match((await(await p.request.get(project)).json()).project.files['refs.bib'],/via DOI/);
   console.log('PASS academic checks, words, glossary, snippets, citation search, duplicate prevention and DOI review with fixture');
 }finally{
   for(const id of ids)await p.request.delete(base+'/api/projects/'+id);
   await browser.close();
 }
})().catch(e=>{console.error(e);process.exitCode=1});
