'use client';
import { useEffect, useState } from 'react';
import {
  applyWorkbenchLayout,
  readWorkbenchLayout,
  subscribeWorkbenchLayout,
} from '@/lib/workspace-preferences';

export interface AccentPalette {
  id: string;
  name: string;
  accent: string;
  text: string;
  dim: string;
  rgb: string;
  ink: string;
}

export const ACCENT_PALETTES: readonly AccentPalette[] = [
  { id: 'amber', name: 'Tungsten amber', accent: '#efb96f', text: '#f4cfa0', dim: '#efb96f22', rgb: '239, 185, 111', ink: '#0b0c0e' },
  { id: 'metallic', name: 'Metallic slate', accent: '#8f969f', text: '#cbd1d8', dim: '#8f969f22', rgb: '143, 150, 159', ink: '#0b0c0e' },
  { id: 'cyan', name: 'Cyber cyan', accent: '#54b5cf', text: '#9bd8e7', dim: '#54b5cf22', rgb: '84, 181, 207', ink: '#0b0c0e' },
  { id: 'emerald', name: 'Matrix emerald', accent: '#51b88a', text: '#9bd9b8', dim: '#51b88a22', rgb: '81, 184, 138', ink: '#0b0c0e' },
  { id: 'crimson', name: 'Crimson core', accent: '#db5264', text: '#ee9ba6', dim: '#db526422', rgb: '219, 82, 100', ink: '#0b0c0e' },
  { id: 'violet', name: 'Violet plasma', accent: '#9657e8', text: '#c6a2f2', dim: '#9657e822', rgb: '150, 87, 232', ink: '#ffffff' },
  { id: 'blue', name: 'Glacier blue', accent: '#80b5ed', text: '#b5d7fa', dim: '#80b5ed22', rgb: '128, 181, 237', ink: '#0b0c0e' },
  { id: 'sage', name: 'Soft sage', accent: '#91bca4', text: '#bcdcca', dim: '#91bca422', rgb: '145, 188, 164', ink: '#0b0c0e' },
  { id: 'rose', name: 'Rose copper', accent: '#d49b99', text: '#edc5c3', dim: '#d49b9922', rgb: '212, 155, 153', ink: '#0b0c0e' },
];

export function applyAccent(id: string) {
  const palette = ACCENT_PALETTES.find((p) => p.id === id) || ACCENT_PALETTES[0];
  const root = document.documentElement;
  root.dataset.palette = palette.id;
  root.style.setProperty('--accent', palette.accent);
  root.style.setProperty('--accent-hover', palette.text);
  root.style.setProperty('--accent-text', palette.text);
  root.style.setProperty('--accent-dim', palette.dim);
  root.style.setProperty('--accent-rgb', palette.rgb);
  root.style.setProperty('--accent-ink', palette.ink);
  window.dispatchEvent(
    new CustomEvent('vezquill:accent-changed', {
      detail: { id: palette.id, accent: palette.accent },
    })
  );
}

export function RestoreAccent() {
  useEffect(() => {
    try {
      applyAccent(localStorage.getItem('vezquill-accent') || 'amber');
    } catch {
      applyAccent('amber');
    }
    applyWorkbenchLayout(readWorkbenchLayout());
    return subscribeWorkbenchLayout(applyWorkbenchLayout);
  }, []);
  return null;
}

export function AccentPicker() {
  const [selected, setSelected] = useState(() => {
    if (typeof window === 'undefined') return 'amber';
    try {
      return localStorage.getItem('vezquill-accent') ?? 'amber';
    } catch {
      return 'amber';
    }
  });

  useEffect(() => {
    const onAccentChanged = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      if (id) setSelected(id);
    };
    window.addEventListener('vezquill:accent-changed', onAccentChanged);
    return () => window.removeEventListener('vezquill:accent-changed', onAccentChanged);
  }, []);

  return (
    <fieldset className="accent-picker">
      <legend>Workspace accent</legend>
      <p>{ACCENT_PALETTES.find((p) => p.id === selected)?.name} · selected</p>
      <div>
        {ACCENT_PALETTES.map((p) => (
          <button
            type="button"
            key={p.id}
            aria-pressed={selected === p.id}
            title={p.name}
            onClick={() => {
              setSelected(p.id);
              applyAccent(p.id);
              try {
                localStorage.setItem('vezquill-accent', p.id);
              } catch {}
            }}
          >
            <i style={{ background: p.accent }} />
            {p.name}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

