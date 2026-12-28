'use client';

import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef, useCallback } from 'react';
import { hoverTooltip } from '@codemirror/view';
import { definitions, targetAt } from '@/lib/workbench-tools';
import { EditorView, basicSetup } from 'codemirror';
import { EditorState, StateField, StateEffect, Annotation, Prec, Compartment } from '@codemirror/state';
import { findHighlights } from '@/lib/editor-search';
import { spellingField } from '@/lib/editor-spelling';
import { formatLatex } from '@/lib/latex-format';
import { aiReviewField, aiReviewKeys, protectAIReview, setAIReview, type InlineReview } from '@/lib/editor-ai-review';
import { keymap, Decoration, DecorationSet } from '@codemirror/view';
import { indentWithTab, isolateHistory } from '@codemirror/commands';
import { tags } from '@lezer/highlight';
import { HighlightStyle, syntaxHighlighting, StreamLanguage } from '@codemirror/language';
import { stex } from '@codemirror/legacy-modes/mode/stex';
import { oneDarkTheme } from '@codemirror/theme-one-dark';
import { autocompletion, completeFromList, snippet, type CompletionContext } from '@codemirror/autocomplete';
import { buildProjectIndex, referenceContext, type ProjectIndex } from '@/lib/project-index';
import { findMathSpanAt, type MathSpan } from '@/lib/latex-math-span';
import { parseTableClipboard, gridToLatexTabular, type ParsedTableGrid } from '@/lib/latex-table-paste';
import {
  readEditorProductivityPreferences,
  subscribeEditorProductivityPreferences,
  type EditorProductivityPreferences,
} from '@/lib/workspace-preferences';
import {
  useContextMenuToast,
  useContextMenuZone,
  type ContextMenuItem,
} from '@/components/ContextMenuProvider';
import { MathPreviewPopover } from './MathPreviewPopover';
import { QuickAIPill, type QuickAIPayload } from './QuickAIPill';
import { Checkbox } from '../Checkbox';
import './EditorQoL.css';

const externalUpdate = Annotation.define<boolean>();
const tablePasteAction = Annotation.define<boolean>();

// Autocompletion snippets for common LaTeX structures
const latexCompletions = [
  { label: '\\begin', detail: 'Environment block', apply: snippet('\\begin{${env}}\n\t${}\n\\end{${env}}') },
  { label: '\\equation', detail: 'Display equation', apply: snippet('\\begin{equation}\n\t${}\n\\end{equation}') },
  { label: '\\align', detail: 'Aligned equations', apply: snippet('\\begin{align}\n\t${}\n\\end{align}') },
  { label: '\\figure', detail: 'Figure environment', apply: snippet('\\begin{figure}[h]\n\t\\centering\n\t\\includegraphics[width=0.8\\linewidth]{${filename}}\n\t\\caption{${caption}}\n\t\\label{fig:${label}}\n\\end{figure}') },
  { label: '\\table', detail: 'Table environment', apply: snippet('\\begin{table}[h]\n\t\\centering\n\t\\begin{tabular}{${cols}}\n\t\t${}\n\t\\end{tabular}\n\t\\caption{${caption}}\n\t\\label{tab:${label}}\n\\end{table}') },
  { label: '\\cite', detail: 'Citation reference', apply: snippet('\\cite{${key}}') },
  { label: '\\ref', detail: 'Cross-reference', apply: snippet('\\ref{${label}}') },
  { label: '\\section', detail: 'Section heading', apply: snippet('\\section{${title}}') },
  { label: '\\subsection', detail: 'Subsection heading', apply: snippet('\\subsection{${title}}') },
  { label: '\\textbf', detail: 'Bold text', apply: snippet('\\textbf{${text}}') },
  { label: '\\textit', detail: 'Italic text', apply: snippet('\\textit{${text}}') },
  { label: '\\frac', detail: 'Fraction', apply: snippet('\\frac{${num}}{${den}}') },
  { label: '\\sum', detail: 'Summation', apply: snippet('\\sum_{${i=1}}^{${n}} ${}') },
  { label: '\\int', detail: 'Definite integral', apply: snippet('\\int_{${a}}^{${b}} ${} \\, d${x}') },
  { label: '\\circuitikz', detail: 'CircuiTikZ diagram', apply: snippet('\\begin{circuitikz}\n\t\\draw (0,0) to[${element}] (2,0);\n\\end{circuitikz}') },
];

// State effects for Diff and Line Flash
export const setDiffEffect = StateEffect.define<{ from: number; to: number; isDiff: boolean } | null>();
export const flashLineEffect = StateEffect.define<number | null>();

const diffField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(diffs, tr) {
    diffs = diffs.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setDiffEffect)) {
        if (!e.value) {
          diffs = Decoration.none;
        } else {
          const deco = Decoration.mark({ class: 'cm-diff-added' });
          diffs = Decoration.set([deco.range(e.value.from, e.value.to)]);
        }
      }
    }
    return diffs;
  },
  provide: f => EditorView.decorations.from(f),
});

const flashField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(lines, tr) {
    lines = lines.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(flashLineEffect)) {
        if (e.value === null) {
          lines = Decoration.none;
        } else {
          const linePos = e.value;
          const deco = Decoration.line({ class: 'flash-line-highlight' });
          lines = Decoration.set([deco.range(linePos)]);
        }
      }
    }
    return lines;
  },
  provide: f => EditorView.decorations.from(f),
});

