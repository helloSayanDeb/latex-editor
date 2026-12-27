'use client';

import { useEffect, useRef, useState } from 'react';
import {
  PanelLeft,
  AlertTriangle,
  Download,
  FileText,
  Play,
  RotateCcw,
} from 'lucide-react';
import { FluidPillTrack } from '@/components/FluidPill';
import { DEMO_STARTERS, type DemoStarter } from '@/lib/site-data';
import { loadPDFJS } from '@/lib/pdfjs-loader';
import { DemoPreview } from './DemoPreview';
import type { DemoStage } from './WorkspaceDemo';
import './live-demo.css';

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

type ViewMode = 'editor' | 'split' | 'pdf';

function compile(
  source: string,
  signal: AbortSignal
): Promise<{ pdf: Uint8Array; warnings: string[] }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker('/vendor/demo-runner.js');
    const timeout = setTimeout(
      () =>
        finish(
          'Compilation timed out. Check your source or try a shorter example.'
        ),
      20000
    );
    const cancel = () => finish('Cancelled');
    function finish(
      error?: string,
      pdf?: Uint8Array,
      warnings: string[] = []
    ) {
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      worker.terminate();
      if (pdf) resolve({ pdf, warnings });
      else reject(new Error(error || 'The browser compiler could not start.'));
    }
    signal.addEventListener('abort', cancel, { once: true });
    worker.onmessage = ({ data }) =>
      finish(data.error, data.pdf, data.warnings);
    worker.onerror = () =>
      finish('Unable to start the browser compiler. Reload to retry.');
    worker.postMessage(source);
  });
}

