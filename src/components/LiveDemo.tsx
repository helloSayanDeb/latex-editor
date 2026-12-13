'use client';
import { useEffect, useRef, useState } from 'react';
import { FileText, Play, RotateCcw } from 'lucide-react';
import { loadPDFJS } from '@/lib/pdfjs-loader';
import { DemoPreview } from './DemoPreview';
import type { DemoStage } from './WorkspaceDemo';
import './live-demo.css';

const equation = String.raw`E = mc^2`;
const matrix = String.raw`A = \begin{pmatrix}1 & 0 \\ 0 & 1\end{pmatrix}`;
export const initialSource = String.raw`\documentclass{article}
\usepackage{amsmath}
\title{On the nature of ideas}
\author{Vezquill workspace}
\date{}

\begin{document}
\maketitle
\section{A simple model}
Every idea starts with a question. Give it a little structure, and see where it leads.

\[ E = mc^2 \]

\end{document}`;

function compile(source: string, signal: AbortSignal): Promise<{pdf:Uint8Array;warnings:string[]}> {
  return new Promise((resolve, reject) => {
    const worker = new Worker('/vendor/demo-runner.js');
    const timeout = setTimeout(() => finish('Compilation timed out. Check your source or try a shorter example.'), 20000);
    const cancel = () => finish('Cancelled');
    function finish(error?: string, pdf?: Uint8Array, warnings:string[]=[]) {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      worker.terminate();
      if (pdf) resolve({pdf,warnings});
      else reject(new Error(error || 'The browser compiler could not start.'));
    }
    signal.addEventListener('abort', cancel, {once:true});
    worker.onmessage = ({data}) => finish(data.error, data.pdf, data.warnings);
    worker.onerror = () => finish('Unable to start the browser compiler. Reload to retry.');
    worker.postMessage(source);
  });
}

