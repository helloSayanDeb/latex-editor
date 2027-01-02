'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ExternalLink, BookOpen, RefreshCw } from 'lucide-react';
import { Checkbox } from '../Checkbox';
import { Dropdown } from '../Dropdown';
import { useAppDialog } from '../AppDialog';
import { useBackdropDismiss } from '../modals/usePanelFocus';
import { Crawl4AIGuideModal } from '../modals/Crawl4AIGuideModal';
import { ModalWindowControls } from '../modals/ModalWindowControls';
import { parseReview, type ReviewProvider, type ReviewReport, type ReviewSource } from '@/lib/paper-review';
import { preferredLocalModel } from '@/lib/ai-images';
import type { AIConfig } from '@/lib/ai-providers';
import { DEFAULT_AI_TIMEOUT_SECONDS, classifyAIError, formatAITimeout, normalizeAITimeout } from '@/lib/ai-providers';
import { getSessionCrawlerConfig, isManagedPrivateEndpoint, setSessionCrawlerConfig, subscribeSessionCrawlerConfig } from '@/lib/crawler-session';
import { getLiveStatusSnapshot, refreshCrawl4AIStatus, startLiveStatusPolling, subscribeLiveStatus, updateCrawl4AIStatusOptimistic, type LiveCrawl4AIStatus } from '@/lib/live-status';
import { readPreference } from '@/lib/preferences';
import { ReviewNotebook } from './ReviewNotebook';
import type { SavedPaperReview } from '@/lib/review-store';
import { safeExternalUrl } from '@/lib/security';
import { MAX_SOURCE_URLS, parseSourceUrlList } from '@/lib/local-web-hub';
const MAX_CRAWLER_URLS = MAX_SOURCE_URLS;
const providers=[{value:'lmstudio',label:'LM Studio'},{value:'ollama',label:'Ollama'},{value:'openrouter',label:'OpenRouter'},{value:'gemini',label:'Google Gemini'},{value:'openai',label:'OpenAI Responses'},{value:'anthropic',label:'Anthropic Claude'},{value:'claude',label:'Claude (legacy)'}];
export function PaperReviewPanel({ open, onClose, files, activeFile, currentProvider, currentModel, currentBaseUrl, timeoutSeconds: propTimeoutSeconds, getConfig, onJump, projectId, cursorLine, applySavedEdit }: {
  open: boolean; onClose: () => void; files: Record<string,string>; activeFile: string; currentProvider: AIConfig['provider']; currentModel: string; currentBaseUrl: string;
  timeoutSeconds?: number;
  getConfig: () => Promise<AIConfig>; onJump: (file:string,line:number) => void;
  projectId: string; cursorLine: number;
  applySavedEdit: (file: string, search: string, replace: string) => void;
}) {
  const [provider,setProvider]=useState<ReviewProvider>(currentProvider),[model,setModel]=useState(currentModel),[baseUrl,setBaseUrl]=useState(currentBaseUrl),[apiKey,setApiKey]=useState('');
  const [selected,setSelected]=useState<string[]>([activeFile]),[consent,setConsent]=useState(false),[web,setWeb]=useState(false);
  const [approvedScope,setApprovedScope]=useState('');
  const [expanded,setExpanded]=useState(false);
  const [endpoint,setEndpoint]=useState(()=>{
    const sessionEndpoint = getSessionCrawlerConfig().endpoint;
    if (sessionEndpoint) return sessionEndpoint;
    try {
      const saved = JSON.parse(readPreference('vezquill_ai_config') || '{}') as { crawlerEndpoint?: unknown };
      if (typeof saved.crawlerEndpoint === 'string' && saved.crawlerEndpoint.trim()) return saved.crawlerEndpoint.trim();
    } catch {}
    return 'http://127.0.0.1:8769';
  });
  const [token,setToken]=useState(()=>getSessionCrawlerConfig().token),[urls,setUrls]=useState(''),[searchQuery,setSearchQuery]=useState('');
  const [liveCrawl4AI,setLiveCrawl4AI]=useState<LiveCrawl4AIStatus>(()=>getLiveStatusSnapshot().crawl4ai);
  useEffect(()=>{
    if(!open)return;
    const unsub=subscribeLiveStatus(next=>setLiveCrawl4AI(next.crawl4ai));
    const stopPoll=startLiveStatusPolling();
    void refreshCrawl4AIStatus({force:true});
    return ()=>{unsub();stopPoll();};
  },[open]);
  const [report,setReport]=useState<ReviewReport|null>(null),[snapshot,setSnapshot]=useState<ReviewSource[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[models,setModels]=useState<{value:string;label:string}[]>([]),[importText,setImportText]=useState('');
  const [modelError,setModelError]=useState('');
  const [tab,setTab]=useState<'review'|'notes'>('review');
  const [savedReports,setSavedReports]=useState<SavedPaperReview[]>([]),[severity,setSeverity]=useState('all'),[category,setCategory]=useState('all');
  const [crawlGuideOpen,setCrawlGuideOpen]=useState(false);
  const [reviewDirty,setReviewDirty]=useState(false);
  const [notesDirty,setNotesDirty]=useState(false);
  const [confirming,setConfirming]=useState(false);
  const savedURL='/api/projects/'+encodeURIComponent(projectId)+'/reviews';
  useEffect(()=>{
    return subscribeSessionCrawlerConfig(cfg => {
      if (cfg.endpoint) setEndpoint(cfg.endpoint);
      setToken(cfg.token);
    });
  },[]);
  useEffect(()=>{if(!open)return;const abort=new AbortController();fetch(savedURL,{signal:abort.signal}).then(async response=>{const value=await response.json();if(!response.ok)throw new Error(value.error);setSavedReports(value.reports||[]);}).catch(problem=>{if(!abort.signal.aborted)setError(problem.message);});return()=>abort.abort();},[open,savedURL]);
  async function storeReport(action:'save-report'|'delete-report',id?:string) {
    setBusy(true);setError('');
    try{const current=await fetch(savedURL).then(response=>response.json());const response=await fetch(savedURL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id,revision:current.revision,...(action==='save-report'?{report,sources:snapshot}:{})})});const value=await response.json();if(!response.ok)throw new Error(value.error);setSavedReports(value.reports||[]);setStatus(action==='save-report'?'Report and approved source snapshot saved locally.':'Saved report deleted.');}
    catch(problem){setError((problem as Error).message);}finally{setBusy(false);}
  }
  const controller=useRef<AbortController|null>(null),epoch=useRef(0),root=useRef<HTMLElement>(null);
  const {ask,choose,dialog,isOpen:dialogOpen}=useAppDialog();
  const local=provider==='lmstudio'||provider==='ollama';
  const scope=selected.filter(file=>files[file]!==undefined&&file.endsWith('.tex')&&!files[file].startsWith('data:')).map(file=>({file,text:files[file]}));
  const count=scope.reduce((total,source)=>total+source.text.length,0);
  const approvalKey=JSON.stringify({provider,baseUrl:local?baseUrl:'',scope});
  const sharingApproved=consent&&approvedScope===approvalKey;
  useEffect(()=>{
    if(!open)return;
    const previous=document.activeElement as HTMLElement|null;
    root.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return ()=>{controller.current?.abort();if(previous?.isConnected)previous.focus();};
  },[open]);
  useEffect(()=>{
    if(!open||!local)return;
    const abort=new AbortController();
    const timer=setTimeout(()=>{fetch(`/api/ai/local?provider=${provider}&baseUrl=${encodeURIComponent(baseUrl)}`,{signal:abort.signal}).then(async response=>{const result=await response.json();if(!response.ok)throw new Error(result.error||'Local model discovery failed.');return result;}).then(result=>{if(!abort.signal.aborted){setModel(current=>preferredLocalModel(current,result.models||[],result.modelDetails));setModels((result.models||[]).map((id:string)=>({value:id,label:id})));setModelError('');}}).catch(problem=>{if(!abort.signal.aborted)setModelError(problem.message);});},300);
    return ()=>{clearTimeout(timer);abort.abort();};
  },[open,local,provider,baseUrl]);
  const cancel=()=>{epoch.current++;controller.current?.abort();setBusy(false);setStatus('Cancelled. No source edits were made.');};
  const attemptClose = async () => {
    if (busy) {
      cancel();
      return;
    }
    if (confirming || crawlGuideOpen || dialogOpen) return;
    if (!reviewDirty && !notesDirty) {
      onClose();
      return;
    }
    setConfirming(true);
    try {
      const choice = await choose({
        title: 'Discard unsaved review draft?',
        message: notesDirty
          ? 'You have an unsaved note or reply draft in Persistent notes. Discard it and close?'
          : 'You have unsubmitted changes in Paper review. Discard them and close?',
        choices: [
          { id: 'cancel', label: 'Keep editing', variant: 'secondary' },
          { id: 'discard', label: 'Discard', variant: 'danger' },
        ],
      });
      if (choice === 'discard') {
        setReviewDirty(false);
        setNotesDirty(false);
        setUrls('');
        setSearchQuery('');
        setImportText('');
        onClose();
      }
    } finally {
      setConfirming(false);
    }
  };
  const backdropDismiss = useBackdropDismiss(() => { void attemptClose(); }, busy || confirming || crawlGuideOpen || dialogOpen);
  async function review() {
    const revision=++epoch.current;controller.current?.abort();const abort=new AbortController();controller.current=abort;
    setBusy(true);setReviewDirty(false);setError('');setReport(null);setSnapshot([]);setStatus(web?'Reviewing with explicitly enabled research…':'Reviewing approved source without web research…');
    let activeTimeout=normalizeAITimeout(propTimeoutSeconds);
    try {
      if(propTimeoutSeconds===undefined){
        try{
          const saved=JSON.parse(readPreference('vezquill_ai_config')||'{}');
          if(saved.timeoutSeconds!==undefined)activeTimeout=normalizeAITimeout(saved.timeoutSeconds);
        }catch{}
      }
      let key=apiKey;
      const assistCfg=await getConfig().catch(()=>null);
      if(assistCfg?.timeoutSeconds!==undefined&&propTimeoutSeconds===undefined)activeTimeout=normalizeAITimeout(assistCfg.timeoutSeconds);
      if(!local&&!key&&provider===currentProvider)key=assistCfg?.apiKey||'';
      const parsedUrls=local&&web?parseSourceUrlList(urls):[];
      if(parsedUrls.length>MAX_CRAWLER_URLS){
        throw new Error(`Use up to ${MAX_CRAWLER_URLS} public HTTPS source URLs.`);
      }
      const trimmedQuery=local&&web?searchQuery.trim():'';
      const response=await fetch('/api/review',{method:'POST',signal:abort.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({config:{provider,model,baseUrl:local?baseUrl:undefined,apiKey:local?undefined:key,timeoutSeconds:activeTimeout},sources:scope,consent:sharingApproved,web,urls:parsedUrls,searchQuery:trimmedQuery||undefined,crawler:local&&web?{endpoint,token}:undefined})});
      const result=await response.json();if(!response.ok)throw new Error(result.error||'Review failed.');
      if(epoch.current!==revision||abort.signal.aborted)return;
      setReport(result);setSnapshot(scope.map(source=>({...source})));setStatus(result.researchUsed?(result.evidence.length?'Review complete. Retrieved sources are listed below; findings still require author verification.':'The research tool ran but returned no usable sources. External claims remain unverified.'):web?'Review complete, but no retrieved research sources were recorded. Treat external claims as unverified.':'Source-only review complete. No web research was requested.');
    }catch(problem){if(epoch.current===revision&&!abort.signal.aborted){const classified=classifyAIError(problem,activeTimeout,local,false,provider);setError(classified.hint?`${classified.message} ${classified.hint}`:classified.message);}}finally{if(epoch.current===revision)setBusy(false);}
  }
  async function check() {
    const revision=++epoch.current;const abort=new AbortController();controller.current?.abort();controller.current=abort;setBusy(true);
    setError('');setStatus('Checking local crawler…');
    try {setSessionCrawlerConfig({endpoint:endpoint.trim(),token:token.trim()});const response=await fetch('/api/review',{method:'POST',signal:abort.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'crawler-check',crawler:{endpoint,token}})});const result=await response.json();if(!response.ok)throw new Error(result.error);void refreshCrawl4AIStatus({force:true});if(epoch.current===revision&&!abort.signal.aborted)setStatus(result.ready?'Crawler bridge is ready. Public search discovery and approved URL extraction are enabled.':'Bridge is running, but Crawl4AI is not installed. See setup guide.');}catch(problem){void refreshCrawl4AIStatus({force:true});if(epoch.current===revision&&!abort.signal.aborted)setError((problem as Error).message);}finally{if(epoch.current===revision)setBusy(false);}
  }
  if(!open||typeof document==='undefined')return null;
  return createPortal(<><div className="review-backdrop" {...backdropDismiss}><section ref={root} className={`paper-review-panel${expanded ? ' is-modal-expanded' : ''}`} role="dialog" aria-modal="true" aria-labelledby="paper-review-title" onKeyDown={event=>{
      if(confirming||crawlGuideOpen||dialogOpen||(event.target as HTMLElement).closest('dialog, .local-web-hub-dialog')){event.stopPropagation();return;}
      if(event.defaultPrevented)return;
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();void attemptClose();}
    if(event.key==='Tab'){const controls=[...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), summary, a[href]')].filter(item=>item.tabIndex>=0&&item.getClientRects().length);if(!controls.length)return;if(event.shiftKey&&document.activeElement===controls[0]){event.preventDefault();controls.at(-1)?.focus();}else if(!event.shiftKey&&document.activeElement===controls.at(-1)){event.preventDefault();controls[0]?.focus();}}
  }}>{dialog}<div className="vq-win-chrome"><ModalWindowControls onClose={()=>{void attemptClose();}} closeLabel="Close paper review" expandable expanded={expanded} onToggleExpand={()=>setExpanded(v=>!v)} /></div><header><div className="vq-modal-head-leading"><div><h2 id="paper-review-title"><BookOpen size={20}/>Paper review</h2><p>Structured feedback linked to your source. You choose what to share.</p></div></div></header>
      <nav className="review-tabs"><button aria-pressed={tab === 'review'} onClick={() => setTab('review')}>AI paper review</button><button aria-pressed={tab === 'notes'} onClick={() => setTab('notes')}>Persistent notes</button></nav>
      {tab === 'notes' ? <ReviewNotebook project={projectId} files={files} activeFile={activeFile} cursorLine={cursorLine} report={report} onDirtyChange={setNotesDirty} onJump={(file,line) => { onJump(file,line); onClose(); }} onApply={applySavedEdit}/> : <div className="review-columns"><div className="review-settings">
      <Dropdown label="Review provider" value={provider} disabled={busy} options={providers} onChange={value=>{setProvider(value as ReviewProvider);setModel(value===currentProvider?currentModel:'');setBaseUrl(value===currentProvider?currentBaseUrl:value==='ollama'?'http://127.0.0.1:11434':'http://127.0.0.1:1234/v1');setApiKey('');setModels([]);setConsent(false);}}/>
      {local?<><label htmlFor="review-base-url">Local model server<input id="review-base-url" name="reviewBaseUrl" className="input-dark" value={baseUrl} disabled={busy} onChange={event=>{setModels([]);setBaseUrl(event.target.value);}}/></label><Dropdown label="Review model" value={model} disabled={busy} options={models} placeholder="Choose a detected model" onChange={setModel}/>{modelError&&<p role="alert">{modelError}</p>}</>:<><label htmlFor="review-model">Model<input id="review-model" name="reviewModel" className="input-dark" value={model} disabled={busy} onChange={event=>setModel(event.target.value)} placeholder="A model supported by your account and chosen research tool"/></label><label htmlFor="review-api-key">API key{provider===currentProvider?' (leave blank to use unlocked Vezquill Assist settings)':''}<input id="review-api-key" name="reviewApiKey" className="input-dark" type="password" autoComplete="off" value={apiKey} disabled={busy} onChange={event=>{setApiKey(event.target.value);setReviewDirty(true);}} placeholder="Kept in memory; never included in the review prompt"/></label></>}
      <div className="vq-scope-card" role="group" aria-labelledby="review-scope-legend" data-disabled={busy||undefined}><div className="vq-scope-card-head"><span id="review-scope-legend">Source scope</span><small>{count.toLocaleString()} / 100,000 characters</small></div>{Object.keys(files).filter(file=>file.endsWith('.tex')&&!files[file].startsWith('data:')).map(file=><Checkbox key={file} checked={selected.includes(file)} disabled={busy} onChange={checked=>{setSelected(previous=>checked?[...previous,file]:previous.filter(value=>value!==file));setConsent(false);}}>{file}</Checkbox>)}</div>
      <details><summary>Preview exactly what will be shared</summary>{scope.map(source=><div key={source.file}><strong>{source.file}</strong><pre>{source.text}</pre></div>)}</details>
      <div className="review-web-toggle-row">
        <Checkbox checked={web} onChange={setWeb}>Enable web research</Checkbox>
        {local && (() => {
          const hasTok = Boolean(token.trim());
          const stopped = isManagedPrivateEndpoint(endpoint) && liveCrawl4AI.checked && !liveCrawl4AI.running;
          const ok = hasTok && !stopped;
          const label = ok ? 'Bridge ready' : stopped ? 'Bridge stopped' : 'Setup required';
          return (
            <span className={`review-web-status-chip ${ok ? 'is-ready' : 'is-warn'}${web && !ok ? ' is-blink' : ''}`} role="status">
              <span className="review-web-status-dot" aria-hidden="true" />
              <span>{label}</span>
            </span>
          );
        })()}
      </div>
      {web&&<p>{local?'Local inference stays on your model server. The separate Crawl4AI bridge searches public web/academic sources or extracts approved public URLs; this requires internet.':'The selected cloud provider can receive source excerpts and search queries. Web research can incur extra provider charges.'}</p>}
      {local&&web&&<div className="review-crawler"><label htmlFor="review-crawler-endpoint">Local Web Hub bridge<input id="review-crawler-endpoint" name="reviewCrawlerEndpoint" className="input-dark" value={endpoint} onChange={event=>{setEndpoint(event.target.value);setSessionCrawlerConfig({endpoint:event.target.value.trim()});}}/></label><label htmlFor="review-crawler-token">Bridge access token<input id="review-crawler-token" name="reviewCrawlerToken" className="input-dark" type="password" value={token} onChange={event=>{setToken(event.target.value);setSessionCrawlerConfig({token:event.target.value.trim()});}} autoComplete="off"/></label><label htmlFor="review-search-query">Search query (optional; leave blank to discover from scope)<input id="review-search-query" name="reviewSearchQuery" className="input-dark" value={searchQuery} placeholder="e.g. neural scaling laws transformer" onChange={event=>{setSearchQuery(event.target.value);setReviewDirty(true);}}/></label><label htmlFor="review-crawler-urls">Explicit website URLs (optional, comma or newline separated, up to 50)<textarea id="review-crawler-urls" name="reviewCrawlerUrls" className="input-dark" rows={3} value={urls} placeholder="For website-specific data, paste HTTPS URLs separated by commas or new lines…" onChange={event=>{setUrls(event.target.value);setReviewDirty(true);}} /></label><div className="review-actions"><button type="button" className="btn-secondary" onClick={check} disabled={busy}><RefreshCw size={13}/>Check hub</button><button type="button" className="btn-secondary" onClick={()=>setCrawlGuideOpen(true)}><BookOpen size={13}/>Local Web Hub setup</button></div></div>}
      <Checkbox checked={sharingApproved} onChange={checked=>{setConsent(checked);setApprovedScope(checked?approvalKey:'');}}>I approve sending the selected source to {local?'my local model server':provider.toUpperCase()}.</Checkbox>
      <div className="review-actions"><button type="button" className="btn-primary" disabled={busy||!sharingApproved||!scope.length||scope.length>10||count>100000||!model.trim()||(local&&!models.some(item=>item.value===model))} onClick={review}>Run paper review</button>{busy&&<button type="button" className="btn-secondary" onClick={cancel}>Cancel review</button>}</div>
      <p>Request timeout: {formatAITimeout(propTimeoutSeconds ?? DEFAULT_AI_TIMEOUT_SECONDS)} (configured in Assistant settings).</p>
      <details><summary>Import structured findings without making an AI request</summary><textarea id="review-import-json" name="reviewImportJson" aria-label="Review JSON" className="input-dark" rows={4} value={importText} onChange={event=>{setImportText(event.target.value);setReviewDirty(true);}} placeholder='{"findings":[...]}'/><button type="button" className="btn-secondary" disabled={busy||!scope.length||!importText} onClick={()=>{try{setReport(parseReview(importText,scope,[],'imported',false));setSnapshot(scope);setReviewDirty(false);setError('');setStatus('Imported findings are unverified. No external links are trusted from imported JSON.');}catch(problem){setError((problem as Error).message);}}}>Import findings</button></details>
    </div><div className="review-findings"><div className="review-status" role="status">{status||'No review yet. Select a scope, approve sharing and run a review, or import findings.'}</div>{error&&<p role="alert" className="workspace-error">{error}</p>}
      <details className="saved-paper-reports"><summary>Saved reports · {savedReports.length}</summary>{savedReports.map(saved=><div className="review-import-row" key={saved.id}><span>{new Date(saved.createdAt).toLocaleString()} · {saved.report.provider.toUpperCase()} · {saved.report.findings.length} findings</span><button className="btn-secondary" disabled={busy} onClick={()=>{setReport(saved.report);setSnapshot(saved.sources);setStatus('Loaded a saved report. Source links are disabled if the draft changed.');}}>Load report</button><button className="btn-icon" disabled={busy} aria-label="Delete saved report" onClick={async()=>{if(await ask({title:'Delete saved report?',message:'The saved report and its source snapshot will be removed.',confirmLabel:'Delete report'}))void storeReport('delete-report',saved.id);}}><X size={14}/></button></div>)}</details>
      {report&&<><div className="review-actions"><button className="btn-secondary" disabled={busy} onClick={()=>storeReport('save-report')}>Save full report locally</button><Dropdown label="Severity" value={severity} options={['all','warning','info'].map(value=>({value,label:value}))} onChange={setSeverity}/><Dropdown label="Finding category" value={category} options={['all',...new Set(report.findings.map(finding=>finding.category))].map(value=>({value,label:value.replaceAll('_',' ')}))} onChange={setCategory}/></div><h3>{report.findings.length} {report.findings.length===1?'finding':'findings'} · {report.provider.toUpperCase()}</h3>{!report.findings.length&&<p>The model reported no findings. This is not proof that the paper is correct.</p>}{report.findings.filter(finding=>(severity==='all'||finding.severity===severity)&&(category==='all'||finding.category===category)).map((finding,index)=>{const stale=snapshot.find(source=>source.file===finding.file)?.text!==files[finding.file];return <article key={index} className="review-finding"><div><strong>{finding.category.replaceAll('_',' ')}</strong><small>{finding.severity}</small></div><p>{finding.explanation}</p>{finding.quote&&<blockquote>{finding.quote}</blockquote>}<p>{finding.suggestion}</p><small>{finding.sourceIds.length?'Evidence linked: '+finding.sourceIds.join(', '):'Needs author/external verification'}</small><button className="btn-secondary" disabled={!finding.locationValid||stale} onClick={()=>{onJump(finding.file,finding.line);onClose();}}>{stale?'Source changed — rerun review':finding.locationValid?`${finding.file}:${finding.line} · Show source`:'Source location could not be verified'}</button></article>;})}
      {report.evidence.length>0&&<section><h3>Retrieved sources</h3>{report.evidence.map(source=><button className="review-source" key={source.id} onClick={async()=>{const safeUrl=safeExternalUrl(source.url);if(safeUrl&&await ask({title:'Open research source?',message:safeUrl,confirmLabel:'Open source'}))window.open(safeUrl,'_blank','noopener,noreferrer');}}><ExternalLink size={14}/>{source.id}: {source.title}</button>)}</section>}</>}
    </div></div>}<footer>Findings are suggestions, not a peer-review verdict. Save findings in Persistent notes to retain them with the project. Provider retention policies apply.</footer>
  </section></div><Crawl4AIGuideModal open={crawlGuideOpen} onClose={()=>setCrawlGuideOpen(false)} onConfigured={({endpoint:nextEndpoint,token:nextToken})=>{setEndpoint(nextEndpoint);setToken(nextToken);setSessionCrawlerConfig({endpoint:nextEndpoint,token:nextToken});updateCrawl4AIStatusOptimistic({privateInstalled:true,bridgeRunning:true,bridgeHealthy:true});void refreshCrawl4AIStatus({force:true});setStatus('Local Web Hub configured and running.');}} onDisconnected={({action})=>{updateCrawl4AIStatusOptimistic(action==='uninstall-local'?{privateInstalled:false,bridgeRunning:false,bridgeHealthy:false}:{bridgeRunning:false,bridgeHealthy:false});void refreshCrawl4AIStatus({force:true});if(action==='uninstall-local'){setToken('');setSessionCrawlerConfig({token:''});}}} /></>,document.body);
}
