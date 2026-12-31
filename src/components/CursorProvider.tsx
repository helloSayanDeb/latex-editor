'use client';

import { Suspense, useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { ACCENT_PALETTES } from '@/components/AccentPicker';
import {
  DEFAULT_CUSTOM_CURSOR_ENABLED,
  readCustomCursorEnabled,
  subscribeCustomCursorEnabled,
} from '@/lib/workspace-preferences';

const NORMAL_PATH =
  'M334.4384 222.3104c31.9488-11.264 70.7584 19.1488 148.2752 80.0768L632.4224 419.84c99.2256 77.824 148.8896 116.8384 141.6192 153.8048a61.44 61.44 0 0 1-4.608 14.1312c-15.9744 34.0992-79.0528 36.2496-205.1072 40.5504a56.2176 56.2176 0 0 0-40.1408 18.8416l-25.8048 29.0816c-80.5888 90.624-120.9344 135.8848-156.8768 126.976a61.6448 61.6448 0 0 1-13.824-5.2224c-32.768-17.2032-32.9728-77.824-33.28-199.0656L293.888 394.4448c-0.2048-98.6112-0.3072-147.968 28.2624-166.0928a61.44 61.44 0 0 1 12.288-6.0416z';
const CLICK_BODY =
  'M10.4465 17.1838L8.09636 10.6556C7.52315 9.06331 9.06333 7.52314 10.6556 8.09635L17.1839 10.4465C19.118 11.1428 18.8694 13.9538 16.843 14.2998L16.0671 14.4322C15.2305 14.5751 14.5751 15.2305 14.4323 16.0671L14.2998 16.843C13.9538 18.8694 11.1428 19.118 10.4465 17.1838Z';
const ALT_PRESS =
  'M8.68602 16.288L8.10556 9.37387C7.96399 7.68752 9.85032 6.59846 11.24 7.56424L16.9375 11.524C18.6256 12.6972 17.6579 15.348 15.611 15.1577L14.8273 15.0849C13.9821 15.0063 13.1795 15.4697 12.825 16.2409L12.4962 16.9561C11.6376 18.8238 8.858 18.3365 8.68602 16.288Z';
const HELP_PATH =
  'M246.0672 225.0752c31.8464-11.264 70.7584 19.0464 148.2752 79.872l5.4272 4.5056c6.656 6.144 10.3424 12.288 12.3904 21.1968l1.4336 8.6016c11.3664 75.4688 46.2848 131.584 80.896 169.984 16.4864 18.2272 32.9728 32.4608 47.0016 43.008a33.1776 33.1776 0 0 1 10.24 13.312 38.6048 38.6048 0 0 1-0.3072 30.9248l-0.512 1.4336c-5.632 13.0048-17.6128 22.9376-31.744 23.1424l-58.7776 0.512a18.5344 18.5344 0 0 0-14.0288 6.3488l-35.0208 40.96c-80.7936 94.208-121.2416 141.312-157.696 132.7104a62.464 62.464 0 0 1-13.9264-5.12c-33.28-17.2032-33.4848-79.36-33.792-203.4688l-0.3072-195.8912c-0.3072-98.5088-0.4096-147.8656 28.16-166.0928a61.952 61.952 0 0 1 12.288-5.9392z m432.8448 379.904c26.624 0 48.128 22.9376 48.128 51.0976s-21.504 50.9952-48.128 51.0976c-26.624 0-48.2304-22.9376-48.2304-51.2 0-28.0576 21.6064-50.8928 48.128-50.8928z m0-379.6992c79.36 0 150.528 57.1392 150.528 140.4928l-0.4096 12.8c-2.048 29.2864-10.9568 53.8624-24.9856 74.1376-15.2576 22.016-34.6112 35.84-49.2544 45.2608-6.8608 4.3008-14.9504 9.0112-19.6608 11.8784a33.28 33.28 0 0 0-12.0832 16.5888 48.3328 48.3328 0 0 1-44.1344 30.72 49.2544 49.2544 0 0 1-44.4416-31.3344l-0.1024 0.1024a53.9648 53.9648 0 0 1-3.6864-19.7632l0.2048-3.3792a88.4736 88.4736 0 0 1 34.816-66.7648c7.3728-6.0416 15.36-10.9568 21.7088-14.7456 7.168-4.5056 12.0832-7.168 17.92-10.8544a70.144 70.144 0 0 0 20.992-18.1248c3.1744-4.5056 6.7584-11.8784 6.7584-26.624l-0.6144-5.2224c-3.072-13.312-17.7152-33.0752-53.5552-33.0752a59.904 59.904 0 0 0-41.472 13.7216 69.4272 69.4272 0 0 0-20.1728 36.864 48.128 48.128 0 0 1-58.4704 37.2736 51.4048 51.4048 0 0 1-35.1232-61.8496c8.0896-34.2016 24.8832-66.7648 52.1216-90.7264 27.5456-24.3712 62.8736-37.2736 103.1168-37.376z';

const PUBLIC_ACCENT = '#efb96f';

function svgUri(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function applyCursorVariables(accentHex: string): void {
  const root = document.documentElement;
  const def = `<svg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 1024 1024'><path d='${NORMAL_PATH}' fill='#101116' stroke='${accentHex}' stroke-width='58' stroke-linejoin='round'/></svg>`;
  const click = `<svg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 24 24' fill='none'><path d='${CLICK_BODY}' fill='${accentHex}' stroke='#0b0c0e' stroke-width='1.55' stroke-linecap='round' stroke-linejoin='round'/><path d='M10 4V2.8M4 10H2.8M4.2 4.2L6.2 6.2' stroke='${accentHex}' stroke-width='1.85' stroke-linecap='round'/></svg>`;
  const press = `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none'><path d='${ALT_PRESS}' fill='${accentHex}' stroke='#ffffff' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/></svg>`;
  const help = `<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 1024 1024'><path d='${HELP_PATH}' fill='#101116' stroke='${accentHex}' stroke-width='52' stroke-linejoin='round'/></svg>`;

  root.dataset.customCursor = 'on';
  root.style.setProperty('--cur-default', `${svgUri(def)} 7 5, auto`);
  root.style.setProperty('--cur-pointer', `${svgUri(click)} 8 8, pointer`);
  root.style.setProperty('--cur-press', `${svgUri(press)} 8 7, pointer`);
  root.style.setProperty('--cur-help', `${svgUri(help)} 6 6, help`);
}

function clearCursorVariables(): void {
  const root = document.documentElement;
  root.dataset.customCursor = 'off';
  root.style.removeProperty('--cur-default');
  root.style.removeProperty('--cur-pointer');
  root.style.removeProperty('--cur-press');
  root.style.removeProperty('--cur-help');
}

function resolveLocalAccent(): string {
  const root = document.documentElement;
  const inlineAccent = root.style.getPropertyValue('--accent').trim();
  if (inlineAccent) return inlineAccent;

  const paletteId = root.dataset.palette;
  if (paletteId) {
    const match = ACCENT_PALETTES.find((p) => p.id === paletteId);
    if (match) return match.accent;
  }

  try {
    const storedId = window.localStorage?.getItem('vezquill-accent');
    if (storedId) {
      const match = ACCENT_PALETTES.find((p) => p.id === storedId);
      if (match) return match.accent;
    }
  } catch {
    // Ignore storage read failures.
  }

  const computedAccent = getComputedStyle(root).getPropertyValue('--accent').trim();
  return computedAccent || PUBLIC_ACCENT;
}

function CursorController() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const enabled = useSyncExternalStore(
    subscribeCustomCursorEnabled,
    readCustomCursorEnabled,
    () => DEFAULT_CUSTOM_CURSOR_ENABLED
  );
  const lastStateRef = useRef<{ enabled: boolean; accent: string } | null>(null);
  const showcaseParam = searchParams.has('showcase');

  const syncCursors = useCallback(
    (explicitAccent?: string) => {
      if (typeof window === 'undefined') return;

      if (!enabled) {
        if (
          lastStateRef.current?.enabled !== false ||
          document.documentElement.dataset.customCursor !== 'off'
        ) {
          clearCursorVariables();
          lastStateRef.current = { enabled: false, accent: '' };
        }
        return;
      }

      const host = window.location.hostname;
      const isLocalHost =
        host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
      const hasShowcase =
        showcaseParam ||
        new URLSearchParams(window.location.search).has('showcase');
      const isLocalRoute =
        pathname === '/vezquill' ||
        pathname === '/vezquill/workbench' ||
        (pathname === '/' && isLocalHost && !hasShowcase);

      const accent = isLocalRoute
        ? explicitAccent || resolveLocalAccent()
        : PUBLIC_ACCENT;

      if (
        lastStateRef.current?.enabled === true &&
        lastStateRef.current?.accent === accent &&
        document.documentElement.dataset.customCursor === 'on'
      ) {
        return;
      }

      applyCursorVariables(accent);
      lastStateRef.current = { enabled: true, accent };
    },
    [enabled, pathname, showcaseParam]
  );

  useEffect(() => {
    syncCursors();

    const onAccentChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ accent?: string }>).detail;
      syncCursors(detail?.accent);
    };
    const onPopState = () => {
      syncCursors();
    };

    window.addEventListener('vezquill:accent-changed', onAccentChanged);
    window.addEventListener('popstate', onPopState);

    const observer = new MutationObserver(() => {
      syncCursors();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-palette', 'style'],
    });

    return () => {
      window.removeEventListener('vezquill:accent-changed', onAccentChanged);
      window.removeEventListener('popstate', onPopState);
      observer.disconnect();
    };
  }, [syncCursors]);

  return null;
}

export function CursorProvider() {
  return (
    <Suspense fallback={null}>
      <CursorController />
    </Suspense>
  );
}
