'use client';
import React from 'react';

export interface ModalWindowControlsProps {
  onClose: () => void;
  closeLabel?: string;
  expandable?: boolean;
  expanded?: boolean;
  onToggleExpand?: () => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Finder-style window controls for Vezquill dialogs and sheets:
 * Red dot (Close, no × glyph) and optional green/yellow pill (Maximize 75/25 <-> Minimize 25/75, no glyph).
 */
export function ModalWindowControls({
  onClose,
  closeLabel = 'Close',
  expandable = false,
  expanded = false,
  onToggleExpand,
  disabled = false,
  className = '',
}: ModalWindowControlsProps) {
  return (
    <div className={`vq-window-dots${className ? ` ${className}` : ''}`} role="group" aria-label="Window controls">
      <button
        type="button"
        className="vq-win-dot is-close"
        aria-label={closeLabel}
        title={closeLabel}
        disabled={disabled}
        onClick={onClose}
      />
      {expandable && onToggleExpand && (
        <button
          type="button"
          className="vq-win-dot is-expand"
          aria-label={expanded ? 'Minimize' : 'Maximize'}
          title={expanded ? 'Minimize' : 'Maximize'}
          aria-pressed={expanded}
          disabled={disabled}
          onClick={onToggleExpand}
        />
      )}
    </div>
  );
}
