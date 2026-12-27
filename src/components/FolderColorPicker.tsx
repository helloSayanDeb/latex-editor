'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FluidPillTrack } from './FluidPill';
import './FolderColorPicker.css';

const PRESET_SWATCHES = [
  '#efb96f',
  '#80b5ed',
  '#91bca4',
  '#ca9def',
  '#ee9ba6',
  '#f59e0b',
  '#38bdf8',
  '#fb7185',
];

type ColorFormat = 'hex' | 'rgb' | 'hsl';

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function normalizeHex(input: string, fallback = '#efb96f'): string {
  const clean = input.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(clean)) return clean;
  if (/^[0-9a-f]{6}$/.test(clean)) return `#${clean}`;
  return fallback;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const safe = normalizeHex(hex).slice(1);
  return {
    r: parseInt(safe.slice(0, 2), 16),
    g: parseInt(safe.slice(2, 4), 16),
    b: parseInt(safe.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (val: number) => clamp(Math.round(val), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l: Math.round(l * 100) };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;
  return {
    h: Math.round(h * 360) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) [rp, gp, bp] = [c, x, 0];
  else if (hn < 120) [rp, gp, bp] = [x, c, 0];
  else if (hn < 180) [rp, gp, bp] = [0, c, x];
  else if (hn < 240) [rp, gp, bp] = [0, x, c];
  else if (hn < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

function formatColorDrafts(hex: string) {
  const { r, g, b } = hexToRgb(hex);
  const { h, s, l } = rgbToHsl(r, g, b);
  return {
    hex,
    rgb: { r: String(r), g: String(g), b: String(b) },
    hsl: { h: String(h), s: String(s), l: String(l) },
  };
}

function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const safe = normalizeHex(hex).slice(1);
  const r = parseInt(safe.slice(0, 2), 16) / 255;
  const g = parseInt(safe.slice(2, 4), 16) / 255;
  const b = parseInt(safe.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: Math.round(h * 360), s: max === 0 ? 0 : d / max, v: max };
}

function hsvToHex(h: number, s: number, v: number): string {
  const hue = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = v - c;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hue < 60) [rp, gp, bp] = [c, x, 0];
  else if (hue < 120) [rp, gp, bp] = [x, c, 0];
  else if (hue < 180) [rp, gp, bp] = [0, c, x];
  else if (hue < 240) [rp, gp, bp] = [0, x, c];
  else if (hue < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  const toHex = (val: number) => Math.round((val + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(rp)}${toHex(gp)}${toHex(bp)}`;
}

export interface FolderColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  ariaLabel: string;
  name?: string;
  disabled?: boolean;
  compact?: boolean;
}

export function FolderColorPicker({
  value,
  onChange,
  ariaLabel,
  name,
  disabled = false,
  compact = false,
}: FolderColorPickerProps) {
  const safeHex = normalizeHex(value);
  const pillId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<ColorFormat>('hex');
  const [portalHost, setPortalHost] = useState<Element | null>(null);
  const [prevSafeHex, setPrevSafeHex] = useState(safeHex);
  const initialDrafts = formatColorDrafts(safeHex);
  const [hexDraft, setHexDraft] = useState(initialDrafts.hex);
  const [rgbDraft, setRgbDraft] = useState(initialDrafts.rgb);
  const [hslDraft, setHslDraft] = useState(initialDrafts.hsl);
  const [hsv, setHsv] = useState(() => hexToHsv(safeHex));
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: 16, top: 16 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const svRef = useRef<HTMLDivElement | null>(null);
  const hueRef = useRef<HTMLDivElement | null>(null);

  if (prevSafeHex !== safeHex) {
    const synced = formatColorDrafts(safeHex);
    setPrevSafeHex(safeHex);
    setHexDraft(synced.hex);
    setRgbDraft(synced.rgb);
    setHslDraft(synced.hsl);
    setHsv(hexToHsv(safeHex));
  }

  const updatePosition = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = popoverRef.current?.offsetWidth || 254;
    const height = popoverRef.current?.offsetHeight || 316;
    const dialogRect = triggerRef.current?.closest('dialog')?.getBoundingClientRect();
    const minLeft = dialogRect ? Math.max(8, dialogRect.left + 8) : 8;
    const maxLeft = dialogRect
      ? Math.min(window.innerWidth - width - 8, dialogRect.right - width - 8)
      : window.innerWidth - width - 8;
    const minTop = dialogRect ? Math.max(8, dialogRect.top + 8) : 8;
    const maxTop = dialogRect
      ? Math.min(window.innerHeight - height - 8, dialogRect.bottom - height - 8)
      : window.innerHeight - height - 8;

    const left = clamp(rect.left, minLeft, Math.max(minLeft, maxLeft));
    const below = rect.bottom + 8;
    const top =
      below + height > (dialogRect ? Math.min(window.innerHeight - 8, dialogRect.bottom - 8) : window.innerHeight - 8) &&
      rect.top - height - 8 >= minTop
        ? rect.top - height - 8
        : clamp(below, minTop, Math.max(minTop, maxTop));
    setCoords({ left: Math.round(left - (dialogRect?.left ?? 0)), top: Math.round(top - (dialogRect?.top ?? 0)) });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    window.addEventListener("resize",updatePosition);
    const onPointerDown = (ev: PointerEvent) => {
      const target = ev.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('resize',updatePosition);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const syncAllDraftsFromHex = (nextHex: string, syncHsv = true) => {
    const clean = normalizeHex(nextHex, safeHex);
    const synced = formatColorDrafts(clean);
    setPrevSafeHex(clean);
    setHexDraft(synced.hex);
    setRgbDraft(synced.rgb);
    setHslDraft(synced.hsl);
    if (syncHsv) setHsv(hexToHsv(clean));
    onChange(clean);
  };

  const applyColor = (nextHex: string, syncHsv = true) => {
    syncAllDraftsFromHex(nextHex, syncHsv);
  };

  const updateSvAt = (clientX: number, clientY: number) => {
    const box = svRef.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return;
    const s = clamp((clientX - box.left) / box.width, 0, 1);
    const v = clamp(1 - (clientY - box.top) / box.height, 0, 1);
    const nextHsv = { ...hsv, s, v };
    setHsv(nextHsv);
    const nextHex = hsvToHex(nextHsv.h, s, v);
    const synced = formatColorDrafts(nextHex);
    setPrevSafeHex(nextHex);
    setHexDraft(synced.hex);
    setRgbDraft(synced.rgb);
    setHslDraft(synced.hsl);
    onChange(nextHex);
  };

  const updateHueAt = (clientX: number) => {
    const box = hueRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const h = Math.round(clamp((clientX - box.left) / box.width, 0, 1) * 359);
    const nextHsv = { ...hsv, h };
    setHsv(nextHsv);
    const nextHex = hsvToHex(h, nextHsv.s, nextHsv.v);
    const synced = formatColorDrafts(nextHex);
    setPrevSafeHex(nextHex);
    setHexDraft(synced.hex);
    setRgbDraft(synced.rgb);
    setHslDraft(synced.hsl);
    onChange(nextHex);
  };

  const handleRgbChange = (channel: 'r' | 'g' | 'b', raw: string) => {
    const nextDraft = { ...rgbDraft, [channel]: raw };
    setRgbDraft(nextDraft);
    const num = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(num)) return;
    const clamped = clamp(Math.round(num), 0, 255);
    const nextRgb = {
      r: channel === 'r' ? clamped : clamp(Math.round(Number(nextDraft.r) || 0), 0, 255),
      g: channel === 'g' ? clamped : clamp(Math.round(Number(nextDraft.g) || 0), 0, 255),
      b: channel === 'b' ? clamped : clamp(Math.round(Number(nextDraft.b) || 0), 0, 255),
    };
    const nextHex = rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b);
    const { h, s, l } = rgbToHsl(nextRgb.r, nextRgb.g, nextRgb.b);
    setPrevSafeHex(nextHex);
    setHexDraft(nextHex);
    setHslDraft({ h: String(h), s: String(s), l: String(l) });
    setHsv(hexToHsv(nextHex));
    onChange(nextHex);
  };

  const handleHslChange = (channel: 'h' | 's' | 'l', raw: string) => {
    const nextDraft = { ...hslDraft, [channel]: raw };
    setHslDraft(nextDraft);
    const num = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(num)) return;
    const hVal = channel === 'h' ? clamp(Math.round(num), 0, 360) : clamp(Math.round(Number(nextDraft.h) || 0), 0, 360);
    const sVal = channel === 's' ? clamp(Math.round(num), 0, 100) : clamp(Math.round(Number(nextDraft.s) || 0), 0, 100);
    const lVal = channel === 'l' ? clamp(Math.round(num), 0, 100) : clamp(Math.round(Number(nextDraft.l) || 0), 0, 100);
    const nextRgb = hslToRgb(hVal, sVal, lVal);
    const nextHex = rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b);
    setPrevSafeHex(nextHex);
    setHexDraft(nextHex);
    setRgbDraft({ r: String(nextRgb.r), g: String(nextRgb.g), b: String(nextRgb.b) });
    setHsv(hexToHsv(nextHex));
    onChange(nextHex);
  };

  const hueColor = hsvToHex(hsv.h, 1, 1);

  return (
    <span className="vq-color-picker">
      {name && <input type="hidden" name={name} value={safeHex} />}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`vq-color-trigger ${compact ? 'compact vq-color-trigger-plus' : ''}`}
        title={compact ? 'Custom HEX / RGB / HSL color' : ariaLabel}
        onClick={e => {
          e.stopPropagation();
          if (!open) {
            updatePosition();
            setPortalHost(triggerRef.current?.closest('dialog') || document.body);
            setOpen(true);
          } else {
            setOpen(false);
          }
        }}
      >
        {compact ? (
          <span className="vq-color-trigger-plus-glyph" aria-hidden="true">+</span>
        ) : (
          <span className="vq-color-trigger-swatch" style={{ background: safeHex }} />
        )}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            className="vq-color-popover"
            role="dialog"
            aria-label={ariaLabel}
            style={{ left: coords.left, top: coords.top }}
            onClick={e => e.stopPropagation()}
            onPointerDown={e => e.stopPropagation()}
          >
            <div
              ref={svRef}
              className="vq-color-sv"
              style={{ backgroundColor: hueColor }}
              onPointerDown={e => {
                e.currentTarget.setPointerCapture(e.pointerId);
                updateSvAt(e.clientX, e.clientY);
              }}
              onPointerMove={e => {
                if (e.buttons === 1) updateSvAt(e.clientX, e.clientY);
              }}
            >
              <div className="vq-color-sv-white" />
              <div className="vq-color-sv-black" />
              <div
                className="vq-color-thumb"
                style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: safeHex }}
              />
            </div>

            <div
              ref={hueRef}
              className="vq-color-hue"
              onPointerDown={e => {
                e.currentTarget.setPointerCapture(e.pointerId);
                updateHueAt(e.clientX);
              }}
              onPointerMove={e => {
                if (e.buttons === 1) updateHueAt(e.clientX);
              }}
            >
              <div
                className="vq-color-hue-thumb"
                style={{ left: `${(hsv.h / 360) * 100}%`, background: hueColor }}
              />
            </div>

            <div className="vq-color-presets">
              {PRESET_SWATCHES.map(swatch => (
                <button
                  key={swatch}
                  type="button"
                  className="vq-color-preset"
                  aria-label={`Color ${swatch}`}
                  aria-pressed={safeHex === swatch}
                  style={{ background: swatch }}
                  onClick={() => applyColor(swatch)}
                />
              ))}
            </div>

            <FluidPillTrack
              id={`cp-fmt-${pillId}`}
              activeKey={format}
              accent
              className="vq-color-formats"
              role="tablist"
              ariaLabel="Color code format"
            >
              {(['hex', 'rgb', 'hsl'] as const).map(fmt => (
                <button
                  key={fmt}
                  type="button"
                  role="tab"
                  aria-selected={format === fmt}
                  className="vq-color-format-tab"
                  onClick={() => setFormat(fmt)}
                >
                  {fmt.toUpperCase()}
                </button>
              ))}
            </FluidPillTrack>

            <div className="vq-color-foot">
              {format === 'hex' && (
                <input
                  type="text"
                  className="vq-color-hex"
                  aria-label="Hex color code"
                  maxLength={7}
                  value={hexDraft}
                  onChange={e => {
                    const val = e.target.value;
                    setHexDraft(val);
                    if (/^#?[0-9a-f]{6}$/i.test(val.trim())) {
                      applyColor(val, true);
                    }
                  }}
                />
              )}
              {format === 'rgb' && (
                <div className="vq-color-channels" role="group" aria-label="RGB color values">
                  {(
                    [
                      { key: 'r', label: 'R', max: 255 },
                      { key: 'g', label: 'G', max: 255 },
                      { key: 'b', label: 'B', max: 255 },
                    ] as const
                  ).map(ch => (
                    <label key={ch.key} className="vq-color-channel">
                      <span>{ch.label}</span>
                      <input
                        type="number"
                        min={0}
                        max={ch.max}
                        aria-label={`RGB ${ch.label}`}
                        value={rgbDraft[ch.key]}
                        onChange={e => handleRgbChange(ch.key, e.target.value)}
                      />
                    </label>
                  ))}
                </div>
              )}
              {format === 'hsl' && (
                <div className="vq-color-channels" role="group" aria-label="HSL color values">
                  {(
                    [
                      { key: 'h', label: 'H', max: 360 },
                      { key: 's', label: 'S', max: 100 },
                      { key: 'l', label: 'L', max: 100 },
                    ] as const
                  ).map(ch => (
                    <label key={ch.key} className="vq-color-channel">
                      <span>{ch.label}</span>
                      <input
                        type="number"
                        min={0}
                        max={ch.max}
                        aria-label={`HSL ${ch.label}`}
                        value={hslDraft[ch.key]}
                        onChange={e => handleHslChange(ch.key, e.target.value)}
                      />
                    </label>
                  ))}
                </div>
              )}
              <button type="button" className="vq-color-done" onClick={() => setOpen(false)}>
                Done
              </button>
            </div>
          </div>,
          document.body.isConnected ? portalHost || document.body : document.body
        )}
    </span>
  );
}
