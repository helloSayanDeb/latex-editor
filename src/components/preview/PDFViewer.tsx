'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  Moon,
  Sun,
  Download,
  ChevronLeft,
  ChevronRight,
  Cpu,
  MoreHorizontal,
  RefreshCw,
} from 'lucide-react';
import { loadPDFJS } from '@/lib/pdfjs-loader';
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist';
import { PDFPageRenderer } from '@/lib/pdf-page-renderer';
import { capturePDFPosition } from '@/lib/pdf-position';
import { syncTexPoint } from '@/lib/pdf-coordinates';
import { useContextMenuZone, type ContextMenuItem } from '@/components/ContextMenuProvider';
import { Mascot } from '../Mascot';

const capturedThumbnailBlobs = new WeakSet<Blob>();

interface PDFViewerProps {
  jump?:{page:number;x:number;y:number}|null;
  sessionKey?:string;
  projectId?: string;
  problemControls?: React.ReactNode;
  pdfBlob: Blob | null;
  isCompiling: boolean;
  onSyncTexJump?: (page: number, x: number, y: number) => void;
  className?: string;
}

export const PDFViewer: React.FC<PDFViewerProps> = ({
  sessionKey,jump,
  projectId,
  problemControls,
  pdfBlob,
  isCompiling,
  onSyncTexJump,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const pagesContainerRef = useRef<HTMLDivElement>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  const [scale, setScale] = useState<number>(1.25);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomDraft, setZoomDraft] = useState('125');
  const zoomWrapRef = useRef<HTMLDivElement | null>(null);
  const [darkPaper, setDarkPaper] = useState<boolean>(false);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [docBlob, setDocBlob] = useState<Blob | null>(null);
  const [fitMode, setFitMode] = useState<'width' | 'page' | null>('width');
  const [renderError, setRenderError] = useState('');
  const scrollTimerRef = useRef<number | null>(null);
  const handleScrollFade = () => {
    const el = containerRef.current;
    if (!el) return;
    el.classList.add('is-scrolling');
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => el.classList.remove('is-scrolling'), 900);
  };
  useEffect(() => () => { if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current); }, []);
  const syncCallback = useRef(onSyncTexJump);
  useEffect(() => { syncCallback.current = onSyncTexJump; }, [onSyncTexJump]);
  const [highlight,showChanges]=useState(false);
  const history=useRef<{key?:string;samples:Map<number,import('@/lib/pdf-change-map').PageSample>}>({samples:new Map()});
  const rendererRef = useRef<PDFPageRenderer | null>(null);
  const scaleRef = useRef(scale);
  useEffect(() => { scaleRef.current = scale; }, [scale]);

  useEffect(() => {
    if (!zoomOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (zoomWrapRef.current && ev.target instanceof Node && !zoomWrapRef.current.contains(ev.target)) {
        setZoomOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        setZoomOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [zoomOpen]);

  if(!pdfBlob && pdfDoc){setPdfDoc(null);setDocBlob(null);setNumPages(0);setRenderError('');}

  // Load PDF Document when blob changes
  useEffect(() => {
    if (!pdfBlob) {
      if (pagesContainerRef.current) {
        pagesContainerRef.current.replaceChildren();
      }
      return;
    }

    let active = true;
    let loadingTask: PDFDocumentLoadingTask | undefined;
    const currentBlob = pdfBlob;

    async function loadDocument() {
      try {
        const pdfjs = await loadPDFJS();
        if(active)setRenderError('');
        if (!pdfjs || !active) return;
        const arrayBuffer = await currentBlob.arrayBuffer();
        if (!active) return;
        loadingTask = pdfjs.getDocument({ data: arrayBuffer, enableXfa: false, isEvalSupported: false, cMapUrl: '/vendor/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/vendor/pdfjs/standard_fonts/' });
        const doc = await loadingTask.promise;

        if (active) {
          setPdfDoc(doc);
          setDocBlob(currentBlob);
          setNumPages(doc.numPages);
          setCurrentPage(page => Math.min(page, doc.numPages));
        }
      } catch (err) {
        if (active) setRenderError((err as Error).message);
      }
    }

    loadDocument();

    return () => {
      active = false;
      loadingTask?.destroy();
    };
  }, [pdfBlob]);

  // Capture Page-1 thumbnail snapshot for dashboard preview cards
  useEffect(() => {
    if (!pdfDoc || !docBlob || docBlob !== pdfBlob || !projectId || capturedThumbnailBlobs.has(docBlob)) {
      return;
    }

    let active = true;
    let renderTask: RenderTask | undefined;
    const targetBlob = docBlob;
    const targetProjectId = projectId;

    const captureThumbnail = async () => {
      let canvas: HTMLCanvasElement | null = null;
      try {
        const page = await pdfDoc.getPage(1);
        if (!active) return;
        const viewport1 = page.getViewport({ scale: 1 });
        if (!viewport1.width || !viewport1.height) return;
        const thumbScale = Math.min(2, 480 / viewport1.width);
        const viewport = page.getViewport({ scale: thumbScale });

        canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
        if (!active) return;

        const encodeBlob = (type: string, quality?: number) =>
          new Promise<Blob | null>(resolve => {
            canvas?.toBlob(blob => resolve(blob), type, quality);
          });

        let thumbBlob = await encodeBlob('image/webp', 0.86);
        if (!active) return;
        if (!thumbBlob || thumbBlob.type !== 'image/webp') {
          thumbBlob = await encodeBlob('image/png');
        }
        if (!active || !thumbBlob || thumbBlob.size === 0 || thumbBlob.size > 262144) return;

        const key='vq-stale:'+targetProjectId;
        for(let attempt=0;active && attempt<3;attempt++){
          try{
            const response=await fetch(`/api/projects/${encodeURIComponent(targetProjectId)}/thumbnail`, {
          method: 'POST',
          headers: { 'Content-Type': thumbBlob.type || 'image/png' },
          body: thumbBlob,
            });
            if(!active)return;
            if(response.ok){capturedThumbnailBlobs.add(targetBlob);localStorage.removeItem(key);return}
            if(response.status<500 && response.status!==429)break;
          }catch{if(!active)return}
          if(attempt<2)await new Promise(resolve=>setTimeout(resolve,500*3**attempt))
        }
        if(active)localStorage.setItem(key,'1');
      } catch {
        // Ignore thumbnail capture/upload failures silently.
      } finally {
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
      }
    };

    void captureThumbnail();

    return () => {
      active = false;
      renderTask?.cancel();
    };
  }, [pdfDoc, docBlob, pdfBlob, projectId]);

  useEffect(() => {
    if (!pdfDoc || !pagesContainerRef.current || !containerRef.current) return;
    let position = capturePDFPosition(containerRef.current, pagesContainerRef.current, scaleRef.current);
    if(!position&&sessionKey){
      try{
        const page=Number(localStorage.getItem(sessionKey));
        if(Number.isInteger(page)&&page>1)position={page,offset:0,horizontal:0};
      }catch{}
    }
    const previous=history.current.key===sessionKey?history.current.samples:new Map();
    history.current={key:sessionKey,samples:new Map()};
    const renderer = new PDFPageRenderer(pdfDoc, pagesContainerRef.current, containerRef.current,
      scaleRef.current, (page, x, y) => syncCallback.current?.(page, x, y), setRenderError,previous,history.current.samples);
    rendererRef.current = renderer;
    renderer.initialize(position).catch(error => setRenderError(error.message));
    return () => { renderer.destroy(); rendererRef.current = null; };
  }, [pdfDoc,sessionKey]);

  useEffect(() => { rendererRef.current?.setScale(scale); }, [scale]);
  useEffect(() => { rendererRef.current?.setDark(darkPaper); }, [darkPaper, pdfDoc]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !pdfDoc || !fitMode) return;
    let active = true;
    const resize = async () => {
      const page = await pdfDoc.getPage(1);
      if (!active || !container.clientWidth) return;
      const viewport = page.getViewport({ scale: 1 });
      const width = (container.clientWidth - 48) / viewport.width;
      const height = (container.clientHeight - 48) / viewport.height;
      setScale(Math.max(.2, Math.min(3, fitMode === 'page' ? Math.min(width, height) : width)));
    };
    const observer = new ResizeObserver(() => { resize().catch(() => {}); });
    observer.observe(container);
    return () => { active = false; observer.disconnect(); };
  }, [pdfDoc, fitMode]);

  // Zoom controls
  const handleZoomIn = () => { setFitMode(null); setScale(s => Math.min(s + 0.1, 3)); };
  const handleZoomOut = () => { setFitMode(null); setScale(s => Math.max(s - 0.1, 0.2)); };
  const handleFitWidth = () => setFitMode('width');
  const handleFitPage = () => setFitMode('page');

  const jumpToPage = (page: number) => {
    const number = Math.max(1, Math.min(numPages, page));
    const target = pagesContainerRef.current?.querySelector<HTMLElement>(`[data-page-num="${number}"]`);
    if (target && containerRef.current) {
      containerRef.current.scrollTop += target.getBoundingClientRect().top - containerRef.current.getBoundingClientRect().top - 24;
      setCurrentPage(number);
      setPageDraft(null);
    }
  };

  useEffect(()=>{
    if(!jump)return;
    const frame=requestAnimationFrame(()=>{
      const target=pagesContainerRef.current?.querySelector<HTMLElement>('[data-page-num="'+jump.page+'"]');
      if(!target)return;
      const marker=document.createElement('span');
      marker.className='pdf-sync-marker';
      marker.style.left=jump.x*scaleRef.current+'px';
      marker.style.top=jump.y*scaleRef.current+'px';
      target.append(marker);marker.scrollIntoView({block:'center',inline:'nearest'});
      setTimeout(()=>marker.remove(),1600);
    });
    return ()=>cancelAnimationFrame(frame);
  },[jump]);
  const handleDownload = () => {
    if (!pdfBlob) return;
    const url = URL.createObjectURL(pdfBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'document.pdf';
    a.click();
    URL.revokeObjectURL(url);
  };

  useContextMenuZone('pdf', info => {
    const pageCard = info.target?.closest<HTMLElement>('[data-page-num]');
    const parsedPage = pageCard ? Number(pageCard.dataset.pageNum) : currentPage;
    const pageNum = Number.isInteger(parsedPage) && parsedPage >= 1 ? parsedPage : currentPage;

    const items: ContextMenuItem[] = [
      {
        id: 'pdf-synctex',
        label: 'Jump to Source Line (SyncTeX)',
        disabled: !pdfDoc || !syncCallback.current,
        onSelect: async () => {
          if (!pdfDoc || !syncCallback.current) return;
          try {
            const page = await pdfDoc.getPage(pageNum);
            const viewport = page.getViewport({ scale: 1 });
            if (pageCard && !info.viaKeyboard) {
              const rect = pageCard.getBoundingClientRect();
              const pt = syncTexPoint(info.clientX, info.clientY, rect, viewport);
              syncCallback.current(pageNum, pt.x, pt.y);
            } else {
              syncCallback.current(pageNum, viewport.width / 2, viewport.height / 2);
            }
          } catch {
            // Ignore transient PDF page lookup errors.
          }
        },
      },
      {
        id: 'pdf-zoom-in',
        label: 'Zoom In',
        dividerBefore: true,
        onSelect: handleZoomIn,
      },
      {
        id: 'pdf-zoom-out',
        label: 'Zoom Out',
        onSelect: handleZoomOut,
      },
      {
        id: 'pdf-fit-width',
        label: 'Fit Width',
        onSelect: handleFitWidth,
      },
      {
        id: 'pdf-diff',
        label: 'Toggle PDF Diff',
        dividerBefore: true,
        onSelect: () => showChanges(v => !v),
      },
      {
        id: 'pdf-download',
        label: 'Download PDF',
        disabled: !pdfBlob,
        onSelect: handleDownload,
      },
    ];
    return items;
  });

  return (
    <div
      data-context-zone="pdf"
      className={`relative flex flex-col h-full ${highlight?"pdf-diff":""} overflow-hidden select-none ${className}`}
    >
      {/* Top Toolbar */}
      <div className="pdf-toolbar flex items-center justify-between px-3 z-20">
        {/* Left: document status */}
        <div className="flex items-center gap-2">
          <div
            className="vq-pdf-badge"
            title="PDF.js worker · Canvas 2D · visible pages first"
          >
            <Cpu size={12} />
            <span>PDF preview</span>
          </div>

          {problemControls}
          <button className="btn-icon" title="Highlight changes on previously rendered pages at the same zoom" aria-label="Highlight PDF changes" aria-pressed={highlight} onClick={()=>showChanges(v=>!v)}>&#916;</button>
          {numPages > 0 && (
            <span className="pdf-page-count text-xs text-slate-400 font-mono">
              {numPages} {numPages === 1 ? 'Page' : 'Pages'}
            </span>
          )}
        </div>

        <details className="vq-more"><summary aria-label="More PDF controls" title="More PDF controls"><MoreHorizontal size={15} aria-hidden="true" /></summary><div><button type="button" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');showChanges(v=>!v);}} aria-pressed={highlight}>Highlight changes</button><button type="button" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');setDarkPaper(d=>!d);}} aria-pressed={darkPaper}>Dark paper</button><button type="button" className="pdf-more-narrow" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');handleFitWidth();}}>Fit width</button><button type="button" className="pdf-more-narrow" onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');handleFitPage();}}>Fit page</button><button type="button" className="pdf-more-narrow" disabled={!pdfBlob} onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');handleDownload();}}>Download PDF</button></div></details>
        {/* Center: Zoom & View controls */}
        <div className="pdf-zoom-group flex items-center gap-1 ml-auto">
          <button onClick={handleZoomOut} className="btn-icon" title="Zoom Out">
            <ZoomOut size={15} />
          </button>
          <div ref={zoomWrapRef} className="pdf-zoom-wrap">
            <button
              type="button"
              className="pdf-zoom-trigger text-xs font-mono text-slate-300"
              aria-haspopup="dialog"
              aria-expanded={zoomOpen}
              title="Set zoom percentage"
              onClick={() => {
                setZoomDraft(String(Math.round(scale * 100)));
                setZoomOpen(v => !v);
              }}
            >
              {Math.round(scale * 100)}%
            </button>
            {zoomOpen && (
              <div className="pdf-zoom-popover" role="dialog" aria-label="PDF zoom percentage">
                <form
                  className="pdf-zoom-form"
                  onSubmit={e => {
                    e.preventDefault();
                    const percent = Number(zoomDraft);
                    if (Number.isFinite(percent) && percent >= 20 && percent <= 300) {
                      setFitMode(null);
                      setScale(percent / 100);
                      setZoomOpen(false);
                    }
                  }}
                >
                  <div className="pdf-zoom-label">
                    <label htmlFor="pdf-zoom-percent-input">Zoom percentage (20–300%)</label>
                    <div className="pdf-zoom-input-row">
                      <input
                        id="pdf-zoom-percent-input"
                        name="pdfZoomPercent"
                        type="number"
                        min={20}
                        max={300}
                        step={1}
                        autoFocus
                        className="input-dark pdf-zoom-input"
                        value={zoomDraft}
                        onChange={e => setZoomDraft(e.target.value)}
                      />
                      <button type="submit" className="btn-primary pdf-zoom-apply">
                        Apply
                      </button>
                    </div>
                  </div>
                </form>
                <div className="pdf-zoom-presets" role="group" aria-label="Preset zoom levels">
                  {[50, 75, 100, 125, 150, 200].map(pct => (
                    <button
                      key={pct}
                      type="button"
                      aria-pressed={Math.round(scale * 100) === pct}
                      onClick={() => {
                        setFitMode(null);
                        setScale(pct / 100);
                        setZoomOpen(false);
                      }}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button onClick={handleZoomIn} className="btn-icon" title="Zoom In">
            <ZoomIn size={15} />
          </button>
          <div className="pdf-fit-sep w-px h-4 bg-white/10 mx-1" />
          <button onClick={handleFitWidth} className="btn-icon pdf-fit-control" title="Fit to Width">
            <Maximize2 size={14} />
          </button>
          <button onClick={handleFitPage} className="btn-icon pdf-fit-control" title="Fit to Page">
            <Minimize2 size={14} />
          </button>
        </div>

        {/* Right: dark paper and download */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setDarkPaper(d => !d)}
            aria-label={`Toggle Dark Paper Mode: ${darkPaper ? 'ON' : 'OFF'}`}
            aria-pressed={darkPaper}
            className="btn-icon"
            title={`Toggle Dark Paper Mode: ${darkPaper ? 'ON' : 'OFF'}`}
          >
            {darkPaper ? <Moon size={15} /> : <Sun size={15} />}
          </button>
          <button type="button" onClick={handleDownload} disabled={!pdfBlob} aria-label="Download PDF" className="btn-icon pdf-download-btn" title="Download PDF">
            <Download size={15} />
          </button>
        </div>
      </div>

      {/* PDF Pages Scroll Area */}
      <div className="pdf-viewport-frame" aria-busy={isCompiling}>
      <div
        ref={containerRef}
        onScroll={() => {
          handleScrollFade();
          const container = containerRef.current;
          if (!container) return;
          const pages = pagesContainerRef.current?.querySelectorAll<HTMLElement>('[data-page-num]');
          const top = container.getBoundingClientRect().top;
          const visible = Array.from(pages || []).find(page => page.getBoundingClientRect().bottom > top + container.clientHeight * .4);
          if(visible){
            setCurrentPage(Number(visible.dataset.pageNum));
            try{if(sessionKey)localStorage.setItem(sessionKey,String(visible.dataset.pageNum));}catch{}
          }
        }}
        className="pdf-pages flex-1 overflow-y-auto overflow-x-auto p-6 flex flex-col relative"
      >
        {renderError && <div role="alert" className="workspace-error">{renderError}</div>}
        {/* Dynamic Canvas Container - Isolated from React DOM reconciliation */}
        <div ref={pagesContainerRef} className="flex flex-col items-center w-full" />

        {/* Empty State when no document compiled */}
        {!pdfBlob && !isCompiling && (
          <div className="pdf-empty-state">
            <Mascot state="idle" size={130} showSpeech message="A little structure. Endless possibilities." />
            <h3 className="text-lg font-bold text-white mt-4 tracking-tight">
              Your next paper starts here
            </h3>
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              Press <kbd>Ctrl + Enter</kbd> or click <strong>Compile</strong> to generate your PDF preview.
            </p>
          </div>
        )}

      </div>

        {/* Keep the overlay outside scrolling content so it covers the viewport at every page. */}
        {isCompiling && (
          <div role="status" className="pdf-compiling-overlay">
            <Mascot state="compiling" size={110} showSpeech message="Resolving equations & citations..." />
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400 animate-pulse">
              <RefreshCw size={16} className="animate-spin" />
              <span>Compiling with LaTeX engine...</span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Hint Bar (shown only when a PDF is compiled) */}
      {numPages > 0 && (
      <div
        className="pdf-hint glass-panel flex items-center justify-between px-3 py-1 text-[11px] text-slate-400 z-10"
        style={{ borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}
      >
        <span>Ctrl+Click PDF to jump to source</span>
        <div className="flex items-center gap-1">
          <button className="btn-icon" aria-label="Previous PDF page" disabled={currentPage <= 1} onClick={() => jumpToPage(currentPage - 1)}><ChevronLeft size={14} /></button>
          <input
            id="pdf-page-number-input"
            name="pdfPageNumber"
            aria-label="PDF page number"
            type="number"
            min={1}
            max={numPages}
            value={pageDraft ?? String(currentPage)}
            className="pdf-page-input"
            onChange={e => {
              const raw = e.target.value;
              setPageDraft(raw);
              if (raw.trim() === '') return;
              const page = Number(raw);
              if (Number.isInteger(page) && page >= 1 && page <= numPages) {
                jumpToPage(page);
              }
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                const raw = pageDraft ?? String(currentPage);
                const page = Number(raw);
                if (Number.isInteger(page) && page >= 1 && page <= numPages) jumpToPage(page);
                setPageDraft(null);
              } else if (e.key === 'Escape') {
                setPageDraft(null);
              }
            }}
            onBlur={() => setPageDraft(null)}
          />
          <span>/ {numPages}</span>
          <button className="btn-icon" aria-label="Next PDF page" disabled={currentPage >= numPages} onClick={() => jumpToPage(currentPage + 1)}><ChevronRight size={14} /></button>
        </div>
        <span className="font-mono text-[10px]">
          {darkPaper ? 'Dark paper' : ''}
        </span>
      </div>
      )}
    </div>
  );
};