export interface CodeEditorHandle {
  getValue: () => string;
  setValue: (value: string) => void;
  insertAtCursor: (text: string) => void;
  getSelection: () => { text: string; from: number; to: number };
  replaceSelection: (text: string) => void;
  jumpToLine: (line: number, col?: number) => void;
  focus: () => void;
  showDiff: (from: number, to: number) => void;
  clearDiff: () => void;
  getEditorView: () => EditorView | null;
  formatCode: () => boolean;
  previewAIEdit: (review: InlineReview | null) => void;
}

interface CodeEditorProps {
  wordWrap?: boolean;
  readOnly?: boolean;
  initialValue?: string;
  onChange?: (value: string) => void;
  onCursorChange?: (line: number, col: number) => void;
  onSelectionChange?: (text: string) => void;
  onCompileShortcut?: () => void;
  onFindShortcut?: () => void;
  onFormatShortcut?: () => void;
  className?: string;
  projectFiles?: Record<string, string>;
  onReady?: () => void;
  activeFile?: string;
  onSyncTexForward?: () => void;
  onQuickAIAction?: (payload: QuickAIPayload) => void;
}

interface PopoverPosition {
  left: number;
  top: number;
  maxWidth: number;
  placement: 'above' | 'below';
}

interface PasteBannerState {
  mode: 'prompt' | 'auto';
  grid: ParsedTableGrid;
  from: number;
  to: number;
  expectedText: string;
  plainText: string;
  booktabs: boolean;
}

