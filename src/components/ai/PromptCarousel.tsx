'use client';

import React, { useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { AIAssistantMode } from '@/lib/ai-conversation';

export type PromptCategory =
  | 'latex'
  | 'math'
  | 'diagram'
  | 'writing'
  | 'bib'
  | 'image'
  | 'diagnostics';

export interface CuratedPrompt {
  id: string;
  label: string;
  prompt: string;
  category: PromptCategory;
  mode?: AIAssistantMode;
}

export const CURATED_PROMPTS: readonly CuratedPrompt[] = [
  // General LaTeX & structure (8)
  {
    id: 'latex-minimal-article',
    label: 'Article scaffold',
    prompt: 'Write a clean, minimal LaTeX article template with title, abstract, sections, and amsmath.',
    category: 'latex',
    mode: 'write',
  },
  {
    id: 'latex-booktabs-table',
    label: 'Booktabs table',
    prompt: 'Generate a publication-grade LaTeX table using booktabs with aligned numeric columns and caption.',
    category: 'latex',
    mode: 'write',
  },
  {
    id: 'latex-subfigure-grid',
    label: 'Two-column figures',
    prompt: 'Show how to arrange two side-by-side figures with subcaption and proper cross-reference labels.',
    category: 'latex',
    mode: 'write',
  },
  {
    id: 'latex-algorithm-block',
    label: 'Pseudocode algorithm',
    prompt: 'Write a clean LaTeX algorithm block with numbered steps, inputs, and outputs.',
    category: 'latex',
    mode: 'write',
  },
  {
    id: 'latex-beamer-frames',
    label: 'Beamer slides',
    prompt: 'Draft three concise Beamer presentation frames introducing a technical method and key results.',
    category: 'latex',
    mode: 'write',
  },
  {
    id: 'latex-custom-macros',
    label: 'Semantic math macros',
    prompt: 'Suggest clean, conflict-free LaTeX macros for vectors, norms, expectations, and operators.',
    category: 'latex',
    mode: 'ask',
  },
  {
    id: 'latex-cross-ref',
    label: 'Cross-reference check',
    prompt: 'Explain best practices for \\label, \\ref, \\eqref, and cleveref naming conventions in long papers.',
    category: 'latex',
    mode: 'ask',
  },
  {
    id: 'latex-appendix-setup',
    label: 'Appendix structure',
    prompt: 'Write a clean LaTeX appendix section for supplementary proofs and experimental hyperparameters.',
    category: 'latex',
    mode: 'write',
  },

  // Mathematics & derivations (10)
  {
    id: 'math-format-equation',
    label: 'Format as equation',
    prompt: 'Format this derivation cleanly using aligned amsmath equations with clear step labels.',
    category: 'math',
    mode: 'write',
  },
  {
    id: 'math-theorem-proof',
    label: 'Theorem & proof',
    prompt: 'Draft a theorem and structured proof environment using amsthm with clear assumptions.',
    category: 'math',
    mode: 'write',
  },
  {
    id: 'math-piecewise-cases',
    label: 'Piecewise function',
    prompt: 'Write a clean piecewise mathematical definition using the amsmath cases environment.',
    category: 'math',
    mode: 'write',
  },
  {
    id: 'math-matrix-decomp',
    label: 'Block matrix',
    prompt: 'Format a block matrix equation with bmatrix and annotated dimensions.',
    category: 'math',
    mode: 'write',
  },
  {
    id: 'math-optimization-problem',
    label: 'Optimization program',
    prompt: 'Write a constrained optimization problem with aligned subject-to constraints and dual variables.',
    category: 'math',
    mode: 'write',
  },
  {
    id: 'math-explain-notation',
    label: 'Explain notation',
    prompt: 'Explain the mathematical notation and implicit assumptions in the shared passage step by step.',
    category: 'math',
    mode: 'ask',
  },
  {
    id: 'math-check-dimensions',
    label: 'Check units & dimensions',
    prompt: 'Check dimensional consistency and index bounds across the equations in my active selection.',
    category: 'math',
    mode: 'ask',
  },
  {
    id: 'math-inline-vs-display',
    label: 'Refine math spacing',
    prompt: 'Improve math spacing, delimiters (\\left/\\right or \\bigl/\\bigr), and punctuation in the selected passage.',
    category: 'math',
    mode: 'edit',
  },
  {
    id: 'math-probability-notation',
    label: 'Expectation & variance',
    prompt: 'Write a clean derivation of an expectation and variance identity using align*.',
    category: 'math',
    mode: 'write',
  },
  {
    id: 'math-integral-steps',
    label: 'Step-by-step integral',
    prompt: 'Show a worked evaluation of a multi-step integral with substitutions formatted in align.',
    category: 'math',
    mode: 'write',
  },

  // Diagrams & schematics (8)
  {
    id: 'diagram-circuitikz',
    label: 'CircuiTikZ circuit',
    prompt: 'Create a clean CircuiTikZ schematic with labeled resistors, capacitor, and voltage source.',
    category: 'diagram',
    mode: 'write',
  },
  {
    id: 'diagram-tikz-flowchart',
    label: 'TikZ flowchart',
    prompt: 'Draw a horizontal TikZ workflow diagram with rounded nodes, arrows, and feedback loop.',
    category: 'diagram',
    mode: 'write',
  },
  {
    id: 'diagram-commutative',
    label: 'Commutative diagram',
    prompt: 'Generate a TikZ commutative square with labeled morphisms and clean node spacing.',
    category: 'diagram',
    mode: 'write',
  },
  {
    id: 'diagram-neural-arch',
    label: 'Layer architecture',
    prompt: 'Draw a clean TikZ block diagram of an encoder-decoder pipeline with skip connections.',
    category: 'diagram',
    mode: 'write',
  },
  {
    id: 'diagram-pgfplots-curve',
    label: 'PGFPlots axis',
    prompt: 'Create a PGFPlots figure template with grid lines, legend, axis labels, and sample curves.',
    category: 'diagram',
    mode: 'write',
  },
  {
    id: 'diagram-state-machine',
    label: 'Automaton graph',
    prompt: 'Write a TikZ finite-state diagram with initial, accepting, and self-loop transitions.',
    category: 'diagram',
    mode: 'write',
  },
  {
    id: 'diagram-tree-structure',
    label: 'TikZ hierarchy tree',
    prompt: 'Generate a balanced TikZ taxonomy tree with three levels and clean edge spacing.',
    category: 'diagram',
    mode: 'write',
  },
  {
    id: 'diagram-coordinate-axes',
    label: 'Geometric sketch',
    prompt: 'Draw a 2D TikZ geometric diagram showing tangent vectors, angle arc, and coordinate labels.',
    category: 'diagram',
    mode: 'write',
  },

  // Academic writing & editing (6)
  {
    id: 'writing-improve-tone',
    label: 'Improve academic tone',
    prompt: 'Refine the selected prose for clear, formal academic tone while preserving meaning and LaTeX markup.',
    category: 'writing',
    mode: 'edit',
  },
  {
    id: 'writing-tighten-abstract',
    label: 'Tighten abstract',
    prompt: 'Make the selected abstract or paragraph more concise while keeping every technical claim intact.',
    category: 'writing',
    mode: 'edit',
  },
  {
    id: 'writing-draft-abstract',
    label: 'Draft structured abstract',
    prompt: 'Write a concise academic abstract covering motivation, method, and key takeaway.',
    category: 'writing',
    mode: 'write',
  },
  {
    id: 'writing-intro-outline',
    label: 'Introduction outline',
    prompt: 'Draft a paper introduction section outlining problem context, gap, and contributions.',
    category: 'writing',
    mode: 'write',
  },
  {
    id: 'writing-limitations',
    label: 'Limitations paragraph',
    prompt: 'Write a balanced Limitations and Future Work subsection for an empirical research report.',
    category: 'writing',
    mode: 'write',
  },
  {
    id: 'writing-clarify-transitions',
    label: 'Smooth transitions',
    prompt: 'Suggest clearer topic sentences and logical transitions between paragraphs without altering citations.',
    category: 'writing',
    mode: 'ask',
  },

  // Bibliography & citations (4)
  {
    id: 'bib-audit-keys',
    label: 'Audit citation usage',
    prompt: 'Explain how to organize biblatex vs BibTeX keys cleanly and avoid undefined citation warnings.',
    category: 'bib',
    mode: 'ask',
  },
  {
    id: 'bib-natbib-vs-biblatex',
    label: 'Natbib vs BibLaTeX',
    prompt: 'Compare natbib and biblatex/biber setup for journal manuscripts with minimal preamble changes.',
    category: 'bib',
    mode: 'ask',
  },
  {
    id: 'bib-convert-cite',
    label: 'Standardize \\cite tags',
    prompt: 'Normalize citation spacing (~\\cite{...}) in the selected passage without inventing or altering keys.',
    category: 'bib',
    mode: 'edit',
  },
  {
    id: 'bib-related-work-scaffold',
    label: 'Related work scaffold',
    prompt: 'Draft a Related Work section skeleton grouped by theme without fabricating citations.',
    category: 'bib',
    mode: 'write',
  },

  // Image-focused local defaults (6)
  {
    id: 'image-transcribe-equation',
    label: 'Transcribe equation',
    prompt: 'Transcribe the mathematical equation(s) shown in the attached image into clean amsmath LaTeX, noting any unclear symbols.',
    category: 'image',
    mode: 'write',
  },
  {
    id: 'image-to-tikz',
    label: 'Image to TikZ',
    prompt: 'Reconstruct the attached diagram or schematic as clean TikZ/CircuiTikZ code, stating any ambiguous labels.',
    category: 'image',
    mode: 'write',
  },
  {
    id: 'image-to-table',
    label: 'Extract table',
    prompt: 'Extract the table visible in the attached image into a clean booktabs LaTeX tabular environment.',
    category: 'image',
    mode: 'write',
  },
  {
    id: 'image-figure-caption',
    label: 'Draft figure caption',
    prompt: 'Write an informative, concise LaTeX \\caption and accessibility alt-description based strictly on the attached image.',
    category: 'image',
    mode: 'ask',
  },
  {
    id: 'image-verify-typeset',
    label: 'Check typeset layout',
    prompt: 'Inspect the attached page screenshot for visual alignment, spacing, or math formatting issues.',
    category: 'image',
    mode: 'ask',
  },
  {
    id: 'image-extract-pseudocode',
    label: 'Transcribe algorithm',
    prompt: 'Transcribe the algorithm or pseudocode shown in the attached image into a clean LaTeX algorithm block.',
    category: 'image',
    mode: 'write',
  },

  // Diagnostics-focused local defaults (6)
  {
    id: 'diag-fix-latex-error',
    label: 'Fix LaTeX error',
    prompt: 'Diagnose and fix the current compiler error with minimal focused edits while preserving unrelated source.',
    category: 'diagnostics',
    mode: 'edit',
  },
  {
    id: 'diag-explain-error',
    label: 'Explain compile error',
    prompt: 'Explain why this LaTeX compiler error occurred and which exact lines need attention.',
    category: 'diagnostics',
    mode: 'ask',
  },
  {
    id: 'diag-undefined-sequence',
    label: 'Missing package or macro',
    prompt: 'Check which package or missing macro definition causes the reported undefined control sequence.',
    category: 'diagnostics',
    mode: 'ask',
  },
  {
    id: 'diag-delimiter-balance',
    label: 'Fix braces & math mode',
    prompt: 'Locate unmatched braces, environments, or missing $ delimiters causing the compilation failure.',
    category: 'diagnostics',
    mode: 'edit',
  },
  {
    id: 'diag-table-alignment',
    label: 'Fix tabular columns',
    prompt: 'Repair column count or & / \\\\ alignment errors in the failing LaTeX table.',
    category: 'diagnostics',
    mode: 'edit',
  },
  {
    id: 'diag-bib-warnings',
    label: 'Resolve citation warning',
    prompt: 'Diagnose undefined citations or bibliography pass issues from the current build diagnostics.',
    category: 'diagnostics',
    mode: 'ask',
  },
];

function nextSeedStep(state: number): number {
  let x = state >>> 0;
  if (x === 0) x = 0x6d2b79f5;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}

function deterministicShuffle<T>(items: readonly T[], seed: number): T[] {
  const arr = [...items];
  let state = (seed >>> 0) || 0x9e3779b9;
  for (let i = arr.length - 1; i > 0; i--) {
    state = nextSeedStep(state);
    const j = state % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function createRandomSeed(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return (buf[0] >>> 0) || 1;
  }
  return Math.max(1, Math.floor(Math.random() * 0xffffffff));
}

export function sampleStarterPrompts(options: {
  seed: number;
  hasImage?: boolean;
  hasDiagnostics?: boolean;
  excludeIds?: readonly string[];
  count?: number;
}): CuratedPrompt[] {
  const count = Math.max(1, Math.min(8, options.count ?? 4));
  const excluded = new Set(options.excludeIds || []);
  const chosen: CuratedPrompt[] = [];
  const chosenIds = new Set<string>();

  const pickFrom = (pool: readonly CuratedPrompt[], limit: number) => {
    const fresh = pool.filter(p => !chosenIds.has(p.id) && !excluded.has(p.id));
    const fallback = pool.filter(p => !chosenIds.has(p.id));
    const ordered = [
      ...deterministicShuffle(fresh, options.seed),
      ...deterministicShuffle(fallback.filter(p => excluded.has(p.id)), options.seed + 101),
    ];
    for (const item of ordered) {
      if (chosen.length >= count || limit <= 0) break;
      if (chosenIds.has(item.id)) continue;
      chosen.push(item);
      chosenIds.add(item.id);
      limit -= 1;
    }
  };

  if (options.hasImage) {
    pickFrom(CURATED_PROMPTS.filter(p => p.category === 'image'), options.hasDiagnostics ? 2 : 3);
  }
  if (options.hasDiagnostics) {
    pickFrom(CURATED_PROMPTS.filter(p => p.category === 'diagnostics'), options.hasImage ? 2 : 3);
  }

  const generalPool = CURATED_PROMPTS.filter(
    p => p.category !== 'image' && p.category !== 'diagnostics'
  );
  pickFrom(generalPool, count - chosen.length);
  if (chosen.length < count) {
    pickFrom(CURATED_PROMPTS, count - chosen.length);
  }
  return chosen;
}

export interface PromptCarouselProps {
  onSelect: (prompt: string, meta?: { mode?: AIAssistantMode }) => void;
  chatKey?: string;
  hasImage?: boolean;
  hasDiagnostics?: boolean;
  firstButtonRef?: React.Ref<HTMLButtonElement>;
}

export function PromptCarousel({
  onSelect,
  chatKey = 'default',
  hasImage = false,
  hasDiagnostics = false,
  firstButtonRef,
}: PromptCarouselProps) {
  const [sampler, setSampler] = useState<{
    chatKey: string;
    seed: number;
    excludeIds: string[];
  }>(() => ({
    chatKey,
    seed: createRandomSeed(),
    excludeIds: [],
  }));

  if (sampler.chatKey !== chatKey) {
    setSampler({
      chatKey,
      seed: createRandomSeed(),
      excludeIds: [],
    });
  }

  const starters = useMemo(
    () =>
      sampleStarterPrompts({
        seed: sampler.seed,
        hasImage,
        hasDiagnostics,
        excludeIds: sampler.excludeIds,
        count: 4,
      }),
    [sampler.seed, sampler.excludeIds, hasImage, hasDiagnostics]
  );

  const trackRef = useRef<HTMLDivElement>(null);

  const handleTrackKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const container = trackRef.current;
    if (!container) return;
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    if (!buttons.length) return;
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (currentIndex < 0) return;

    let nextIndex = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % buttons.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + buttons.length) % buttons.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = buttons.length - 1;
    }
    if (nextIndex >= 0) {
      event.preventDefault();
      buttons[nextIndex].focus();
    }
  };

  return (
    <div className="assist-prompt-carousel" aria-label="Quick prompts">
      <div
        ref={trackRef}
        className="assist-prompt-track"
        role="group"
        aria-label="Starter prompts"
        onKeyDown={handleTrackKeyDown}
      >
        {starters.map((item, idx) => (
          <button
            key={item.id}
            ref={idx === 0 ? firstButtonRef : undefined}
            type="button"
            className="assist-prompt-chip"
            title={item.prompt}
            onClick={() => onSelect(item.prompt, { mode: item.mode })}
          >
            {item.label}
          </button>
        ))}
        <button
          type="button"
          className="assist-prompt-shuffle"
          aria-label="Shuffle starter prompts"
          title="Shuffle starter prompts"
          onClick={() => {
            setSampler(prev => ({
              chatKey: prev.chatKey,
              seed: nextSeedStep(prev.seed + 1),
              excludeIds: starters.map(item => item.id),
            }));
          }}
        >
          <RefreshCw size={12} aria-hidden="true" />
          <span>Shuffle</span>
        </button>
      </div>
    </div>
  );
}
