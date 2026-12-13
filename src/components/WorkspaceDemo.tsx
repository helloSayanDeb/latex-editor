'use client';
import { LiveDemo, initialSource } from './LiveDemo';
import { useState } from 'react';
export type DemoStage = 'write' | 'build' | 'refine';
const stages: {id:DemoStage;label:string}[]=[{id:'write',label:'01 Write'},{id:'build',label:'02 Build'},{id:'refine',label:'03 Refine'}];
export function WorkspaceDemo({stage,onStageChange,install}:{install:()=>void;stage:DemoStage;onStageChange:(stage:DemoStage)=>void}) {
  const [draft,setDraft]=useState(initialSource);
  return <div className="workspace-demo"><div className="demo-tabs" role="tablist" aria-label="Workspace examples">{stages.map(item=><button key={item.id} id={`demo-tab-${item.id}`} role="tab" aria-selected={stage===item.id} aria-controls="demo-panel" tabIndex={stage===item.id?0:-1} onClick={()=>onStageChange(item.id)} onKeyDown={event=>{const i=stages.findIndex(item=>item.id===stage);const next=event.key==='ArrowRight'?(i+1)%3:event.key==='ArrowLeft'?(i+2)%3:event.key==='Home'?0:event.key==='End'?2:-1;if(next>=0){event.preventDefault();onStageChange(stages[next].id);document.getElementById(`demo-tab-${stages[next].id}`)?.focus();}}}>{item.label}</button>)}<span>LIVE LATEX / NO SETUP NEEDED</span></div><LiveDemo stage={stage} source={draft} edit={setDraft} install={install}/></div>;
}