export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(
  (
    {
      initialValue = '',
      wordWrap = true,
      readOnly = false,
      onChange,
      onCursorChange,
      onSelectionChange,
      onCompileShortcut,
      onFindShortcut,
      onFormatShortcut,
      className = '',
      projectFiles = {},
      onReady,
      activeFile = 'main.tex',
      onSyncTexForward,
      onQuickAIAction,
    },
    ref
  ) => {
    const wrapperRef = useRef<HTMLDivElement>(null);
    const editorContainerRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const readOnlyConfig = useRef(new Compartment());
    const wrapConfig = useRef(new Compartment());
    const toast = useContextMenuToast();

    const [prefs, setPrefs] = useState<EditorProductivityPreferences>(() =>
      readEditorProductivityPreferences()
    );
    const prefsRef = useRef(prefs);
    useEffect(() => {
      prefsRef.current = prefs;
    }, [prefs]);

    useEffect(() => {
      const frame = requestAnimationFrame(() => {
        setPrefs(readEditorProductivityPreferences());
      });
      const unsub = subscribeEditorProductivityPreferences(next => {
        setPrefs(next);
      });
      return () => {
        cancelAnimationFrame(frame);
        unsub();
      };
    }, []);

    const activeFileRef = useRef(activeFile);
    useEffect(() => {
      activeFileRef.current = activeFile;
    }, [activeFile]);

    const readOnlyRef = useRef(readOnly);
    useEffect(() => {
      readOnlyRef.current = readOnly;
    }, [readOnly]);

    const [mathPreview, setMathPreview] = useState<{
      span: MathSpan;
      position: PopoverPosition;
      pinned: boolean;
    } | null>(null);
    const mathPreviewRef = useRef(mathPreview);
    useEffect(() => {
      mathPreviewRef.current = mathPreview;
    }, [mathPreview]);
    const dismissedMathKeyRef = useRef<string | null>(null);

    const [quickAi, setQuickAi] = useState<{
      selection: { from: number; to: number; text: string };
      position: PopoverPosition;
    } | null>(null);
    const quickAiRef = useRef(quickAi);
    useEffect(() => {
      quickAiRef.current = quickAi;
    }, [quickAi]);
    const spellPanelOpenRef = useRef(false);

    useEffect(() => {
      const onSpellPanel = (event: Event) => {
        const open = Boolean((event as CustomEvent<{ open?: boolean }>).detail?.open);
        spellPanelOpenRef.current = open;
        if (open) setQuickAi(null);
      };
      const onCloseInline = () => {
        setQuickAi(null);
        setMathPreview(null);
      };
      window.addEventListener('vezquill:spell-panel', onSpellPanel);
      window.addEventListener('vezquill:close-inline-popovers', onCloseInline);
      return () => {
        window.removeEventListener('vezquill:spell-panel', onSpellPanel);
        window.removeEventListener('vezquill:close-inline-popovers', onCloseInline);
      };
    }, []);

    const [pasteBanner, setPasteBanner] = useState<PasteBannerState | null>(null);
    const pasteBannerRef = useRef(pasteBanner);
    useEffect(() => {
      pasteBannerRef.current = pasteBanner;
    }, [pasteBanner]);

    const computePopoverPosition = useCallback(
      (view: EditorView, pos: number, prefer: 'above' | 'below' = 'above'): PopoverPosition | null => {
        const wrapper = wrapperRef.current;
        if (!wrapper) return null;
        const coords = view.coordsAtPos(pos);
        if (!coords) return null;
        const rect = wrapper.getBoundingClientRect();
        const availableW = Math.max(160, rect.width - 16);
        const estimatedW = Math.min(460, availableW, Math.max(220, Math.round(rect.width * 0.88)));
        const maxLeft = Math.max(8, rect.width - estimatedW - 8);
        const left = Math.max(8, Math.min(maxLeft, coords.left - rect.left));
        const maxWidth = Math.max(140, Math.min(460, rect.width - left - 8));
        const spaceAbove = coords.top - rect.top;
        const spaceBelow = rect.bottom - coords.bottom;
        const minAbove = rect.width < 460 ? 84 : 64;
        if (prefer === 'above') {
          if (spaceAbove >= minAbove || spaceAbove >= spaceBelow) {
            return { left, top: Math.max(8, spaceAbove - 8), maxWidth, placement: 'above' };
          }
          return { left, top: Math.max(8, coords.bottom - rect.top + 8), maxWidth, placement: 'below' };
        }
        if (spaceBelow >= minAbove || spaceBelow >= spaceAbove) {
          return { left, top: Math.max(8, coords.bottom - rect.top + 8), maxWidth, placement: 'below' };
        }
        return { left, top: Math.max(8, spaceAbove - 8), maxWidth, placement: 'above' };
      },
      []
    );

    const showMathPreviewAt = useCallback(
      (view: EditorView, pos: number, opts?: { force?: boolean; pinned?: boolean }) => {
        const force = opts?.force ?? false;
        const pinned = opts?.pinned ?? false;
        if (prefsRef.current.mathPreviewMode === 'off') {
          if (force) toast('Live math preview is turned off in Settings');
          setMathPreview(null);
          return false;
        }
        const span = findMathSpanAt(view.state.doc.toString(), pos);
        if (!span || !span.expression.trim()) {
          setMathPreview(null);
          return false;
        }
        const key = `${span.from}:${span.to}:${span.expression}`;
        if (!force && dismissedMathKeyRef.current === key) {
          return false;
        }
        if (force) {
          dismissedMathKeyRef.current = null;
        }
        const position = computePopoverPosition(view, span.from, 'below');
        if (!position) {
          setMathPreview(null);
          return false;
        }
        setMathPreview({ span, position, pinned });
        return true;
      },
      [computePopoverPosition, toast]
    );

    const openQuickAiAtSelection = useCallback(
      (view: EditorView, force = false) => {
        if (readOnlyRef.current) {
          setQuickAi(null);
          return false;
        }
        if (prefsRef.current.quickAiPillMode === 'off') {
          if (force) toast('Quick AI selection pill is turned off in Settings');
          setQuickAi(null);
          return false;
        }
        const { from, to } = view.state.selection.main;
        if (from === to) {
          setQuickAi(null);
          return false;
        }
        const text = view.state.sliceDoc(from, to);
        if (!text.trim()) {
          setQuickAi(null);
          return false;
        }
        const position = computePopoverPosition(view, from, 'above');
        if (!position) {
          setQuickAi(null);
          return false;
        }
        setQuickAi({ selection: { from, to, text }, position });
        return true;
      },
      [computePopoverPosition, toast]
    );

    // Clear math/quick-ai popovers if user switches mode to off in Settings.
    useEffect(() => {
      const frame = requestAnimationFrame(() => {
        if (prefs.mathPreviewMode === 'off') {
          setMathPreview(null);
        }
        if (prefs.quickAiPillMode === 'off') {
          setQuickAi(null);
        }
      });
      return () => cancelAnimationFrame(frame);
    }, [prefs.mathPreviewMode, prefs.quickAiPillMode]);

    useEffect(() => {
      viewRef.current?.dispatch({ effects: wrapConfig.current.reconfigure(wordWrap ? EditorView.lineWrapping : []) });
    }, [wordWrap]);
    const custom = useRef<ReturnType<typeof definitions>>([]);
    const index = useRef<ProjectIndex>({ citations: [], labels: [] });
    useEffect(() => {
      index.current = buildProjectIndex(projectFiles);
      custom.current = definitions(projectFiles);
    }, [projectFiles]);
    const readyCallback = useRef(onReady);
    useEffect(() => { readyCallback.current = onReady; }, [onReady]);
    useEffect(() => {
      viewRef.current?.dispatch({ effects: readOnlyConfig.current.reconfigure(EditorState.readOnly.of(readOnly)) });
    }, [readOnly]);

    const callbacks = useRef({
      onChange,
      onCursorChange,
      onSelectionChange,
      onCompileShortcut,
      onFindShortcut,
      onFormatShortcut,
      onSyncTexForward,
      onQuickAIAction,
    });
    useEffect(() => {
      callbacks.current = {
        onChange,
        onCursorChange,
        onSelectionChange,
        onCompileShortcut,
        onFindShortcut,
        onFormatShortcut,
        onSyncTexForward,
        onQuickAIAction,
      };
    });
    useEffect(() => {
      const view = viewRef.current;
      if (view && view.state.doc.toString() !== initialValue) {
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: initialValue }, annotations: externalUpdate.of(true) });
      }
    }, [initialValue]);

    const handleConvertPaste = useCallback(() => {
      const view = viewRef.current;
      const banner = pasteBannerRef.current;
      if (!view || !banner || banner.mode !== 'prompt') return;
      if (view.state.readOnly) {
        setPasteBanner(null);
        return;
      }
      if (banner.to > view.state.doc.length || view.state.sliceDoc(banner.from, banner.to) !== banner.expectedText) {
        setPasteBanner(null);
        toast('Document changed — paste table again to convert');
        return;
      }
      const latex = gridToLatexTabular(banner.grid, { booktabs: banner.booktabs, headerRow: true });
      view.dispatch({
        changes: { from: banner.from, to: banner.to, insert: latex },
        selection: { anchor: banner.from + latex.length },
        annotations: [isolateHistory.of('full'), tablePasteAction.of(true)],
        userEvent: 'input.paste.table',
      });
      setPasteBanner(null);
      view.focus();
    }, [toast]);

    const handleRevertPaste = useCallback(() => {
      const view = viewRef.current;
      const banner = pasteBannerRef.current;
      if (!view || !banner || banner.mode !== 'auto') return;
      if (view.state.readOnly) {
        setPasteBanner(null);
        return;
      }
      if (banner.to > view.state.doc.length || view.state.sliceDoc(banner.from, banner.to) !== banner.expectedText) {
        setPasteBanner(null);
        toast('Document changed — cannot revert paste');
        return;
      }
      view.dispatch({
        changes: { from: banner.from, to: banner.to, insert: banner.plainText },
        selection: { anchor: banner.from + banner.plainText.length },
        annotations: [isolateHistory.of('full'), tablePasteAction.of(true)],
        userEvent: 'input.paste.plain',
      });
      setPasteBanner(null);
      view.focus();
    }, [toast]);

    useContextMenuZone('editor', () => {
      const view = viewRef.current;
      if (!view) return null;
      const { from, to } = view.state.selection.main;
      const hasSelection = from !== to;
      const selText = hasSelection ? view.state.sliceDoc(from, to) : '';
      const ro = view.state.readOnly;
      const isTex = activeFileRef.current.toLowerCase().endsWith('.tex');
      const mathAtCursor = findMathSpanAt(view.state.doc.toString(), view.state.selection.main.head);

      const wrapSelection = (before: string, after: string, placeholder: string) => {
        if (ro) return;
        const inner = selText || placeholder;
        const inserted = `${before}${inner}${after}`;
        view.dispatch({
          changes: { from, to, insert: inserted },
          selection: selText
            ? { anchor: from, head: from + inserted.length }
            : { anchor: from + before.length, head: from + before.length + placeholder.length },
          annotations: isolateHistory.of('full'),
          userEvent: 'input.wrap',
        });
        view.focus();
      };

      const items: ContextMenuItem[] = [
        {
          id: 'editor-cut',
          label: 'Cut',
          shortcut: 'Ctrl+X',
          disabled: !hasSelection || ro,
          onSelect: async () => {
            if (!selText || ro) return;
            try {
              await navigator.clipboard.writeText(selText);
              view.dispatch({
                changes: { from, to, insert: '' },
                annotations: isolateHistory.of('full'),
                userEvent: 'delete.cut',
              });
              view.focus();
            } catch {
              toast('Use Ctrl+X or allow clipboard permission');
            }
          },
        },
        {
          id: 'editor-copy',
          label: 'Copy',
          shortcut: 'Ctrl+C',
          disabled: !hasSelection,
          onSelect: async () => {
            if (!selText) return;
            try {
              await navigator.clipboard.writeText(selText);
            } catch {
              toast('Use Ctrl+C or allow clipboard permission');
            }
          },
        },
        {
          id: 'editor-paste',
          label: 'Paste',
          shortcut: 'Ctrl+V',
          disabled: ro,
          onSelect: async () => {
            if (ro) return;
            try {
              const clipText = (await navigator.clipboard.readText()).replace(/\r\n?/g, '\n');
              if (typeof clipText !== 'string') return;
              const cur = view.state.selection.main;
              const grid =
                isTex && prefsRef.current.csvPasteMode !== 'off'
                  ? parseTableClipboard({ text: clipText })
                  : null;
              if (grid && prefsRef.current.csvPasteMode === 'auto') {
                const latex = gridToLatexTabular(grid, { booktabs: false, headerRow: true });
                view.dispatch({
                  changes: { from: cur.from, to: cur.to, insert: latex },
                  selection: { anchor: cur.from + latex.length },
                  annotations: [isolateHistory.of('full'), tablePasteAction.of(true)],
                  userEvent: 'input.paste.table',
                });
                setPasteBanner({
                  mode: 'auto',
                  grid,
                  from: cur.from,
                  to: cur.from + latex.length,
                  expectedText: latex,
                  plainText: clipText,
                  booktabs: false,
                });
              } else {
                view.dispatch({
                  changes: { from: cur.from, to: cur.to, insert: clipText },
                  selection: { anchor: cur.from + clipText.length },
                  annotations: [isolateHistory.of('full'), tablePasteAction.of(true)],
                  userEvent: 'input.paste',
                });
                if (grid && prefsRef.current.csvPasteMode === 'prompt') {
                  setPasteBanner({
                    mode: 'prompt',
                    grid,
                    from: cur.from,
                    to: cur.from + clipText.length,
                    expectedText: clipText,
                    plainText: clipText,
                    booktabs: false,
                  });
                }
              }
              view.focus();
            } catch {
              toast('Use Ctrl+V / Cmd+V or allow clipboard permission');
            }
          },
        },
        {
          id: 'editor-quick-wrap',
          label: 'LaTeX Quick-Wrap',
          dividerBefore: true,
          disabled: ro,
          submenu: [
            {
              id: 'wrap-bold',
              label: 'Bold \\textbf{}',
              onSelect: () => wrapSelection('\\textbf{', '}', 'text'),
            },
            {
              id: 'wrap-italic',
              label: 'Italic \\emph{}',
              onSelect: () => wrapSelection('\\emph{', '}', 'text'),
            },
            {
              id: 'wrap-inline-math',
              label: 'Inline Math $...$',
              onSelect: () => wrapSelection('$', '$', 'x'),
            },
            {
              id: 'wrap-equation',
              label: 'Equation',
              onSelect: () => wrapSelection('\\begin{equation}\n  ', '\n\\end{equation}', 'x = y'),
            },
            {
              id: 'wrap-cite',
              label: 'Citation \\cite{}',
              onSelect: () => wrapSelection('\\cite{', '}', 'key'),
            },
          ],
        },
        {
          id: 'editor-select-all',
          label: 'Select All',
          shortcut: 'Ctrl+A',
          dividerBefore: true,
          onSelect: () => {
            view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
            view.focus();
          },
        },
        {
          id: 'editor-find-replace',
          label: 'Find / Replace',
          shortcut: 'Ctrl+F',
          onSelect: () => {
            callbacks.current.onFindShortcut?.();
          },
        },
        {
          id: 'editor-synctex',
          label: 'Jump to PDF (SyncTeX)',
          dividerBefore: true,
          disabled: !callbacks.current.onSyncTexForward,
          onSelect: () => {
            callbacks.current.onSyncTexForward?.();
          },
        },
        {
          id: 'editor-ask-assist',
          label: 'Ask Assist',
          disabled: !callbacks.current.onQuickAIAction,
          onSelect: () => {
            callbacks.current.onQuickAIAction?.({
              prompt: selText
                ? 'Explain or answer a question about the selected LaTeX passage.'
                : 'Help with the current LaTeX section.',
              editSource: false,
              from,
              to,
              selectedText: selText,
            });
          },
        },
        {
          id: 'editor-edit-ai',
          label: 'Edit with AI',
          disabled: !callbacks.current.onQuickAIAction || ro,
          onSelect: () => {
            if (prefsRef.current.quickAiPillMode !== 'off' && hasSelection) {
              openQuickAiAtSelection(view, true);
              return;
            }
            callbacks.current.onQuickAIAction?.({
              prompt: selText
                ? 'Improve or edit the selected LaTeX passage.'
                : 'Improve the active LaTeX document.',
              editSource: true,
              from,
              to,
              selectedText: selText,
            });
          },
        },
        {
          id: 'editor-live-math',
          label: 'Live Math Preview',
          shortcut: 'Alt+M',
          dividerBefore: true,
          disabled:
            prefsRef.current.mathPreviewMode === 'off' ||
            !mathAtCursor ||
            !mathAtCursor.expression.trim(),
          onSelect: () => {
            showMathPreviewAt(view, view.state.selection.main.head, { force: true, pinned: true });
          },
        },
      ];

      return items;
    });

    // Imperative methods exposed to parent
    useImperativeHandle(ref, () => ({
      formatCode: () => {
        const view = viewRef.current;
        if (!view || view.state.readOnly) return false;
        const source = view.state.doc.toString();
        const formatted = formatLatex(source);
        if (formatted === source) return false;
        // Only replace leading whitespace per line. CodeMirror maps the cursor/selection
        // through those changes and records formatting as one undoable edit.
        const lines = formatted.split('\n');
        const changes = [];
        for (let index = 1; index <= view.state.doc.lines; index++) {
          const line = view.state.doc.line(index);
          if (line.text === lines[index - 1]) continue;
          const before = line.text.match(/^\s*/)?.[0] || '';
          const after = lines[index - 1].match(/^\s*/)?.[0] || '';
          changes.push({ from: line.from, to: line.from + before.length, insert: after });
        }
        view.dispatch({ changes, userEvent: 'input.format', annotations: isolateHistory.of('full'), scrollIntoView: true });
        return true;
      },
      getValue: () => {
        return viewRef.current ? viewRef.current.state.doc.toString() : '';
      },
      setValue: (value: string) => {
        if (viewRef.current) {
          const currentVal = viewRef.current.state.doc.toString();
          if (currentVal !== value) {
            viewRef.current.dispatch({
              changes: { from: 0, to: currentVal.length, insert: value },
              annotations: externalUpdate.of(true),
            });
          }
        }
      },
      insertAtCursor: (text: string) => {
        if (viewRef.current) {
          const state = viewRef.current.state;
          const { from, to } = state.selection.main;
          viewRef.current.dispatch({
            changes: { from, to, insert: text },
            selection: { anchor: from + text.length },
          });
          viewRef.current.focus();
        }
      },
      getSelection: () => {
        if (viewRef.current) {
          const state = viewRef.current.state;
          const { from, to } = state.selection.main;
          const text = state.sliceDoc(from, to);
          return { text, from, to };
        }
        return { text: '', from: 0, to: 0 };
      },
      replaceSelection: (text: string) => {
        if (viewRef.current) {
          const state = viewRef.current.state;
          const { from, to } = state.selection.main;
          viewRef.current.dispatch({
            changes: { from, to, insert: text },
            selection: { anchor: from + text.length },
          });
        }
      },
      jumpToLine: (lineNum: number, col = 1) => {
        if (viewRef.current) {
          const doc = viewRef.current.state.doc;
          const safeLine = Math.max(1, Math.min(lineNum, doc.lines));
          const line = doc.line(safeLine);
          const pos = Math.min(line.from + Math.max(0, col - 1), line.to);

          viewRef.current.dispatch({
            selection: { anchor: pos },
            scrollIntoView: true,
            effects: [flashLineEffect.of(line.from)],
          });
          viewRef.current.focus();

          // Clear flash highlight after 1.8s
          setTimeout(() => {
            if (viewRef.current) {
              viewRef.current.dispatch({ effects: [flashLineEffect.of(null)] });
            }
          }, 1800);
        }
      },
      focus: () => {
        viewRef.current?.focus();
      },
      showDiff: (from: number, to: number) => {
        viewRef.current?.dispatch({
          effects: [setDiffEffect.of({ from, to, isDiff: true })],
        });
      },
      clearDiff: () => {
        viewRef.current?.dispatch({
          effects: [setDiffEffect.of(null)],
        });
      },
      getEditorView: () => viewRef.current,
      previewAIEdit: review => {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({ effects: [setAIReview.of(review), ...(review ? [EditorView.scrollIntoView(review.to, { y: 'center' })] : [])] });
        if (review) view.scrollDOM.scrollLeft = 0;
      },
    }));

    useEffect(() => {
      if (!editorContainerRef.current) return;

      const updateListener = EditorView.updateListener.of(update => {
        const isExternal = update.transactions.some(tr => tr.annotation(externalUpdate));
        const isTablePaste = update.transactions.some(tr => tr.annotation(tablePasteAction));

        if (update.docChanged && !isExternal) {
          callbacks.current.onChange?.(update.state.doc.toString());
        }

        // Stale-offset guard: clear any active paste banner whenever the doc changes externally or by further edits.
        if (update.docChanged && !isTablePaste && pasteBannerRef.current) {
          setPasteBanner(null);
        }

        if (update.selectionSet || update.docChanged) {
          const main = update.state.selection.main;
          const line = update.state.doc.lineAt(main.head);
          const col = main.head - line.from + 1;

          if (callbacks.current.onCursorChange) {
            callbacks.current.onCursorChange(line.number, col);
          }

          if (callbacks.current.onSelectionChange) {
            const selText = update.state.sliceDoc(main.from, main.to);
            callbacks.current.onSelectionChange(selText);
          }

          // Live Math Preview sync
          if (prefsRef.current.mathPreviewMode === 'auto') {
            if (update.docChanged) {
              dismissedMathKeyRef.current = null;
            }
            const span = findMathSpanAt(update.state.doc.toString(), main.head);
            if (span && span.expression.trim()) {
              const key = `${span.from}:${span.to}:${span.expression}`;
              if (dismissedMathKeyRef.current !== key) {
                const pos = computePopoverPosition(update.view, span.from, 'below');
                if (pos) {
                  setMathPreview({ span, position: pos, pinned: false });
                }
              }
            } else {
              dismissedMathKeyRef.current = null;
              if (mathPreviewRef.current) setMathPreview(null);
            }
          } else if (prefsRef.current.mathPreviewMode === 'manual') {
            if (mathPreviewRef.current?.pinned) {
              const span = findMathSpanAt(update.state.doc.toString(), main.head);
              if (!span || !span.expression.trim()) {
                setMathPreview(null);
              }
            }
          } else if (mathPreviewRef.current) {
            setMathPreview(null);
          }

          // Floating Quick-AI Selection Pill sync (suppressed during SpellChecker navigation/panel)
          const isSpellJump = update.transactions.some(tr => tr.isUserEvent('select.spell'));
          if (main.empty || spellPanelOpenRef.current || isSpellJump) {
            if (quickAiRef.current) setQuickAi(null);
          } else if (prefsRef.current.quickAiPillMode === 'auto') {
            openQuickAiAtSelection(update.view, false);
          } else if (prefsRef.current.quickAiPillMode === 'manual' && quickAiRef.current) {
            openQuickAiAtSelection(update.view, false);
          } else if (quickAiRef.current) {
            setQuickAi(null);
          }
        }
      });

      const qolDomHandlers = EditorView.domEventHandlers({
        paste(event, view) {
          if (view.state.readOnly) return false;
          if (!activeFileRef.current.toLowerCase().endsWith('.tex')) return false;
          const mode = prefsRef.current.csvPasteMode;
          if (mode === 'off') return false;

          const text = (event.clipboardData?.getData('text/plain') || '').replace(/\r\n?/g, '\n');
          const html = event.clipboardData?.getData('text/html') || '';
          const grid = parseTableClipboard({ text, html });
          if (!grid) return false;

          event.preventDefault();
          const { from, to } = view.state.selection.main;
          const plainFallback = text || grid.rows.map(row => row.join('\t')).join('\n');

          if (mode === 'auto') {
            const latex = gridToLatexTabular(grid, { booktabs: false, headerRow: true });
            view.dispatch({
              changes: { from, to, insert: latex },
              selection: { anchor: from + latex.length },
              annotations: [isolateHistory.of('full'), tablePasteAction.of(true)],
              userEvent: 'input.paste.table',
            });
            setPasteBanner({
              mode: 'auto',
              grid,
              from,
              to: from + latex.length,
              expectedText: latex,
              plainText: plainFallback,
              booktabs: false,
            });
            return true;
          }

          view.dispatch({
            changes: { from, to, insert: plainFallback },
            selection: { anchor: from + plainFallback.length },
            annotations: [isolateHistory.of('full'), tablePasteAction.of(true)],
            userEvent: 'input.paste',
          });
          setPasteBanner({
            mode: 'prompt',
            grid,
            from,
            to: from + plainFallback.length,
            expectedText: plainFallback,
            plainText: plainFallback,
            booktabs: false,
          });
          return true;
        },
        mousemove(event, view) {
          if (prefsRef.current.mathPreviewMode !== 'manual') return false;
          if (mathPreviewRef.current?.pinned) return false;
          const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
          if (pos === null) {
            if (mathPreviewRef.current) setMathPreview(null);
            return false;
          }
          const span = findMathSpanAt(view.state.doc.toString(), pos);
          if (!span || !span.expression.trim()) {
            if (mathPreviewRef.current) setMathPreview(null);
            return false;
          }
          const current = mathPreviewRef.current;
          if (
            current &&
            current.span.from === span.from &&
            current.span.to === span.to &&
            current.span.expression === span.expression
          ) {
            return false;
          }
          const position = computePopoverPosition(view, span.from, 'below');
          if (position) {
            setMathPreview({ span, position, pinned: false });
          }
          return false;
        },
        mouseleave() {
          if (prefsRef.current.mathPreviewMode === 'manual' && mathPreviewRef.current && !mathPreviewRef.current.pinned) {
            setMathPreview(null);
          }
          return false;
        },
      });

      const customKeymaps = keymap.of([
        indentWithTab,
        { key: 'Mod-Shift-f', run: () => { callbacks.current.onFormatShortcut?.(); return true; } },
        {
          key: 'Mod-Enter',
          run: () => {
            callbacks.current.onCompileShortcut?.();
            return true;
          },
        },
        {
          key: 'Mod-f',
          run: () => {
            callbacks.current.onFindShortcut?.();
            return true;
          },
        },
        {
          key: 'Mod-h',
          run: () => {
            callbacks.current.onFindShortcut?.();
            return true;
          },
        },
        {
          key: 'Alt-m',
          run: view => {
            showMathPreviewAt(view, view.state.selection.main.head, { force: true, pinned: true });
            return true;
          },
        },
        {
          key: 'Alt-Shift-a',
          run: view => {
            if (!view.state.selection.main.empty) {
              openQuickAiAtSelection(view, true);
              return true;
            }
            return false;
          },
        },
        {
          key: 'Escape',
          run: () => {
            let handled = false;
            if (mathPreviewRef.current) {
              const cur = mathPreviewRef.current.span;
              dismissedMathKeyRef.current = `${cur.from}:${cur.to}:${cur.expression}`;
              setMathPreview(null);
              handled = true;
            }
            if (quickAiRef.current) {
              setQuickAi(null);
              handled = true;
            }
            return handled;
          },
        },
      ]);

      const startState = EditorState.create({
        doc: initialValue,
        extensions: [
          hoverTooltip((view, pos) => {
            const line = view.state.doc.lineAt(pos);
            const target = targetAt(line.text, pos - line.from, index.current, custom.current);
            if (!target) return null;
            return {
              pos,
              above: true,
              create() {
                const dom = document.createElement('div');
                dom.style.cssText = 'max-width:340px;padding:8px;white-space:normal;overflow-wrap:anywhere';
                dom.textContent = target.detail + ' / ' + target.file + ' · line ' + target.line + ' (F12)';
                return { dom };
              },
            };
          }),
          basicSetup,
          wrapConfig.current.of(wordWrap ? EditorView.lineWrapping : []),
          StreamLanguage.define(stex),
          oneDarkTheme,
          syntaxHighlighting(HighlightStyle.define([
            { tag: [tags.keyword, tags.tagName, tags.attributeName, tags.function(tags.variableName)], color: 'var(--accent-text)' },
            { tag: [tags.number, tags.string], color: '#b7c7de' },
            { tag: [tags.operator, tags.special(tags.string), tags.atom], color: '#d0b4ea' },
            { tag: tags.comment, color: '#808696', fontStyle: 'italic' },
            { tag: tags.bracket, color: '#e6e7ec' },
          ])),
          autocompletion({
            override: [(context: CompletionContext) => {
              const prefix = context.state.sliceDoc(Math.max(0, context.pos - 1500), context.pos);
              const reference = referenceContext(prefix);
              const env = prefix.match(/\\(?:begin|end)\{([\w*-]*)$/);
              if (env) return { from: context.pos - env[1].length, options: ['equation', 'align', 'align*', 'itemize', 'enumerate', 'figure', 'table', 'tabular', 'abstract', 'document', 'pmatrix', 'cases'].map(label => ({ label })) };
              if (!reference) return completeFromList([...latexCompletions, ...custom.current.map(c => ({ label: c.key, detail: c.detail }))])(context);
              const used = prefix.match(/\{([^{}]*)$/)?.[1].split(',').slice(0, -1).map(key => key.trim()) || [];
              const entries = index.current[reference.kind].filter(entry => !used.includes(entry.key));
              const unique = new Map(entries.map(entry => [entry.key, entry]));
              if (reference.kind === 'citations') {
                const query = reference.fragment.toLowerCase().split(/\s+/).filter(Boolean);
                const options = [...unique.values()].filter(entry => {
                  const text = (entry.key + ' ' + entry.detail).toLowerCase();
                  return query.every(term => text.includes(term));
                }).sort((a, b) => Number(b.key.toLowerCase().startsWith(query[0] || '')) - Number(a.key.toLowerCase().startsWith(query[0] || '')))
                  .map(entry => ({ label: entry.key, type: 'constant', detail: entry.detail.slice(0, 90), info: entry.detail + '\n' + entry.file + ':' + entry.line }));
                return { from: context.pos - reference.fragment.length, filter: false, options };
              }
              return {
                from: context.pos - reference.fragment.length,
                validFor: /^[^{}\s,]*$/,
                options: [...unique.values()].map(entry => ({
                  label: entry.key, type: 'constant', detail: entry.detail.slice(0, 90), info: `${entry.detail}\n${entry.file}:${entry.line}`,
                })),
              };
            }],
          }),
          Prec.highest(aiReviewKeys),
          Prec.highest(customKeymaps),
          aiReviewField,
          protectAIReview,
          qolDomHandlers,
          updateListener,
          diffField,
          flashField,
          spellingField,
          findHighlights,
          readOnlyConfig.current.of(EditorState.readOnly.of(readOnly)),
        ],
      });

      const view = new EditorView({
        state: startState,
        parent: editorContainerRef.current,
      });

      let scrollFadeTimer: number | null = null;
      const scroller = view.scrollDOM;
      const onScrollerScroll = () => {
        scroller.classList.add('is-scrolling');
        if (scrollFadeTimer) window.clearTimeout(scrollFadeTimer);
        scrollFadeTimer = window.setTimeout(() => scroller.classList.remove('is-scrolling'), 900);
      };
      scroller.addEventListener('scroll', onScrollerScroll, { passive: true });

      viewRef.current = view;
      readyCallback.current?.();

      return () => {
        scroller.removeEventListener('scroll', onScrollerScroll);
        if (scrollFadeTimer) window.clearTimeout(scrollFadeTimer);
        view.destroy();
        viewRef.current = null;
      };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    return (
      <div
        ref={wrapperRef}
        data-context-zone="editor"
        className={`w-full h-full relative overflow-hidden ${className}`}
        style={{ minHeight: '100%' }}
      >
        <div ref={editorContainerRef} className="w-full h-full" />

        <MathPreviewPopover
          span={mathPreview?.span ?? null}
          position={mathPreview?.position ?? null}
          onDismiss={() => {
            if (mathPreview) {
              dismissedMathKeyRef.current = `${mathPreview.span.from}:${mathPreview.span.to}:${mathPreview.span.expression}`;
            }
            setMathPreview(null);
            viewRef.current?.focus();
          }}
        />

        <QuickAIPill
          visible={Boolean(quickAi && onQuickAIAction)}
          position={quickAi?.position ?? null}
          selection={quickAi?.selection ?? null}
          onAction={payload => {
            callbacks.current.onQuickAIAction?.(payload);
          }}
          onDismiss={() => {
            setQuickAi(null);
          }}
        />

        {pasteBanner && (
          <div className="editor-paste-banner" role="status" aria-live="polite" data-testid="table-paste-banner">
            <div className="editor-paste-banner-info">
              {pasteBanner.mode === 'prompt' ? (
                <span>
                  Detected {pasteBanner.grid.rowCount}×{pasteBanner.grid.colCount} table — Convert to LaTeX tabular?
                </span>
              ) : (
                <span>
                  Converted {pasteBanner.grid.rowCount}×{pasteBanner.grid.colCount} table to LaTeX tabular.
                </span>
              )}
            </div>
            <div className="editor-paste-banner-actions">
              {pasteBanner.mode === 'prompt' ? (
                <>
                  <Checkbox
                    id="paste-banner-booktabs"
                    name="pasteBannerBooktabs"
                    checked={pasteBanner.booktabs}
                    onChange={checked =>
                      setPasteBanner(prev => (prev ? { ...prev, booktabs: checked } : prev))
                    }
                  >
                    <span className="text-[11px]">booktabs</span>
                  </Checkbox>
                  <button type="button" className="btn-primary text-xs" onClick={handleConvertPaste}>
                    Convert
                  </button>
                  <button
                    type="button"
                    className="btn-secondary text-xs"
                    onClick={() => {
                      setPasteBanner(null);
                      viewRef.current?.focus();
                    }}
                  >
                    Dismiss
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="btn-secondary text-xs" onClick={handleRevertPaste}>
                    Revert to plain paste
                  </button>
                  <button
                    type="button"
                    className="btn-secondary text-xs"
                    onClick={() => {
                      setPasteBanner(null);
                      viewRef.current?.focus();
                    }}
                  >
                    Keep
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
);

CodeEditor.displayName = 'CodeEditor';