export function LiveDemo({stage, source, edit, install}: {
  stage: DemoStage; source: string; edit: (source:string)=>void; install: ()=>void;
}) {
  const preview = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const lastNotice = useRef('');
  const [active, setActive] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('Preparing the browser compiler...');
  const [error, setError] = useState('');
  const [download, setDownload] = useState('');
  const [unsupported, setUnsupported] = useState(false);
  const [scroll, setScroll] = useState(0);
  const [warnings,setWarnings]=useState<string[]>([]);
  const [revision,setRevision]=useState(0);
  const [rejected,setRejected]=useState<number[]>([]);
  const suggestion = proseSuggestions(source).find(item=>!rejected.includes(item.start));
  const title = source.match(/\\title\{([^{}]*)\}/)?.[1] || 'Untitled article';
  const sections = Array.from(source.matchAll(/\\section\*?\{([^{}]*)\}/g),m=>m[1]);
  const currentMath = source.match(/\\\[([\s\S]*?)\\\]/)?.[1].trim();

  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry=>entry.isIntersecting)) {
        setActive(true);
        observer.disconnect();
      }
    }, {rootMargin:'160px'});
    observer.observe(editor.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => { if (download) URL.revokeObjectURL(download); }, [download]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const {signal} = controller;
    async function build() {
      setError('');
      setUnsupported(false);
      setWarnings([]);
      setStatus('Compiling in this browser...');
      try {
        if (source.length > 12000) throw Error('This demo supports up to 12,000 characters.');
        const {pdf,warnings:messages} = await compile(source, signal);
        if (signal.aborted) return;
        const viewer = await loadPDFJS();
        if (signal.aborted) return;
        const task = viewer.getDocument({data:pdf.slice(), isEvalSupported:false, enableXfa:false});
        const stop = () => { void task.destroy(); };
        signal.addEventListener('abort',stop,{once:true});
        try {
          const doc = await task.promise;
          if (doc.numPages > 5) throw Error('This demo supports up to five pages.');
          const pages = document.createDocumentFragment();
          for (let n=1; n<=doc.numPages; n++) {
            const page = await doc.getPage(n);
            const size = page.getViewport({scale:1});
            const viewport = page.getViewport({scale:Math.min(1650/size.width,2200/size.height)});
            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            canvas.setAttribute('aria-label','PDF page '+n);
            await page.render({canvasContext:canvas.getContext('2d')!,viewport}).promise;
            pages.append(canvas);
          }
          if (signal.aborted) return;
          preview.current?.replaceChildren(pages);
          setWarnings(messages);
          setRevision(n=>n+1);
          setDownload(URL.createObjectURL(new Blob([pdf.slice()],{type:'application/pdf'})));
          setStatus('PDF ready. Edit main.tex to rebuild automatically.');
          lastNotice.current='';
        } finally {
          signal.removeEventListener('abort',stop);
          if (!signal.aborted) stop();
        }
      } catch (problem) {
        if (signal.aborted) return;
        const message = problem instanceof Error ? problem.message : 'Compilation failed.';
        setError(message);
        const limit = /file .+not found|demo supports|demo assets unavailable|cannot find|not loadable/i.test(message);
        setUnsupported(limit);
        if (limit && lastNotice.current!==message) {
          lastNotice.current=message;
          dialog.current?.showModal();
        }
      }
    }
    const timer = setTimeout(build, 650);
    return () => {clearTimeout(timer); controller.abort();};
  },[active,source,attempt]);

  function change(next:string) {
    setRejected([]); setWarnings([]);
    setError('');
    setUnsupported(false);
    setStatus('Waiting for edits...');
    edit(next);
  }
  function starter(math:string) {
    const block = '\\[ '+math+' \\]';
    if (currentMath !== undefined) change(source.replace(/\\\[[\s\S]*?\\\]/,()=>block));
    else {
      const end=source.lastIndexOf('\\end{document}');
      const pos=end<0?source.length:end;
      change(source.slice(0,pos)+'\n'+block+'\n'+source.slice(pos));
    }
  }
  function rebuild(){ setActive(true); setAttempt(n=>n+1); }
  return <div id="demo-panel" role="tabpanel" aria-labelledby={"demo-tab-"+stage} className="landing-console demo-console live-demo">
    <div className="landing-console-bar"><span className="console-dot"/><strong>{title}</strong>
      <button className="demo-reset" aria-label="Reset example" onClick={()=>{change(initialSource);rebuild();editor.current?.scrollTo(0,0);}}><RotateCcw size={13}/>Reset</button>
      <button className="live-compile" onClick={rebuild}><Play size={12}/>Compile</button>
    </div>
    <div className="landing-console-body">
      <aside><span>PROJECT</span><p className="console-file"><FileText size={13}/>main.tex</p>
        <div className="console-outline">OUTLINE{sections.slice(0,6).map((s,i)=><b key={i}>{i+1}. {s}</b>)}</div>
        <div className="console-local">In this tab only</div>
      </aside>
      <div className="landing-code">
        <div>main.tex <span>EDITABLE</span></div>
        <div className="live-input">
          <div aria-hidden="true"><div style={{transform:'translateY(-'+scroll+'px)'}}>{source.split('\n').map((_,i)=>i+1).join('\n')}</div></div>
          <textarea ref={editor} aria-label="Example LaTeX source" spellCheck={false} wrap="off" autoCapitalize="off"
            value={source} onChange={event=>change(event.target.value)} onScroll={event=>setScroll(event.currentTarget.scrollTop)}
            onKeyDown={event=>{if ((event.ctrlKey||event.metaKey)&&event.key==='Enter'){event.preventDefault();rebuild();}}}/>
        </div>
      </div>

      <DemoPreview preview={preview} revision={revision} download={download} stale={!!error||!status.startsWith('PDF ready')}/>
    </div>
    <div className="demo-task">
      <div aria-live="polite"><small>{error?'COMPILATION STOPPED':stage==='write'?'WRITE / LIVE PREVIEW':stage==='build'?'BUILD / COMPILER REPORT':'REFINE / LOCAL SUGGESTIONS'}</small>
        <p>{error||status}</p>{unsupported&&<button onClick={install}>Open setup guide</button>}

        {stage==='build' && warnings.map(w=><p key={w}>{w}</p>)}
        {stage==='build' && !error && !warnings.length && status.startsWith('PDF ready') && <p>No compiler warnings.</p>}
        {stage==='refine' && <p>{suggestion?<><del>{suggestion.before}</del> → <strong>{suggestion.after}</strong></>:'No more local suggestions. Try “in order to” in a paragraph.'}</p>}
      </div>
      {stage==='build'?<div className="demo-task-actions"><button onClick={rebuild}>Recompile</button><button onClick={install}>Full workspace</button></div>:
       stage==='refine'?<div className="demo-task-actions">{suggestion && <>
         <button onClick={()=>setRejected([...rejected,suggestion.start])}>Reject suggestion</button>
         <button onClick={()=>change(source.slice(0,suggestion.start)+suggestion.after+source.slice(suggestion.start+suggestion.before.length))}>Accept suggestion</button>
       </>}<button onClick={install}>Advanced review</button></div>:
      <div className="demo-task-actions">
        <a download="main.tex" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(source)}>Download source</a>
        <button onClick={()=>starter('\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}')}>Series starter</button>
        <button onClick={()=>starter('\\int_0^1 x^2\\,dx = \\frac{1}{3}')}>Integral starter</button>
        <button aria-pressed={currentMath===equation} onClick={()=>starter(equation)}>Equation starter</button>
        <button aria-pressed={currentMath===matrix} onClick={()=>starter(matrix)}>Matrix starter</button>
      </div>}
    </div>
    <dialog ref={dialog} aria-labelledby="demo-limit-title" className="demo-limit">
      <h3 id="demo-limit-title">Need more than the browser demo?</h3>
      <p>{error}</p>
      <p>Install Vezquill to find additional packages and add your own files. Your draft stays in this tab. Save a copy to continue locally.</p>
      <p><a download="main.tex" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(source)}>Download main.tex</a></p>
      <div className="demo-task-actions"><button onClick={()=>dialog.current?.close()}>Keep editing</button>
        <button onClick={()=>{dialog.current?.close();install();}}>Install Vezquill</button></div>
    </dialog>
  </div>;
}

function proseSuggestions(source:string) {
  const rules:Record<string,string> = {
    'starts with':'begins with', 'in order to':'to', 'due to the fact that':'because',
    'at this point in time':'now', 'a large number of':'many', 'make use of':'use'
  };
  const items=[];
  let offset=0, body=false;
  for(const line of source.split('\n')) {
    if(line.includes('\\end{document}')) break;
    if(body && !/[\\$%{}]/.test(line)) {
      for(const match of line.matchAll(/\b(starts with|in order to|due to the fact that|at this point in time|a large number of|make use of)\b/gi)){
        const before=match[0], replacement=rules[before.toLowerCase()];
        const after=/^[A-Z]/.test(before)?replacement[0].toUpperCase()+replacement.slice(1):replacement;
        items.push({start:offset+match.index,before,after});
      }
    }
    if(line.includes('\\begin{document}')) body=true;
    offset+=line.length+1;
  }
  return items;
}
