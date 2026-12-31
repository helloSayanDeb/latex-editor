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
 * macOS / Finder-style window control dots for Vezquill dialogs and sheets.
 * Big panels pass `expandable` for Red (Close) + Green (Expand / Restore); small dialogs show Red (Close) only.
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
      >
        <span aria-hidden="true">×</span>
      </button>
      {expandable && onToggleExpand && (
        <button
          type="button"
          className="vq-win-dot is-expand"
          aria-label={expanded ? 'Restore window size' : 'Expand window'}
          title={expanded ? 'Restore size' : 'Expand'}
          aria-pressed={expanded}
          disabled={disabled}
          onClick={onToggleExpand}
        >
          <span aria-hidden="true">{expanded ? '↙' : '↗'}</span>
        </button>
      )}
    </div>
  );
}
