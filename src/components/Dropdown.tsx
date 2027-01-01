'use client';
import { useEffect, useLayoutEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Eye, Type, HelpCircle } from 'lucide-react';

export function useOutsideDismiss<T extends HTMLElement>(open: boolean, close: (element: T | null) => void) {
  const ref = useRef<T>(null);
  const closer = useRef(close);
  useEffect(() => { closer.current = close; });
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) closer.current(ref.current); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') closer.current(ref.current); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  return ref;
}

export function Dropdown({ label, value, options, onChange, placeholder = 'Select…', disabled = false, align = 'left', menuClassName = '', menuMinWidth }: {
  label: string; value: string; options: { value: string; label: string; detail?: string; capability?: 'vision' | 'text' | 'unknown' }[];
  onChange: (value: string) => void; placeholder?: string; disabled?: boolean; align?: 'left' | 'right'; menuClassName?: string; menuMinWidth?: number;
}) {
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(0);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useOutsideDismiss<HTMLDivElement>(open, () => setOpen(false));
  const menu = useRef<HTMLDivElement>(null);
  const hasDetails = options.some(option => Boolean(option.detail));
  useLayoutEffect(() => {
    const panel = menu.current, anchor = trigger.current;
    if (!open || !panel || !anchor || !panel.showPopover) return;
    panel.showPopover();
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const below = innerHeight - rect.bottom - 14;
      const above = rect.top - 14;
      const flip = below < 220 && above > below;
      const dialogRect = anchor.closest('dialog')?.getBoundingClientRect();
      const boundLeft = dialogRect ? Math.max(12, dialogRect.left + 8) : 12;
      const boundRight = dialogRect ? Math.min(innerWidth - 12, dialogRect.right - 8) : innerWidth - 12;
      const minW = menuMinWidth ?? (hasDetails ? 280 : 170);
      const width = Math.min(boundRight - boundLeft, Math.max(rect.width, minW));
      const preferredLeft = align === 'right' ? rect.right - width : rect.left;
      const left = Math.max(boundLeft, Math.min(preferredLeft, boundRight - width));
      Object.assign(panel.style, {
        position:'fixed', margin:'0', inset:'auto', width:width+'px',
        left:left+'px',
        maxHeight:Math.max(44, Math.min(460,flip?above:below))+'px',
        ...(flip ? {bottom:innerHeight-rect.top+6+'px'} : {top:rect.bottom+6+'px'})
      });
    };
    place();
    window.addEventListener('resize',place);
    window.addEventListener('scroll',place,true);
    return () => {
      window.removeEventListener('resize',place);
      window.removeEventListener('scroll',place,true);
      if(panel.matches(':popover-open')) panel.hidePopover();
    };
  }, [open, align, hasDetails, menuMinWidth]);
  const selected = options.find(option => option.value === value);
  useEffect(() => { if (open) root.current?.querySelectorAll<HTMLButtonElement>('[role="option"]')[focused]?.focus(); }, [open, focused, root]);
  const choose = (next: string) => { onChange(next); setOpen(false); trigger.current?.focus(); };
  return <div className="custom-select" ref={root}>
    <span className="custom-select-label" id={`${id}-label`}>{label}</span>
    <button type="button" ref={trigger} className="custom-select-trigger" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-menu`} disabled={disabled}
      onClick={() => { setFocused(Math.max(0, options.findIndex(option => option.value === value))); setOpen(!open); }}
      onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setFocused(Math.max(0, options.findIndex(option => option.value === value))); setOpen(true); } }}>
      <span>{selected?.label || placeholder}</span>{selected?.capability && <Capability value={selected.capability} />}<ChevronDown size={15} className={open ? 'select-chevron-open' : ''} />
    </button>
    {open && <div ref={menu} popover="manual" id={`${id}-menu`} className={`custom-select-menu${menuClassName ? ` ${menuClassName}` : ''}`} role="listbox" aria-labelledby={`${id}-label`} onKeyDown={event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setFocused(index => (index + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length); }
      if (event.key === 'Home') { event.preventDefault(); setFocused(0); }
      if (event.key === 'End') { event.preventDefault(); setFocused(options.length - 1); }
      if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); trigger.current?.focus(); }
      if (event.key === 'Tab') { trigger.current?.focus(); setOpen(false); }
    }}>
      {options.map((option, index) => <button type="button" key={option.value} role="option" aria-selected={value === option.value} tabIndex={focused === index ? 0 : -1} onClick={() => choose(option.value)}>
        <span><strong>{option.label}</strong>{option.detail && <small>{option.detail}</small>}</span>{option.capability && <Capability value={option.capability} />}{value === option.value && <Check size={15} />}
      </button>)}
    </div>}
  </div>;
}

function Capability({ value }: { value: 'vision' | 'text' | 'unknown' }) {
  return <span className={`model-capability model-capability-${value}`} title={value === 'vision' ? 'Text and image input' : value === 'text' ? 'Text input only' : 'Image support not reported'}>{value === 'vision' ? <Eye size={13} /> : value === 'text' ? <Type size={13} /> : <HelpCircle size={13} />}<span>{value === 'vision' ? 'Vision' : value === 'text' ? 'Text' : 'Unverified'}</span></span>;
}
