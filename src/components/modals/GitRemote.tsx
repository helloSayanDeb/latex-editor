'use client';
import { ModalWindowControls } from './ModalWindowControls';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { GitBranch, RefreshCw, ArrowDown, ArrowUp } from 'lucide-react';
import { useAppDialog } from '../AppDialog';
import { useBackdropDismiss } from './usePanelFocus';
type State = { branch:string;origin:string;merging:boolean;conflicts:string[] };
type Conflict = { file:string;ours:string|null;theirs:string|null;base:string|null;binary:boolean };
export function GitRemote({ project, beforeMutation, onReload, onBusy, onClose }: { project:string;beforeMutation:()=>Promise<void>;onReload:()=>Promise<void>;onBusy:(value:boolean)=>void;onClose:()=>void }) {
  const [state,setState]=useState<State|null>(null),[url,setUrl]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[conflict,setConflict]=useState<Conflict|null>(null),[resolution,setResolution]=useState(''),[commit,setCommit]=useState('Merge remote changes'),[confirming,setConfirming]=useState(false);
  const {ask,choose,dialog,isOpen:dialogOpen}=useAppDialog(),reduced=useReducedMotion();
  async function request(action:string,extra:Record<string,unknown>={}){const response=await fetch('/api/git',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectId:project,action,...extra})});const value=await response.json();if(!response.ok||!value.ok)throw new Error(value.error||value.message);return value;}
  async function refresh(){const value=await request('status');setState(value);setUrl(value.origin||'');return value;}
  useEffect(()=>{let active=true;request('status').then(value=>{if(active){setState(value);setUrl(value.origin||'');}}).catch(problem=>{if(active)setError(problem.message);});return()=>{active=false;};},[project]); // eslint-disable-line react-hooks/exhaustive-deps
  async function operate(action:string,extra:Record<string,unknown>={}) {
    if(busy)return false;
    if(action==='push'&&!await ask({title:'Push this branch?',message:'Commits on '+(state?.branch||'this branch')+' will be sent to '+(state?.origin||'origin')+'. Your configured Git credentials are used.',confirmLabel:'Push commits'}))return false;
    if(action==='abort-merge'&&!await ask({title:'Abort the merge?',message:'Conflict resolutions made during this merge will be discarded. Your pre-merge snapshot remains available.',confirmLabel:'Abort merge'}))return false;
    setBusy(true);onBusy(true);setError('');setMessage('Working…');
    try{await beforeMutation();const value=await request(action,extra);if(value.reload)await onReload();await refresh();if(action==='resolve'||action==='abort-merge')setConflict(null);setMessage(value.message||'Complete.');return true;}
    catch(problem){setError((problem as Error).message);setMessage('');return false;}
    finally{setBusy(false);onBusy(false);}
  }
  const urlDirty = Boolean(state && url !== (state.origin || ''));
  const conflictDirty = Boolean(conflict && !conflict.binary && resolution !== (conflict.ours || ''));
  const commitDirty = Boolean(state?.merging && commit !== 'Merge remote changes');
  const dirty = urlDirty || conflictDirty || commitDirty;
  const attemptClose = async () => {
    if (busy || confirming || dialogOpen) return;
    if (!dirty) {
      onClose();
      return;
    }
    setConfirming(true);
    try {
      const canSaveOrigin = Boolean(urlDirty && !state?.merging && url.trim());
      const choice = await choose({
        title: 'Unsaved Git changes',
        message: 'You have unsaved edits in Git synchronization. Save or discard them before closing?',
        choices: [
          { id: 'cancel', label: 'Keep editing', variant: 'secondary' },
          { id: 'discard', label: 'Discard', variant: 'danger' },
          ...(canSaveOrigin ? [{ id: 'save', label: 'Save origin & close', variant: 'primary' as const }] : []),
        ],
      });
      if (choice === 'discard') {
        onClose();
      } else if (choice === 'save') {
        const ok = await operate('set-remote', { url });
        if (ok) onClose();
      }
    } finally {
      setConfirming(false);
    }
  };
  const backdropDismiss = useBackdropDismiss(() => { void attemptClose(); }, busy || confirming || dialogOpen);
  return createPortal(<div className="visual-backdrop" {...backdropDismiss}><motion.section className="git-remote-panel" role="dialog" aria-modal="true" aria-labelledby="git-remote-title" initial={reduced?false:{opacity:0,y:12}} animate={{opacity:1,y:0}} onKeyDown={event=>{
    if(confirming||dialogOpen||(event.target as HTMLElement).closest('dialog')){event.stopPropagation();return;}
    if(event.key==='Escape'&&!busy){event.stopPropagation();void attemptClose();}
    if(event.key==='Tab'){const controls=[...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),summary')].filter(item=>item.tabIndex>=0&&item.getClientRects().length);if(!controls.length)return;if(event.shiftKey&&document.activeElement===controls[0]){event.preventDefault();controls.at(-1)?.focus();}else if(!event.shiftKey&&document.activeElement===controls.at(-1)){event.preventDefault();controls[0]?.focus();}}
  }}>{dialog}<div className="vq-win-chrome"><ModalWindowControls onClose={()=>{void attemptClose();}} closeLabel="Close Git synchronization" disabled={busy} /></div><header><div className="vq-modal-head-leading"><div><span className="studio-eyebrow">VERSION CONTROL / ORIGIN</span><h2 id="git-remote-title"><GitBranch size={20}/>Sync with intention</h2><p>{state?.branch||'Loading branch…'} · Authentication through your OS Git configuration.</p></div></div></header><div className="git-remote-body">
    <label htmlFor="git-origin-url">Origin URL<input id="git-origin-url" name="gitOriginUrl" className="input-dark" value={url} disabled={busy||!state||state.merging} onChange={event=>setUrl(event.target.value)} placeholder="https://github.com/you/paper.git"/></label><div className="review-actions"><button className="btn-secondary" disabled={busy||!url.trim()||state?.merging} onClick={()=>operate('set-remote',{url})}>Save origin</button><span>No passwords or access tokens in this field.</span></div>
    <div className="git-sync-actions"><button className="btn-secondary" disabled={busy||!state?.origin} onClick={()=>operate('fetch')}><RefreshCw size={15}/>Fetch</button><button className="btn-secondary" disabled={busy||!state?.origin||state.merging} onClick={()=>operate('pull')}><ArrowDown size={15}/>Pull · fast-forward</button><button className="btn-primary" disabled={busy||!state?.origin||state.merging} onClick={()=>operate('push')}><ArrowUp size={15}/>Push commits</button></div>
    <details><summary>Branches diverged? Merge instead</summary><p>Commit your local changes first. Merge fetches the matching origin branch, creates a local snapshot and pauses before the merge commit. Inspect the source, resolve conflicts and finish below.</p><button className="btn-secondary" disabled={busy||!state?.origin||state.merging} onClick={()=>operate('merge')}>Fetch and merge origin/{state?.branch}</button></details>
    {state?.merging&&<section className="git-conflict-section"><h3>Merge in progress · {state.conflicts.length} conflicts</h3>{state.conflicts.map(file=><button className="btn-secondary" key={file} disabled={busy} onClick={async()=>{setBusy(true);setError('');try{const value=await request('conflict',{file});setConflict(value);setResolution(value.ours||'');}catch(problem){setError((problem as Error).message);}finally{setBusy(false);}}}>{file} · Resolve</button>)}
    {conflict&&<div className="git-conflict-editor"><h4>{conflict.file}</h4>{!conflict.binary&&<><div className="git-conflict-sides"><label>Local (ours)<pre>{conflict.ours===null?'[deleted]':conflict.ours}</pre></label><label>Remote (theirs)<pre>{conflict.theirs===null?'[deleted]':conflict.theirs}</pre></label></div><details><summary>Common ancestor</summary><pre>{conflict.base??'[absent]'}</pre></details><label htmlFor="git-conflict-resolution">Resolved content<textarea id="git-conflict-resolution" name="gitConflictResolution" className="input-dark" rows={8} value={resolution} onChange={event=>setResolution(event.target.value)} disabled={busy}/></label></>}
    <div className="review-actions"><button className="btn-secondary" disabled={busy} onClick={()=>operate('resolve',{file:conflict.file,choice:'ours'})}>Keep local{conflict.ours===null?' deletion':''}</button><button className="btn-secondary" disabled={busy} onClick={()=>operate('resolve',{file:conflict.file,choice:'theirs'})}>Keep remote{conflict.theirs===null?' deletion':''}</button>{!conflict.binary&&<button className="btn-primary" disabled={busy} onClick={()=>operate('resolve',{file:conflict.file,choice:'manual',content:resolution})}>Stage resolution</button>}</div></div>}
    <label htmlFor="git-merge-commit-msg">Merge commit message<input id="git-merge-commit-msg" name="gitMergeCommitMessage" className="input-dark" value={commit} disabled={busy} onChange={event=>setCommit(event.target.value)}/></label><div className="review-actions"><button className="btn-primary" disabled={busy||!!state.conflicts.length||!commit.trim()} onClick={()=>operate('continue-merge',{message:commit})}>Finish merge</button><button className="btn-secondary" disabled={busy} onClick={()=>operate('abort-merge')}>Abort merge</button></div></section>}
    <p role="status">{message}</p>{error&&<p role="alert" className="workspace-error">{error}</p>}<details><summary>Authentication and supported workflows</summary><p>Authenticate once using Git Credential Manager or an SSH agent outside Vezquill. Password prompts are disabled here. Pull is fast-forward only; no force-push, rebase or destructive reset is performed. Rename, submodule and unsupported-file conflicts need an external Git client. Private review notes and snapshots are excluded from new commits.</p></details>
    </div><footer>Worktree-changing operations reload the editor. A local snapshot is made before pull or merge.</footer></motion.section></div>,document.body);
}
