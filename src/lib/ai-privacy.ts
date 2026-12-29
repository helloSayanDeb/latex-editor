import type { AIEditTarget } from './ai-conversation';
import type { AIImage } from './ai-images';

export type AssistantMode = 'ask' | 'write' | 'edit';
export type SourceSharing = 'auto' | 'none' | 'selection' | 'document';
export type ResolvedSourceScope = 'none' | 'selection' | 'document';

export function isSourceSharing(value: unknown): value is SourceSharing {
  return value === 'auto' || value === 'none' || value === 'selection' || value === 'document';
}

export function normalizeSourceSharing(value: unknown, fallback: SourceSharing = 'auto'): SourceSharing {
  return isSourceSharing(value) ? value : fallback;
}

export function sharedSource(mode: SourceSharing, selected: string, target: AIEditTarget | null) {
  if (mode === 'document') return target?.document || '';
  if (mode === 'selection') {
    return (
      selected ||
      (target && (target.from > 0 || target.to < target.document.length)
        ? target.document.slice(target.from, target.to)
        : '')
    );
  }
  if (mode === 'auto') {
    if (selected) return selected;
    if (target && (target.from > 0 || target.to < target.document.length)) {
      return target.document.slice(target.from, target.to);
    }
    return target?.document || '';
  }
  return '';
}

export interface AssistantContextInput {
  mode: AssistantMode;
  sourceSharing: SourceSharing;
  projectId: string;
  activeFile: string;
  documentText: string;
  /** Live editor selection only; never pass a stale previous range when deselected. */
  selectedText: string;
  selectionRange?: { from: number; to: number } | null;
  fileReadOnly?: boolean;
  sourceChipCleared?: boolean;
  confirmedScopeExpansion?: boolean;
  includeHistory?: boolean;
  hasHistory?: boolean;
  includeDiagnostics?: boolean;
  diagnostics?: string;
  diagnosticsStale?: boolean;
  webResearchEnabled?: boolean;
  image?: AIImage | null;
  intent?: 'preview' | 'send';
}

export interface AssistantContextResolution {
  status: 'ready' | 'needs-target' | 'confirm-expand' | 'stale-diagnostics';
  mode: AssistantMode;
  requestedSharing: SourceSharing;
  resolvedScope: ResolvedSourceScope;
  selectedText?: string;
  fullDocument?: string;
  activeFile?: string;
  editTarget: AIEditTarget | null;
  lineCount: number;
  includeHistory: boolean;
  includeDiagnostics: boolean;
  webResearchEnabled: boolean;
  hasImage: boolean;
  hint?: string;
  message?: string;
  expandTo?: 'selection' | 'document';
}

function countLines(text: string): number {
  if (!text) return 0;
  return text.split(/\r?\n/).length;
}

function resolveLiveSelection(
  documentText: string,
  selectedText: string,
  selectionRange?: { from: number; to: number } | null
): { text: string; from: number; to: number } | null {
  if (!selectedText) return null;
  if (selectionRange) {
    const { from, to } = selectionRange;
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 0 ||
      to <= from ||
      to > documentText.length
    ) {
      return null;
    }
    if (documentText.slice(from, to) !== selectedText) {
      return null;
    }
    return { text: selectedText, from, to };
  }
  const idx = documentText.indexOf(selectedText);
  if (idx < 0) return null;
  return { text: selectedText, from: idx, to: idx + selectedText.length };
}

