'use client';

import {Dropdown} from './Dropdown';
import {RestoreAccent} from './AccentPicker';
import {Diagnostics,ReleaseNotes,type DiagnosticData} from './DashboardReports';
import { MissingPackages } from './modals/MissingPackages';
import {ProjectLibrary} from './ProjectLibrary';
import { PaperStudy } from '@/components/PaperStudy';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { version, vezquillBuild } from '../../package.json';
import Link from 'next/link';
import { ArrowUpRight, Copy, Loader2, Plus, Power, RefreshCw, Settings } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { useServerSession } from '@/components/BackupSession';
import { useAppDialog } from '@/components/AppDialog';
import { GlobalSettingsModal } from '@/components/modals/GlobalSettingsModal';
import type { ProjectMetadata } from '@/lib/project-store';
import '@/app/dashboard.css';

type System = {
  managed:boolean;
  canStopServer?: boolean;
  idleShutdown?: boolean;
  engines: Record<string, boolean>;
  settings: { previewDays?:number; backupMinutes?: number; defaultEngine?: ProjectMetadata['engine'] };
  runId: string;
  canOpenUninstaller: boolean;
  platform: string;
  uninstallCommand: string | null;
  lastUpdateError?: string | null;
};

async function api(url: string, body?: object) {
  const response = await fetch(url, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : { cache: 'no-store' });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.error || 'Request failed. Reload the dashboard.');
  return data;
}

function subscribeNetwork(change:()=>void) {
  window.addEventListener('online',change);
  window.addEventListener('offline',change);
  return ()=>{window.removeEventListener('online',change);window.removeEventListener('offline',change);};
}

type RebuildNotice = {
  installation: string;
  initialRunId: string;
  startedAt: number;
  label: string;
};

