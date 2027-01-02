'use client';
import {useRouter} from 'next/navigation';
import { useEffectEvent } from 'react';
import { RestoreAccent } from '@/components/AccentPicker';
import { readPreference } from '@/lib/preferences';

import { isolateHistory } from '@codemirror/commands';
import {
  computeAppendBeforeDocumentEnd,
  minimalAIEdit,
  resolveCodeBlockDestination,
  suggestCodeFileName,
  validateCodeApply,
  validateNewCodeFilePath,
  validEditTarget,
  type AIEditTarget,
} from '@/lib/ai-conversation';

import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useAppDialog } from '@/components/AppDialog';
import { useServerSession } from '@/components/BackupSession';
import { Logo } from '@/components/Logo';
import { SaveQueue } from '@/lib/save-queue';
import {
  Minimize2,
  FileCode,
  AlertTriangle,
  X,
  Copy,
  Search,
  AlignLeft,
  WrapText,
  History,
  PanelLeftOpen,
  PanelLeftClose,
} from 'lucide-react';
import { FluidPillTrack } from '@/components/FluidPill';

import { BuildSettings, type ProjectBuildSettings } from '@/components/modals/BuildSettings';
import type { BuildRecipe } from '@/lib/build-settings';
import { Navbar } from '@/components/Navbar';
import { VezquillSetup } from '@/components/modals/VezquillSetup';
import { WorkspaceNavigator, type NavigatorMode, type WorkspaceCommand } from '@/components/modals/WorkspaceNavigator';
import { GlobalSettingsModal, type GlobalSettingsTab } from '@/components/modals/GlobalSettingsModal';
import { useBackdropDismiss, usePanelFocus } from '@/components/modals/usePanelFocus';
import { notifyCompile, notifyUser, StoppedTab } from '@/components/CompileAlerts';
import { MissingPackages } from '@/components/modals/MissingPackages';
import { ProblemsPanel } from '@/components/ProblemsPanel';
import { parseCompileLog, type CompileDiagnostic } from '@/lib/compile-diagnostics';
import { checkStyles, declaredStyles } from '@/lib/package-preflight';
import {PaperTools} from '@/components/modals/PaperTools';
import { WorkbenchTools } from '@/components/editor/WorkbenchTools';
import { definitions,environmentPair,targetAt } from '@/lib/workbench-tools';
import { buildProjectIndex,referenceDiagnostics } from '@/lib/project-index';
import { MobileWelcome } from '@/components/MobileWelcome';
import { StatusBar } from '@/components/StatusBar';
import { FileTree } from '@/components/sidebar/FileTree';
import { FileOutline } from '@/components/sidebar/FileOutline';
import { GitPanel } from '@/components/sidebar/GitPanel';
import { FindReplacePanel } from '@/components/editor/FindReplacePanel';
import { setAIReview } from '@/lib/editor-ai-review';
import { SpellChecker } from '@/components/editor/SpellChecker';
import { JournalTemplates } from '@/components/modals/JournalTemplates';
import { TemplateWizard } from '@/components/modals/TemplateWizard';
import { TableGenerator } from '@/components/modals/TableGenerator';
import { VisualEditor, type VisualTarget } from '@/components/modals/VisualEditor';
import { SymbolPalette } from '@/components/modals/SymbolPalette';
import { WordCountModal } from '@/components/modals/WordCountModal';
import { NewFileModal } from '@/components/modals/NewFileModal';
import { SnapshotDrawer } from '@/components/drawers/SnapshotDrawer';
import {
  AIAssistantDrawer,
  type CodeBlockApplyRequest,
  type EditorStateSnapshot,
  type ExternalAssistPrompt,
} from '@/components/ai/AIAssistantDrawer';
import type { CodeEditorHandle } from '@/components/editor/CodeEditor';
import { EditorTabs } from '@/components/editor/EditorTabs';
import type { QuickAIPayload } from '@/components/editor/QuickAIPill';
import {
  DEFAULT_EDITOR_PRODUCTIVITY_PREFERENCES,
  readEditorProductivityPreferences,
  subscribeEditorProductivityPreferences,
  type EditorProductivityPreferences,
} from '@/lib/workspace-preferences';
import { WELCOME_LATEX_CONTENT, WELCOME_BIB_CONTENT } from '@/lib/welcome-document';
import type { ProjectMetadata } from '@/lib/project-store';

// Dynamic client-side only imports for CodeMirror and PDFViewer to prevent SSR issues
const CodeEditor = dynamic(
  () => import('@/components/editor/CodeEditor').then(mod => mod.CodeEditor),
  { ssr: false }
);

const PDFViewer = dynamic(
  () => import('@/components/preview/PDFViewer').then(mod => mod.PDFViewer),
  { ssr: false }
);

