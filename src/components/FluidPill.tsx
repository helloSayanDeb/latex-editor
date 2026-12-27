'use client';

import {
  useCallback,
  useLayoutEffect,
  useRef,
  type KeyboardEventHandler,
  type ReactNode,
} from 'react';

export interface FluidPillTrackProps {
  id: string;
  activeKey: string;
  pillStyle?: 'pill' | 'underline';
  accent?: boolean;
  className?: string;
  role?: React.AriaRole;
  ariaLabel?: string;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
  children: ReactNode;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const prevRects = new Map<string, Rect>();

function placeThumb(thumb: HTMLSpanElement, rect: Rect, underline: boolean): void {
  thumb.style.width = `${rect.w}px`;
  if (!underline) {
    thumb.style.height = `${rect.h}px`;
  } else {
    thumb.style.height = '';
  }
  thumb.style.transform = underline
    ? `translate3d(${rect.x}px, 0, 0)`
    : `translate3d(${rect.x}px, ${rect.y}px, 0)`;
  thumb.style.opacity = '1';
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function FluidPillTrack({
  id,
  activeKey,
  pillStyle = 'pill',
  accent = false,
  className,
  role,
  ariaLabel,
  onKeyDown,
  children,
}: FluidPillTrackProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLSpanElement | null>(null);
  const underline = pillStyle === 'underline';

  const measureAndSync = useCallback(
    (animate: boolean) => {
      const track = trackRef.current;
      const thumb = thumbRef.current;
      if (!track || !thumb) return;

      const active = track.querySelector<HTMLElement>(
        ':scope > [aria-pressed="true"], :scope > [aria-current="true"], :scope > [aria-selected="true"]'
      );
      if (!active) {
        thumb.style.opacity = '0';
        return;
      }

      const next: Rect = {
        x: active.offsetLeft,
        y: active.offsetTop,
        w: active.offsetWidth,
        h: active.offsetHeight,
      };
      const prev = prevRects.get(id);
      prevRects.set(id, next);

      const unchanged =
        prev !== undefined &&
        Math.abs(prev.x - next.x) < 1 &&
        Math.abs(prev.y - next.y) < 1 &&
        Math.abs(prev.w - next.w) < 1 &&
        Math.abs(prev.h - next.h) < 1;

      if (!animate || prefersReducedMotion() || !prev || unchanged) {
        thumb.style.transition = 'none';
        placeThumb(thumb, next, underline);
        return;
      }

      thumb.style.transition = 'none';
      placeThumb(thumb, prev, underline);
      void thumb.offsetWidth;
      thumb.style.transition = underline
        ? 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1), width 300ms cubic-bezier(0.22, 1, 0.36, 1)'
        : 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1), width 360ms cubic-bezier(0.22, 1, 0.36, 1), height 260ms cubic-bezier(0.22, 1, 0.36, 1)';
      placeThumb(thumb, next, underline);
    },
    [id, underline]
  );

  useLayoutEffect(() => {
    measureAndSync(true);

    const track = trackRef.current;
    if (!track) return;

    let rafId: number | null = null;
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(() => {
        const thumb = thumbRef.current;
        const active = track.querySelector<HTMLElement>(
          ':scope > [aria-pressed="true"], :scope > [aria-current="true"], :scope > [aria-selected="true"]'
        );
        if (!thumb || !active) return;
        const cur: Rect = {
          x: active.offsetLeft,
          y: active.offsetTop,
          w: active.offsetWidth,
          h: active.offsetHeight,
        };
        const saved = prevRects.get(id);
        if (saved && (Math.abs(saved.w - cur.w) > 1 || Math.abs(saved.x - cur.x) > 1)) {
          prevRects.set(id, cur);
          placeThumb(thumb, cur, underline);
        }
      });
    }

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        measureAndSync(false);
      });
      observer.observe(track);
      const active = track.querySelector<HTMLElement>(
        ':scope > [aria-pressed="true"], :scope > [aria-current="true"], :scope > [aria-selected="true"]'
      );
      if (active) {
        observer.observe(active);
      }
    }

    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      observer?.disconnect();
    };
  }, [id, activeKey, pillStyle, underline, measureAndSync]);

  return (
    <div
      ref={trackRef}
      data-pill-track={id}
      data-pill-style={pillStyle}
      className={['vq-pill-track', className].filter(Boolean).join(' ')}
      role={role}
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
    >
      <span
        ref={thumbRef}
        className={[
          'vq-pill-thumb',
          accent ? 'is-accent' : '',
          underline ? 'is-underline' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        aria-hidden="true"
      />
      {children}
    </div>
  );
}