export function LiveDemo({
  stage,
  source,
  edit,
  install,
}: {
  stage: DemoStage;
  source: string;
  edit: (source: string) => void;
  install: () => void;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const canvasesRef = useRef<HTMLCanvasElement[]>([]);
  const editor = useRef<HTMLTextAreaElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const lastNotice = useRef('');

  const [hideFiles,setHideFiles] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [starterId, setStarterId] = useState<DemoStarter['id']>('integral');
  const [active, setActive] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('Preparing the browser compiler...');
  const [error, setError] = useState('');
  const [download, setDownload] = useState('');
  const [unsupported, setUnsupported] = useState(false);
  const [scroll, setScroll] = useState(0);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [rejected, setRejected] = useState<number[]>([]);

  const suggestion = proseSuggestions(source).find(
    (item) => !rejected.includes(item.start)
  );
  const title =
    source.match(/\\title\{([^{}]*)\}/)?.[1] || 'Untitled article';
  const sections = Array.from(
    source.matchAll(/\\section\*?\{([^{}]*)\}/g),
    (m) => m[1]
  );

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setActive(true);
          observer.disconnect();
        }
      },
      { rootMargin: '160px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (download) URL.revokeObjectURL(download);
    };
  }, [download]);

  useEffect(() => {
    if (viewMode !== 'editor' && preview.current && canvasesRef.current.length) {
      preview.current.replaceChildren(...canvasesRef.current);
    }
  }, [viewMode, revision]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function build() {
      setError('');
      setUnsupported(false);
      setWarnings([]);
      setStatus('Compiling in this browser...');
      try {
        if (source.length > 12000)
          throw Error('This demo supports up to 12,000 characters.');
        const { pdf, warnings: messages } = await compile(source, signal);
        if (signal.aborted) return;
        const viewer = await loadPDFJS();
        if (signal.aborted) return;
        const task = viewer.getDocument({
          data: pdf.slice(),
          isEvalSupported: false,
          enableXfa: false,
        });
        const stop = () => {
          void task.destroy();
        };
        signal.addEventListener('abort', stop, { once: true });
        try {
          const doc = await task.promise;
          if (doc.numPages > 5)
            throw Error('This demo supports up to five pages.');
          const rendered: HTMLCanvasElement[] = [];
          for (let n = 1; n <= doc.numPages; n++) {
            const page = await doc.getPage(n);
            const size = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({
              scale: Math.min(1650 / size.width, 2200 / size.height),
            });
            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            canvas.setAttribute('aria-label', 'PDF page ' + n);
            await page.render({
              canvasContext: canvas.getContext('2d')!,
              viewport,
            }).promise;
            rendered.push(canvas);
          }
          if (signal.aborted) return;
          canvasesRef.current = rendered;
          if (preview.current) {
            preview.current.replaceChildren(...rendered);
          }
          setWarnings(messages);
          setRevision((n) => n + 1);
          setDownload(
            URL.createObjectURL(
              new Blob([pdf.slice()], { type: 'application/pdf' })
            )
          );
          setStatus('PDF ready. Edit main.tex to rebuild automatically.');
          lastNotice.current = '';
        } finally {
          signal.removeEventListener('abort', stop);
          if (!signal.aborted) stop();
        }
      } catch (problem) {
        if (signal.aborted) return;
        const message =
          problem instanceof Error ? problem.message : 'Compilation failed.';
        setError(message);
        const limit =
          /file .+not found|demo supports|demo assets unavailable|cannot find|not loadable/i.test(
            message
          );
        setUnsupported(limit);
        if (limit && lastNotice.current !== message) {
          lastNotice.current = message;
          dialog.current?.showModal();
        }
      }
    }
    const timer = setTimeout(build, 650);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, source, attempt]);

  function change(next: string) {
    setRejected([]);
    setWarnings([]);
    setError('');
    setUnsupported(false);
    setStatus('Waiting for edits...');
    edit(next);
  }

  function rebuild() {
    setActive(true);
    setAttempt((n) => n + 1);
  }

  function selectStarter(starter: DemoStarter) {
    setStarterId(starter.id);
    lastNotice.current = '';
    change(starter.code);
    setActive(true);
    setAttempt((n) => n + 1);
  }

  function triggerPdfDownload() {
    if (!download) {
      rebuild();
      return;
    }
    const a = document.createElement('a');
    a.href = download;
    a.download = 'vezquill-demo.pdf';
    a.click();
  }

  return (
    <div
      ref={shellRef}
      id="demo-panel"
      role="tabpanel"
      aria-labelledby={'demo-tab-' + stage}
      className="demo-shell live-demo"
    >
      <div className="demo-bar">
        <div className="demo-bar-l"><button type="button" className="icon-btn demo-toggle" aria-label={hideFiles?"Show project sidebar":"Hide project sidebar"} aria-expanded={!hideFiles} onClick={()=>setHideFiles(!hideFiles)}><PanelLeft size={17}/></button>
          <span className={`status-dot ${error ? 'err' : ''}`} />
          <strong>{title}</strong>
          <span className="mono-meta" style={{ color: 'var(--ink-4)' }}>
            main.tex
          </span>
        </div>
        <div className="demo-bar-r">
          <FluidPillTrack
            id="demo-mode"
            activeKey={viewMode}
            className="seg-ctrl"
            role="group"
            ariaLabel="View"
          >
            {(
              [
                ['editor', 'Editor'],
                ['split', 'Split'],
                ['pdf', 'PDF'],
              ] as [ViewMode, string][]
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className="seg-btn"
                aria-pressed={viewMode === mode}
                onClick={() => setViewMode(mode)}
              >
                {label}
              </button>
            ))}
          </FluidPillTrack>
          <button
            type="button"
            className="icon-btn"
            aria-label="Reset example"
            title="Reset example"
            onClick={() => {
              setStarterId('integral');
              lastNotice.current = '';
              change(initialSource);
              rebuild();
              editor.current?.scrollTo(0, 0);
            }}
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            className="btn-pill btn-accent btn-sm"
            onClick={rebuild}
          >
            <Play size={12} fill="currentColor" />
            <span>Compile</span>
          </button>
        </div>
      </div>

      <div className={`demo-grid mode-${viewMode} ${hideFiles?"without-files":""}`}>
        <aside className="demo-rail">
          <div>
            <div
              className="mono-meta"
              style={{ color: 'var(--ink-4)', marginBottom: '8px' }}
            >
              Project
            </div>
            <div className="demo-rail-item active">
              <FileText size={13} />
              <span>main.tex</span>
            </div>
          </div>
          <div>
            <div
              className="mono-meta"
              style={{ color: 'var(--ink-4)', marginBottom: '8px' }}
            >
              Outline
            </div>
            {sections.slice(0, 6).map((s, i) => (
              <div key={i} className="demo-rail-item">
                {i + 1}. {s}
              </div>
            ))}
          </div>
          <div
            className="mono-meta"
            style={{
              marginTop: 'auto',
              color: 'var(--ink-4)',
              lineHeight: 1.5,
            }}
          >
            Browser demo
            <br />
            No files uploaded
          </div>
        </aside>

        {viewMode !== 'pdf' && (
          <div className="demo-ed landing-code">
            <div className="demo-pane-top mono-meta">
              <span>Source</span>
              <span>Editable</span>
            </div>
            <div className="live-input">
              <div aria-hidden="true">
                <div style={{ transform: 'translateY(-' + scroll + 'px)' }}>
                  {source
                    .split('\n')
                    .map((_, i) => i + 1)
                    .join('\n')}
                </div>
              </div>
              <textarea
                ref={editor}
                aria-label="Example LaTeX source"
                spellCheck={false}
                wrap="off"
                autoCapitalize="off"
                value={source}
                onChange={(event) => change(event.target.value)}
                onScroll={(event) => setScroll(event.currentTarget.scrollTop)}
                onKeyDown={(event) => {
                  if (
                    (event.ctrlKey || event.metaKey) &&
                    event.key === 'Enter'
                  ) {
                    event.preventDefault();
                    rebuild();
                  }
                }}
              />
            </div>
          </div>
        )}

        {viewMode !== 'editor' && (
          <div className="demo-pdf">
            <div className="demo-pane-top mono-meta">
              <span>Preview</span>
              <span>Vector PDF</span>
            </div>
            <DemoPreview
              preview={preview}
              revision={revision}
              download={download}
              stale={!!error || !status.startsWith('PDF ready')}
            />
          </div>
        )}
      </div>

      <div className="demo-task">
        <div aria-live="polite">
          <small>
            {error
              ? 'COMPILATION STOPPED'
              : stage === 'write'
              ? 'WRITE / LIVE PREVIEW'
              : stage === 'build'
              ? 'BUILD / COMPILER REPORT'
              : 'REFINE / LOCAL SUGGESTIONS'}
          </small>
          <p>{error || status}</p>
          {unsupported && (
            <button type="button" onClick={install}>
              Open setup guide
            </button>
          )}
          {stage === 'build' && warnings.map((w) => <p key={w}>{w}</p>)}
          {stage === 'build' &&
            !error &&
            !warnings.length &&
            status.startsWith('PDF ready') && <p>No compiler warnings.</p>}
          {stage === 'refine' && (
            <p>
              {suggestion ? (
                <>
                  <del>{suggestion.before}</del> →{' '}
                  <strong>{suggestion.after}</strong>
                </>
              ) : (
                'No more local suggestions. Try “in order to” in a paragraph.'
              )}
            </p>
          )}
        </div>

        {stage === 'build' ? (
          <div className="demo-task-actions">
            <button type="button" onClick={rebuild}>
              Recompile
            </button>
            <button type="button" onClick={install}>
              Full workspace
            </button>
          </div>
        ) : stage === 'refine' ? (
          <div className="demo-task-actions">
            {suggestion && (
              <>
                <button
                  type="button"
                  onClick={() => setRejected([...rejected, suggestion.start])}
                >
                  Reject suggestion
                </button>
                <button
                  type="button"
                  onClick={() =>
                    change(
                      source.slice(0, suggestion.start) +
                        suggestion.after +
                        source.slice(
                          suggestion.start + suggestion.before.length
                        )
                    )
                  }
                >
                  Accept suggestion
                </button>
              </>
            )}
            <button type="button" onClick={install}>
              Advanced review
            </button>
          </div>
        ) : null}
      </div>

      <div className="demo-foot">
        <FluidPillTrack
          id="demo-starter"
          activeKey={starterId}
          pillStyle="underline"
          className="starter-tabs"
          role="group"
          ariaLabel="Starter examples"
        >
          {DEMO_STARTERS.map((starter) => (
            <button
              key={starter.id}
              type="button"
              className={`starter-tab ${starter.missingPkg ? 'warn' : ''}`}
              aria-pressed={starterId === starter.id}
              onClick={() => selectStarter(starter)}
            >
              {starter.label}
            </button>
          ))}
        </FluidPillTrack>

        <div className="demo-foot-actions">
          <a
            className="btn-pill btn-ghost btn-sm"
            download="main.tex"
            href={
              'data:text/plain;charset=utf-8,' + encodeURIComponent(source)
            }
          >
            <Download size={13} />
            <span>Download source</span>
          </a>
          <button
            type="button"
            className="btn-pill btn-white btn-sm"
            onClick={triggerPdfDownload}
          >
            <Download size={13} />
            <span>Download PDF</span>
          </button>
        </div>
      </div>

      <dialog
        ref={dialog}
        aria-labelledby="demo-limit-title"
        className="demo-limit"
      >
        <h3 id="demo-limit-title">Need more than the browser demo?</h3>
        <div className="demo-err-banner">
          <AlertTriangle size={15} />
          <span>{error || 'Package not available in browser demo.'}</span>
        </div>
        <p>
          Install Vezquill to find additional packages and add your own files.
          Your draft stays in this tab. Save a copy to continue locally.
        </p>
        <p>
          <a
            download="main.tex"
            href={
              'data:text/plain;charset=utf-8,' + encodeURIComponent(source)
            }
          >
            Download main.tex
          </a>
        </p>
        <div className="demo-limit-actions">
          <button
            type="button"
            className="btn-pill btn-ghost btn-sm"
            onClick={() => dialog.current?.close()}
          >
            Keep editing
          </button>
          <button
            type="button"
            className="btn-pill btn-accent btn-sm"
            onClick={() => {
              dialog.current?.close();
              install();
            }}
          >
            Install Vezquill
          </button>
        </div>
      </dialog>
    </div>
  );
}

function proseSuggestions(source: string) {
  const rules: Record<string, string> = {
    'starts with': 'begins with',
    'in order to': 'to',
    'due to the fact that': 'because',
    'at this point in time': 'now',
    'a large number of': 'many',
    'make use of': 'use',
  };
  const items: { start: number; before: string; after: string }[] = [];
  let offset = 0;
  let body = false;
  for (const line of source.split('\n')) {
    if (line.includes('\\end{document}')) break;
    if (body && !/[\\$%{}]/.test(line)) {
      for (const match of line.matchAll(
        /\b(starts with|in order to|due to the fact that|at this point in time|a large number of|make use of)\b/gi
      )) {
        const before = match[0];
        const replacement = rules[before.toLowerCase()];
        const after = /^[A-Z]/.test(before)
          ? replacement[0].toUpperCase() + replacement.slice(1)
          : replacement;
        items.push({ start: offset + (match.index ?? 0), before, after });
      }
    }
    if (line.includes('\\begin{document}')) body = true;
    offset += line.length + 1;
  }
  return items;
}
