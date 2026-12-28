'use client';

import React, { useMemo } from 'react';
import katex from 'katex';
import { X, AlertTriangle, Sigma } from 'lucide-react';
import type { MathSpan } from '@/lib/latex-math-span';

export interface MathPreviewPopoverProps {
  span: MathSpan | null;
  position: { left: number; top: number; maxWidth?: number; placement: 'above' | 'below' } | null;
  onDismiss: () => void;
}

export const MathPreviewPopover: React.FC<MathPreviewPopoverProps> = ({
  span,
  position,
  onDismiss,
}) => {
  const rendered = useMemo(() => {
    if (!span || !span.expression.trim()) return null;
    try {
      const html = katex.renderToString(span.expression, {
        displayMode: span.display,
        throwOnError: true,
        strict: false,
        trust: false,
        maxExpand: 500,
        maxSize: 10,
      });
      return { ok: true as const, html };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message.replace(/^KaTeX parse error:\s*/i, '') : 'Invalid math syntax',
      };
    }
  }, [span]);

  if (!span || !position || !rendered) return null;

  const label =
    span.kind === 'env' && span.envName
      ? span.envName
      : span.display
      ? 'Display math'
      : 'Inline math';

  return (
    <div
      className="editor-math-popover"
      role="status"
      aria-label="Live math preview"
      data-testid="math-preview-popover"
      style={{
        left: `${Math.max(8, position.left)}px`,
        top: `${Math.max(8, position.top)}px`,
        maxWidth: position.maxWidth ? `${position.maxWidth}px` : undefined,
        transform: position.placement === 'above' ? 'translateY(-100%)' : undefined,
      }}
      onMouseDown={e => {
        // Keep editor focus intact when interacting with the preview popover.
        if (!(e.target as HTMLElement).closest('button')) {
          e.preventDefault();
        }
      }}
    >
      <div className="editor-math-popover-head">
        <span className="inline-flex items-center gap-1">
          <Sigma size={11} />
          <span>{label}</span>
        </span>
        <button
          type="button"
          className="editor-math-popover-close"
          aria-label="Dismiss math preview"
          title="Dismiss (Esc)"
          onClick={onDismiss}
        >
          <X size={12} />
        </button>
      </div>
      {rendered.ok ? (
        <div
          className="editor-math-popover-body"
          dangerouslySetInnerHTML={{ __html: rendered.html }}
        />
      ) : (
        <div className="editor-math-popover-error" role="alert">
          <AlertTriangle size={12} />
          <span>{rendered.error}</span>
        </div>
      )}
    </div>
  );
};
