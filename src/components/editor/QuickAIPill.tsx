'use client';

import React from 'react';
import { Sparkles, Scissors, Sigma, Wand2 } from 'lucide-react';

export interface QuickAIPayload {
  prompt: string;
  editSource: boolean;
  from: number;
  to: number;
  selectedText: string;
}

export interface QuickAIPillProps {
  visible: boolean;
  position: { left: number; top: number; maxWidth?: number; placement: 'above' | 'below' } | null;
  selection: { from: number; to: number; text: string } | null;
  onAction: (payload: QuickAIPayload) => void;
  onDismiss: () => void;
}

export const QuickAIPill: React.FC<QuickAIPillProps> = ({
  visible,
  position,
  selection,
  onAction,
  onDismiss,
}) => {
  if (!visible || !position || !selection || !selection.text.trim()) return null;

  const trigger = (prompt: string, editSource: boolean) => {
    onAction({
      prompt,
      editSource,
      from: selection.from,
      to: selection.to,
      selectedText: selection.text,
    });
    onDismiss();
  };

  return (
    <div
      className="editor-quick-ai-pill"
      role="toolbar"
      aria-label="Quick AI selection actions"
      data-testid="quick-ai-pill"
      style={{
        left: `${Math.max(8, position.left)}px`,
        top: `${Math.max(8, position.top)}px`,
        maxWidth: position.maxWidth ? `${position.maxWidth}px` : undefined,
        transform: position.placement === 'above' ? 'translateY(-100%)' : undefined,
      }}
      onMouseDown={e => {
        // Prevent stealing selection from CodeMirror before button click runs.
        e.preventDefault();
      }}
    >
      <button
        type="button"
        className="editor-quick-ai-btn"
        onClick={() =>
          trigger(
            'Polish the selected LaTeX passage for clear, formal academic prose while preserving all citations, labels, math, and meaning.',
            true
          )
        }
      >
        <Sparkles size={12} />
        <span>Academic polish</span>
      </button>
      <button
        type="button"
        className="editor-quick-ai-btn"
        onClick={() =>
          trigger(
            'Shorten and tighten the selected LaTeX passage concisely without losing key technical claims, math, or citations.',
            true
          )
        }
      >
        <Scissors size={12} />
        <span>Shorten</span>
      </button>
      <button
        type="button"
        className="editor-quick-ai-btn"
        onClick={() =>
          trigger(
            'Explain the selected LaTeX mathematics or notation step by step, including assumptions and symbols.',
            false
          )
        }
      >
        <Sigma size={12} />
        <span>Explain math</span>
      </button>
      <button
        type="button"
        className="editor-quick-ai-btn editor-quick-ai-btn-primary"
        onClick={() =>
          trigger('Improve or fix the selected LaTeX passage.', true)
        }
      >
        <Wand2 size={12} />
        <span>Edit with Assist</span>
      </button>
    </div>
  );
};