function formatElapsedSeconds(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function UpdateCheck({system, stopHeartbeat}:{system:System|null; stopHeartbeat:()=>void}) {
  const online=useSyncExternalStore(subscribeNetwork,()=>navigator.onLine,()=>false);
  const { ask: askUpdate, dialog: updateDialog } = useAppDialog();
  const [last,setLast]=useState('');
  useEffect(()=>{queueMicrotask(()=>{try {setLast(localStorage.getItem('vezquill-checked')||'');}catch{}});},[]);
  const [notice,setNotice]=useState<RebuildNotice|null>(null);
  const [elapsedSec,setElapsedSec]=useState(0);
  const [manualStatus,setManualStatus]=useState('');
  const [reloading,setReloading]=useState(false);
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState<{available:string;availableBuild?:number;newer:boolean;differentBuild?:boolean;mainUpdate?:boolean;mainAheadBy?:number;installable?:boolean;notes?:string} | null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!notice)return;
    const activeNotice=notice;
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    const until=Date.now()+30*60_000;
    const elapsedTimer=setInterval(()=>{
      setElapsedSec(Math.floor((Date.now()-activeNotice.startedAt)/1000));
    },1000);
    async function probeOnce(fromUserClick=false){
      if(controller.signal.aborted)return false;
      try{
        const page=await fetch('/',{
          method:'HEAD',
          cache:'no-store',
          redirect:'error',
          signal:AbortSignal.any([controller.signal,AbortSignal.timeout(3500)]),
        });
        const inst=page.headers.get('x-vezquill-installation');
        const nextRun=page.headers.get('x-vezquill-run');
        if(page.ok && inst===activeNotice.installation && nextRun && nextRun!==activeNotice.initialRunId){
          setReloading(true);
          setManualStatus('Update complete — reloading Vezquill now…');
          window.location.reload();
          return true;
        }
        if(fromUserClick){
          setManualStatus(
            page.ok
              ? 'Server is still shutting down for rebuild — waiting for the new build to start…'
              : 'Server is still restarting — retrying automatically…'
          );
        }
      }catch{
        if(fromUserClick){
          setManualStatus('Still rebuilding Vezquill in the background — the new server is not up yet.');
        }
      }
      return false;
    }
    async function reconnect(){
      if(controller.signal.aborted)return;
      if(Date.now()>until){
        setNotice(null);
        setError('Reconnect timed out after 30 minutes. Check the server status or restart Vezquill from your Desktop shortcut.');
        setBusy(false);
        return;
      }
      const reloaded=await probeOnce(false);
      if(reloaded)return;
      if(!controller.signal.aborted)timer=setTimeout(reconnect,1500);
    }
    const onResumeVisible=()=>{
      if(typeof document==='undefined'||document.visibilityState==='visible'){
        void probeOnce(false);
      }
    };
    window.addEventListener('focus',onResumeVisible);
    document.addEventListener('visibilitychange',onResumeVisible);
    timer=setTimeout(reconnect,1500);
    return ()=>{
      controller.abort();
      clearTimeout(timer);
      clearInterval(elapsedTimer);
      window.removeEventListener('focus',onResumeVisible);
      document.removeEventListener('visibilitychange',onResumeVisible);
    };
  },[notice]);
  async function manualRefreshCheck(){
    if(!notice||reloading)return;
    setManualStatus('Checking whether the rebuilt server is ready…');
    try{
      const page=await fetch('/',{method:'HEAD',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3500)});
      const inst=page.headers.get('x-vezquill-installation');
      const nextRun=page.headers.get('x-vezquill-run');
      if(page.ok && inst===notice.installation && nextRun && nextRun!==notice.initialRunId){
        setReloading(true);
        setManualStatus('Update complete — reloading Vezquill now…');
        window.location.reload();
        return;
      }
      setManualStatus('Still rebuilding or restarting — please keep this tab open.');
    }catch{
      setManualStatus(`Still rebuilding (${formatElapsedSeconds(elapsedSec)} elapsed) — usually takes 45–120 seconds.`);
    }
  }
  async function maintain(target:string|null){
    const releaseName='v'+target+(result?.availableBuild?' Build '+result.availableBuild:'');
    const actionLabel=target ? 'install '+releaseName : 'rebuild this installation';
    const keepCopy=system?.idleShutdown
      ? 'Keep this tab open — rebuilding typically takes 45–120 seconds, and Vezquill will restart and reload automatically.'
      : 'Keep this tab and the terminal open — rebuilding typically takes 45–120 seconds, and Vezquill will restart automatically.';
    if(!system?.managed||busy)return;
    const confirmed=await askUpdate({
      title: target ? `Install ${releaseName}?` : 'Repair installation?',
      message: `Save your work in every tab first. Stop Vezquill and ${actionLabel}? ${keepCopy}`,
      confirmLabel: target ? 'Install & restart' : 'Repair & restart',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if(!confirmed)return;
    setBusy(true);
    try{
      const response=await fetch('/',{method:'HEAD',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
      const installation=response.headers.get('x-vezquill-installation');
      const currentRun=response.headers.get('x-vezquill-run') || system.runId;
      if(!response.ok||!installation)throw Error('Cannot identify this installation. Reload and try again.');
      await api('/api/system',{action:'maintenance',runId:system.runId,confirmStop:true,version:target});
      stopHeartbeat();
      setManualStatus('');
      setElapsedSec(0);
      setReloading(false);
      setNotice({installation,initialRunId:currentRun,startedAt:Date.now(),label:actionLabel});
    }catch(e){setError((e as Error).message);setBusy(false);}
  }
  async function check(){
    if(!navigator.onLine || busy)return;
    setBusy(true); setError(''); setResult(null);
    try { setResult(await api('/api/updates',{}));
      const now=new Date().toLocaleString();
      setLast(now);
      try{localStorage.setItem('vezquill-checked',now);}catch{} }
    catch(problem){ setError((problem as Error).message); }
    finally {setBusy(false);}
  }
  if(notice){
    const stageText=reloading
      ? 'Restart detected — reloading Vezquill…'
      : elapsedSec<12
      ? 'Stopping server and downloading update archive…'
      : elapsedSec<45
      ? 'Installing dependencies and building production bundle…'
      : 'Finalizing production build and restarting Vezquill…';
    const refreshUnlocked = reloading || elapsedSec >= 90;
    const refreshWaitRemaining = Math.max(0, 90 - elapsedSec);
    return <div className="dashboard-update-progress" role="status" aria-live="polite">
      <div className="dashboard-update-progress-head">
        <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        <strong>{reloading ? 'Restarted — refreshing Vezquill…' : 'Rebuilding Vezquill in the background'}</strong>
        <span className="dashboard-update-elapsed">Elapsed {formatElapsedSeconds(elapsedSec)} · ~45–120s typical</span>
      </div>
      <div className="dashboard-update-meter" aria-hidden="true"><div className="dashboard-update-meter-bar" /></div>
      <p className="dashboard-update-stage">{stageText}</p>
      <p className="dashboard-update-hint">
        {system?.idleShutdown
          ? 'Keep this tab open — do not close Vezquill or run Setup manually while rebuilding. This page checks every 1.5s and reloads automatically after restart.'
          : 'Keep this tab and the setup terminal open. This page checks every 1.5s and reloads automatically after restart.'}
      </p>
      <div className="dashboard-update-actions">
        <button
          type="button"
          className="btn-secondary"
          disabled={reloading || !refreshUnlocked}
          title={refreshUnlocked ? 'Check now and reload Vezquill' : `Manual refresh unlocks after 90s (${formatElapsedSeconds(refreshWaitRemaining)} remaining)`}
          onClick={()=>void manualRefreshCheck()}
        >
          <RefreshCw size={14} aria-hidden="true" />{' '}
          {reloading
            ? 'Reloading…'
            : refreshUnlocked
            ? 'Refresh now'
            : `Refresh in ${formatElapsedSeconds(refreshWaitRemaining)}`}
        </button>
        {manualStatus && <small>{manualStatus}</small>}
      </div>
    </div>;
  }
  return <div className="home-actions dashboard-updates" aria-live="polite">
    <span>Installed v{version} · Build {vezquillBuild}</span>
    <button className="btn-secondary" disabled={!online || busy} onClick={check}>
      {busy?'Checking GitHub…':'Check for updates'}
    </button>
    {last && <small>Last checked {last}</small>}
    {system?.managed && <button className="btn-secondary" disabled={!online||busy} onClick={()=>maintain(null)} title="Rebuild the current files without downloading a release">Repair installation</button>}
    {!online?'Offline — connect to check releases.':error || (result && <>
      <span>Latest release v{result.available} · Build {result.availableBuild ?? 1} · {(result.newer||result.differentBuild)&&!result.installable?'Verified download unavailable':result.newer?'Update available':result.differentBuild?'New fixes available':'No newer release'}</span>
      {!result.newer && result.installable===true && result.differentBuild && system?.managed && <button className="btn-secondary" disabled={busy} onClick={()=>maintain(result.available)}>Install latest fixes</button>}
      {!result.newer && result.mainUpdate && <a href="https://github.com/helloSayanDeb/latex-editor/commits/main" target="_blank" rel="noopener noreferrer">View unreleased commits ↗</a>}
      {result.notes && <ReleaseNotes notes={result.notes} version={result.available}/>}
      {result.newer && result.installable===true && system?.managed && <button className="btn-primary" disabled={busy} onClick={()=>maintain(result.available)}>Update now</button>}
      {result.newer && <a href="https://github.com/helloSayanDeb/latex-editor/releases/latest" target="_blank" rel="noopener noreferrer">View release ↗</a>}
    </>)}
    {updateDialog}
  </div>;
}

export default function Dashboard() {
  const router=useRouter();
  const [papers, setPapers] = useState<ProjectMetadata[]>([]);
  const [system, setSystem] = useState<System | null>(null);
  const [settings, setSettings] = useState(false);
  const [engineCheckOpen, setEngineCheckOpen] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [stopped, setStopped] = useState(false);
  const [serverStopped, setServerStopped] = useState(false);
  const [stoppingServer, setStoppingServer] = useState(false);
  const { stopHeartbeat } = useServerSession();
  useEffect(()=>{if(feedback){const timer=setTimeout(()=>setFeedback(''),4000);return ()=>clearTimeout(timer);}},[feedback]);
  const [protection, setProtection] = useState('Checking…');
  const [creating, setCreating] = useState(false);
  const { ask, dialog } = useAppDialog();
  const report = (problem: Error) => setError(problem.message);
  const refresh = useCallback(() => api('/api/system').then(data => {
    setSystem(data);
    return data;
  }).catch((e:Error)=>{setError(e.message);return null;}).finally(()=>{
    window.dispatchEvent(new Event('vezquill:system-ready'));
  }),[]);
  useEffect(() => {
    void refresh().then(data => data ? api('/api/system',{action:'purge-previews'}) : null).catch(report);

  }, [refresh]);

  async function createProject(folder='') {
    const name = await ask({title:'New project', message:'Choose a name for your local paper.', input:true, confirmLabel:'Create project'});
    if (!name) return;
    setCreating(true);
    try {
      const { id } = await api('/api/projects', { name });
      if(folder)await api('/api/library',{action:'organize',id,settings:{folder,tags:[],archived:false,favorite:false}});
      router.push('/vezquill?project=' + encodeURIComponent(id));
    } catch (problem) {
      report(problem as Error);
      setCreating(false);
    }
  }

  async function uninstall() {
    if (!system?.canOpenUninstaller) return;
    const answer = await ask({
      title: 'Stop Vezquill and open the uninstaller?',
      message: 'Save your work in all editor tabs first. The server will stop and setup will ask whether to keep your work or remove everything.',
      confirmLabel: 'Stop and open uninstaller',
    });
    if (!answer) return;
    try {
      await api('/api/system', { action:'open-uninstaller', runId:system.runId, confirmStop:true });
      stopHeartbeat();
      setStopped(true);
    } catch (problem) { report(problem as Error); }
  }

  async function stopServer() {
    if (!system || (!system.managed && !system.canStopServer) || stoppingServer) return;
    const answer = await ask({
      title: 'Stop Vezquill server?',
      message: 'Save your work in all editor tabs first. The local background server will stop cleanly. You can reopen Vezquill anytime from the Desktop icon.',
      confirmLabel: 'Stop server',
    });
    if (!answer) return;
    setStoppingServer(true);
    try {
      await api('/api/system', { action: 'shutdown', confirm: true, runId: system.runId });
      stopHeartbeat();
      setServerStopped(true);
    } catch (problem) {
      report(problem as Error);
      setStoppingServer(false);
    }
  }

  const [support,setSupport]=useState('');
  const [missing,setMissing]=useState<string[]>([]);
  const [packageStatus,setPackageStatus]=useState('');
  const [manual,setManual]=useState(false);
  useEffect(()=>{queueMicrotask(()=>{try{setManual(localStorage.getItem('vezquill-manual-packages')==='1');}catch{}});},[]);
  const packageEngine=system?.settings.defaultEngine||'pdflatex';
  async function checkPackages(){
    if(!files.length||files.length>8)return;
    setPackageStatus('Checking...');
    try{
      const result=await api('/api/packages',{action:'check',engine:packageEngine,files});
      setMissing(result.missing);
      setPackageStatus(result.missing.length?'':'All requested files are available.');
    }catch(e){setPackageStatus((e as Error).message);}
  }
  const [diagnostics,setDiagnostics]=useState<DiagnosticData|null>(null);
  const [measuring,setMeasuring]=useState(false);
  const [scanError,setScanError]=useState('');
  const files=support.split(/[\s,]+/).filter(Boolean).map(name=>name.includes('.')?name:name+'.sty');
  async function diagnose(){
    setMeasuring(true);setScanError('');setDiagnostics(null);
    try{
      const health=await api('/api/system');
      setSystem(health);
      const {workspace,tools,free}=await api('/api/system',{action:'storage'});
      setDiagnostics({version,platform:health.platform,engines:health.engines,workspace,tools,free,measured:new Date().toISOString()});
    }catch(e){setScanError((e as Error).message);}
    finally{setMeasuring(false);}
  }
  const command = system?.uninstallCommand;
  const manualUninstall = command && <div className="uninstall-area">
          <code>{command}</code>
          <button className="btn-secondary" onClick={async () => {
            try { await navigator.clipboard.writeText(command); setFeedback('Copied'); }
            catch { setFeedback('Select the command and copy it manually.'); }
          }}><Copy size={14}/> Copy command</button>
  </div>;
  return <main className="local-home">
    <RestoreAccent/>{feedback&&<div className="workspace-toast" role="status">{feedback}</div>}<div className="home-frame">
      <header><Logo />{!stopped && !serverStopped && <div className="home-actions">{(system?.managed || system?.canStopServer) && <button className="btn-secondary" disabled={stoppingServer} onClick={stopServer}><Power size={16}/> {stoppingServer ? 'Stopping…' : 'Stop server'}</button>}<button className="btn-secondary" onClick={() => setSettings(true)}><Settings size={16}/> Settings</button></div>}</header>
      {serverStopped ? <section className="server-stopped-card" role="status"><h1>Vezquill server stopped</h1>
        <p>Vezquill server stopped. You can close this tab or reopen anytime from the Desktop icon.</p>
      </section> : stopped ? <section className="server-stopped-card" role="status"><h1>Uninstall requested</h1>
        <p>In the setup window, choose <strong>Uninstall and keep my work</strong>, <strong>Remove everything</strong> or <strong>Cancel</strong>. Permanent removal requires typing <code>DELETE</code>.</p>
        <p>If no window opens, run this command in {system?.platform==='win32'?'PowerShell':'Terminal'} after the server stops. The command opens the menu. It does not confirm removal.</p>
        {manualUninstall}
      </section> : <>
        <UpdateCheck system={system} stopHeartbeat={stopHeartbeat}/>
        {system?.lastUpdateError && <p role="alert">Last update attempt failed (previous build kept running): {system.lastUpdateError}</p>}
        <section className="home-heading">
          <div className="home-intro">
          <span className="plate-label">01 / Local workspace</span>
          <h1>Your workspace</h1>
          <div className="home-actions">
          <Link className="btn-secondary" href="/vezquill">Open editor <ArrowUpRight size={16}/></Link>
          <Link className="btn-secondary" href="/vezquill?tool=import">Import ZIP</Link>
          <button className="btn-primary" disabled={creating} onClick={()=>createProject()}><Plus size={16}/> New project</button>
          </div></div>
          <PaperStudy/>
        </section>
        {error && <p role="alert">{error}</p>}
        <div className="home-grid">
          <section><span className="plate-label">02 / Library</span><h2>Recent papers</h2>
            <ProjectLibrary onCreate={createProject} papers={papers} setPapers={setPapers}/>
          </section>
          <aside><span className="plate-label">03 / System</span><h2>TeX engines</h2>
            {system ? Object.entries(system.engines).map(([name, ready]) =>
              <div className="engine-line" key={name}><code>{name}</code><span className={ready?'detected':''}>{ready?'Detected':'Unavailable'}</span></div>
            ) : <p>Checking compilers…</p>}
            <button className="btn-secondary" onClick={() => setEngineCheckOpen(true)}>Check engines</button>
          </aside>
        </div>
        <details className="storage-note"><summary>Backups and packages</summary>
          <p>Automatic snapshots share the project drive. Export a ZIP from the editor for an independent backup.</p>
          <Dropdown label="Snapshot interval" value={String(system?.settings.backupMinutes||5)} disabled={!system}
            onChange={v=>void api('/api/system',{action:'configure',backupMinutes:Number(v)}).then(refresh).catch(report)}
            options={[1,5,15,30].map(n=>({value:String(n),label:n+' min'}))}/>
          {papers.map(p=><p key={p.id}><Link className="action-link" href={'/vezquill?tool=history&project='+encodeURIComponent(p.id)}>Snapshot history / {p.name}</Link></p>)}
          <h3>Manage packages / {packageEngine}</h3>
          <p>Enter up to eight style names or filenames. Missing files trigger a catalog search that may use the internet. Installation requires approval.</p>
          <div className="control-row"><label>Support files <input className="input-dark" placeholder="geometry, booktabs.sty" value={support} onChange={e=>{setSupport(e.target.value);setPackageStatus("")}}/></label>
          <button className="btn-secondary" disabled={!files.length||files.length>8||packageStatus==='Checking...'} onClick={checkPackages}>Find packages</button></div>
          {files.length>8&&<p role="alert">Enter up to eight files per search.</p>}
          <p role="status">{packageStatus}</p>
          <label><input type="checkbox" checked={manual} onChange={e=>{setManual(e.target.checked);try{localStorage.setItem('vezquill-manual-packages',e.target.checked?'1':'0');}catch{}}}/> Ask before searching package catalogs in the editor</label>
          <p>Open engine setup to check welcome packages. Compiling a paper finds missing packages and asks before installation.</p>
          <button className="btn-secondary" onClick={()=>setEngineCheckOpen(true)}>Engine and package checks</button>
        </details>
        <details className="storage-note"><summary>Diagnostics and storage</summary>
          <p>Refresh compiler detection and measure workspace files. To verify PDF compilation, choose Check engines.</p>
          <button className="btn-secondary" disabled={measuring} onClick={diagnose}>Run diagnostics</button>
          {measuring&&<div className="scan-pending" role="status">Checking compilers and storage…</div>}
          {scanError&&<p role="alert">{scanError}</p>}
          {diagnostics&&<Diagnostics data={diagnostics}/>}
        </details>
        <details className="storage-note" onToggle={event => {
          if (!event.currentTarget.open || system?.platform !== 'win32') return;
          setProtection('Checking…');
          api('/api/system', {action: 'drive-protection'}).then(({protection}) => {
            setProtection(protection === 'on' ? 'On' : protection === 'off' ? 'Off' : 'Unknown — Windows could not confirm protection. Check drive encryption in Windows Settings.');
          }).catch(() => setProtection('Unknown'));
        }}><summary>Storage and privacy</summary>
          {system?.platform === 'win32' && <p role="status">Project drive · BitLocker protection · {protection}</p>}
          <div className="control-row"><Dropdown label="Clear PDF and SyncTeX caches on dashboard visits" disabled={!system}
            value={String(system?.settings.previewDays||0)}
            onChange={v=>void api('/api/system',{action:'configure',previewDays:Number(v)}).then(refresh).catch(report)}
            options={[0,1,7,30].map(n=>({value:String(n),label:n?'After '+n+(n===1?' day':' days'):'Keep until cleared'}))}/>
          <button className="btn-secondary" onClick={async()=>{
            const confirmed=await ask({
              title:'Clear preview caches?',
              message:'Clear recorded preview caches? Recompile to restore PDF navigation. Source files and snapshots are kept.',
              confirmLabel:'Clear caches',
              cancelLabel:'Cancel',
              tone:'danger',
            });
            if(!confirmed)return;
            try{const result=await api('/api/system',{action:'purge-previews',confirm:true});setFeedback('Cleared '+result.removed+' preview caches.');}catch(e){report(e as Error);}
          }}>Clear preview caches</button></div>

          <p>Package searches may contact a TeX repository. Update checks contact GitHub only on request. Both are optional.</p>
          <p>Papers, snapshots and reviews are saved as ordinary files in the local projects folder. Vezquill does not encrypt them. Anyone with access to those files can read them.</p>
          <p>Drive encryption protects stored files while the drive is locked. It does not prevent access from an unlocked session. The browser connects over local HTTP without end-to-end encryption.</p>
          <p>Compilation runs locally. Cloud AI requests send the selected content to your provider. Uninstall keeps your projects by default.</p>
        </details>
        {command && <details className="uninstall-area"><summary>Uninstall Vezquill</summary>
          <p>Save your work first. Uninstall keeps your papers by default. On a standard installation, choose Remove everything and type DELETE to permanently erase papers, the recycle bin and saved chats.</p>
          {system.canOpenUninstaller && <button className="btn-secondary" onClick={uninstall}>{system.platform === 'darwin' ? 'Open Mac uninstaller' : 'Open Windows uninstaller'}</button>}
          <p>{system?.idleShutdown || system?.canStopServer ? 'For manual removal, click Stop server first, then run this in ' : 'For manual removal, stop the server with Ctrl+C in the Vezquill terminal, then run this in '}{system?.platform==='win32'?'PowerShell':'Terminal'}.</p>
          {manualUninstall}
        </details>}
      </>}
    </div>
    <GlobalSettingsModal
      open={settings || engineCheckOpen}
      initialTab="tex"
      engineCheckOnly={!settings && engineCheckOpen}
      onClose={() => { setSettings(false); setEngineCheckOpen(false); void refresh(); }}
      onEnginesSaved={() => { void refresh(); }}
      onStorageChanged={() => { void refresh(); }}
    />
    {missing.length>0&&<MissingPackages dashboard files={missing} engine={packageEngine} onClose={()=>setMissing([])} onUpload={()=>{}} onInstalled={items=>{setMissing([]);setPackageStatus('Verified '+items.join(', '));}}/>}
    {dialog}
  </main>;
}
