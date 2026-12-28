import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize,
  Minimize,
  Minus,
  Plus,
} from 'lucide-react';

export function DemoPreview({
  preview,
  revision,
  download,
  stale,
}: {
  preview: RefObject<HTMLDivElement | null>;
  revision: number;
  download: string;
  stale: boolean;
}) {
  const output = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(100);
  const [fit, setFit] = useState(false);
  const [full, setFull] = useState(false);
  const [page, setPage] = useState(1);
  const [count, setCount] = useState(0);
  const [split, setSplit] = useState(52);

  useEffect(() => {
    const box = preview.current;
    if (!box) return;
    const pages = Array.from(box.querySelectorAll('canvas'));
    setCount(pages.length);

    function update() {
      if (!box) return;
      const top = box.getBoundingClientRect().top;
      const index = pages.findIndex(
        (p) => p.getBoundingClientRect().bottom > top + box.clientHeight * 0.25
      );
      setPage(index < 0 ? pages.length : index + 1);
    }

    const resize = new ResizeObserver(() => {
      if (!box) return;
      for (const canvas of pages) {
        const width = Math.max(120, box.clientWidth - 36);
        canvas.style.width =
          (fit
            ? Math.min(width, ((box.clientHeight - 18) * canvas.width) / canvas.height)
            : (width * zoom) / 100) + 'px';
      }
      update();
    });

    resize.observe(box);
    box.addEventListener('scroll', update);
    return () => {
      resize.disconnect();
      box.removeEventListener('scroll', update);
    };
  }, [preview, revision, zoom, fit]);

  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === output.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  function expand() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (document.fullscreenEnabled)
      void output.current?.requestFullscreen().catch(() => setFull(true));
    else setFull(!full);
  }

  function move(n: number) {
    const box = preview.current;
    if (!box) return;
    const target = box.children[n - 1];
    if (target) {
      box.scrollBy(
        0,
        target.getBoundingClientRect().top - box.getBoundingClientRect().top
      );
    }
  }

  function scale(n: number) {
    setFit(false);
    setZoom(n);
  }

  function resize(value: number) {
    setSplit(value);
    const grid = output.current?.closest('.demo-grid') as HTMLElement | null;
    if (grid) {
      grid.style.setProperty('--demo-editor', `${value}fr`);
      grid.style.setProperty('--demo-paper', `${100 - value}fr`);
    }
  }

  return (
    <div
      ref={output}
      className={'live-output' + (full ? ' expanded' : '')}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setFull(false);
      }}
    >
      <div
        className="demo-split"
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label="Editor width"
        aria-valuemin={32}
        aria-valuemax={68}
        aria-valuenow={split}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            resize(
              Math.max(
                32,
                Math.min(68, split + (e.key === 'ArrowRight' ? 2 : -2))
              )
            );
          }
        }}
        onDoubleClick={() => resize(52)}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const body = output.current?.closest('.demo-grid');
          const edEl = body?.querySelector('.demo-ed, .landing-code');
          if (!body || !edEl) return;
          const start = edEl.getBoundingClientRect().left;
          const span = body.getBoundingClientRect().right - start;
          if (span <= 0) return;
          resize(
            Math.round(
              Math.max(32, Math.min(68, (100 * (e.clientX - start)) / span))
            )
          );
        }}
      />
      <div className="live-toolbar">
        <span>{stale && download ? 'LAST GOOD PDF' : 'PDF PREVIEW'}</span>
        {download && (
          <a href={download} download="vezquill-demo.pdf">
            <Download size={13} />
            <span>Download PDF</span>
          </a>
        )}
      </div>
      <div className="pdf-tools">
        {count > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous page"
              disabled={page <= 1}
              onClick={() => move(page - 1)}
            >
              <ChevronLeft />
            </button>
            <span className="pdf-page-indicator">
              {page} / {count}
            </span>
            <button
              type="button"
              aria-label="Next page"
              disabled={page >= count}
              onClick={() => move(page + 1)}
            >
              <ChevronRight />
            </button>
          </>
        )}
        <button
          type="button"
          aria-label="Zoom out"
          disabled={!fit && zoom <= 50}
          onClick={() => scale((fit ? 100 : zoom) - 25)}
        >
          <Minus />
        </button>
        {!fit && <span className="pdf-zoom-indicator">{zoom}%</span>}
        <button
          type="button"
          aria-label="Zoom in"
          disabled={!fit && zoom >= 200}
          onClick={() => scale((fit ? 100 : zoom) + 25)}
        >
          <Plus />
        </button>
        <button
          type="button"
          aria-pressed={!fit && zoom === 100}
          onClick={() => scale(100)}
        >
          Fit width
        </button>
        <button
          type="button"
          aria-pressed={fit}
          onClick={() => setFit(true)}
        >
          Fit page
        </button>
        <button
          type="button"
          aria-label={full ? 'Exit fullscreen' : 'Fullscreen'}
          onClick={expand}
        >
          {full ? <Minimize /> : <Maximize />}
        </button>
      </div>
      <div
        className="live-pages"
        ref={preview}
        role="region"
        aria-label="Compiled PDF"
        onDoubleClick={expand}
      />
    </div>
  );
}