export function resolveAssistantContext(input: AssistantContextInput): AssistantContextResolution {
  const requestedSharing = normalizeSourceSharing(input.sourceSharing, 'auto');
  const documentText = typeof input.documentText === 'string' ? input.documentText : '';
  const hasDocumentContent = documentText.length > 0 && !documentText.startsWith('data:');
  const liveSelection = hasDocumentContent
    ? resolveLiveSelection(documentText, input.selectedText || '', input.selectionRange)
    : null;

  const selectionTarget: AIEditTarget | null = liveSelection
    ? {
        project: input.projectId,
        file: input.activeFile,
        document: documentText,
        from: liveSelection.from,
        to: liveSelection.to,
      }
    : null;

  const documentTarget: AIEditTarget | null = hasDocumentContent
    ? {
        project: input.projectId,
        file: input.activeFile,
        document: documentText,
        from: 0,
        to: documentText.length,
      }
    : null;

  const includeHistory = Boolean(input.includeHistory && input.hasHistory);
  const webResearchEnabled = Boolean(input.webResearchEnabled);
  const hasImage = Boolean(input.image);
  const wantDiagnostics = input.mode === 'edit' && Boolean(input.includeDiagnostics);
  const diagnosticsValid = wantDiagnostics && Boolean(input.diagnostics) && !input.diagnosticsStale;

  const base = {
    mode: input.mode,
    requestedSharing,
    includeHistory,
    includeDiagnostics: diagnosticsValid,
    webResearchEnabled,
    hasImage,
  };

  const checkDiagnostics = (
    res: AssistantContextResolution
  ): AssistantContextResolution => {
    if (res.status !== 'ready') return res;
    if (wantDiagnostics && !diagnosticsValid) {
      return {
        ...res,
        status: 'stale-diagnostics',
        includeDiagnostics: false,
        message:
          'Compile the current source first to obtain current errors, or remove compiler diagnostics.',
      };
    }
    return res;
  };

  if (input.sourceChipCleared) {
    if (input.mode === 'edit') {
      return {
        ...base,
        status: 'needs-target',
        resolvedScope: 'none',
        editTarget: null,
        lineCount: 0,
        message:
          'Source context was removed. Choose Selection or Active document to propose an inline edit.',
      };
    }
    return {
      ...base,
      status: 'ready',
      resolvedScope: 'none',
      editTarget: null,
      lineCount: 0,
      hint: 'Source context chip removed — sending message only.',
    };
  }

  if (requestedSharing === 'none') {
    if (input.mode !== 'edit') {
      return {
        ...base,
        status: 'ready',
        resolvedScope: 'none',
        editTarget: null,
        lineCount: 0,
      };
    }
    if (input.confirmedScopeExpansion && (selectionTarget || documentTarget)) {
      if (selectionTarget && liveSelection) {
        return checkDiagnostics({
          ...base,
          status: 'ready',
          resolvedScope: 'selection',
          selectedText: liveSelection.text,
          activeFile: input.activeFile,
          editTarget: selectionTarget,
          lineCount: countLines(liveSelection.text),
        });
      }
      if (documentTarget) {
        return checkDiagnostics({
          ...base,
          status: 'ready',
          resolvedScope: 'document',
          fullDocument: documentText,
          activeFile: input.activeFile,
          editTarget: documentTarget,
          lineCount: countLines(documentText),
        });
      }
    }
    if (selectionTarget || documentTarget) {
      const expandTo = selectionTarget ? 'selection' : 'document';
      return {
        ...base,
        status: 'confirm-expand',
        resolvedScope: 'none',
        editTarget: null,
        lineCount: 0,
        expandTo,
        message:
          expandTo === 'selection'
            ? 'Source sharing is set to No source. Share the current selection to propose an inline edit?'
            : 'Source sharing is set to No source. Share the active document to propose an inline edit?',
      };
    }
    return {
      ...base,
      status: 'needs-target',
      resolvedScope: 'none',
      editTarget: null,
      lineCount: 0,
      message:
        'Source sharing is set to No source and the active file is empty. Open or write LaTeX source first to request an edit.',
    };
  }

  if (requestedSharing === 'selection') {
    if (liveSelection && selectionTarget) {
      return checkDiagnostics({
        ...base,
        status: 'ready',
        resolvedScope: 'selection',
        selectedText: liveSelection.text,
        activeFile: input.activeFile,
        editTarget: selectionTarget,
        lineCount: countLines(liveSelection.text),
      });
    }
    if (input.mode !== 'edit') {
      return {
        ...base,
        status: 'ready',
        resolvedScope: 'none',
        editTarget: null,
        lineCount: 0,
        hint: 'No text is currently selected — sending message without source context.',
      };
    }
    if (input.confirmedScopeExpansion && documentTarget) {
      return checkDiagnostics({
        ...base,
        status: 'ready',
        resolvedScope: 'document',
        fullDocument: documentText,
        activeFile: input.activeFile,
        editTarget: documentTarget,
        lineCount: countLines(documentText),
      });
    }
    if (documentTarget) {
      return {
        ...base,
        status: 'confirm-expand',
        resolvedScope: 'none',
        editTarget: null,
        lineCount: 0,
        expandTo: 'document',
        message:
          'No text is selected. Expand scope to the active document to propose an inline edit?',
      };
    }
    return {
      ...base,
      status: 'needs-target',
      resolvedScope: 'none',
      editTarget: null,
      lineCount: 0,
      message:
        'No text is selected and the active file is empty. Select source text before requesting an edit.',
    };
  }

  if (requestedSharing === 'document') {
    if (documentTarget) {
      return checkDiagnostics({
        ...base,
        status: 'ready',
        resolvedScope: 'document',
        fullDocument: documentText,
        activeFile: input.activeFile,
        editTarget: documentTarget,
        lineCount: countLines(documentText),
      });
    }
    if (input.mode !== 'edit') {
      return {
        ...base,
        status: 'ready',
        resolvedScope: 'none',
        editTarget: null,
        lineCount: 0,
        hint: 'The active file is empty — sending message without source context.',
      };
    }
    return {
      ...base,
      status: 'needs-target',
      resolvedScope: 'none',
      editTarget: null,
      lineCount: 0,
      message:
        'The active document is empty. Add or open LaTeX source before requesting an inline edit.',
    };
  }

  // requestedSharing === 'auto'
  if (liveSelection && selectionTarget) {
    return checkDiagnostics({
      ...base,
      status: 'ready',
      resolvedScope: 'selection',
      selectedText: liveSelection.text,
      activeFile: input.activeFile,
      editTarget: selectionTarget,
      lineCount: countLines(liveSelection.text),
    });
  }

  if (input.mode === 'edit') {
    if (documentTarget) {
      return checkDiagnostics({
        ...base,
        status: 'ready',
        resolvedScope: 'document',
        fullDocument: documentText,
        activeFile: input.activeFile,
        editTarget: documentTarget,
        lineCount: countLines(documentText),
      });
    }
    return {
      ...base,
      status: 'needs-target',
      resolvedScope: 'none',
      editTarget: null,
      lineCount: 0,
      message:
        'No active source is available to edit. Write or open a LaTeX file before requesting an inline edit.',
    };
  }

  // Ask / Write in Automatic mode without selection: send message-only (never silently upload the whole file).
  return {
    ...base,
    status: 'ready',
    resolvedScope: 'none',
    editTarget: null,
    lineCount: 0,
    hint: hasDocumentContent
      ? `Automatic sharing sends only selected text in ${input.mode === 'write' ? 'Write' : 'Ask'} mode. Select lines or switch to Active document to share the file.`
      : 'Blank editor — sending message without source context.',
  };
}

export function conversationScope(provider: string, baseUrl: string) {
  // Changing a destination never transfers prior conversation to that destination.
  return `${provider}:${baseUrl.trim().replace(/\/+$/, '')}`;
}
