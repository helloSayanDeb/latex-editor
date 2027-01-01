'use client';
import { ModalWindowControls } from './ModalWindowControls';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { SlidersHorizontal } from 'lucide-react';
import { Dropdown } from '../Dropdown';
import { Checkbox } from '../Checkbox';
import { NumberStepper } from '../NumberStepper';
import { useAppDialog } from '../AppDialog';
import { useBackdropDismiss } from './usePanelFocus';
import { BUILD_RECIPES, type BuildRecipe } from '@/lib/build-settings';
import type { ProjectMetadata } from '@/lib/project-store';
export type ProjectBuildSettings = { name: string; mainFile: string; buildRecipe: BuildRecipe; autoCompile: boolean; wordGoal?: number | null };
export function BuildSettings({ project, files, onClose, onSave }: { project: ProjectMetadata; files: Record<string,string>; onClose:()=>void; onSave:(settings:ProjectBuildSettings)=>Promise<void> }) {
  const initialRecipe: BuildRecipe = project.buildRecipe || 'standard';
  const initialAuto = project.autoCompile === true;
  const initialWordGoal = project.wordGoal && project.wordGoal > 0 ? String(project.wordGoal) : '';
  const [name,setName] = useState(project.name), [mainFile,setMain] = useState(project.mainFile);
  const [recipe,setRecipe] = useState<BuildRecipe>(initialRecipe), [auto,setAuto] = useState(initialAuto);
  const [wordGoalInput, setWordGoalInput] = useState(initialWordGoal);
  const [busy,setBusy] = useState(false), [error,setError] = useState(''), [confirming,setConfirming] = useState(false);
  const { choose, dialog, isOpen: dialogOpen } = useAppDialog();
  const dirty = name !== project.name || mainFile !== project.mainFile || recipe !== initialRecipe || auto !== initialAuto || wordGoalInput !== initialWordGoal;

  const submitSettings = async (): Promise<boolean> => {
    const trimmedGoal = wordGoalInput.trim();
    let parsedWordGoal: number | null = null;
    if (trimmedGoal !== '') {
      const numericGoal = Number(trimmedGoal);
      if (!Number.isFinite(numericGoal) || !Number.isInteger(numericGoal) || numericGoal < 1 || numericGoal > 1_000_000) {
        setError('Word target must be a whole number between 1 and 1,000,000.');
        return false;
      }
      parsedWordGoal = numericGoal;
    }
    setBusy(true); setError('');
    try {
      await onSave({ name: name.trim(), mainFile, buildRecipe: recipe, autoCompile: auto, wordGoal: parsedWordGoal });
      onClose();
      return true;
    } catch (problem) {
      setError((problem as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const attemptClose = async () => {
    if (busy || confirming || dialogOpen) return;
    if (!dirty) {
      onClose();
      return;
    }
    setConfirming(true);
    try {
      const canSave = Boolean(name.trim() && files[mainFile]);
      const choice = await choose({
        title: 'Unsaved project settings',
        message: 'You have unsaved changes in Project & build settings. Save them before closing?',
        choices: [
          { id: 'cancel', label: 'Keep editing', variant: 'secondary' },
          { id: 'discard', label: 'Discard', variant: 'danger' },
          ...(canSave ? [{ id: 'save', label: 'Save & close', variant: 'primary' as const }] : []),
        ],
      });
      if (choice === 'discard') onClose();
      else if (choice === 'save') await submitSettings();
    } finally {
      setConfirming(false);
    }
  };

  const backdropDismiss = useBackdropDismiss(() => { void attemptClose(); }, busy || confirming || dialogOpen);

  return createPortal(<div className="visual-backdrop" {...backdropDismiss}>
    <section className="build-settings-panel" role="dialog" aria-modal="true" aria-labelledby="build-settings-title" onKeyDown={event=>{
      if(confirming||dialogOpen||(event.target as HTMLElement).closest('dialog')){event.stopPropagation();return;}
      if(event.key==='Escape'&&!busy){event.stopPropagation();void attemptClose();}
      if(event.key==='Tab'){const controls=[...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),summary')].filter(item=>item.tabIndex>=0&&item.getClientRects().length);if(!controls.length)return;if(event.shiftKey&&document.activeElement===controls[0]){event.preventDefault();controls.at(-1)?.focus();}else if(!event.shiftKey&&document.activeElement===controls.at(-1)){event.preventDefault();controls[0]?.focus();}}
    }}>{dialog}<div className="vq-win-chrome"><ModalWindowControls onClose={()=>{void attemptClose();}} closeLabel="Close build settings" disabled={busy} /></div><header><div className="vq-modal-head-leading"><div><span className="studio-eyebrow">PROJECT / BUILD</span><h2 id="build-settings-title"><SlidersHorizontal size={20}/>Project & build settings</h2></div></div></header>
    <form onSubmit={async event=>{
      event.preventDefault();
      await submitSettings();
    }}>
      <label htmlFor="build-project-name">Project name<input id="build-project-name" name="projectName" autoFocus className="input-dark" value={name} required maxLength={100} disabled={busy} onChange={event=>setName(event.target.value)}/></label>
      <Dropdown label="Main document" disabled={busy} value={mainFile} options={Object.keys(files).filter(file=>file.endsWith('.tex')).map(file=>({value:file,label:file}))} onChange={setMain}/>
      <Dropdown label="Build recipe" disabled={busy} value={recipe} options={BUILD_RECIPES.map(item=>({...item}))} onChange={value=>setRecipe(value as BuildRecipe)}/>
      <p>{BUILD_RECIPES.find(item=>item.value===recipe)?.detail}</p>
      <NumberStepper
        label="Word target (optional)"
        ariaLabel="Word target (optional)"
        min={1}
        max={1000000}
        step={250}
        inputStep={1}
        defaultValue={1000}
        placeholder="No target (e.g. 4000)"
        inputClassName="input-dark"
        value={wordGoalInput}
        disabled={busy}
        onChange={setWordGoalInput}
      />
      <Checkbox checked={auto} onChange={value=>{if(!busy)setAuto(value);}}>Automatically compile after edits</Checkbox>
      <p>Waits 1.2 seconds after typing. Pauses for setup, pending AI proposals, history review and Git operations. Opening a project does not start a build. Uses the selected engine and recipe; no custom shell commands.</p>
      {error&&<p role="alert" className="workspace-error">{error}</p>}
      <footer><button type="button" className="btn-secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy||!name.trim()||!files[mainFile]}>Save project settings</button></footer>
    </form></section></div>,document.body);
}
