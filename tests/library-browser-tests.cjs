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
   const openAllDocs=async()=>{await button('Documents').first().click();await button('All papers',p.locator('.documents nav')).click();};
   const openBackupsModal=async()=>{await p.locator('nav[aria-label="Workspace dock"] .dock-btn[aria-expanded]').nth(1).click();await p.getByRole('button',{name:/Backups & packages/}).click();};
   assert((await p.request.post(project+'/snapshots',{data:{type:'manual',name:'First',files,activeFile:'main.tex'}})).ok());
   await p.reload();
   await openAllDocs();

   // Verify clear separation between left sidebar and main documents pane
   const navBox=await p.locator('.documents nav').boundingBox();
   const paneBox=await p.locator('.documents .paper-library').boundingBox();
   assert(navBox&&paneBox&&paneBox.x- (navBox.x+navBox.width)>=12,'Expected clear visual gap between sidebar and main documents pane');

   const docs=p.locator('.documents');
   const card=docs.locator('article').filter({has:p.getByText(name,{exact:true})});
   const action=async label=>{await button('Actions for '+name,docs).click();await p.locator('.doc-menu').getByText(label,{exact:true}).click();};
   await action('Organize paper');
   await card.getByLabel('Folder').fill('Lab');await card.getByLabel(/Tags separated/).fill('notes, paper');
   await button('Save organization',card).click();
   await card.getByText(/Lab.*notes/).waitFor();
   await action('☆ Favorite');
   await card.locator('.lucide-star').waitFor();
   await button('Favorites',docs).click();
   await action('Archive');await card.waitFor({state:'hidden'});
   await button('Archived',docs).click();await action('Unarchive');await card.waitFor({state:'hidden'});
   await button('Recent',docs).click();
   await action('Duplicate');
   const copy=p.locator('.doc-list').getByText(name+' (copy)',{exact:true});await copy.waitFor();
   const library=await(await p.request.get(base+'/api/library')).json();
   const second=library.projects.find(p=>p.name===name+' (copy)').id;ids.push(second);
   const duplicate=await(await p.request.get(base+'/api/projects/'+second)).json();
   assert.deepEqual(duplicate.project.files,files);
   await action('Move to recycle bin');
   const confirmRecycle1=p.locator('dialog.app-dialog[open]');
   await confirmRecycle1.waitFor();
   await confirmRecycle1.getByRole('button',{name:'Move to bin',exact:true}).click();
   await card.waitFor({state:'hidden'});
   await button('Recycle bin',docs).click();
   await button('Restore',card).click();
   await card.waitFor();
   assert.deepEqual((await(await p.request.get(project)).json()).project.files,files);
   assert.match(await(await p.request.get(project+'/snapshots')).text(),/First/);
   await button('New folder').click();
   const folder='Folder '+Date.now();
   await p.getByLabel('New folder name').fill(folder);
   await button('Create folder').click();
   const nav=p.locator('.documents nav');
   // Finder-style folder item appears in main .doc-list as well as sidebar
   await p.locator('.doc-list .doc-folder-item').filter({hasText:folder}).waitFor();
   await card.dragTo(button(folder,nav));
   await card.getByText(new RegExp(folder)).waitFor();
   await button(folder,nav).click();
   await button('New folder').click();
   await p.getByLabel('New folder name').fill('Subfolder');
   await button('Create folder').click();
   await button('Subfolder',nav).waitFor();
   await p.locator('.doc-list .doc-folder-item').filter({hasText:'Subfolder'}).waitFor();

   // Folder right-click & ... context menu (rename, color, move, delete & restore non-empty folder)
   const subRow=p.locator('.doc-list .doc-folder-item').filter({hasText:'Subfolder'});
   await subRow.click({button:'right'});
   await p.locator('.doc-menu').getByText('Rename',{exact:true}).click();
   await p.getByLabel('Rename folder').fill('Subfolder Renamed');
   await button('Save name',p.locator('.doc-inline-form')).click();
   await button('Subfolder Renamed',nav).waitFor();

   await button('Folder actions for '+folder+'/Subfolder Renamed',nav).click();
   await p.locator('.doc-menu').getByRole('button',{name:'Color #80b5ed'}).click();
   await button('All papers',nav).click();

   // Test folder deletion with full OS Recycle Bin fidelity (and Default Workspace safety)
   const defaultCard=p.locator('.documents article').filter({has:p.getByText('Default Workspace',{exact:true})});
   await defaultCard.dragTo(button(folder,nav));
   await defaultCard.getByText(new RegExp(folder)).waitFor();
   const folderCard=p.locator('.doc-list .doc-folder-item').filter({hasText:folder});
   await button('Actions for folder '+folder,folderCard).click();
   await p.locator('.doc-menu').getByText('Delete folder',{exact:true}).click();
   const confirmDelFolder=p.locator('dialog.app-dialog[open]');
   await confirmDelFolder.waitFor();
   await confirmDelFolder.getByRole('button',{name:'Move to bin',exact:true}).click();
   await folderCard.waitFor({state:'hidden'});
   // Default Workspace must stay active in parent (All papers), never recycled!
   await defaultCard.waitFor();
   await button('Recycle bin',nav).click();
   const binFolder=p.locator('.doc-list .doc-folder-item').filter({hasText:folder});
   await binFolder.waitFor();
   // Check styled Empty recycle bin & Restore buttons
   const emptyBtn=button('Empty recycle bin');
   await emptyBtn.waitFor();
   const emptyBtnStyle=await emptyBtn.evaluate(el=>({border:getComputedStyle(el).borderTopWidth,bg:getComputedStyle(el).backgroundColor}));
   assert(parseFloat(emptyBtnStyle.border)>=1 && emptyBtnStyle.bg!=='rgba(0, 0, 0, 0)','Empty recycle bin button must be styled');
   await button('Restore',binFolder).click();
   await card.waitFor();
   await card.getByText(new RegExp(folder)).waitFor();
   await button('Subfolder Renamed',nav).waitFor();

   // Removing an empty folder whose previous paper is in the Recycle Bin must succeed
   const emptyDir='EmptyDir '+Date.now();
   await button('New folder').click();
   await p.getByLabel('New folder name').fill(emptyDir);
   await button('Create folder').click();
   const disposable=await(await p.request.post(base+'/api/projects',{data:{name:'BinBlocker '+Date.now(),files:{'main.tex':'\\documentclass{article}\\begin{document}x\\end{document}'}}})).json();
   ids.push(disposable.id);
   assert((await p.request.post(base+'/api/library',{data:{action:'organize',id:disposable.id,settings:{folder:emptyDir,tags:[],favorite:false,archived:false}}})).ok());
   assert((await p.request.post(base+'/api/library',{data:{action:'recycle',id:disposable.id}})).ok());
   const removeEmptyRes=await p.request.post(base+'/api/library',{data:{action:'removeFolder',name:emptyDir,color:'#efb96f'}});
   assert.equal(removeEmptyRes.status(),200,'Recycled papers must not block removeFolder on an empty active folder');

   // Verify archived-only folder summary & Move to... on isolated single root folder
   const archDir='ArchDir '+Date.now();
   const archPaper=await(await p.request.post(base+'/api/projects',{data:{name:'ArchPaper '+Date.now(),files:{'main.tex':'\\documentclass{article}\\begin{document}a\\end{document}'}}})).json();
   ids.push(archPaper.id);
   assert((await p.request.post(base+'/api/library',{data:{action:'folder',name:archDir,color:'#efb96f'}})).ok());
   assert((await p.request.post(base+'/api/library',{data:{action:'organize',id:archPaper.id,settings:{folder:archDir,tags:[],favorite:false,archived:true}}})).ok());
   await p.reload();
   await openAllDocs();
   await p.locator('.doc-list .doc-folder-item').filter({hasText:archDir}).getByText(/1 archived/).waitFor();
   await button('Actions for folder '+archDir,p.locator('.doc-list .doc-folder-item').filter({hasText:archDir})).click();
   await p.locator('.doc-menu').getByText('Delete folder',{exact:true}).click();
   const confirmDelArch=p.locator('dialog.app-dialog[open]');
   await confirmDelArch.waitFor();
   await confirmDelArch.getByRole('button',{name:'Move to bin',exact:true}).click();
   await p.locator('.doc-list .doc-folder-item').filter({hasText:archDir}).waitFor({state:'hidden'});
   await p.request.post(base+'/api/library',{data:{action:'emptyBin',confirm:true}});
   await p.reload();
   await openAllDocs();

   // Verify Small grid defaults (Build 8 Finder default) even if legacy vezquill-grid='yes' is present without vezquill-finder-view
   await p.evaluate(()=>{localStorage.removeItem('vezquill-finder-view');localStorage.setItem('vezquill-grid','yes');});
   await p.reload();
   await openAllDocs();
   await p.locator('.doc-list.tiles-small').waitFor();

   // Verify zero item checkboxes & test square-outer/circle-inner FolderColorPicker (HEX/RGB/HSL) + Finder view modes + Sort by + empty-canvas menu
   assert.equal(await p.locator('.doc-list input[type="checkbox"]').count(),0,'Finder items must not render legacy checkboxes');
   await button('New folder').click();
   const newFolderForm=p.locator('.doc-inline-form');
   const colorTrigger=newFolderForm.getByRole('button',{name:'New folder color'});
   const colorShape=await colorTrigger.evaluate(el=>{
     const r=el.getBoundingClientRect();
     const sw=el.querySelector('.vq-color-trigger-swatch')?.getBoundingClientRect();
     const swBr=el.querySelector('.vq-color-trigger-swatch')?parseFloat(getComputedStyle(el.querySelector('.vq-color-trigger-swatch')).borderRadius):0;
     return {w:r.width,h:r.height,swW:sw?.width||0,swH:sw?.height||0,swBr};
   });
   assert(Math.abs(colorShape.w-colorShape.h)<=1.5,'Color trigger outer border must stay square: '+JSON.stringify(colorShape));
   assert(Math.abs(colorShape.swW-colorShape.swH)<=1.5&&colorShape.swBr>=99,'Color swatch inside square border must stay a full circle: '+JSON.stringify(colorShape));
   await colorTrigger.click();
   const colorPop=p.locator('.vq-color-popover');
   await colorPop.waitFor();
   await colorPop.getByLabel('Hex color code').fill('#91bca4');
   await colorPop.getByRole('tab',{name:'RGB',exact:true}).click();
   assert.equal(await colorPop.getByLabel('RGB R').inputValue(),'145');
   assert.equal(await colorPop.getByLabel('RGB G').inputValue(),'188');
   assert.equal(await colorPop.getByLabel('RGB B').inputValue(),'164');
   await colorPop.getByRole('tab',{name:'HSL',exact:true}).click();
   await colorPop.getByLabel('HSL H').waitFor();
   await colorPop.getByRole('button',{name:'Done'}).click();
   await colorPop.waitFor({state:'hidden'});
   await button('Cancel',newFolderForm).click();

   await button('Small grid').click();
   await p.locator('.doc-list.tiles-small').waitFor();
   await button('Large grid').click();
   await p.locator('.doc-list.tiles-large').waitFor();
   await button('Medium grid').click();
   await p.locator('.doc-list.tiles-medium').waitFor();
   await p.reload();
   await openAllDocs();
   await p.locator('.doc-list.tiles-medium').waitFor();
   await button('Sort descending').click();
   await button('Sort ascending').waitFor();
   await button('Sort ascending').click();
   await button('List view').click();
   await p.locator('.doc-list:not(.tiles)').waitFor();
   // Verify empty-canvas right-click opens Finder background menu (not Chrome default menu)
   const emptyPt=await p.evaluate(()=>{
     const pane=document.querySelector('.doc-pane');
     const pr=pane.getBoundingClientRect();
     const candidates=[];
     const lastItem=pane.querySelector('.doc-list > :last-child');
     if(lastItem){
       const lr=lastItem.getBoundingClientRect();
       if(lr.bottom+16<pr.bottom-8) candidates.push([pr.left+pr.width/2, lr.bottom+16]);
     }
     candidates.push([pr.right-28, pr.bottom-20]);
     const crumbs=pane.querySelector('.doc-breadcrumbs');
     const sorts=pane.querySelector('.doc-sort-controls');
     if(crumbs&&sorts){
       const cr=crumbs.getBoundingClientRect(), sr=sorts.getBoundingClientRect();
       if(sr.left-cr.right>20) candidates.push([(cr.right+sr.left)/2, cr.top+cr.height/2]);
     }
     for(const [x,y] of candidates){
       const el=document.elementFromPoint(x,y);
       if(el&&pane.contains(el)&&!el.closest('[data-finder-item], button, a, input, .doc-menu')) return {x,y,tag:el.tagName,cls:el.className};
     }
     return null;
   });
   assert(emptyPt,'Expected an empty canvas area inside .doc-pane');
   await p.mouse.click(emptyPt.x,emptyPt.y,{button:'right'});
   await p.locator('.doc-menu').getByText('View: Medium grid').waitFor();
   await p.keyboard.press('Escape');
   // Verify single click selects item & right-click menu works cleanly
   await card.click();
   assert.equal(await card.getAttribute('aria-selected'),'true','Single click selects paper in Finder');
   await card.click({button:'right'});
   await p.locator('.doc-menu').getByText('Rename').click();
   await p.getByLabel('Paper title').fill(name+' new');
   await button('Save',p.locator('.doc-list')).click();
   await p.locator('.doc-list').getByText(name+' new',{exact:true}).waitFor();
   await button('All papers',nav).click();
   await button('Actions for '+name+' (copy)').click();
   await p.locator('.doc-menu').getByText('Duplicate').click();
   await p.locator('.doc-list').getByText(name+' (copy 2)',{exact:true}).waitFor();
   const extra=(await(await p.request.get(base+'/api/library')).json()).projects.find(t=>t.name===name+' (copy 2)').id;
   ids.push(extra);
   const denied=await p.request.post(base+'/api/library',{data:{action:'purge',id:extra,confirm:true}});
   assert.equal(denied.status(),400);
   // Desktop Finder multi-select (single click + Ctrl/Cmd+click) without item checkboxes
   const modKey=process.platform==='darwin'?'Meta':'Control';
   const copy1Card=p.locator('.doc-list article').filter({hasText:name+' (copy)'}).first();
   const copy2Card=p.locator('.doc-list article').filter({hasText:name+' (copy 2)'}).first();
   await copy1Card.click();
   await p.keyboard.down(modKey);
   await copy2Card.click();
   await p.keyboard.up(modKey);
   assert.equal(await copy1Card.getAttribute('aria-selected'),'true');
   assert.equal(await copy2Card.getAttribute('aria-selected'),'true');
   // Verify Folders on top button toggle highlight + Move to inline alignment
   const foldersTopBtn=button('Folders on top');
   assert.equal(await foldersTopBtn.getAttribute('aria-pressed'),'true','Folders on top button defaults highlighted');
   const actionBarCheck=await p.evaluate(()=>{
     const btn=Array.from(document.querySelectorAll('.doc-topbar button')).find(el=>el.textContent?.includes('Folders on top'));
     const moveLabel=document.querySelector('.doc-actions .custom-select-label');
     const moveTrig=document.querySelector('.doc-actions .custom-select-trigger');
     if(!btn||!moveLabel||!moveTrig)return null;
     const lr=moveLabel.getBoundingClientRect(), tr=moveTrig.getBoundingClientRect();
     return {
       btnBg:getComputedStyle(btn).backgroundColor,
       btnBorder:getComputedStyle(btn).borderRadius,
       moveRowDiff:Math.abs((lr.top+lr.height/2)-(tr.top+tr.height/2)),
       sameRow:lr.left<tr.left,
     };
   });
   assert(actionBarCheck&&actionBarCheck.sameRow&&actionBarCheck.moveRowDiff<4,'Move to label must align inline left of Choose folder trigger: '+JSON.stringify(actionBarCheck));
   assert(parseFloat(actionBarCheck.btnBorder)>=6&&actionBarCheck.btnBg!=='rgba(0, 0, 0, 0)','Folders on top button needs rounded highlighted state');
   await foldersTopBtn.click();
   assert.equal(await foldersTopBtn.getAttribute('aria-pressed'),'false');
   await foldersTopBtn.click();
   assert.equal(await foldersTopBtn.getAttribute('aria-pressed'),'true');
   await button('Move to recycle bin').click();
   const confirmRecycleSel=p.locator('dialog.app-dialog[open]');
   await confirmRecycleSel.waitFor();
   await confirmRecycleSel.getByRole('button',{name:'Move to bin',exact:true}).click();
   await button('Undo').waitFor();
   await button('Recycle bin',nav).click();
   const deleted=p.locator('.doc-list article').filter({hasText:name+' (copy 2)'});
   await deleted.waitFor();
   await button('Delete permanently',deleted).click();
   const confirmPurgeSel=p.locator('dialog.app-dialog[open]');
   await confirmPurgeSel.waitFor();
   await confirmPurgeSel.getByRole('button',{name:'Delete permanently',exact:true}).click();
   await deleted.waitFor({state:'hidden'});
   assert(!(await(await p.request.get(base+'/api/library')).json()).trash.some(t=>t.id===extra));
   await button('Close documents').click();
   await openBackupsModal();
   await p.getByText('Scheduled ZIP backups').click();
   await button('Choose folder and start').click();
   await p.getByText(/Saved \d+ source ZIPs/).waitFor();
   await button('Done').click();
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
   await p.locator('.paper-tile').filter({hasText:name+' new'}).locator('.paper-open-btn').click();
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
   await p.goBack();await openBackupsModal();await p.getByText('Scheduled ZIP backups').click();await button('Stop schedule').click();await button('Done').click();
   console.log('PASS Finder folders, folder recycle/restore, layout separation, styled bin buttons, labels, favorites, archive, duplicate, recovery with snapshots and source ZIP');
   const startupSystem=p.waitForResponse(r=>r.url()===base+'/api/system'&&r.request().method()==='GET');
   await p.goto(base+'/vezquill/workbench?project='+id);
   await p.locator('.cm-content').waitFor();
   const systemInfo=await(await startupSystem).json();
   const welcomeDialog=p.getByRole('dialog',{name:'Welcome to Vezquill'});
   if(!systemInfo.setupAcknowledged){
     await welcomeDialog.waitFor({state:'visible'});
     await p.getByRole('button',{name:'Continue editing only'}).click();
     await welcomeDialog.waitFor({state:'hidden'});
   }else{
     assert.equal(await welcomeDialog.count(),0,'Returning profile must not show Welcome dialog');
   }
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
   // Ensure folder & recycled projects created during test are cleaned up
   try{
     await p.request.post(base+'/api/library',{data:{action:'emptyBin',confirm:true}});
     const finalLib=await(await p.request.get(base+'/api/library')).json();
     for(const f of (finalLib.folders||[]).map(x=>x[0]).filter(n=>n.startsWith('Folder ')||n.startsWith('EmptyDir ')||n==='Lab')){
       await p.request.post(base+'/api/library',{data:{action:'recycleFolder',name:f}});
     }
     await p.request.post(base+'/api/library',{data:{action:'emptyBin',confirm:true}});
   }catch{}
   for(const id of ids)await p.request.delete(base+'/api/projects/'+id);
   await browser.close();
 }
})().catch(e=>{console.error(e);process.exitCode=1});
