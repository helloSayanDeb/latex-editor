'use client';

import { PaperStudy } from '@/components/PaperStudy';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { version } from '../../package.json';
import Link from 'next/link';
import { ArrowUpRight, ChevronRight, Copy, FileText, Plus, Settings } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { useAppDialog } from '@/components/AppDialog';
import { VezquillSetup } from '@/components/modals/VezquillSetup';
import type { ProjectMetadata } from '@/lib/project-store';
import '@/app/dashboard.css';

type System = {
  engines: Record<string, boolean>;
  settings: { defaultEngine?: ProjectMetadata['engine'] };
  runId: string;
  canOpenUninstaller: boolean;
  platform: string;
  uninstallCommand: string | null;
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

function UpdateCheck() {
  const online=useSyncExternalStore(subscribeNetwork,()=>navigator.onLine,()=>false);
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState<{available:string;newer:boolean} | null>(null);
  const [error,setError]=useState('');
  async function check(){
    if(!navigator.onLine || busy)return;
    setBusy(true); setError(''); setResult(null);
    try { setResult(await api('/api/updates',{})); }
    catch(problem){ setError((problem as Error).message); }
    finally {setBusy(false);}
  }
  return <div className="home-actions dashboard-updates" aria-live="polite">
    <span>Installed v{version}</span>
    <button className="btn-secondary" disabled={!online || busy} onClick={check}>
      {busy?'Checking GitHub…':'Check for updates'}
    </button>
    {!online?'Offline — connect to check releases.':error || (result && <>
      <span>Latest release v{result.available} · {result.newer?'Update available':'No newer release'}</span>
      {result.newer && <a href="https://github.com/helloSayanDeb/latex-editor/releases/latest" target="_blank" rel="noopener noreferrer">View release ↗</a>}
    </>)}
  </div>;
}

export default function Dashboard() {
  const router=useRouter();
  const [papers, setPapers] = useState<ProjectMetadata[]>([]);
  const [system, setSystem] = useState<System | null>(null);
  const [settings, setSettings] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [stopped, setStopped] = useState(false);
  const [protection, setProtection] = useState('Checking?');
  const [creating, setCreating] = useState(false);
  const { ask, dialog } = useAppDialog();
  const report = (problem: Error) => setError(problem.message);
  const refresh = useCallback(() => api('/api/system').then(setSystem).catch((e:Error)=>setError(e.message)),[]);
  useEffect(() => {
    void refresh();
    void api('/api/projects').then(data => setPapers(data.projects)).catch(report);
  }, [refresh]);

  async function createProject() {
    const name = await ask({title:'New project', message:'Choose a name for your local paper.', input:true, confirmLabel:'Create project'});
    if (!name) return;
    setCreating(true);
    try {
      const { id } = await api('/api/projects', { name });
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
      message: 'Save your work in all editor tabs first. The Windows setup terminal will ask you to confirm removal. Saved papers are kept.',
      confirmLabel: 'Stop and open uninstaller',
    });
    if (!answer) return;
    try {
      await api('/api/system', { action:'open-uninstaller', runId:system.runId, confirmStop:true });
      setStopped(true);
    } catch (problem) { report(problem as Error); }
  }

  const command = system?.uninstallCommand;
  return <main className="local-home">
    <div className="home-frame">
      <header><Logo />{!stopped && <button className="btn-secondary" onClick={() => setSettings(true)}><Settings size={16}/> Settings</button>}</header>
      {stopped ? <section role="status"><h1>Continue in the Vezquill terminal</h1>
        <p>Review the removal list and enter Y to confirm or N to cancel. If you cancel, reopen Vezquill to restart the server.</p>
      </section> : <>
        <UpdateCheck/>
        <section className="home-heading">
          <div className="home-intro">
          <span className="plate-label">01 / Local workspace</span>
          <h1>Your workspace</h1>
          <div className="home-actions">
          <Link className="btn-secondary" href="/vezquill">Open editor <ArrowUpRight size={16}/></Link>
          <button className="btn-primary" disabled={creating} onClick={createProject}><Plus size={16}/> New project</button>
          </div></div>
          <PaperStudy/>
        </section>
        {error && <p role="alert">{error}</p>}
        <div className="home-grid">
          <section><span className="plate-label">02 / Library</span><h2>Recent papers</h2>
            {papers.map(paper => <Link className="paper-row" key={paper.id} href={'/vezquill?project='+encodeURIComponent(paper.id)}>
              <FileText size={21}/><span><strong>{paper.name}</strong><small>{paper.mainFile} · {paper.engine}</small></span>
              <time dateTime={paper.updatedAt}>{new Date(paper.updatedAt).toLocaleDateString()}</time><ChevronRight size={16}/>
            </Link>)}
            {!papers.length && !error && <p>Loading papers…</p>}
          </section>
          <aside><span className="plate-label">03 / System</span><h2>TeX engines</h2>
            {system ? Object.entries(system.engines).map(([name, ready]) =>
              <div className="engine-line" key={name}><code>{name}</code><span className={ready?'detected':''}>{ready?'Detected':'Unavailable'}</span></div>
            ) : <p>Checking compilers…</p>}
            <button className="btn-secondary" onClick={() => setSettings(true)}>Check engines</button>
          </aside>
        </div>
        <details className="storage-note" onToggle={event => {
          if (!event.currentTarget.open || system?.platform !== 'win32') return;
          setProtection('Checking…');
          api('/api/system', {action: 'drive-protection'}).then(({protection}) => {
            setProtection(protection === 'on' ? 'On' : protection === 'off' ? 'Off' : 'Unknown — Windows could not confirm protection');
          }).catch(() => setProtection('Unknown'));
        }}><summary>Storage and privacy</summary>
          {system?.platform === 'win32' && <p role="status">Project drive · BitLocker protection · {protection}</p>}
          <p>Papers, snapshots and reviews are saved as ordinary files in the local projects folder. Vezquill does not encrypt them. Anyone with access to those files can read them.</p>
          <p>Drive encryption protects stored files while the drive is locked. It does not prevent access from an unlocked session. The browser connects over local HTTP without end-to-end encryption.</p>
          <p>Compilation runs locally. Cloud AI requests send the selected content to your provider. Uninstall keeps your projects.</p>
        </details>
        {command && <details><summary>Uninstall Vezquill</summary>
          <p>Save your work first. The uninstaller lists the components it will remove and keeps your papers.</p>
          {system.canOpenUninstaller && <button className="btn-secondary" onClick={uninstall}>Open Windows uninstaller</button>}
          <p>For manual removal, stop the server with Ctrl+C in the Vezquill terminal, then run this in PowerShell.</p>
          <code>{command}</code>
          <button className="btn-secondary" onClick={async () => {
            try { await navigator.clipboard.writeText(command); setFeedback('Copied'); }
            catch { setFeedback('Select the command and copy it manually.'); }
          }}><Copy size={14}/> Copy command</button> <span role="status">{feedback}</span>
        </details>}
      </>}
    </div>
    {settings && <VezquillSetup engine={system?.settings.defaultEngine || 'pdflatex'}
      onChoose={defaultEngine => { void api('/api/system',{action:'configure',defaultEngine}).then(refresh).catch(report); }}
      onClose={() => {setSettings(false); void refresh();}}/>}
    {dialog}
  </main>;
}