export default function WorkspacePage() {
  // Project & Files State
  const [buildSettingsOpen,setBuildSettingsOpen] = useState(false);
  const autoBuildBaseline = useRef({ project: '', source: '' });
  const [paperOpen,setPaperOpen]=useState(false);
  const [journalOpen,setJournalOpen] = useState(false);
  const [gitBusy,setGitBusy] = useState(false);
  const gitBusyRef = useRef(false);
  const [projects, setProjects] = useState<ProjectMetadata[]>([]);
  const [currentProject, setCurrentProject] = useState<ProjectMetadata | null>(null);
  const [files, setFiles] = useState<Record<string, string>>({});
  const [tools,showTools]=useState<'keys'|'replace'|null>(null);
  const [focus,setFocus]=useState(false);
  const [tabs,setTabs]=useState<string[]>([]);
  const [baseline,setBaseline]=useState<Record<string,string>>({});
  const [activeFile, setActiveFile] = useState<string>('main.tex');
  const [engine, setEngine] = useState<'pdflatex' | 'xelatex' | 'lualatex'>('pdflatex');
  const [vezquillSetupOpen, setVezquillSetupOpen] = useState(false);
  const [visualTarget, setVisualTarget] = useState<VisualTarget | null>(null);
  const [layout, setLayout] = useState<'split' | 'editor' | 'pdf'>('split');
  const [editorWidth, setEditorWidth] = useState(50);
  const [serverRun, setServerRun] = useState('');
  const serverRunRef = useRef('');
  const editorWidthRef = useRef(50);
  const splitCustomizedRef = useRef(false);
  const [canStopServer, setCanStopServer] = useState(false);
  const [serverStopped, setServerStopped] = useState(false);
  const { stopHeartbeat } = useServerSession();
  const [wordWrap, setWordWrap] = useState(true);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try { setWordWrap(readPreference('vezquill_word_wrap') !== 'false'); } catch { /* Default to wrapping. */ }
    });
    const abort = new AbortController();
    fetch('/api/system', { signal: abort.signal }).then(response => response.json()).then(data => {
      if (abort.signal.aborted) return;
      serverRunRef.current = data.runId || '';
      setServerRun(data.runId);
      setCanStopServer(Boolean(data.managed || data.canStopServer));
      setVezquillSetupOpen(!data.setupAcknowledged);
      try {
        if (data.runId) {
          const runKey = 'vezquill-split-' + data.runId;
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const key = localStorage.key(i);
            if (key && key.startsWith('vezquill-split-') && key !== runKey) {
              localStorage.removeItem(key);
            }
          }
          if (splitCustomizedRef.current) {
            localStorage.setItem(runKey, String(editorWidthRef.current));
          } else {
            const saved = Number(localStorage.getItem(runKey));
            if (Number.isFinite(saved) && saved >= 25 && saved <= 75) {
              editorWidthRef.current = saved;
              setEditorWidth(saved);
            } else {
              editorWidthRef.current = 50;
              setEditorWidth(50);
            }
          }
        }
      } catch { /* Optional run-scoped split preference. */ }
    }).catch(() => {}).finally(() => {
      if (!abort.signal.aborted) window.dispatchEvent(new Event('vezquill:system-ready'));
    });
    return () => { abort.abort(); cancelAnimationFrame(frame); };
  }, []);
  const closeVezquillSetup = async () => {
    if (serverRun) {
      try {
        const response = await fetch('/api/system', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'acknowledge', runId: serverRun }) });
        if (!response.ok) throw new Error('Could not remember setup for this server run.');
      } catch { setWorkspaceError('Could not remember engine setup. Try again after checking the local server.'); return; }
    }
    setVezquillSetupOpen(false);
  };
  const engineRef = useRef(engine);
  useLayoutEffect(() => { engineRef.current = engine; }, [engine]);
  const [isModified, setIsModified] = useState<boolean>(false);

  // Layout & UI State
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const sidebarOpenRef = useRef(false);
  useEffect(() => {
    sidebarOpenRef.current = sidebarOpen;
  }, [sidebarOpen]);
  const [sidebarTab, setSidebarTab] = useState<'files' | 'outline' | 'git'>('files');
  const panesRef = useRef<HTMLDivElement>(null);
  const workbenchRef = useRef<HTMLDivElement>(null);
  const [workbenchWidth, setWorkbenchWidth] = useState(0);
  const assistantDocked = workbenchWidth >= 1040;
  const effectiveAssistantWidth = Math.min(400, Math.max(360, Math.round((workbenchWidth || 1280) * 0.25)));
  const [workspaceError, setWorkspaceError] = useState('');
  const [conflictedProject, setConflictedProject] = useState<string | null>(null);
  const [copyingConflict, setCopyingConflict] = useState(false);
  const [findOpen, setFindOpen] = useState<boolean>(false);
  const [formatMessage, setFormatMessage] = useState('');
  const [spellCheckEnabled, setSpellCheckEnabled] = useState<boolean>(false);

  // Cursor & Selection State
  const [cursorLine, setCursorLine] = useState<number>(1);
  const [cursorCol, setCursorCol] = useState<number>(1);
  const [selectedText, setSelectedText] = useState<string>('');

  // Compilation & PDF State
  const [isCompiling, setIsCompiling] = useState<boolean>(false);
  const [compileStatus, setCompileStatus] = useState<'idle' | 'compiling' | 'success' | 'error'>('idle');
  const [compileDurationMs, setCompileDurationMs] = useState<number>(0);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfStaleReason, setPdfStaleReason] = useState<'' | 'failed' | 'preflight' | 'cancelled' | 'source-changed'>('');
  const [compiledSnapshot, setCompiledSnapshot] = useState<{ project: string; key: string } | null>(null);
  const sourceKeyOf = (targetFiles: Record<string, string>, mainFile: string, eng: string, recipe = 'standard') =>
    JSON.stringify([mainFile, eng, recipe, Object.keys(targetFiles).sort().map(k => [k, targetFiles[k]])]);
  const [packageRecovery,setPackageRecovery]=useState<{files:string[];engine:string;project:string;timed:boolean;preflight?:boolean}|null>(null);
  const [compileLog, setCompileLog] = useState<string>('');
  const [compilerProblems, setCompilerProblems] = useState<CompileDiagnostic[]>([]);
  const [problemsOpen, setProblemsOpen] = useState(false);
  const problemsOpenedByError = useRef(false);
  const [proposalDismissToken, setProposalDismissToken] = useState(0);
  const [problemFilter, setProblemFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => { const update = () => setFullscreen(Boolean(document.fullscreenElement)); document.addEventListener('fullscreenchange', update); return () => document.removeEventListener('fullscreenchange', update); }, []);
  const toggleFullscreen = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen().catch(() => setWorkspaceError('Fullscreen is unavailable in this browser. Try F11.')); };
  const [navigatorMode, setNavigator] = useState<NavigatorMode | null>(null);
  const [chatSettingsHost, setChatSettingsHost] = useState<HTMLDivElement | null>(null);
  const [globalSettingsTab, setGlobalSettingsTab] = useState<GlobalSettingsTab | null>(null);
  const [editorPrefs, setEditorPrefs] = useState<EditorProductivityPreferences>(
    DEFAULT_EDITOR_PRODUCTIVITY_PREFERENCES
  );
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setEditorPrefs(readEditorProductivityPreferences());
    });
    const unsub = subscribeEditorProductivityPreferences(setEditorPrefs);
    return () => {
      cancelAnimationFrame(frame);
      unsub();
    };
  }, []);
  const [diagnosticSource,setDiagnosticSource] = useState<Record<string, string> | null>(null);
  const sourceProblems = useMemo(() => referenceDiagnostics(files), [files]);
  const problems = [...compilerProblems, ...sourceProblems];
  const problemsStale = Boolean(diagnosticSource && JSON.stringify(diagnosticSource) !== JSON.stringify(files));
  const [logModalOpen, setLogModalOpen] = useState<boolean>(false);
  const logPanelRef = usePanelFocus<HTMLDivElement>(logModalOpen, () => setLogModalOpen(false));
  const logBackdropDismiss = useBackdropDismiss(() => setLogModalOpen(false));

  // Modals & Drawers State
  const [templatesOpen, setTemplatesOpen] = useState<boolean>(false);
  const [tableGenOpen, setTableGenOpen] = useState<boolean>(false);
  const [symbolsOpen, setSymbolsOpen] = useState<boolean>(false);
  const [wordCountOpen, setWordCountOpen] = useState<boolean>(false);
  const [newFileOpen, setNewFileOpen] = useState<boolean>(false);
  const [snapshotDrawerOpen, setSnapshotDrawerOpen] = useState<boolean>(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState<boolean>(false);
  const isNarrowOverlay = () => typeof window !== 'undefined' && window.innerWidth < 1040;
  const toggleSidebar = useCallback(() => {
    const nextOpen = !sidebarOpenRef.current;
    sidebarOpenRef.current = nextOpen;
    if (nextOpen && isNarrowOverlay()) setAiDrawerOpen(false);
    setSidebarOpen(nextOpen);
  }, []);
  const openAssist = useCallback(() => {
    if (isNarrowOverlay()) {
      sidebarOpenRef.current = false;
      setSidebarOpen(false);
    }
    setAiDrawerOpen(true);
  }, []);
  const toggleAssist = useCallback(() => {
    setAiDrawerOpen(open => {
      const nextOpen = !open;
      if (nextOpen && isNarrowOverlay()) {
        sidebarOpenRef.current = false;
        setSidebarOpen(false);
      }
      return nextOpen;
    });
  }, []);
  const externalPromptSeq = useRef(0);
  const [externalAssistPrompt, setExternalAssistPrompt] = useState<ExternalAssistPrompt | null>(null);
  const [resumeSessionId, setResumeSessionId] = useState<string | null>(null);

  // Inline AI Diff State
  const [diffState, setDiffState] = useState<{
    isOpen: boolean;
    originalText: string;
    suggestedText: string;
  }>({
    isOpen: false,
    originalText: '',
    suggestedText: '',
  });

  const editorRef = useRef<CodeEditorHandle | null>(null);
  const diffTarget = useRef<AIEditTarget | null>(null);
  const diffCode = useRef('');
  const docRevisionRef = useRef(1);
  const aiSourceIdentity = useRef({ project: currentProject?.id || 'default', file: activeFile });
  useLayoutEffect(() => { aiSourceIdentity.current = { project: currentProject?.id || 'default', file: activeFile }; }, [currentProject?.id,activeFile]);
  useEffect(() => {
    editorRef.current?.previewAIEdit(null);
    diffTarget.current = null;
  }, [activeFile, currentProject?.id]);
  const router=useRouter();
  const openedId=currentProject?.id;
  useEffect(()=>{
    if(!openedId)return;
    try{
      const ids:string[]=JSON.parse(localStorage.getItem('vezquill-recent')||'[]');
      localStorage.setItem('vezquill-recent',JSON.stringify([openedId,...ids.filter(id=>id!==openedId)].slice(0,50)));
    }catch{}
  },[openedId]);
  const saveQueue = useRef(new SaveQueue());
  const loadRevision = useRef(0);
  const historyRestoreBusy = useRef(false);
  const [isLoadingProject, setIsLoadingProject] = useState(false);
  const [savedVersion, setSavedVersion] = useState(0);
  const saveRevision = useRef(0);
  const diskBaselines = useRef(new Map<string,string>());
  const diskRevisions = useRef(new Map<string, number>());
  const tabChannel=useRef<BroadcastChannel|null>(null);
  const [changedElsewhere,setChangedElsewhere]=useState('');
  useEffect(()=>{
    if(!currentProject?.id||typeof BroadcastChannel==='undefined')return;
    const channel=new BroadcastChannel('vezquill-saved');
    tabChannel.current=channel;
    channel.onmessage=event=>{
      if(event.data?.id===currentProject.id&&event.data.revision>(diskRevisions.current.get(currentProject.id)??0))
        setChangedElsewhere(currentProject.id);
    };
    return ()=>{tabChannel.current=null;channel.close();};
  },[currentProject?.id]);
  const putProject = useCallback(async (id: string, body: object) => {
    const response = await fetch('/api/projects/' + encodeURIComponent(id), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Vezquill-Baseline':diskBaselines.current.get(id) || '', 'If-Match': '"' + diskRevisions.current.get(id) + '"' },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (response.status === 412) {
      setConflictedProject(id);
      setWorkspaceError(result.error);
    }
    if (!response.ok || !result.ok) throw new Error(result.error || 'Saving failed. Your edits remain in this tab.');
    diskBaselines.current.set(id,result.fingerprint);
    diskRevisions.current.set(id, result.metadata.revision);
    tabChannel.current?.postMessage({id,revision:result.metadata.revision});
    return result;
  }, []);
  const compileRevision = useRef(0);
  const compileRequest = useRef<Promise<Response> | null>(null);
  const preflightSuccess=useRef('');
  const retryBuild=useRef<[Record<string,string>,string,'pdflatex'|'xelatex'|'lualatex',string,BuildRecipe,boolean,boolean,boolean]|null>(null);
  const [partialPreview,setPartialPreview]=useState(false);
  const packageAttempts=useRef(new Set<string>());
  const compileAbort = useRef<AbortController | null>(null);
  const [pdfJump,setPdfJump]=useState<{page:number;x:number;y:number}|null>(null);
  const compiledSource = useRef<{ mapId?:string; project: string; main: string; files: Record<string, string> } | null>(null);
  const syncRevision = useRef(0);
  const [sourceJump, setSourceJump] = useState<{ project: string; file: string; line: number; column: number } | null>(null);
  const [editorEpoch, setEditorEpoch] = useState(0);
  const { ask, choose, dialog } = useAppDialog();
  const [compiledEngine, setCompiledEngine] = useState('');
  const [compilerBanner, setCompilerBanner] = useState('');

  useEffect(() => {
    const container = workbenchRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => setWorkbenchWidth(entry.contentRect.width));
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const updateEditorSplit = (next: number) => {
    const clamped = Math.max(25, Math.min(75, Math.round(next * 10) / 10));
    splitCustomizedRef.current = true;
    editorWidthRef.current = clamped;
    setEditorWidth(clamped);
    try {
      const run = serverRunRef.current;
      if (run) localStorage.setItem('vezquill-split-' + run, String(clamped));
    } catch { /* Optional run-scoped split preference. */ }
  };

  const closeAssistant = () => {
    setAiDrawerOpen(false);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('[aria-controls="vezquill-assist-panel"]')?.focus());
  };

  const editorKey=JSON.stringify([activeFile,currentProject?.id]);
  const [lastEditorKey,setLastEditorKey]=useState(editorKey);
  if(lastEditorKey!==editorKey){
    setLastEditorKey(editorKey);
    setFormatMessage('');
    setDiffState({isOpen:false,originalText:'',suggestedText:''});
  }
  if(packageRecovery && (packageRecovery.engine!==engine || packageRecovery.project!==(currentProject?.id||'default')))setPackageRecovery(null);

  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 760px)');
    const updateSidebar = () => { if (narrow.matches) setSidebarOpen(false); };
    updateSidebar();
    narrow.addEventListener('change', updateSidebar);
    return () => narrow.removeEventListener('change', updateSidebar);
  }, []);

  // Compile helper
  const compileWithPayload = async (
    targetFiles: Record<string, string>,
    mainFile: string,
    targetEngine: 'pdflatex' | 'xelatex' | 'lualatex',
    projId: string,
    recipe: BuildRecipe = currentProject?.buildRecipe || 'standard',
    packageRetry=false, chapterPreview=false, timed=false
  ) => {
    if(!packageRetry)packageAttempts.current.clear();
    retryBuild.current=[targetFiles,mainFile,targetEngine,projId,recipe,true,chapterPreview,timed];
    const revision = ++compileRevision.current;
    
    setIsCompiling(true);
    setCompileStatus('compiling');
    setPackageRecovery(null);
    const start = Date.now();

    try {
      // A project change can invalidate a request without stopping its native process.
      // Wait for it before launching the newly selected engine.
      await compileRequest.current?.catch(() => undefined);
      if (revision !== compileRevision.current) return;
      const controller = new AbortController();
      compileAbort.current = controller;
      const styles=packageRetry?[]:declaredStyles(targetFiles[mainFile]||'',targetFiles);
      const signature=JSON.stringify([targetEngine,styles]);
      if(!packageRetry && styles.length>0 && preflightSuccess.current!==signature){
        // Local probes only. If the distribution lacks kpsewhich, defer to the compiler.
        const missing=await checkStyles(styles,async files=>{
          if(revision!==compileRevision.current)throw Error('Compilation superseded');
          const response=await fetch('/api/packages',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'check',engine:targetEngine,files})});
          if(!response.ok)throw Error('Local package check unavailable');
          return (await response.json()).missing;
        }).catch(()=>null);
        if(revision!==compileRevision.current)return;
        if(missing?.length===0)preflightSuccess.current=signature;
        if(missing?.length){
          setCompileStatus('idle');
          setPdfStaleReason('preflight');
          setPackageRecovery({timed,preflight:true,files:missing,engine:targetEngine,project:projId});
          return;
        }
      }
      const pending = fetch('/api/compile', {
        signal: controller.signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chapterPreview, files: targetFiles,
          mainFile: mainFile || 'main.tex',
          engine: targetEngine,
          recipe,
          synctex: true,
          projectId: projId || 'default',
        }),
      });
      compileRequest.current = pending;
      const res = await pending;

      const elapsed = Date.now() - start;
      if (revision !== compileRevision.current) return;
      setCompileDurationMs(elapsed);

      if (res.ok) {
        if (res.headers.get('X-Compile-Engine') !== targetEngine) throw new Error('Compiler result does not match the selected engine. Please compile again.');
        const blob = await res.blob();
        if (revision !== compileRevision.current) return;
        setPartialPreview(chapterPreview);
        retryBuild.current=null;
        setPdfBlob(blob);
        setPdfJump(null);
        compiledSource.current = { mapId:res.headers.get('X-SyncTeX-Map')||undefined, project: projId || 'default', main: decodeURIComponent(res.headers.get('X-Compile-Main') || encodeURIComponent(mainFile)), files: { ...targetFiles } };
        setCompiledEngine(res.headers.get('X-Compile-Engine') || targetEngine);
        setCompilerBanner(res.headers.get('X-Compile-Compiler') || '');
        setCompileStatus('success');
        setPdfStaleReason('');
        if (!chapterPreview) {
          setCompiledSnapshot({ project: projId || 'default', key: sourceKeyOf(targetFiles, mainFile || 'main.tex', targetEngine, recipe) });
        }
        notifyCompile('Compilation complete. Your PDF is ready.');
        setCompileLog('');
        const encoded = res.headers.get('X-Compile-Diagnostics');
        try {
          const parsed: CompileDiagnostic[] = encoded ? JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded), char => char.charCodeAt(0)))) : [];
          setCompilerProblems(parsed); setCompileLog(parsed.length ? 'Successful compilation: bounded warning summary (up to 12 warnings).\n\n' + parsed.map(item => `${item.file || ''}${item.line ? ':' + item.line : ''} ${item.message}`).join('\n') : 'Compilation succeeded without recorded warnings.');
          if (problemsOpenedByError.current || parsed.length === 0) {
            problemsOpenedByError.current = false;
            setProblemsOpen(false);
          }
        } catch {
          setCompilerProblems([]);
          if (problemsOpenedByError.current) {
            problemsOpenedByError.current = false;
            setProblemsOpen(false);
          }
        }
        setDiagnosticSource({ ...targetFiles });

        // Never save the temporary includeonly directive into project history.
        if (projId && !chapterPreview) {
          fetch(`/api/projects/${encodeURIComponent(projId)}/snapshots`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'auto',
              files: targetFiles,
              activeFile: mainFile,
            }),
          }).catch(() => {});
        }
      } else {
        const errData = await res.json();
        if (revision !== compileRevision.current) return;
        setCompileStatus('error');
        setPdfStaleReason('failed');
        setCompileLog(errData.log || 'Compilation failed.');
        const repeated=errData.missingPackages?.find((file:string)=>packageAttempts.current.has(file));
        if(repeated){
          setWorkspaceError(`The compiler still reports ${repeated} missing after verification. Check the selected engine and project paths.`);
        }else if(errData.missingPackages?.length) setPackageRecovery({timed,files:errData.missingPackages,engine:targetEngine,project:projId});
        setCompilerProblems(errData.diagnostics || parseCompileLog(errData.log || 'Compilation failed.', Object.keys(targetFiles), mainFile));
        setDiagnosticSource({ ...targetFiles });
        if(repeated||!errData.missingPackages?.length){
          notifyCompile('Compilation stopped. Review the Problems panel.');
          setProblemFilter('all');
          problemsOpenedByError.current = true;
          setProblemsOpen(true);
        }
      }
    } catch (err) {
      if (revision !== compileRevision.current) return;
      setCompileStatus('error');
      setPdfStaleReason('failed');
      notifyCompile('Compilation failed. Check the editor for details.');
      setCompileLog((err as Error).message);
      problemsOpenedByError.current = true;
      setCompilerProblems([{ severity: 'error', message: (err as Error).message }]); setProblemsOpen(true);
    } finally {
      if (revision === compileRevision.current) setIsCompiling(false);
    }
  };

  // Load project by ID
  const loadProject = async (id: string) => {
    if (historyRestoreBusy.current) { setWorkspaceError('Wait for the history restore to finish before switching projects.'); return; }
    const revision = ++loadRevision.current;
    editorRef.current?.previewAIEdit(null);
    diffTarget.current = null;
    setIsLoadingProject(true);
    setFindOpen(false);
    setDiffState({ isOpen: false, originalText: '', suggestedText: '' });
    ++compileRevision.current;
    setIsCompiling(false);
    setCompileStatus('idle');
    setCompileLog('');
    setCompilerProblems([]); setDiagnosticSource(null); 
    try {
      await saveQueue.current.flush();
      if (revision !== loadRevision.current) return;
      const res = await fetch(`/api/projects/${encodeURIComponent(id)}`);
      const data = await res.json();
      if (revision !== loadRevision.current) return;
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not load project.');
      if (data.ok && data.project) {
        setPdfBlob(null);
        setPdfStaleReason('');
        setCompiledSnapshot(null);
        diskBaselines.current.set(id,data.fingerprint);
        diskRevisions.current.set(id, data.project.metadata.revision ?? 0);
        if (currentProject && currentProject.id !== id) {
          const location=new URL(window.location.href);
          location.searchParams.set('project',id);
          window.history.replaceState(window.history.state,'',location);
        }
        setCurrentProject(data.project.metadata);
        setChangedElsewhere('');
        setConflictedProject(null);
        setFiles(data.project.files || {});
        const main = data.project.metadata.mainFile || 'main.tex';
        setBaseline(data.project.files||{});
        setTabs([main]);setActiveFile(main);
        docRevisionRef.current += 1;
        try{
          const session=JSON.parse(localStorage.getItem('vezquill-session-'+id)||'null');
          const valid=(name:string)=>Object.hasOwn(data.project.files,name)&&!data.project.files[name].startsWith('data:');
          if(session&&valid(session.activeFile)){
            setActiveFile(session.activeFile);
            setTabs(session.tabs.filter(valid));
            setSourceJump({file:session.activeFile,project:id,line:session.cursorLine||1,column:session.cursorCol||1});
          }
        }catch{}
        setCursorLine(1);
        setCursorCol(1);
        setSelectedText('');
        setResumeSessionId(null);
        setExternalAssistPrompt(null);
        const eng = data.project.metadata.engine || 'pdflatex';
        setEngine(eng);

        setIsModified(false);
        setWorkspaceError('');

        // Restore last cached full PDF for this project (distinguishing fresh vs stale source).
        const loadedFiles = data.project.files || {};
        const loadedRecipe = data.project.metadata.buildRecipe || 'standard';
        void fetch(`/api/projects/${encodeURIComponent(id)}/preview`, { cache: 'no-store' })
          .then(async prevRes => {
            if (!prevRes.ok || prevRes.status === 204 || revision !== loadRevision.current) return;
            const prevBlob = await prevRes.blob();
            if (revision !== loadRevision.current || prevBlob.size === 0) return;
            const isStale = prevRes.headers.get('X-Preview-Stale') === 'true';
            setPdfBlob(prevBlob);
            if (isStale) {
              setCompiledSnapshot(null);
              setPdfStaleReason('source-changed');
            } else {
              setCompiledSnapshot({ project: id, key: sourceKeyOf(loadedFiles, main, eng, loadedRecipe) });
              setPdfStaleReason('');
            }
          })
          .catch(() => {});

        // First-run Vezquill setup must finish before starting native compilation.
      }
    } catch (err) {
      if (revision === loadRevision.current) setWorkspaceError((err as Error).message);
    } finally {
      if (revision === loadRevision.current) setIsLoadingProject(false);
    }
  };

  const openInitialProject = useEffectEvent(loadProject);
  // Fetch projects on initial load
  useEffect(() => {
    fetch('/api/projects')
      .then(res => res.json())
      .then(data => {
        if (data.ok && data.projects?.length > 0) {
          setProjects(data.projects);
          const requested = new URLSearchParams(window.location.search).get('project');
          const selected = data.projects.find((item: ProjectMetadata) => item.id === requested);
          const tool=new URLSearchParams(window.location.search).get('tool');
          void openInitialProject(selected?.id ?? data.projects[0].id).then(()=>{
            if(tool==='import')setJournalOpen(true);
            if(tool==='health')setPaperOpen(true);
            if(tool==='history'||tool==='import'||tool==='health'){
              const clean=new URL(window.location.href);clean.searchParams.delete('tool');
              window.history.replaceState(window.history.state,'',clean);
            }
            if(tool==='history')setSnapshotDrawerOpen(true);
          });
        }
      })
      .catch(() => setWorkspaceError('Could not load projects. Please reload to try again.'));
  }, []);

  async function saveConflictCopy() {
    if (!currentProject || copyingConflict || conflictedProject !== currentProject.id) return;
    const revision = saveRevision.current;
    setCopyingConflict(true);
    try {
      await saveQueue.current.flush().catch(() => {});
      const response = await fetch('/api/projects', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...currentProject, name: currentProject.name.slice(0,93) + ' (copy)', engine, files }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || 'Could not save a copy.');
      setProjects(items => [result.metadata, ...items]);
      if (revision !== saveRevision.current || aiSourceIdentity.current.project !== currentProject.id) {
        setWorkspaceError('The copy was saved. This tab has additional changes.');
        return;
      }
      saveQueue.current = new SaveQueue();
      await loadProject(result.id);
    } catch (error) {
      setWorkspaceError((error as Error).message);
    } finally {
      setCopyingConflict(false);
    }
  }

  // Debounced auto-save project files
  const scheduleSave = useCallback(
    (updatedFiles: Record<string, string>, selectedEngine = engine) => {
      if (!currentProject) return;
      const revision = ++saveRevision.current;

      setIsModified(true);
      saveQueue.current.schedule(async () => {
        try {
          await putProject(currentProject.id, {
              name: currentProject.name,
              engine: selectedEngine,
              mainFile: currentProject.mainFile || 'main.tex',
              buildRecipe: currentProject.buildRecipe || 'standard',
              autoCompile: currentProject.autoCompile === true,
              wordGoal: currentProject.wordGoal ?? null,
              files: updatedFiles,
          });
          setBaseline(updatedFiles);
          setSavedVersion(value => value + 1);
          if (revision === saveRevision.current) {
            setWorkspaceError('');
            setIsModified(false);
          }
        } catch (err) {
          if (revision === saveRevision.current) setWorkspaceError((err as Error).message);
          throw err;
        }
      });
    },
    [currentProject, engine, putProject]
  );

  // Editor content change handler
  const handleEditorChange = (newVal: string) => {
    docRevisionRef.current += 1;
    const updated = { ...files, [activeFile]: newVal };
    setFiles(updated);
    scheduleSave(updated);
  };

  // Switch active file
  const handleSelectFile = (fileName: string) => {
    if (fileName === activeFile) return;
    docRevisionRef.current += 1;
    setTabs(prev=>[...new Set([...prev,fileName])]);
    setActiveFile(fileName);
    setCursorLine(1);
    setCursorCol(1);
    setSelectedText('');
  };

  // Close an open editor tab without closing the last tab
  const handleCloseTab = (fileName: string) => {
    const openTabs = Array.from(new Set([...tabs, activeFile])).filter(file => Object.hasOwn(files, file));
    if (openTabs.length <= 1) return;
    const nextTabs = openTabs.filter(file => file !== fileName);
    setTabs(nextTabs);
    if (activeFile === fileName) {
      const main = currentProject?.mainFile || 'main.tex';
      const closedIndex = openTabs.indexOf(fileName);
      const fallback = nextTabs.includes(main)
        ? main
        : nextTabs[Math.max(0, closedIndex - 1)] || nextTabs[0];
      if (fallback) {
        setActiveFile(fallback);
        setCursorLine(1);
        setCursorCol(1);
        setSelectedText('');
      }
    }
  };

  // Close all other open editor tabs
  const handleCloseOtherTabs = (fileName: string) => {
    if (!Object.hasOwn(files, fileName)) return;
    setTabs([fileName]);
    if (activeFile !== fileName) {
      setActiveFile(fileName);
      setCursorLine(1);
      setCursorCol(1);
      setSelectedText('');
    }
  };

  // Compilation function
  const handleFormatCode = () => {
    if (isLoadingProject || !activeFile.endsWith('.tex')) return;
    const changed = editorRef.current?.formatCode();
    setFormatMessage(changed ? 'Code formatted · Ctrl+Z to undo' : 'Indentation is already clean');
  };

  const handleCompileRef = useRef<(() => Promise<void>) | null>(null);
  const handleSelectFileRef = useRef<((fileName: string) => void) | null>(null);
  const acceptAIEditRef = useRef<((target: AIEditTarget, suggestedText: string) => boolean) | null>(null);
  const retryCompilation=()=>{
    const args=retryBuild.current;
    if(args&&args[3]===(currentProject?.id||'default')&&args[2]===engine)void compileWithPayload(...args);
  };
  const handleCompile = async () => {
    if (isCompiling) {
      compileAbort.current?.abort();
      ++compileRevision.current;
      setIsCompiling(false);
      setCompileStatus('idle');
      setPdfStaleReason('cancelled');
      setCompileLog('Compilation cancelled. The previous preview has been retained.');
      return;
    }
    if (gitBusyRef.current) return;
    if (isCompiling || isLoadingProject) return;

    if (diffTarget.current && !acceptAIEditRef.current?.(diffTarget.current, diffCode.current)) return;

    // Ensure latest text is in files
    const latestFiles = { ...files };
    if (editorRef.current) {
      const currentVal = editorRef.current.getValue();
      latestFiles[activeFile] = currentVal;
      setFiles(latestFiles);
    }

    const main = currentProject?.mainFile || 'main.tex';
    const projId = currentProject?.id || 'default';
    const recipe = currentProject?.buildRecipe || 'standard';
    autoBuildBaseline.current = { project: projId, source: JSON.stringify([latestFiles, engineRef.current, main, recipe]) };
    await compileWithPayload(
      latestFiles,
      main,
      engineRef.current,
      projId,
      recipe, false, false, true
    );
  };

  const autoBuildContext = useRef({ source: '', blocked: true });
  useLayoutEffect(() => {
    autoBuildContext.current = {
      source: JSON.stringify([files, engine, currentProject?.mainFile, currentProject?.buildRecipe]),
      blocked: !!packageRecovery || !currentProject?.autoCompile || isLoadingProject || isCompiling || vezquillSetupOpen || diffState.isOpen || gitBusy || snapshotDrawerOpen || buildSettingsOpen,
    };
  });
  const autoBuild = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    autoBuild.current = async () => {
      if (!currentProject || diffTarget.current || gitBusyRef.current) return;
      const revision = loadRevision.current, source = autoBuildContext.current.source;
      try { await saveQueue.current.flush(); }
      catch { setWorkspaceError('Auto-compile paused because saving failed.'); return; }
      if (revision !== loadRevision.current || source !== autoBuildContext.current.source || autoBuildContext.current.blocked || diffTarget.current || gitBusyRef.current) return;
      autoBuildBaseline.current = { project: currentProject.id, source };
      await compileWithPayload(files, currentProject.mainFile, engineRef.current, currentProject.id);
    };
  });
  useEffect(() => {
    if (!currentProject) return;
    const source = JSON.stringify([files, engine, currentProject.mainFile, currentProject.buildRecipe]);
    const previous = autoBuildBaseline.current;
    if (previous.project !== currentProject.id || !currentProject.autoCompile || isLoadingProject) {
      autoBuildBaseline.current = { project: currentProject.id, source }; return;
    }
    if (previous.source === source || isCompiling || vezquillSetupOpen || diffState.isOpen || gitBusy || snapshotDrawerOpen || buildSettingsOpen) return;
    const timer = setTimeout(() => {
      void autoBuild.current();
    }, 1200);
    return () => clearTimeout(timer);
  }, [files, engine, currentProject, isLoadingProject, isCompiling, vezquillSetupOpen, diffState.isOpen, gitBusy, snapshotDrawerOpen, buildSettingsOpen]);

  const saveBuildSettings = async (settings: ProjectBuildSettings) => {
    if (!currentProject || gitBusyRef.current) throw new Error('Wait until the project is ready.');
    if (!settings.name || settings.name.length > 100 || !settings.mainFile.endsWith('.tex') || files[settings.mainFile] === undefined) throw new Error('Choose a name and an existing main .tex file.');
    await saveQueue.current.flush();
    const metadata = { ...currentProject, ...settings };
    await saveQueue.current.enqueue(async () => {
      const result = await putProject(metadata.id, { ...metadata, engine: engineRef.current, files });
      setCurrentProject(result.metadata); setProjects(items=>items.map(item=>item.id===metadata.id?result.metadata:item));
      setIsModified(false);
    });
  };

  // SyncTeX Jump: PDF -> Source (Ctrl+Click on PDF)
  const handleSyncTexFromPDF = async (page: number, x: number, y: number) => {
    const revision = ++syncRevision.current;
    const projectRevision = loadRevision.current;
    const compileVersion = compileRevision.current;
    const compiled = compiledSource.current;
    if (!compiled || compiled.project !== currentProject?.id || isCompiling) return;
    try {
      const res = await fetch('/api/synctex', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'edit',mapId:compiled.mapId,
          projectId: currentProject?.id || 'default',
          pdfFile: compiled.main.split(/[\\/]/).at(-1)!.replace(/\.tex$/i, '.pdf'),
          page,
          x,
          y,
        }),
      });
      const data = await res.json();
      if (revision !== syncRevision.current || projectRevision !== loadRevision.current || compileVersion !== compileRevision.current) return;
      if (data.ok && data.result) {
        const { file, line, column } = data.result;
        if (files[file] === undefined) {
          setWorkspaceError('The PDF points to a source file that is no longer in this project. Recompile to refresh the map.');
          return;
        }
        if (files[file] !== compiled.files[file]) {
          setWorkspaceError('The source has changed since this PDF was compiled. Recompile for an accurate source jump.');
          return;
        }
        setWorkspaceError('');
        if (layout === 'pdf') setLayout('split');
        handleSelectFile(file);
        setSourceJump({ project: compiled.project, file, line, column: Math.max(1, column) });
      } else {
        setWorkspaceError(data.error || 'No source location found here. Try clicking directly on text or an equation.');
      }
    } catch (err) {
      if (revision === syncRevision.current) setWorkspaceError(`Source lookup failed: ${(err as Error).message}`);
    }
  };

  const jumpToSource = (file: string, line: number, column = 1) => {
    if (!currentProject || files[file] === undefined) { setWorkspaceError('That source file is not in the current project.'); return; }
    if (layout === 'pdf') setLayout('split');
    handleSelectFile(file); setSourceJump({ project: currentProject.id, file, line, column });
  };

  // Run after the selected file's editor has mounted; no guessed switching delay.
  useEffect(() => {
    if (!sourceJump || sourceJump.project !== currentProject?.id || sourceJump.file !== activeFile) return;
    const frame = requestAnimationFrame(() => {
      if (!editorRef.current?.getEditorView()) return;
      editorRef.current?.jumpToLine(sourceJump.line, sourceJump.column);
      setSourceJump(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [sourceJump, activeFile, currentProject?.id, editorEpoch]);

  // Insert code at cursor from AI or Symbol Palette or Table Generator
  const handleInsertAtCursor = (code: string) => {
    editorRef.current?.insertAtCursor(code);
  };
  const openVisualEditor = (kind: VisualTarget['kind']) => {
    const view = editorRef.current?.getEditorView();
    if (!view || !activeFile.endsWith('.tex') || isLoadingProject) return;
    if (diffTarget.current) { setWorkspaceError('Accept or reject the pending inline edit before opening the visual editor.'); return; }
    setVisualTarget({ kind, file: activeFile, project: currentProject?.id || 'default', source: view.state.doc.toString(), cursor: view.state.selection.main.head, files: { ...files } });
  };
  const verifyCandidate = async (target: AIEditTarget, code: string) => {
    const view = editorRef.current?.getEditorView();
    if (!view || !validEditTarget(target, currentProject?.id || 'default', activeFile, view.state.doc.toString())) throw new Error('Source changed. Request a new repair against the current document.');
    const candidate = { ...files, [activeFile]: target.document.slice(0, target.from) + code + target.document.slice(target.to) };
    const candidateEngine = engineRef.current;
    const response = await fetch('/api/compile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files: candidate, mainFile: currentProject?.mainFile || 'main.tex', engine: candidateEngine, synctex: false }) });
    if (!response.ok) {
      const failure = await response.json();
      const rawLog = String(failure.log || failure.error || 'Verification failed.');
      const parsed = Array.isArray(failure.diagnostics) && failure.diagnostics.length
        ? failure.diagnostics as CompileDiagnostic[]
        : parseCompileLog(rawLog, Object.keys(candidate), currentProject?.mainFile || 'main.tex');
      const topErrors = parsed.filter(d => d.severity === 'error').slice(0, 2);
      const summary = topErrors.length
        ? topErrors.map(d => `${d.file || 'main.tex'}${d.line ? `:${d.line}` : ''}: ${d.message}`).join(' · ')
        : rawLog.replace(/\s+/g, ' ').trim().slice(0, 220);
      return { ok: false, message: `Verification still reports errors: ${summary}` };
    }
    if (response.headers.get('X-Compile-Engine') !== candidateEngine) { await response.body?.cancel(); throw new Error('The verification engine did not match the requested engine. Retry after checking setup.'); }
    await response.body?.cancel(); return { ok: true, message: 'Candidate compiled successfully with ' + candidateEngine + '. Review and accept the inline edit to apply it.' };
  };

  const getEditorSnapshot = useCallback((): EditorStateSnapshot => {
    const view = editorRef.current?.getEditorView();
    const projectId = currentProject?.id || 'default';
    const doc = view ? view.state.doc.toString() : files[activeFile] || '';
    const sel = view ? view.state.selection.main : { from: 0, to: 0 };
    const isBinary = Boolean(files[activeFile]?.startsWith('data:')) || /\.(png|jpe?g|pdf|eps|svg)$/i.test(activeFile);
    const readOnly = Boolean(view?.state.readOnly) || isLoadingProject || copyingConflict || diffState.isOpen || gitBusy || isBinary;
    return {
      projectId,
      file: activeFile,
      document: doc,
      selectionFrom: sel.from,
      selectionTo: sel.to,
      selectedText: sel.from < sel.to ? doc.slice(sel.from, sel.to) : '',
      revision: docRevisionRef.current,
      readOnly,
    };
  }, [currentProject?.id, files, activeFile, isLoadingProject, copyingConflict, diffState.isOpen, gitBusy]);

  const getAIEditTarget = (finalizePending = false): AIEditTarget | null => {
    if (finalizePending && diffTarget.current && !acceptAIEdit(diffTarget.current, diffCode.current)) return null;
    const view = editorRef.current?.getEditorView();
    if (!view || isLoadingProject) return null;
    const document = view.state.doc.toString();
    const selection = view.state.selection.main;
    return {
      project: currentProject?.id || 'default',
      file: activeFile,
      document,
      from: selection.from,
      to: selection.to,
    };
  };

  const handleRequestDiff = (target: AIEditTarget, suggestedText: string) => {
    const view = editorRef.current?.getEditorView();
    if (!view || isLoadingProject || !validEditTarget(target, aiSourceIdentity.current.project, aiSourceIdentity.current.file, view.state.doc.toString())) {
      setWorkspaceError('This suggestion belongs to a different or changed source. Ask Vezquill Assist for an updated edit in the current file.');
      return;
    }
    if (diffTarget.current) { setWorkspaceError("Accept or reject the pending edit first."); return; }
    const minimal = minimalAIEdit(target, suggestedText);
    target = minimal.target; suggestedText = minimal.code;
    if (target.from === target.to && !suggestedText) return;
    diffTarget.current = target;
    diffCode.current = suggestedText;
    setDiffState({ isOpen: true, originalText: target.document.slice(target.from, target.to), suggestedText });
    if (layout === 'pdf') setLayout('split');
    editorRef.current?.previewAIEdit({ from: target.from, to: target.to, code: suggestedText, accept: () => acceptAIEdit(target, suggestedText), reject: handleRejectDiff });
  };

  const acceptAIEdit = (target: AIEditTarget, suggestedText: string) => {
    const view = editorRef.current?.getEditorView();
    if (!view || !target || isLoadingProject || !validEditTarget(target, aiSourceIdentity.current.project, aiSourceIdentity.current.file, view.state.doc.toString())) {
      setWorkspaceError('The document changed. Reopen the suggestion against the current text before applying it.');
      return false;
    }
    view.dispatch({ changes: { from: target.from, to: target.to, insert: suggestedText }, selection: { anchor: target.from + suggestedText.length }, effects: setAIReview.of(null), annotations: isolateHistory.of('full'), userEvent: 'input.ai' });
    view.focus();
    diffTarget.current = null;
    setDiffState({ isOpen: false, originalText: '', suggestedText: '' });
    setProposalDismissToken(n => n + 1);
    return true;
  };
  useLayoutEffect(() => {
    handleCompileRef.current = handleCompile;
    handleSelectFileRef.current = handleSelectFile;
    acceptAIEditRef.current = acceptAIEdit;
  });

  const pendingCodeBlockRef = useRef<{
    action: CodeBlockApplyRequest['action'];
    code: string;
    language: string;
    targetFile: string;
  } | null>(null);

  const executeCodeApplyOnActiveView = useCallback(
    async (
      req: CodeBlockApplyRequest,
      targetFile: string
    ): Promise<{ ok: boolean; message?: string }> => {
      const view = editorRef.current?.getEditorView();
      if (!view || isLoadingProject || copyingConflict || gitBusyRef.current) {
        return { ok: false, message: 'Editor is currently busy or unavailable.' };
      }
      const snapshotProject = currentProject?.id || 'default';
      const snapshotDoc = view.state.doc.toString();
      const snapshotRev = docRevisionRef.current;
      const sel = view.state.selection.main;
      const isBinary =
        Boolean(files[targetFile]?.startsWith('data:')) ||
        /\.(png|jpe?g|pdf|eps|svg)$/i.test(targetFile);
      const isReadOnly = view.state.readOnly || diffState.isOpen || isBinary;

      const recheck = (from: number, to: number) => {
        const liveView = editorRef.current?.getEditorView();
        if (!liveView) return { ok: false as const, reason: 'Editor is no longer mounted.' };
        const liveBinary =
          Boolean(files[activeFile]?.startsWith('data:')) ||
          /\.(png|jpe?g|pdf|eps|svg)$/i.test(activeFile);
        return validateCodeApply({
          incomplete: req.incomplete,
          readOnly: liveView.state.readOnly || diffState.isOpen || liveBinary,
          projectId: currentProject?.id || 'default',
          targetProjectId: snapshotProject,
          file: activeFile,
          targetFile,
          document: liveView.state.doc.toString(),
          expectedDocument: snapshotDoc,
          expectedRevision: snapshotRev,
          currentRevision: docRevisionRef.current,
          from,
          to,
          code: req.code,
        });
      };

      if (req.action === 'preview') {
        const hasSel = sel.from < sel.to;
        const previewText = req.code.length > 1400 ? req.code.slice(0, 1400) + '\n…' : req.code;
        if (isReadOnly) {
          await choose({
            title: `Preview code for ${targetFile} (read-only)`,
            message: `${targetFile} is currently read-only.\n\n${previewText}`,
            choices: [{ id: 'cancel', label: 'Close', variant: 'secondary' }],
          });
          return { ok: false, message: 'This file is read-only and cannot be modified.' };
        }
        const choice = await choose({
          title: `Preview code block for ${targetFile}`,
          message: `Lines: ${req.code.split('\n').length} · Target: ${hasSel ? 'Current selection' : 'Cursor position'}\n\n${previewText}`,
          choices: [
            { id: 'cancel', label: 'Cancel', variant: 'secondary' },
            { id: 'insert', label: hasSel ? 'Replace selection' : 'Insert at cursor', variant: 'primary' },
          ],
        });
        if (choice !== 'insert') return { ok: false, message: 'Preview closed — no changes made.' };
        const check = recheck(sel.from, sel.to);
        if (!check.ok) return { ok: false, message: check.reason };
        const liveView = editorRef.current!.getEditorView()!;
        liveView.dispatch({
          changes: { from: sel.from, to: sel.to, insert: req.code },
          selection: { anchor: sel.from + req.code.length },
          annotations: isolateHistory.of('full'),
          userEvent: 'input.ai.insert',
        });
        liveView.focus();
        return { ok: true, message: `Applied to ${targetFile} · Ctrl+Z to undo` };
      }

      if (isReadOnly) {
        return { ok: false, message: `${targetFile} is read-only and cannot be modified.` };
      }

      if (req.action === 'insert' || req.action === 'insert-and-compile') {
        const check = recheck(sel.from, sel.to);
        if (!check.ok) return { ok: false, message: check.reason };
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: req.code },
          selection: { anchor: sel.from + req.code.length },
          annotations: isolateHistory.of('full'),
          userEvent: 'input.ai.insert',
        });
        view.focus();
        if (req.action === 'insert-and-compile') {
          void handleCompileRef.current?.();
          return { ok: true, message: `Inserted into ${targetFile} and started compile · Ctrl+Z to undo` };
        }
        return { ok: true, message: `Inserted into ${targetFile} · Ctrl+Z to undo` };
      }

      if (req.action === 'replace-selection') {
        if (sel.from === sel.to) {
          const choice = await choose({
            title: 'No text selected',
            message: `No text is currently selected in ${targetFile}. Insert at the cursor instead?`,
            choices: [
              { id: 'cancel', label: 'Cancel', variant: 'secondary' },
              { id: 'insert', label: 'Insert at cursor', variant: 'primary' },
            ],
          });
          if (choice !== 'insert') {
            return { ok: false, message: 'Cancelled — select text or insert at cursor.' };
          }
          const check = recheck(sel.from, sel.to);
          if (!check.ok) return { ok: false, message: check.reason };
          const liveView = editorRef.current!.getEditorView()!;
          liveView.dispatch({
            changes: { from: sel.from, to: sel.to, insert: req.code },
            selection: { anchor: sel.from + req.code.length },
            annotations: isolateHistory.of('full'),
            userEvent: 'input.ai.insert',
          });
          liveView.focus();
          return { ok: true, message: `Inserted into ${targetFile} · Ctrl+Z to undo` };
        }
        const check = recheck(sel.from, sel.to);
        if (!check.ok) return { ok: false, message: check.reason };
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: req.code },
          selection: { anchor: sel.from + req.code.length },
          annotations: isolateHistory.of('full'),
          userEvent: 'input.ai.replace',
        });
        view.focus();
        return { ok: true, message: `Replaced selection in ${targetFile} · Ctrl+Z to undo` };
      }

      if (req.action === 'append-end') {
        const plan = computeAppendBeforeDocumentEnd(snapshotDoc, req.code);
        if (!plan.ok) {
          return { ok: false, message: plan.reason };
        }
        const check = recheck(plan.from, plan.to);
        if (!check.ok) return { ok: false, message: check.reason };
        view.dispatch({
          changes: { from: plan.from, to: plan.to, insert: plan.insert },
          annotations: isolateHistory.of('full'),
          userEvent: 'input.ai.append',
        });
        view.focus();
        return { ok: true, message: `Appended before \\end{document} in ${targetFile} · Ctrl+Z to undo` };
      }

      if (req.action === 'replace-document') {
        const oldLines = snapshotDoc ? snapshotDoc.split('\n').length : 0;
        const newLines = req.code.split('\n').length;
        const preview = req.code.length > 600 ? req.code.slice(0, 600) + '\n…' : req.code;
        const confirmed = await ask({
          title: `Replace entire ${targetFile}?`,
          message: `This will replace all ${oldLines} lines of ${targetFile} with ${newLines} lines. You can undo with Ctrl+Z.\n\nPreview:\n${preview}`,
          confirmLabel: 'Replace document',
          cancelLabel: 'Cancel',
          tone: 'danger',
        });
        if (!confirmed) {
          return { ok: false, message: 'Document replacement cancelled — no changes made.' };
        }
        const check = recheck(0, snapshotDoc.length);
        if (!check.ok) return { ok: false, message: check.reason };
        const liveView = editorRef.current!.getEditorView()!;
        liveView.dispatch({
          changes: { from: 0, to: snapshotDoc.length, insert: req.code },
          selection: { anchor: 0 },
          annotations: isolateHistory.of('full'),
          userEvent: 'input.ai.replace-doc',
        });
        liveView.focus();
        return { ok: true, message: `Replaced ${targetFile} · Ctrl+Z to undo` };
      }

      return { ok: false, message: 'Unsupported action.' };
    },
    [
      isLoadingProject,
      copyingConflict,
      currentProject?.id,
      files,
      diffState.isOpen,
      activeFile,
      choose,
      ask,
    ]
  );

  useEffect(() => {
    const pending = pendingCodeBlockRef.current;
    if (!pending || pending.targetFile !== activeFile) return;
    if (!editorRef.current?.getEditorView()) return;
    pendingCodeBlockRef.current = null;
    void executeCodeApplyOnActiveView(
      { action: pending.action, code: pending.code, language: pending.language },
      pending.targetFile
    ).then(res => {
      if (!res.ok && res.message) setWorkspaceError(res.message);
    });
  }, [activeFile, editorEpoch, executeCodeApplyOnActiveView]);

  // New file creation (declared before handleApplyCodeBlock)
  const handleCreateFile = useCallback((fileName: string, initialContent = '') => {
    const updated = { ...files, [fileName]: initialContent };
    setFiles(updated);
    setTabs(prev => [...new Set([...prev, fileName])]);
    setActiveFile(fileName);
    scheduleSave(updated);
    notifyUser(`Created ${fileName}`, { desktop: false });
  }, [files, scheduleSave]);

  const handleApplyCodeBlock = useCallback(
    async (req: CodeBlockApplyRequest): Promise<{ ok: boolean; message?: string }> => {
      if (req.incomplete) {
        return { ok: false, message: 'Cannot apply incomplete or interrupted output.' };
      }
      if (!req.code) {
        return { ok: false, message: 'Code block is empty.' };
      }
      if (req.action === 'new-file') {
        const defaultName = suggestCodeFileName(req.language, Object.keys(files));
        const entered = await ask({
          title: 'Create new file from code block',
          message: 'Enter a relative project file path (for example sections/intro.tex or refs.bib).',
          input: true,
          inputLabel: 'File path',
          defaultValue: defaultName,
          confirmLabel: 'Create file',
          cancelLabel: 'Cancel',
        });
        if (!entered) {
          return { ok: false, message: 'File creation cancelled.' };
        }
        const validated = validateNewCodeFilePath(entered, Object.keys(files));
        if (!validated.ok) {
          return { ok: false, message: validated.reason };
        }
        handleCreateFile(validated.path, req.code);
        return { ok: true, message: `Created ${validated.path}` };
      }

      if (req.action === 'download') {
        const name = suggestCodeFileName(req.language, []);
        const blob = new Blob([req.code], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        URL.revokeObjectURL(url);
        return { ok: true, message: `Downloaded ${name}` };
      }

      const dest = resolveCodeBlockDestination({
        activeFile,
        sourceFile: req.sourceFile,
        projectFiles: files,
        action: req.action,
      });

      let targetFile = activeFile;
      if (dest.status === 'ambiguous') {
        const picked = await choose({
          title: 'Choose destination file',
          message: dest.reason,
          choices: [
            ...dest.candidates.map(f => ({ id: 'file:' + f, label: f, variant: 'secondary' as const })),
            { id: 'cancel', label: 'Cancel', variant: 'secondary' as const },
          ],
        });
        if (!picked || !picked.startsWith('file:')) {
          return { ok: false, message: 'Cancelled — no file was modified.' };
        }
        targetFile = picked.slice(5);
      } else {
        targetFile = dest.file;
      }

      if (targetFile !== activeFile) {
        if (!Object.hasOwn(files, targetFile)) {
          return { ok: false, message: `Destination file "${targetFile}" no longer exists.` };
        }
        pendingCodeBlockRef.current = {
          action: req.action,
          code: req.code,
          language: req.language,
          targetFile,
        };
        handleSelectFileRef.current?.(targetFile);
        return { ok: true, message: `Switched to ${targetFile} and applied code.` };
      }

      return executeCodeApplyOnActiveView(req, targetFile);
    },
    [files, activeFile, ask, choose, handleCreateFile, executeCodeApplyOnActiveView]
  );

  const handleRejectDiff = () => {
    editorRef.current?.previewAIEdit(null);
    diffTarget.current = null;
    setDiffState({ isOpen: false, originalText: '', suggestedText: '' });
    setProposalDismissToken(n => n + 1);
  };

  // Quick-AI Selection Pill & Editor Context Menu AI action
  const handleQuickAIAction = (payload: QuickAIPayload) => {
    if (payload.selectedText) {
      setSelectedText(payload.selectedText);
    }
    openAssist();
    setExternalAssistPrompt({
      id: ++externalPromptSeq.current,
      prompt: payload.prompt,
      editSource: payload.editSource,
      sourceSharing: payload.selectedText ? 'selection' : payload.editSource ? 'document' : 'none',
      includeDiagnostics: false,
      autoSend: false,
    });
  };

  // ProblemsPanel one-click "Fix with Assist"
  const handleFixWithAssist = (item: CompileDiagnostic) => {
    const targetFile = item.file && Object.hasOwn(files, item.file) ? item.file : activeFile;
    if (targetFile !== activeFile && Object.hasOwn(files, targetFile)) {
      handleSelectFile(targetFile);
      if (item.line) {
        setSourceJump({
          project: currentProject?.id || 'default',
          file: targetFile,
          line: item.line,
          column: item.column || 1,
        });
      }
    }
    openAssist();
    setExternalAssistPrompt({
      id: ++externalPromptSeq.current,
      prompt: `Fix this LaTeX compile error in ${item.file || activeFile}:${item.line || '?'} — ${item.message}`,
      editSource: true,
      sourceSharing: 'document',
      includeDiagnostics: !problemsStale,
      autoSend: false,
    });
  };

  // Delete file
  const handleDeleteFile = (fileName: string) => {
    if (fileName === 'main.tex') return;
    const copy = { ...files };
    delete copy[fileName];
    setFiles(copy);
    setTabs(prev => prev.filter(f => f !== fileName));
    if (activeFile === fileName) {
      const main = currentProject?.mainFile || 'main.tex';
      const fallback = Object.hasOwn(copy, main) ? main : Object.keys(copy)[0] || 'main.tex';
      setActiveFile(fallback);
    }
    scheduleSave(copy);
    notifyUser(`Deleted ${fileName}`, { desktop: false });
  };

  // Restore snapshot
  const handleRestoreSnapshot = async (restoredFiles: Record<string, string>, newActiveFile: string, expectedFiles?: Record<string,string>) => {
    if (!currentProject || isLoadingProject || gitBusyRef.current || isCompiling || diffTarget.current) throw new Error('Finish compilation, Git operations or the pending AI proposal before restoring.');
    const current = { ...files };
    if (editorRef.current && current[activeFile] !== undefined) current[activeFile] = editorRef.current.getValue();
    if (expectedFiles && (Object.keys(current).length !== Object.keys(expectedFiles).length || Object.keys(current).some(name=>current[name] !== expectedFiles[name]))) throw new Error('Your source changed during comparison. Review the latest difference and retry.');
    const main = restoredFiles[currentProject.mainFile] !== undefined ? currentProject.mainFile : newActiveFile.endsWith('.tex') && restoredFiles[newActiveFile] !== undefined ? newActiveFile : Object.keys(restoredFiles).find(file=>file.endsWith('.tex'));
    if (!main) throw new Error('Keep at least one .tex source file in the project.');
    historyRestoreBusy.current = true;
    setIsLoadingProject(true);
    try {
      await saveQueue.current.flush();
      if (editorRef.current && current[activeFile] !== undefined && editorRef.current.getValue() !== current[activeFile]) throw new Error('Source changed before restore. Review the latest difference and retry.');
      const backup = await fetch(`/api/projects/${encodeURIComponent(currentProject.id)}/snapshots`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'manual',name:'Before history restore',files:current,activeFile})});
      if(!backup.ok) throw new Error('Could not save a safety snapshot. Nothing was restored.');
      ++saveRevision.current;
      await saveQueue.current.enqueue(async () => {
        await putProject(currentProject.id, {...currentProject,files:restoredFiles,engine:engineRef.current,mainFile:main});
      });
      setFiles(restoredFiles);
      setCurrentProject(project=>project?{...project,mainFile:main}:project);
      const restoredActive = restoredFiles[newActiveFile] !== undefined ? newActiveFile : main;
      setTabs([restoredActive]);
      setActiveFile(restoredActive);
      setEditorEpoch(epoch=>epoch+1);
      setIsModified(false); setWorkspaceError('');
      ++compileRevision.current; compiledSource.current=null; setPdfBlob(null); setCompiledSnapshot(null); setPdfStaleReason(''); setCompileStatus('idle');
      fetch(`/api/projects/${encodeURIComponent(currentProject.id)}/preview`, { method: 'DELETE' }).catch(() => {});
      setCompilerProblems([]);setDiagnosticSource(null);
      notifyUser('Snapshot restored', { desktop: false });
    } finally { historyRestoreBusy.current = false; setIsLoadingProject(false); }
  };

  // Reset to Welcome Document
  const handleResetToDefault = async () => {
    if (
      await ask({title: 'Reset welcome document?', message: 'Current project files will be replaced by the welcome document. Save a snapshot first if you want to keep them.', confirmLabel: 'Reset document'})
    ) {
      const resetFiles = {
        'main.tex': WELCOME_LATEX_CONTENT,
        'references.bib': WELCOME_BIB_CONTENT,
      };
      setFiles(resetFiles);
      setTabs(['main.tex']);
      setActiveFile('main.tex');

      scheduleSave(resetFiles);
      await compileWithPayload(resetFiles, 'main.tex', engine, currentProject?.id || 'default');
    }
  };

  // Export project as ZIP
  const handleExportZip = async () => {
    try {
      const res = await fetch('/api/export-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files,
          projectName: currentProject?.name || 'latex-project',
        }),
      });
      if (!res.ok) throw new Error('Could not export the project.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${currentProject?.name || 'latex-project'}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      notifyCompile('Project ZIP exported.');
    } catch (err) {
      setWorkspaceError(`ZIP export error: ${(err as Error).message}`);
      notifyCompile('ZIP export failed.');
    }
  };

  // Keyboard shortcut listener for Ctrl+B, Ctrl+K, Ctrl+P, Ctrl+Shift+S, Ctrl+Shift+M, Alt+Shift+Z
  useEffect(() => {
    const handleGlobalKeys = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('[role="dialog"], [role="alertdialog"]') || document.querySelector('dialog[open]')) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setNavigator('commands');
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); setNavigator(e.shiftKey ? 'commands' : 'files'); }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); setNavigator('search'); }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm') { e.preventDefault(); problemsOpenedByError.current = false; setProblemsOpen(open => !open); }
      if (!e.defaultPrevented && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyZ' || e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        setFocus(v => !v);
      }
    };
    window.addEventListener('keydown', handleGlobalKeys);
    return () => window.removeEventListener('keydown', handleGlobalKeys);
  }, [toggleSidebar]);

  useEffect(()=>{
    if(currentProject&&!isLoadingProject){
      try{localStorage.setItem('vezquill-session-'+currentProject.id,JSON.stringify({activeFile,tabs,cursorLine,cursorCol}));}catch{}
    }
  },[currentProject,isLoadingProject,activeFile,tabs,cursorLine,cursorCol]);

  const goDefinition=useEffectEvent(()=>{
    const view=editorRef.current?.getEditorView();
    if(!view)return;
    const pos=view.state.selection.main.head,line=view.state.doc.lineAt(pos);
    const target=targetAt(line.text,pos-line.from,buildProjectIndex(files),definitions(files));
    if(target)jumpToSource(target.file,target.line);
    else setWorkspaceError('Place the cursor on a reference, citation or project command.');
  });
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&!e.defaultPrevented&&!document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]'))setFocus(false);
      if(e.key==='F12'&&(e.target as Element)?.closest?.('.cm-editor')){e.preventDefault();goDefinition();}
    };
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  },[]);

  async function showPdfLocation(){
    const last=compiledSource.current;
    if(!last||last.project!==currentProject?.id||last.files[activeFile]!==files[activeFile]){
      setWorkspaceError('Compile this source before navigating to the PDF.');return;
    }
    try{
      const response=await fetch('/api/synctex',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        action:'view',mapId:last.mapId,projectId:last.project,pdfFile:last.main.split('/').at(-1)!.replace(/\.tex$/i,'.pdf'),
        file:activeFile,line:cursorLine,column:cursorCol
      })});
      const data=await response.json();
      if(last!==compiledSource.current)return;
      if(!data.ok)throw Error(data.error);
      setFocus(false);setLayout('split');setPdfJump(data.result);
    }catch(error){setWorkspaceError((error as Error).message);}
  }
  const commands: WorkspaceCommand[] = [
    {id:'sync',label:'Show source line in PDF',run:showPdfLocation,disabled:isCompiling||!pdfBlob},
    {id:'chapter',label:'Quick preview of active included chapter',disabled:isCompiling||!currentProject,run:()=>{
      if(!currentProject)return;
      const main=currentProject.mainFile||'main.tex';
      const chapter=activeFile.replace(/\.tex$/,'');
      const source=files[main]||'';
      if(!/^[a-zA-Z0-9_/-]+$/.test(chapter)||!source.includes('\\include{'+chapter+'}')||source.includes('\\includeonly')||!source.includes('\\begin{document}')){
        setWorkspaceError('Select a chapter referenced by a direct \\include{chapter} in the main document.');return;
      }
      const scoped=source.replace('\\begin{document}','\\includeonly{'+chapter+'}\\begin{document}');
      void compileWithPayload({...files,[main]:scoped},main,engine,currentProject.id,'quick',false,true);
    }},
    {id:'focus',label:'Toggle distraction-free writing',shortcut:'Alt+Shift+Z',run:()=>{setFocus(v=>!v);}},
    {id:'global-settings',label:'Open Vezquill settings',run:()=>setGlobalSettingsTab('tex')},
    {id:'replace-all',label:'Replace across project',run:()=>showTools('replace')},
    {id:'keys',label:'Customize keyboard shortcuts',run:()=>showTools('keys')},
    {id:'rename-env',label:'Rename matching environment',run:async()=>{
      const view=editorRef.current?.getEditorView();
      if(!view)return;
      const pair=environmentPair(view.state.doc.toString(),view.state.selection.main.head);
      if(!pair)return setWorkspaceError('Place your cursor inside a matching environment.');
      const insert=await ask({
        title:'Rename both environment tags',
        message:`Rename both \\begin{${pair[0].name}} and \\end{${pair[0].name}} tags in this document.`,
        input:true,
        inputLabel:'Environment name',
        defaultValue:pair[0].name,
        confirmLabel:'Rename',
      });
      if(!insert)return;
      if(!/^[a-zA-Z][\w@*-]*$/.test(insert))return setWorkspaceError('Invalid environment name.');
      view.dispatch({changes:pair.map(t=>({from:t.start,to:t.end,insert}))});
    }},
    { id: 'build-settings', label: 'Project & build settings', run: () => setBuildSettingsOpen(true) },
    { id: 'fullscreen', label: 'Toggle fullscreen', shortcut: 'F11', run: toggleFullscreen },
    { id: 'compile', label: 'Compile document', shortcut: 'Ctrl/Cmd + Enter', run: handleCompile, disabled: isCompiling || isLoadingProject },
    { id: 'search', label: 'Search across project', shortcut: 'Ctrl/Cmd + Shift + S', run: () => setNavigator('search') },
    { id: 'problems', label: 'Toggle Problems panel', shortcut: 'Ctrl/Cmd + Shift + M', run: () => { problemsOpenedByError.current = false; setProblemsOpen(open => !open); } },
    { id: 'format', label: 'Format source code', shortcut: 'Ctrl/Cmd + Shift + F', run: handleFormatCode, disabled: isLoadingProject || !activeFile.endsWith('.tex') },
    { id: 'tex', label: 'Set up or repair TeX engines', run: () => setVezquillSetupOpen(true) },
    { id: 'find', label: 'Find and replace in active file', shortcut: 'Ctrl/Cmd + F', run: () => setFindOpen(true) },
    { id: 'sidebar', label: 'Toggle sidebar', shortcut: 'Ctrl/Cmd + B', run: toggleSidebar },
    { id: 'assistant', label: 'Open Vezquill Assist', run: openAssist },
    { id: 'snapshots', label: 'Open snapshots', run: () => setSnapshotDrawerOpen(true) },
    {id:'paper-tools',label:'Paper tools: health, citations, DOI, words, glossary and snippets',run:()=>setPaperOpen(true)},
    { id: 'templates', label: 'Open templates', run: () => setTemplatesOpen(true) },
    { id: 'export', label: 'Export project ZIP', run: handleExportZip },
  ];

  const handleStopServer = async () => {
    if (!canStopServer) return;
    if (gitBusyRef.current || isLoadingProject) {
      setWorkspaceError('Wait for the current project operation to finish before stopping the server.');
      return;
    }
    try {
      let revision;
      do {
        revision = saveRevision.current;
        await saveQueue.current.flush();
      } while (revision !== saveRevision.current);
    } catch (error) {
      setWorkspaceError('Could not save pending edits before stopping. ' + (error as Error).message);
      return;
    }
    const confirmed = await ask({
      title: 'Stop Vezquill server?',
      message: 'Pending edits are saved. The local background server will stop cleanly. You can reopen Vezquill anytime from the Desktop icon.',
      confirmLabel: 'Stop server',
    });
    if (!confirmed) return;
    try {
      const response = await fetch('/api/system', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'shutdown', confirm: true, runId: serverRun }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || 'Could not stop server.');
      stopHeartbeat();
      setServerStopped(true);
    } catch (error) {
      setWorkspaceError((error as Error).message);
    }
  };

  if (serverStopped) {
    return (
      <div className="server-stopped-shell">
        <RestoreAccent />
        <Logo />
        <section className="server-stopped-card" role="status">
          <h1>Vezquill server stopped</h1>
          <StoppedTab/>
        </section>
      </div>
    );
  }

  return (
    <div
      className={'workspace select-none'+(focus?' writing-only':'')}
      data-zen-width={editorPrefs.zenReadingWidth}
      inert={gitBusy || undefined}
    >
      {dialog}
      <WorkbenchTools mode={tools} files={files} commands={commands} close={()=>showTools(null)} apply={next=>{setFiles(next);scheduleSave(next);}}/>
      {navigatorMode && (
        <WorkspaceNavigator
          key={navigatorMode}
          mode={navigatorMode}
          files={files}
          projectFiles={files}
          mainFile={currentProject?.mainFile || 'main.tex'}
          commands={commands}
          onJump={jumpToSource}
          onClose={() => setNavigator(null)}
          onResumeChat={id => {
            openAssist();
            setResumeSessionId(id);
          }}
          onOpenGlobalSettings={() => setGlobalSettingsTab('tex')}
          onToggleZenMode={() => setFocus(v => !v)}
        />
      )}
      {/* Top Navbar */}
      <Navbar
        onDashboard={async()=>{
          if(gitBusyRef.current||isLoadingProject){
            setWorkspaceError('Wait for the current project operation to finish before leaving.');
            return;
          }
          try{
            let revision;
            do {
              revision=saveRevision.current;
              await saveQueue.current.flush();
            } while(revision!==saveRevision.current);
            router.push('/vezquill');
          }catch(error){
            setWorkspaceError('Could not save before leaving. '+(error as Error).message);
          }
        }}
        currentProject={currentProject}
        projects={projects}
        onSelectProject={loadProject}
        onDeleteProject={async project => {
          const confirmed = await ask({ title: 'Delete project?', message: `Move this project and its version history to the recycle bin? You can restore it from the dashboard.`, confirmLabel: 'Delete project' });
          if (!confirmed) return;
          const deletingCurrent = project.id === currentProject?.id;
          if (deletingCurrent) {
            ++saveRevision.current;
            ++compileRevision.current;
          }
          try {
            await saveQueue.current.flush();
            const response = await fetch(`/api/projects/${encodeURIComponent(project.id)}`, { method: 'DELETE' });
            const result = await response.json();
            if (!response.ok || !result.ok) throw new Error(result.error || 'Could not delete project.');
            setProjects(previous => previous.filter(item => item.id !== project.id));
            setWorkspaceError('');
            if (deletingCurrent) {
              setDiffState({ isOpen: false, originalText: '', suggestedText: '' });
              setSnapshotDrawerOpen(false);
              await loadProject('default');
            }
          } catch (error) {
            setWorkspaceError((error as Error).message);
            if (deletingCurrent) setIsCompiling(false);
          }
        }}
        onNewProject={async () => {
          const name = await ask({title: 'New project', message: 'Create a local project with its own files and version history.', input: true, confirmLabel: 'Create project'});
          if (name?.trim()) {
            fetch('/api/projects', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: name.trim() }),
            })
              .then(r => r.json())
              .then(d => {
                if (d.ok) {
                  loadProject(d.id);
                  setProjects(prev => [d.metadata, ...prev]);
                } else setWorkspaceError(d.error || 'Could not create the project.');
              }).catch(() => setWorkspaceError('Could not create the project. Please try again.'));
          }
        }}
        engine={engine}
        onChangeEngine={nextEngine => {
          if (isCompiling || isLoadingProject) return;
          engineRef.current = nextEngine;
          setEngine(nextEngine);
          setCurrentProject(project => project ? { ...project, engine: nextEngine } : project);
          setCompileStatus('idle'); setCompileLog('');
          scheduleSave(files, nextEngine);
        }}
        onOpenBuildSettings={() => setBuildSettingsOpen(true)}
        onOpenVezquillSetup={() => setVezquillSetupOpen(true)}
        onOpenCommands={() => setNavigator('commands')}
        onCompile={handleCompile}
        isCompiling={isCompiling}
        onOpenTemplates={() => setTemplatesOpen(true)}
        onOpenPaperTools={()=>setPaperOpen(true)}
        onOpenJournal={() => setJournalOpen(true)}
        onOpenTableGen={() => setTableGenOpen(true)}
        onOpenVisualEditor={openVisualEditor}
        onOpenSymbols={() => setSymbolsOpen(true)}
        onOpenWordCount={() => setWordCountOpen(true)}
        onExportZip={handleExportZip}
        onOpenSnapshots={() => setSnapshotDrawerOpen(true)}
        aiOpen={aiDrawerOpen}
        onOpenAI={toggleAssist}
        onResetDefault={handleResetToDefault}
        canStopServer={canStopServer}
        onStopServer={handleStopServer}
        onOpenGlobalSettings={() => setGlobalSettingsTab('tex')}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={toggleSidebar}
        layout={layout}
        onChangeLayout={setLayout}
        fullscreen={fullscreen}
        onToggleFullscreen={toggleFullscreen}
        autoCompileActive={Boolean(currentProject?.autoCompile)}
        autoCompilePaused={diffState.isOpen || snapshotDrawerOpen || vezquillSetupOpen}
      />
      {vezquillSetupOpen && <VezquillSetup engine={engine} onClose={closeVezquillSetup} onChoose={next => {
        engineRef.current = next; setEngine(next);
        setCurrentProject(project => project ? { ...project, engine: next } : project);
        scheduleSave(files, next);
      }} />}
      {changedElsewhere===currentProject?.id&&<div className="workspace-error" role="status">Another tab saved this project. {isModified?'Keep your changes using Save my edits as a copy if a conflict appears.':<button disabled={isLoadingProject||isCompiling} onClick={()=>void loadProject(currentProject.id)}>Load saved version</button>}</div>}
      {workspaceError && <div className="workspace-error" role="alert">{workspaceError}
        {conflictedProject && conflictedProject === currentProject?.id &&
          <button type="button" disabled={copyingConflict} onClick={saveConflictCopy}>
            {copyingConflict ? 'Saving copy…' : 'Save my edits as a copy'}
          </button>}
      </div>}
      {buildSettingsOpen && currentProject && <BuildSettings project={currentProject} files={files} onClose={() => setBuildSettingsOpen(false)} onSave={saveBuildSettings}/>}
      {paperOpen&&<PaperTools files={files} active={activeFile} selected={selectedText} close={()=>setPaperOpen(false)} insert={handleInsertAtCursor}
        write={(file,content)=>{const next={...files,[file]:content};setFiles(next);scheduleSave(next);}}
        jump={jumpToSource} submission={()=>setJournalOpen(true)}/>}
      {journalOpen && <JournalTemplates files={files} mainFile={currentProject?.mainFile || 'main.tex'} engine={engine} onClose={() => setJournalOpen(false)} onImport={async id => { await loadProject(id); const data = await fetch('/api/projects').then(response=>response.json()); if(data.ok)setProjects(data.projects); }} onJump={jumpToSource}/>}
      {visualTarget && <VisualEditor target={visualTarget} onClose={() => setVisualTarget(null)} onApply={(from,to,code) => {
        const view = editorRef.current?.getEditorView();
        if (!view || currentProject?.id !== visualTarget.project || activeFile !== visualTarget.file || view.state.doc.toString() !== visualTarget.source) throw new Error('The source changed while this editor was open. Reopen it before applying.');
        view.dispatch({ changes: { from, to, insert: code }, selection: { anchor: from + code.length }, annotations: isolateHistory.of('full'), userEvent: 'input.visual' }); setVisualTarget(null);
      }}/>}
      {/* Main Workspace Split: Sidebar + Editor + PDF Preview */}
      <div className="workspace-body">
        {/* Collapsible Sidebar */}
        {sidebarOpen && (
          <>
            <button
              type="button"
              className="explorer-backdrop"
              aria-label="Close Explorer overlay"
              onClick={() => {
                sidebarOpenRef.current = false;
                setSidebarOpen(false);
              }}
            />
            <aside className="workspace-sidebar flex flex-col justify-between select-none">
            <div className="explorer-heading">
              <FileCode size={14} />
              <strong>Explorer</strong>
              <span>{Object.keys(files).length}</span>
              <button
                type="button"
                className="btn-icon"
                aria-label="Version history"
                title="Snapshots & Version History"
                onClick={() => setSnapshotDrawerOpen(true)}
              >
                <History size={14} />
              </button>
              <button
                type="button"
                className="btn-icon"
                aria-label="Search project files"
                title="Search project files"
                onClick={() => setNavigator('search')}
              >
                <Search size={14} />
              </button>
            </div>
            <FluidPillTrack
              id="workbench-sidebar-tabs"
              activeKey={sidebarTab}
              accent
              className="vq-sidebar-tabs"
              role="tablist"
              ariaLabel="Sidebar sections"
            >
              {(
                [
                  { id: 'files', label: 'Files' },
                  { id: 'outline', label: 'Outline' },
                  { id: 'git', label: 'Git' },
                ] as const
              ).map(item => (
                <button
                  type="button"
                  role="tab"
                  key={item.id}
                  aria-selected={sidebarTab === item.id}
                  onClick={() => setSidebarTab(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </FluidPillTrack>

            {sidebarTab === 'git' ? (
              <GitPanel
                key={currentProject?.id}
                mode="full"
                projectId={currentProject?.id || 'default'}
                savedVersion={savedVersion}
                beforeMutation={() => saveQueue.current.flush()}
                onBusy={value => {
                  gitBusyRef.current = value;
                  setGitBusy(value);
                }}
                onReload={async () => {
                  const id = currentProject?.id;
                  if (id && aiSourceIdentity.current.project === id) await loadProject(id);
                }}
              />
            ) : (
              <>
                <div className="flex-1 overflow-y-auto flex flex-col gap-2 py-1">
                  {sidebarTab === 'files' ? (
                    <div id="project-files">
                      <FileTree
                        files={files}
                        activeFile={activeFile}
                        onSelectFile={handleSelectFile}
                        onNewFile={() => setNewFileOpen(true)}
                        onDeleteFile={handleDeleteFile}
                      />
                    </div>
                  ) : (
                    <div id="project-outline">
                      <FileOutline
                        content={files[activeFile] || ''}
                        onJumpToLine={line => editorRef.current?.jumpToLine(line)}
                      />
                    </div>
                  )}
                </div>

                {/* Compact collapsible Git status strip at bottom of sidebar */}
                <GitPanel
                  key={currentProject?.id}
                  mode="strip"
                  projectId={currentProject?.id || 'default'}
                  savedVersion={savedVersion}
                  beforeMutation={() => saveQueue.current.flush()}
                  onBusy={value => {
                    gitBusyRef.current = value;
                    setGitBusy(value);
                  }}
                  onReload={async () => {
                    const id = currentProject?.id;
                    if (id && aiSourceIdentity.current.project === id) await loadProject(id);
                  }}
                />
              </>
            )}
          </aside>
          </>
        )}

        <div ref={workbenchRef} className="workspace-main" data-assistant-docked={aiDrawerOpen && assistantDocked}>
        <div ref={panesRef} className="workspace-panes" data-layout={layout} style={{ '--editor-width': editorWidth + '%' } as React.CSSProperties}>
        {/* Editor Pane (Left Half) */}
        <section
          className="source-pane" aria-label="Source editor"
        >
          {/* Editor Tab Bar — Explorer toggle permanently left of file chips, zero wrapper div */}
          <div className="source-tabbar glass-panel flex items-center gap-1.5 px-3 py-1.5 border-b border-white/5 z-10">
            <button
              type="button"
              className="btn-icon vq-editor-sidebar-toggle"
              onClick={toggleSidebar}
              aria-label="Toggle sidebar"
              aria-expanded={sidebarOpen}
              title="Toggle sidebar (Ctrl + B)"
            >
              {sidebarOpen ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
            </button>
            <EditorTabs
              tabs={tabs}
              activeFile={activeFile}
              files={files}
              baseline={baseline}
              isModified={isModified}
              onSelectFile={handleSelectFile}
              onCloseTab={handleCloseTab}
              onCloseOtherTabs={handleCloseOtherTabs}
              multiFileTabs={editorPrefs.multiFileTabs}
            />

            <div className="flex items-center gap-1 ml-auto shrink-0">
              {focus && (
                <button
                  type="button"
                  className="btn-secondary workspace-exit-focus"
                  title="Exit distraction-free focus mode (Esc or Alt+Shift+Z)"
                  onClick={() => setFocus(false)}
                >
                  <Minimize2 size={14} aria-hidden="true" />
                  <span>Exit focus</span>
                </button>
              )}
              <button className="btn-icon" aria-label="Word wrap" aria-pressed={wordWrap} title="Toggle word wrap" onClick={() => { const next = !wordWrap; setWordWrap(next); try { localStorage.setItem('vezquill_word_wrap', String(next)); } catch { /* Session preference. */ } }}><WrapText size={15}/></button>
              <button onClick={handleFormatCode} disabled={isLoadingProject || !activeFile.endsWith('.tex')} className="btn-icon" title="Format Code (Ctrl + Shift + F)" aria-label="Format Code"><AlignLeft size={15} /></button>
              <button
                type="button"
                onClick={() => setFindOpen(!findOpen)}
                aria-label="Find and replace"
                aria-pressed={findOpen}
                className="btn-icon"
                title="Find & Replace (Ctrl + F)"
              >
                <Search size={14} />
              </button>
              <SpellChecker
                isEnabled={spellCheckEnabled && !isLoadingProject}
                onToggle={setSpellCheckEnabled}
                documentText={files[activeFile] || ''}
                documentKey={`${currentProject?.id}/${activeFile}`}
                getEditorView={() => editorRef.current?.getEditorView() || null}
              />
            </div>
          </div>

          {/* CodeMirror 6 Editor Container */}
          <div className="flex-1 relative overflow-hidden">
            <CodeEditor
              readOnly={isLoadingProject || copyingConflict || diffState.isOpen || gitBusy || Boolean(files[activeFile]?.startsWith('data:'))}
              ref={editorRef}
              key={(currentProject?.id || 'loading') + '/' + activeFile}
              initialValue={files[activeFile] || ''}
              wordWrap={wordWrap}
              projectFiles={files}
              activeFile={activeFile}
              onReady={() => setEditorEpoch(epoch => epoch + 1)}
              onChange={handleEditorChange}
              onCursorChange={(ln, col) => {
                setCursorLine(ln);
                setCursorCol(col);
              }}
              onSelectionChange={setSelectedText}
              onCompileShortcut={handleCompile}
              onFindShortcut={() => setFindOpen(true)}
              onFormatShortcut={handleFormatCode}
              onSyncTexForward={showPdfLocation}
              onQuickAIAction={handleQuickAIAction}
            />


          </div>

          {formatMessage && <div className="format-code-status" role="status"><span>{formatMessage}</span><button className="btn-icon" aria-label="Dismiss formatting message" onClick={() => setFormatMessage('')}><X size={12} /></button></div>}
        </section>

        <div className="pane-divider" role="separator" aria-label="Resize editor and PDF" aria-orientation="vertical" aria-valuemin={25} aria-valuemax={75} aria-valuenow={Math.round(editorWidth)} tabIndex={0}
          onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); updateEditorSplit(editorWidthRef.current + (e.key === 'ArrowRight' ? 5 : -5)); } }}
          onDoubleClick={() => updateEditorSplit(50)}
          onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={e => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const r = panesRef.current?.getBoundingClientRect(); if (r) updateEditorSplit((e.clientX-r.left)/r.width*100); }}
          onPointerUp={e => e.currentTarget.releasePointerCapture(e.pointerId)}
        />
        {/* PDF Preview Pane (Right Half) */}
        <section className="preview-pane" aria-label="PDF preview" style={{position: 'relative'}}>
          <PDFViewer jump={pdfJump} sessionKey={currentProject?"vezquill-page-"+currentProject.id:undefined}
            projectId={partialPreview ? undefined : currentProject?.id}
            problemControls={(() => {
              const currentMain = currentProject?.mainFile || 'main.tex';
              const currentRecipe = currentProject?.buildRecipe || 'standard';
              const sourceChanged = Boolean(
                pdfBlob &&
                !pdfStaleReason &&
                compiledSnapshot &&
                compiledSnapshot.project === (currentProject?.id || 'default') &&
                sourceKeyOf(files, currentMain, engine, currentRecipe) !== compiledSnapshot.key
              );
              const reason = pdfStaleReason || (sourceChanged ? 'source-changed' : '');
              const reasonTip =
                reason === 'failed'
                  ? 'Last build failed — showing the previous successful PDF.'
                  : reason === 'preflight'
                  ? 'Missing-package check stopped the build — showing the previous successful PDF.'
                  : reason === 'cancelled'
                  ? 'Build cancelled — showing the previous successful PDF.'
                  : 'Source changed since last compile — showing the previous successful PDF.';
              return <>
                {pdfBlob && partialPreview && <span role="status" className="vq-pdf-stale-pill">Chapter preview</span>}
                {pdfBlob && reason && <span role="status" className="vq-pdf-stale-pill" title={reasonTip}>Last successful PDF</span>}
              </>;
            })()}
            pdfBlob={pdfBlob}
            isCompiling={isCompiling}
            onSyncTexJump={handleSyncTexFromPDF}
          />
        </section>

        {/* Find & Replace floating glass pill: top-right inside PDF pane edge (and Editor pane in Editor-only mode) */}
        <FindReplacePanel
          isOpen={findOpen}
          documentText={files[activeFile] || ''}
          documentKey={activeFile}
          onClose={() => setFindOpen(false)}
          getEditorView={() => editorRef.current?.getEditorView() || null}
        />
      </div>

      {aiDrawerOpen && !assistantDocked && <button className="assistant-backdrop" aria-label="Close Vezquill Assist overlay" onClick={closeAssistant} />}
      <aside className="assistant-shell" data-open={aiDrawerOpen} data-docked={assistantDocked} style={{ '--assistant-width': `${effectiveAssistantWidth}px` } as React.CSSProperties} aria-label="Assistant panel">
        <AIAssistantDrawer
          settingsHost={chatSettingsHost}
          key={currentProject?.id || 'default'}
          isOpen={aiDrawerOpen}
          docked={assistantDocked}
          onClose={closeAssistant}
          selectedText={selectedText}
          activeFile={activeFile}
          getEditTarget={getAIEditTarget}
          getEditorSnapshot={getEditorSnapshot}
          onApplyCodeBlock={handleApplyCodeBlock}
          onRequestDiff={handleRequestDiff}
          projectFiles={files}
          projectId={currentProject?.id || 'default'}
          projectName={currentProject?.name}
          cursorLine={cursorLine}
          diagnostics={problems.filter(item => item.severity === 'error').slice(0,12).map(item => {
            const src = item.file && item.line && Object.hasOwn(files, item.file) && !files[item.file].startsWith('data:')
              ? files[item.file].split('\n')[item.line - 1]?.trim().slice(0, 180)
              : '';
            return `${item.file || 'compiler'}:${item.line || '?'}: ${item.message}${src ? ` | Line ${item.line}: ${src}` : ''}`;
          }).join('\n')}
          diagnosticsStale={problemsStale}
          verifyCandidate={verifyCandidate}
          applySavedEdit={(file,search,replace) => {
            if (gitBusyRef.current) throw new Error('Wait for the Git operation to finish.');
            const view = editorRef.current?.getEditorView();
            if (file !== activeFile || !view) throw new Error('Open this note’s source file first, then return to apply it.');
            if (diffTarget.current) throw new Error('Accept or reject the pending inline edit first.');
            const source = view.state.doc.toString(), from = source.indexOf(search);
            if (from < 0 || source.indexOf(search, from + 1) >= 0) throw new Error('The saved change no longer matches uniquely. Request a new proposal.');
            view.dispatch({ changes: { from, to: from + search.length, insert: replace }, annotations: isolateHistory.of('full'), userEvent: 'input.review' });
          }}
          onJumpToSource={jumpToSource}
          onOpenGlobalSettings={tab => setGlobalSettingsTab(tab)}
          externalPrompt={externalAssistPrompt}
          resumeSessionId={resumeSessionId}
          proposalDismissToken={proposalDismissToken}
        />
      </aside>
      </div>

      </div>

      
      {problemsOpen && (
        <div className="vq-problems-popover">
          <ProblemsPanel
            filter={problemFilter}
            items={problems}
            stale={problemsStale}
            onJump={jumpToSource}
            onClose={() => { problemsOpenedByError.current = false; setProblemsOpen(false); }}
            onLog={() => setLogModalOpen(true)}
            onFixWithAssist={handleFixWithAssist}
          />
        </div>
      )}

      <RestoreAccent />
      {/* Status Bar */}
      <StatusBar
        compiledEngine={compiledEngine}
        compilerBanner={compilerBanner}
        activeFile={activeFile}
        isModified={isModified}
        cursorLine={cursorLine}
        cursorCol={cursorCol}
        engine={engine}
        compileStatus={compileStatus}
        compileDurationMs={compileDurationMs}
        onOpenLog={() => setLogModalOpen(true)}
        problemCount={problems.length}
        problemsOpen={problemsOpen}
        onOpenProblems={() => { problemsOpenedByError.current = false; setProblemsOpen(open => !open); }}
        activeSource={files[activeFile]?.startsWith('data:') ? '' : (files[activeFile] || '')}
        wordGoal={currentProject?.wordGoal}
        onOpenWordCount={() => setWordCountOpen(true)}
        zenMode={focus}
        onToggleZenMode={() => setFocus(v => !v)}
      />

      <GlobalSettingsModal
        chatSettingsRef={setChatSettingsHost}
        open={globalSettingsTab !== null}
        initialTab={globalSettingsTab ?? 'tex'}
        onClose={() => setGlobalSettingsTab(null)}
        onEnginesSaved={() => {
          fetch('/api/system')
            .then(r => r.json())
            .then(data => {
              if (data?.settings?.defaultEngine && !currentProject) {
                setEngine(data.settings.defaultEngine);
              }
            })
            .catch(() => {});
        }}
      />

      {/* Modals & Drawers */}
      <TemplateWizard
        isOpen={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        onApplyTemplate={async code => {
          try {
            const response = await fetch('/api/projects', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: 'New document', initialTex: code, engine }),
            });
            const result = await response.json();
            if (!response.ok || !result.ok) throw new Error(result.error || 'Could not create document.');
            setProjects(prev => [result.metadata, ...prev]);
            await loadProject(result.id);
          } catch (err) { setWorkspaceError((err as Error).message); }
        }}
      />

      <TableGenerator
        isOpen={tableGenOpen}
        onClose={() => setTableGenOpen(false)}
        onInsertTable={handleInsertAtCursor}
      />

      <SymbolPalette
        isOpen={symbolsOpen}
        onClose={() => setSymbolsOpen(false)}
        onInsertSymbol={handleInsertAtCursor}
      />

      <WordCountModal
        isOpen={wordCountOpen}
        onClose={() => setWordCountOpen(false)}
        documentText={files[activeFile] || ''}
      />

      <NewFileModal
        existingFiles={Object.keys(files)}
        isOpen={newFileOpen}
        onClose={() => setNewFileOpen(false)}
        onCreateFile={handleCreateFile}
      />

      <SnapshotDrawer
        key={currentProject?.id || 'default'}
        isOpen={snapshotDrawerOpen}
        onClose={() => setSnapshotDrawerOpen(false)}
        projectId={currentProject?.id || 'default'}
        currentFiles={files}
        activeFile={activeFile}
        onRestoreSnapshot={handleRestoreSnapshot}
      />

      {packageRecovery && packageRecovery.project===(currentProject?.id||'default') && packageRecovery.engine===engine && <MissingPackages key={JSON.stringify([packageRecovery.project,packageRecovery.engine,packageRecovery.files])} timed={packageRecovery.timed} onSkip={packageRecovery.preflight?retryCompilation:undefined} onUpload={()=>{setPackageRecovery(null);setNewFileOpen(true);}} files={packageRecovery.files} engine={packageRecovery.engine} onClose={()=>setPackageRecovery(null)} onInstalled={installed=>{
        for(const file of installed)packageAttempts.current.add(file);
        setPackageRecovery(null);
        retryCompilation();
      }}/>}
      {/* Compilation Log Modal */}
      <MobileWelcome />
      {logModalOpen && (
        <div
          className="vq-modal-backdrop select-none"
          {...logBackdropDismiss}
        >
          <div
            ref={logPanelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Compilation Output Log"
            tabIndex={-1}
            className="vq-modal-sheet flex flex-col w-full max-w-2xl overflow-hidden"
            style={{ maxHeight: '85vh' }}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="vq-modal-icon-badge" style={{ color: '#ff9aa6', borderColor: 'rgba(228,99,114,0.35)', background: 'rgba(228,99,114,0.12)' }}>
                  <AlertTriangle size={16} />
                </div>
                <h2 className="text-sm font-bold text-white">Compilation Output Log</h2>
              </div>
              <button type="button" onClick={() => setLogModalOpen(false)} className="btn-icon" aria-label="Close compilation log">
                <X size={17} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 select-text">
              <pre className="font-mono text-xs text-rose-300 whitespace-pre-wrap leading-relaxed">
                {compileLog || 'No log details available.'}
              </pre>
            </div>
            <div className="px-5 py-3 border-t border-white/10 flex justify-end gap-2">
              <button
                onClick={() => {
                  void navigator.clipboard.writeText(compileLog)
                    .then(() => notifyUser('Compile log copied', { desktop: false }))
                    .catch(() => notifyUser('Could not copy log', { desktop: false }));
                }}
                className="btn-secondary text-xs"
              >
                <Copy size={13} />
                <span>Copy Log</span>
              </button>
              <button onClick={() => setLogModalOpen(false)} className="btn-primary text-xs">
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
