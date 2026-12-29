'use client';
import { getActiveCredential } from '@/lib/ai-config';
import { createPortal } from 'react-dom';
import { readPreference } from '@/lib/preferences';

import NextImage from 'next/image';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Dropdown } from '@/components/Dropdown';
import { Checkbox } from '@/components/Checkbox';
import { NumberStepper } from '@/components/NumberStepper';
import { Crawl4AIGuideModal } from '@/components/modals/Crawl4AIGuideModal';
import { useAppDialog } from '@/components/AppDialog';
import { useContextMenuToast, useContextMenuZone } from '@/components/ContextMenuProvider';
import { resolveAIConfig } from '@/lib/ai-config';
import {
  generateCrawlerToken,
  getSessionCrawlerConfig,
  isManagedPrivateEndpoint,
  probeCrawl4AIState,
  setSessionCrawlerConfig,
  subscribeSessionCrawlerConfig,
} from '@/lib/crawler-session';
import { reviewURL } from '@/lib/paper-review';
import {
  AI_WRITE_KINDS,
  AI_WRITE_LENGTHS,
  AI_WRITE_REFERENCES,
  DEFAULT_WRITE_OPTIONS,
  extractWriteOutputs,
  getFallbackFollowUps,
  normalizeAssistantMode,
  normalizeWriteOptions,
  parseAssistantResponse,
  parseFocusedEdit,
  minimalAIEdit,
  stripStreamingFollowUpMarker,
  type AIAssistantMode,
  type AIWriteKind,
  type AIWriteLength,
  type AIWriteOptions,
  type AIWriteReferences,
  type AIEditTarget,
  type AIChatTurn,
} from '@/lib/ai-conversation';
import type {
  ChatHistoryImage,
  ChatHistoryMessage,
  ChatHistorySession,
} from '@/lib/chat-history-store';
import {
  readAiChatHistoryEnabled,
  subscribeAiChatHistoryEnabled,
  writeAiChatHistoryEnabled,
} from '@/lib/workspace-preferences';
import { PromptCarousel } from './PromptCarousel';
import { ChatMarkdown } from './ChatMarkdown';
import { PaperReviewPanel } from './PaperReviewPanel';
import { AIChatHistoryModal } from './AIChatHistoryModal';
import { preferredLocalModel, cloudVisionSupport, prepareReferenceImage, type AIImage, type AIModel } from '@/lib/ai-images';
import { Mascot } from '../Mascot';
import {
  isSourceSharing,
  normalizeSourceSharing,
  resolveAssistantContext,
  sharedSource,
  conversationScope,
  type ResolvedSourceScope,
  type SourceSharing,
} from '@/lib/ai-privacy';
import type { CodeBlockActionRequest, CodeBlockActionType } from './ChatMarkdown';
import { safeExternalUrl } from '@/lib/security';
import {
  Sparkles,
  Send,
  Square,
  RotateCcw,
  X,
  Settings,
  Copy,
  Check,
    FileText,
  ImagePlus,
  Trash2,
  Eye,
  EyeOff,
  BookOpen,
  ArrowLeft,
  Bookmark,
  History,
  Globe,
  ExternalLink,
  MoreHorizontal,
  Plus,
  FileCode2,
} from 'lucide-react';
import {
  normalizeWorkerConcurrencyMode,
  type CoverageReport,
  type WorkerConcurrencyMode,
} from '@/lib/research-chunker';
import type { ResearchProgressSnapshot } from '@/lib/research-workers';
import type { LongWritingProgress } from '@/lib/long-writing';
import {
  AIConfig,
  DEFAULT_AI_TIMEOUT_SECONDS,
  classifyAIError,
  formatAITimeout,
  isAcademicPrompt,
  normalizeAITimeout,
  normalizeWebSources,
  streamAIPrompt,
  encryptApiKey,
  decryptApiKey,
  type AIStreamStage,
  type AIWebResearchConfig,
  type AIWebSource,
} from '@/lib/ai-providers';

export type GlobalSettingsTab = 'tex' | 'ai' | 'productivity' | 'context-menus' | 'storage';

export interface EditorStateSnapshot {
  projectId: string;
  file: string;
  document: string;
  selectionFrom: number;
  selectionTo: number;
  selectedText: string;
  revision: number;
  readOnly: boolean;
}

export interface CodeBlockApplyRequest {
  action: CodeBlockActionType;
  code: string;
  language: string;
  sourceFile?: string;
  sourceProjectId?: string;
  expectedRevision?: number;
  expectedDocument?: string;
  selectionFrom?: number;
  selectionTo?: number;
  incomplete?: boolean;
}

export interface ExternalAssistPrompt {
  id: number;
  prompt: string;
  editSource?: boolean;
  sourceSharing?: SourceSharing;
  includeDiagnostics?: boolean;
  autoSend?: boolean;
}

type ProviderProfile = {
  apiKey?: string;
  encryptedKey?: string;
  baseUrl?: string;
  modelName?: string;
  timeoutSeconds?: number;
};

const defaultModel = (provider: AIConfig['provider']) =>
  provider === 'gemini' ? 'gemini-3.8-flash' : provider === 'openai' ? 'gpt-4o-mini' : '';

const providerOptions = [
  { value: 'gemini', label: 'Google Gemini', detail: 'Google AI Studio · cloud' },
  { value: 'openai', label: 'OpenAI', detail: 'API key · cloud or compatible endpoint' },
  { value: 'lmstudio', label: 'LM Studio', detail: 'Models on this computer · no key needed' },
  { value: 'ollama', label: 'Ollama', detail: 'Models on this computer · no key needed' },
];

const timeoutPresets = [
  { label: '2 min', value: 120 },
  { label: '5 min', value: 300 },
  { label: '10 min', value: 600 },
  { label: '20 min', value: 1200 },
  { label: 'No limit', value: 0 },
];

const WRITE_KIND_LABELS: Record<AIWriteKind, string> = {
  article: 'Article',
  paper: 'Paper',
  section: 'Section',
  equation: 'Equation',
  diagram: 'Diagram',
  report: 'Report',
  slides: 'Slides',
  custom: 'Custom',
};

const WRITE_LENGTH_LABELS: Record<AIWriteLength, string> = {
  concise: 'Concise',
  standard: 'Standard',
  detailed: 'Detailed',
};

const WRITE_REFERENCE_LABELS: Record<AIWriteReferences, string> = {
  none: 'None',
  inline: 'Verified only',
  bibtex: 'Bibliography',
};

const workerConcurrencyOptions = [
  { value: 'auto', label: 'Auto', detail: 'Adapts 1–3 workers to runtime, memory & active chats' },
  { value: 'sequential', label: 'Sequential (1)', detail: 'One passage at a time · lowest memory footprint' },
  { value: 'balanced', label: 'Balanced (up to 3)', detail: 'Up to 3 concurrent workers with pressure backoff' },
  { value: 'maximum', label: 'Maximum (up to 4)', detail: 'Up to 4 concurrent workers where supported' },
];

interface ResearchSummaryMetadata {
  totalChunks: number;
  completedChunks: number;
  pendingChunks: number;
  failedChunks: number;
  skippedChunks: number;
  effectiveConcurrency: number;
  concurrencyReason: string;
  chunks: ResearchProgressSnapshot['chunks'];
}

interface RetryPayload {
  prompt: string;
  mode: AIAssistantMode;
  editSource: boolean;
  writeOptions?: AIWriteOptions;
  sourceSharing: SourceSharing;
  resolvedScope: ResolvedSourceScope;
  includeHistory: boolean;
  includeDiagnostics: boolean;
  webResearchEnabled: boolean;
  longDocument?: boolean;
  workerMode?: WorkerConcurrencyMode;
  crawlerUrls: string[];
  requestSelection: string;
  requestFile: string;
  requestImage: AIImage | null;
  target: AIEditTarget | null;
  academic: boolean;
  history: AIChatTurn[];
  diagnosticsSnapshot: string;
  sourceChipCleared?: boolean;
}

interface Message {
  id: string;
  sender: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  isAcademic: boolean;
  contextSnippet?: string;
  timestamp: string;
  mode?: AIAssistantMode;
  writeOptions?: AIWriteOptions;
  followUps?: string[];
  editTarget?: AIEditTarget;
  editOutcome?: 'proposed' | 'accepted' | 'rejected' | 'saved';
  error?: boolean;
  stopped?: boolean;
  sources?: AIWebSource[];
  researchNotice?: string;
  coverage?: CoverageReport;
  researchSummary?: ResearchSummaryMetadata;
  elapsedSeconds?: number;
  provider?: AIConfig['provider'];
  model?: string;
  image?: AIImage | ChatHistoryImage;
  retryPayload?: RetryPayload;
}

interface StreamState {
  stage: AIStreamStage;
  startedAt: number;
  elapsed: number;
  reasoning: string;
  content: string;
  sources?: AIWebSource[];
  researchNotice?: string;
  researchProgress?: ResearchProgressSnapshot;
  coverage?: CoverageReport;
  longProgress?: LongWritingProgress;
  editSource: boolean;
  mode: AIAssistantMode;
}

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function createSessionUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toLowerCase();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function createWelcomeMessage(text?: string): Message {
  return {
    id: 'welcome',
    sender: 'assistant',
    content:
      text ||
      'Ask about LaTeX, brainstorm ideas or attach a reference image. Use Edit source for focused changes. Choose what to share in settings.',
    isAcademic: true,
    timestamp: new Date().toLocaleTimeString(),
  };
}

function deriveLocalAutoTitle(msgs: Message[], fallback = 'New conversation'): string {
  for (const msg of msgs) {
    if (msg.sender !== 'user' || msg.id === 'welcome') continue;
    const collapsed = msg.content.replace(/\s+/g, ' ').trim();
    if (collapsed) return collapsed.slice(0, 72);
  }
  return fallback;
}

function serializeMessagesForHistory(msgs: Message[]): ChatHistoryMessage[] {
  return msgs.map(m => {
    const out: ChatHistoryMessage = {
      id: m.id,
      sender: m.sender,
      content: m.content,
      isAcademic: m.isAcademic,
      timestamp: m.timestamp,
    };
    if (m.reasoning) out.reasoning = m.reasoning;
    if (m.contextSnippet) out.contextSnippet = m.contextSnippet;
    if (m.mode) out.mode = m.mode;
    if (m.mode === 'write' && m.writeOptions) out.writeOptions = m.writeOptions;
    if (m.sender === 'assistant' && !m.error && !m.stopped && m.followUps?.length) {
      out.followUps = m.followUps.slice(0, 3);
    }
    if (m.editTarget) out.editTarget = m.editTarget;
    if (m.editOutcome) out.editOutcome = m.editOutcome;
    if (m.error) out.error = true;
    if (m.stopped) out.stopped = true;
    if (m.sources?.length) out.sources = normalizeWebSources(m.sources);
    if (typeof m.elapsedSeconds === 'number') out.elapsedSeconds = m.elapsedSeconds;
    if (m.provider) out.provider = m.provider;
    if (m.model) out.model = m.model;
    if (m.image) out.image = m.image;
    return out;
  });
}

function deserializeMessagesFromHistory(raw: ChatHistoryMessage[]): Message[] {
  const mapped: Message[] = raw.map(m => {
    const mode = m.mode === 'ask' || m.mode === 'write' || m.mode === 'edit' ? m.mode : undefined;
    return {
      id: m.id,
      sender: m.sender,
      content: m.content,
      reasoning: m.reasoning,
      isAcademic: m.isAcademic,
      contextSnippet: m.contextSnippet,
      timestamp: m.timestamp,
      mode,
      writeOptions: mode === 'write' && m.writeOptions ? normalizeWriteOptions(m.writeOptions) : undefined,
      followUps: m.sender === 'assistant' && !m.error && !m.stopped && Array.isArray(m.followUps) ? m.followUps.slice(0, 3) : undefined,
      editTarget: m.editTarget,
      editOutcome: m.editOutcome,
      error: m.error,
      stopped: m.stopped,
      sources: m.sources ? normalizeWebSources(m.sources) : undefined,
      elapsedSeconds: m.elapsedSeconds,
      provider: m.provider,
      model: m.model,
      image: m.image,
    };
  });
  return mapped.length > 0 ? mapped : [createWelcomeMessage()];
}

interface AIAssistantDrawerProps {
  projectId: string;
  projectName?: string;
  cursorLine: number;
  diagnostics: string;
  diagnosticsStale: boolean;
  verifyCandidate: (target: AIEditTarget, code: string) => Promise<{ ok: boolean; message: string }>;
  applySavedEdit: (file: string, search: string, replace: string) => void;
  isOpen: boolean;
  docked?: boolean;
  onClose: () => void;
  selectedText: string;
  activeFile: string;
  getEditTarget: (finalizePending?: boolean) => AIEditTarget | null;
  getEditorSnapshot?: () => EditorStateSnapshot;
  onApplyCodeBlock?: (req: CodeBlockApplyRequest) => Promise<{ ok: boolean; message?: string }> | { ok: boolean; message?: string };
  onRequestDiff: (target: AIEditTarget, suggestedText: string) => void;
  projectFiles: Record<string, string>;
  onJumpToSource: (file: string, line: number) => void;
  onOpenGlobalSettings?: (tab: GlobalSettingsTab) => void;
  settingsHost?: HTMLDivElement | null;
  externalPrompt?: ExternalAssistPrompt | null;
  resumeSessionId?: string | null;
  onHistoryChanged?: () => void;
}

export const AIAssistantDrawer: React.FC<AIAssistantDrawerProps> = ({
  isOpen,
  docked = false,
  onClose,
  selectedText,
  projectFiles,
  onJumpToSource,
  activeFile,
  onRequestDiff,
  getEditTarget,
  getEditorSnapshot,
  onApplyCodeBlock,
  projectId,
  projectName,
  cursorLine,
  diagnostics,
  diagnosticsStale,
  verifyCandidate,
  applySavedEdit,
  onOpenGlobalSettings,
  settingsHost,
  externalPrompt,
  resumeSessionId,
  onHistoryChanged,
}) => {
  const [messages, setMessages] = useState<Message[]>(() => [createWelcomeMessage()]);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);
  useEffect(() => {
    loadingRef.current = loading;
  }, [loading]);

  const [streaming, setStreaming] = useState<StreamState | null>(null);
  const [image, setImage] = useState<AIImage | null>(null);
  const [imagePreparing, setImagePreparing] = useState(false);
  const [imageError, setImageError] = useState('');
  const imageInput = useRef<HTMLInputElement>(null);
  const composerInput = useRef<HTMLTextAreaElement>(null);
  const imageEpoch = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const stoppedByUserRef = useRef(false);
  const [mode, setMode] = useState<AIAssistantMode>('ask');
  const modeRef = useRef<AIAssistantMode>(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  const editSource = mode === 'edit';
  const [writeOptions, setWriteOptions] = useState<AIWriteOptions>(() => ({ ...DEFAULT_WRITE_OPTIONS }));
  const writeOptionsRef = useRef<AIWriteOptions>(writeOptions);
  const writeOptionsDirtyRef = useRef(false);
  const [followUpSuggestionsEnabled, setFollowUpSuggestionsEnabled] = useState(true);
  const followUpSuggestionsEnabledRef = useRef(true);
  useEffect(() => {
    followUpSuggestionsEnabledRef.current = followUpSuggestionsEnabled;
  }, [followUpSuggestionsEnabled]);
  useEffect(() => {
    writeOptionsRef.current = writeOptions;
  }, [writeOptions]);

  const [lastValidFollowUps, setLastValidFollowUps] = useState<string[]>([]);
  const [includeDiagnostics, setIncludeDiagnostics] = useState(false);
  const [verification, setVerification] = useState('');
  const [savedProposal, setSavedProposal] = useState<{
    messageId: string;
    target: AIEditTarget;
    code: string;
  } | null>(null);

  const [sourceSharing, setSourceSharing] = useState<SourceSharing>('auto');
  const [sourceChipCleared, setSourceChipCleared] = useState(false);
  const [contextHint, setContextHint] = useState('');
  const [prevChipContextKey, setPrevChipContextKey] = useState(`${activeFile}::${selectedText}::auto`);
  const nextChipContextKey = `${activeFile}::${selectedText}::${sourceSharing}`;
  if (nextChipContextKey !== prevChipContextKey) {
    setPrevChipContextKey(nextChipContextKey);
    if (sourceChipCleared) setSourceChipCleared(false);
  }
  const [includeHistory, setIncludeHistory] = useState(true);
  const [showSourcePreview, setShowSourcePreview] = useState(false);
  const [sourcePreviewText, setSourcePreviewText] = useState('');

  const conversations = useRef<Record<string, Message[]>>({});
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  const scopeRef = useRef('');
  const skipNextScopeResetRef = useRef(false);
  const requestEpoch = useRef(0);
  const [showSettings, setInlineSettings] = useState(false);
  const setShowSettings = useCallback((open: boolean) => {
    if (open && onOpenGlobalSettings) onOpenGlobalSettings('ai');
    else setInlineSettings(open);
  }, [onOpenGlobalSettings]);

  // Chat history session & preference state
  const [sessionId, setSessionId] = useState<string>(() => createSessionUuid());
  const sessionIdRef = useRef(sessionId);
  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  const [sessionTitle, setSessionTitle] = useState<string>('New conversation');
  const sessionTitleRef = useRef(sessionTitle);
  useEffect(() => {
    sessionTitleRef.current = sessionTitle;
  }, [sessionTitle]);

  const [autoTitled, setAutoTitled] = useState<boolean>(true);
  const autoTitledRef = useRef(autoTitled);
  useEffect(() => {
    autoTitledRef.current = autoTitled;
  }, [autoTitled]);

  const [sessionPinned, setSessionPinned] = useState<boolean>(false);
  const sessionPinnedRef = useRef(sessionPinned);
  useEffect(() => {
    sessionPinnedRef.current = sessionPinned;
  }, [sessionPinned]);

  const [globalHistoryEnabled, setGlobalHistoryEnabled] = useState<boolean>(() =>
    readAiChatHistoryEnabled()
  );
  const globalHistoryEnabledRef = useRef(globalHistoryEnabled);
  useEffect(() => {
    globalHistoryEnabledRef.current = globalHistoryEnabled;
  }, [globalHistoryEnabled]);

  const [temporaryMode, setTemporaryMode] = useState<boolean>(false);
  const temporaryModeRef = useRef(temporaryMode);
  useEffect(() => {
    temporaryModeRef.current = temporaryMode;
  }, [temporaryMode]);

  const [historyModalOpen, setHistoryModalOpen] = useState<boolean>(false);
  const [historyStorage, setHistoryStorage] = useState<{ storageDir: string; totalBytes: number }>({
    storageDir: '',
    totalBytes: 0,
  });
  const [historyBusy, setHistoryBusy] = useState<boolean>(false);
  const userStartedNewChatRef = useRef<boolean>(false);
  const restoredFromHistoryRef = useRef<boolean>(false);
  const savingLocalConfigRef = useRef<boolean>(false);
  const lastResumeSessionIdRef = useRef<string | null>(null);

  const { ask, choose, dialog } = useAppDialog();
  const showContextMenuToast = useContextMenuToast();

  useEffect(() => {
    const input = composerInput.current;
    if (!input) return;
    const resize = () => {
      input.style.height = 'auto';
      const height = Math.max(44, Math.min(132, input.scrollHeight));
      input.style.height = height + 'px';
      input.style.overflowY = input.scrollHeight > 132 ? 'auto' : 'hidden';
    };
    const frame = requestAnimationFrame(resize);
    let width = input.clientWidth;
    const observer = new ResizeObserver(entries => {
      const next = entries[0]?.contentRect.width;
      if (next !== width) {
        width = next;
        resize();
      }
    });
    observer.observe(input);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [prompt, isOpen, showSettings]);

  const [reviewStarted, setReviewStarted] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const conversationEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isOpen) conversationEnd.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, loading, streaming?.stage, isOpen]);

  const streamStartedAt = streaming?.startedAt;
  useEffect(() => {
    if (!loading || !streamStartedAt) return;
    const timer = setInterval(() => {
      setStreaming(current =>
        current ? { ...current, elapsed: Math.floor((Date.now() - streamStartedAt) / 1000) } : null
      );
    }, 500);
    return () => clearInterval(timer);
  }, [loading, streamStartedAt]);

  // Provider configuration
  const [provider, setProvider] = useState<'gemini' | 'openai' | 'ollama' | 'lmstudio'>('gemini');
  const providerRef = useRef(provider);
  useEffect(() => {
    providerRef.current = provider;
  }, [provider]);

  const [apiKey, setApiKey] = useState('');
  const apiKeyRef = useRef(apiKey);
  useEffect(() => {
    apiKeyRef.current = apiKey;
  }, [apiKey]);

  const [encryptedKey, setEncryptedKey] = useState('');
  const encryptedKeyRef = useRef(encryptedKey);
  useEffect(() => {
    encryptedKeyRef.current = encryptedKey;
  }, [encryptedKey]);
  const [settingsMessage, setSettingsMessage] = useState('');
  const [settingsToast, setSettingsToast] = useState<{ id: number; text: string } | null>(null);
  useEffect(() => {
    if (!settingsToast) return;
    const timer = setTimeout(() => setSettingsToast(null), 3000);
    return () => clearTimeout(timer);
  }, [settingsToast]);
  const [masterPass, setMasterPass] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [modelName, setModelName] = useState('gemini-3.8-flash');
  const modelNameRef = useRef(modelName);
  useEffect(() => {
    modelNameRef.current = modelName;
  }, [modelName]);

  const [timeoutSeconds, setTimeoutSeconds] = useState<number>(DEFAULT_AI_TIMEOUT_SECONDS);
  const [timeoutInput, setTimeoutInput] = useState<string>(String(DEFAULT_AI_TIMEOUT_SECONDS));
  const [workerMode, setWorkerMode] = useState<WorkerConcurrencyMode>('auto');
  const workerModeRef = useRef(workerMode);
  useEffect(() => {
    workerModeRef.current = workerMode;
  }, [workerMode]);
  const [longDocument, setLongDocument] = useState<boolean>(false);
  const [webResearchEnabled, setWebResearchEnabled] = useState<boolean>(false);
  const [crawlerEndpoint, setCrawlerEndpoint] = useState<string>(() => getSessionCrawlerConfig().endpoint);
  const [crawlerToken, setCrawlerToken] = useState<string>(() => getSessionCrawlerConfig().token);
  const [encryptedCrawlerToken, setEncryptedCrawlerToken] = useState<string>('');
  const [crawlerUrlsText, setCrawlerUrlsText] = useState<string>('');
  const [crawlerStatus, setCrawlerStatus] = useState<string>('');
  const [crawlerTesting, setCrawlerTesting] = useState<boolean>(false);
  const [crawlerRotating, setCrawlerRotating] = useState<boolean>(false);
  const [privateCrawlInstalled, setPrivateCrawlInstalled] = useState<boolean>(false);
  const [showCrawlerToken, setShowCrawlerToken] = useState<boolean>(false);
  const [copiedCrawlerToken, setCopiedCrawlerToken] = useState<boolean>(false);
  const [crawlGuideOpen, setCrawlGuideOpen] = useState<boolean>(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState<boolean>(false);
  const [promptsOpen, setPromptsOpen] = useState<boolean>(false);
  const [contextSummaryOpen, setContextSummaryOpen] = useState<boolean>(false);
  const promptsPopoverRef = useRef<HTMLDivElement | null>(null);
  const promptsToggleRef = useRef<HTMLButtonElement | null>(null);
  const promptsFirstItemRef = useRef<HTMLButtonElement | null>(null);
  const contextSummaryRef = useRef<HTMLDivElement | null>(null);
  const contextSummaryTriggerRef = useRef<HTMLButtonElement | null>(null);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!promptsOpen) return;
    const frame = requestAnimationFrame(() => {
      promptsFirstItemRef.current?.focus();
    });
    const onPointerDown = (ev: PointerEvent) => {
      if (
        ev.target instanceof Node &&
        !promptsPopoverRef.current?.contains(ev.target) &&
        !promptsToggleRef.current?.contains(ev.target)
      ) {
        setPromptsOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        setPromptsOpen(false);
        requestAnimationFrame(() => promptsToggleRef.current?.focus());
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [promptsOpen]);
  useEffect(() => {
    if (!contextSummaryOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (contextSummaryRef.current && ev.target instanceof Node && !contextSummaryRef.current.contains(ev.target)) {
        setContextSummaryOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        setContextSummaryOpen(false);
        requestAnimationFrame(() => contextSummaryTriggerRef.current?.focus());
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [contextSummaryOpen]);
  useEffect(() => {
    if (!headerMenuOpen) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (headerMenuRef.current && ev.target instanceof Node && !headerMenuRef.current.contains(ev.target)) {
        setHeaderMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        setHeaderMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [headerMenuOpen]);
  const crawlerEndpointRef = useRef(crawlerEndpoint);
  useEffect(() => { crawlerEndpointRef.current = crawlerEndpoint; }, [crawlerEndpoint]);
  const crawlerTokenRef = useRef(crawlerToken);
  useEffect(() => { crawlerTokenRef.current = crawlerToken; }, [crawlerToken]);
  const encryptedCrawlerTokenRef = useRef(encryptedCrawlerToken);
  useEffect(() => { encryptedCrawlerTokenRef.current = encryptedCrawlerToken; }, [encryptedCrawlerToken]);
  const masterPassRef = useRef(masterPass);
  useEffect(() => { masterPassRef.current = masterPass; }, [masterPass]);
  useEffect(() => {
    return subscribeSessionCrawlerConfig(cfg => {
      setCrawlerEndpoint(cfg.endpoint);
      crawlerEndpointRef.current = cfg.endpoint;
      setCrawlerToken(cfg.token);
      crawlerTokenRef.current = cfg.token;
    });
  }, []);
  const profiles = useRef<Partial<Record<AIConfig['provider'], ProviderProfile>>>({});
  const isLocal = provider === 'lmstudio' || provider === 'ollama';
  useEffect(() => {
    if (!showSettings || !isLocal) return;
    const controller = new AbortController();
    void probeCrawl4AIState(controller.signal).then(state => {
      if (!controller.signal.aborted) setPrivateCrawlInstalled(state.privateInstalled);
    });
    return () => controller.abort();
  }, [showSettings, isLocal, crawlGuideOpen]);
  const [models, setModels] = useState<string[]>([]);
  const [modelDetails, setModelDetails] = useState<AIModel[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState('');
  const [refreshModels, setRefreshModels] = useState(0);
  const vision = isLocal
    ? modelDetails.find(model => model.id === modelName)?.vision || 'unknown'
    : cloudVisionSupport(provider, modelName, baseUrl);
  const imageAllowed = vision === 'vision' && !modelsLoading;
  const imageHint = imageAllowed
    ? 'Attach reference image · PNG, JPEG or WebP, up to 8 MB'
    : vision === 'text'
    ? 'This model accepts text only. Select a vision model to attach an image.'
    : 'Image support is unverified. Select a model with verified vision support.';

  const scope = conversationScope(provider, baseUrl);
  useEffect(() => {
    if (scopeRef.current === scope) return;
    if (skipNextScopeResetRef.current) {
      skipNextScopeResetRef.current = false;
      scopeRef.current = scope;
      return;
    }
    if (scopeRef.current) conversations.current[scopeRef.current] = messagesRef.current;
    scopeRef.current = scope;
    requestEpoch.current++;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setLoading(false);
    setStreaming(null);
    setPrompt('');
    setMode('ask');

    setPromptsOpen(false);
    setContextSummaryOpen(false);
    setLastValidFollowUps([]);
    setSourceSharing('auto');
    setSourceChipCleared(false);
    setContextHint('');
    setShowSourcePreview(false);
    setMessages(
      conversations.current[scope] || [
        createWelcomeMessage(
          'Vezquill Assist helps with LaTeX and reference images. Control source sharing in Assistant settings. I cannot inspect your computer or other projects.'
        ),
      ]
    );
  }, [scope]);

  const imageScope = JSON.stringify([provider, modelName, baseUrl]);
  const [lastImageScope, setLastImageScope] = useState(imageScope);
  if (lastImageScope !== imageScope) {
    setLastImageScope(imageScope);
    setImage(null);
    setImageError('');
    setImagePreparing(false);
  }
  useEffect(() => {
    imageEpoch.current++;
  }, [imageScope]);
  useEffect(() => () => {
    abortControllerRef.current?.abort();
  }, []);

  const refreshStorageStats = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch('/api/ai/history', { signal });
      const data = await response.json();
      if (response.ok && data.ok && !signal?.aborted) {
        setHistoryStorage({
          storageDir: typeof data.storageDir === 'string' ? data.storageDir : '',
          totalBytes: typeof data.totalBytes === 'number' ? data.totalBytes : 0,
        });
      }
    } catch {
      // Ignore transient errors while fetching storage metadata.
    }
  }, []);

  useEffect(() => {
    if (!showSettings) return;
    const controller = new AbortController();
    fetch('/api/ai/history', { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (response.ok && data.ok && !controller.signal.aborted) {
          setHistoryStorage({
            storageDir: typeof data.storageDir === 'string' ? data.storageDir : '',
            totalBytes: typeof data.totalBytes === 'number' ? data.totalBytes : 0,
          });
        }
      })
      .catch(() => {
        // Ignore transient errors while fetching storage metadata.
      });
    return () => controller.abort();
  }, [showSettings]);

  const persistSession = useCallback(
    async (
      msgs: Message[],
      options?: {
        forceSave?: boolean;
        id?: string;
        title?: string;
        autoTitled?: boolean;
        pinned?: boolean;
        provider?: AIConfig['provider'];
        model?: string;
      }
    ) => {
      if (!options?.forceSave && (!globalHistoryEnabledRef.current || temporaryModeRef.current)) {
        return;
      }
      if (!msgs.some(m => m.id !== 'welcome')) {
        return;
      }

      const targetId = options?.id || sessionIdRef.current;
      const isAutoTitled = options?.autoTitled ?? autoTitledRef.current;
      const fallbackTitle = options?.title ?? sessionTitleRef.current;
      const computedTitle = isAutoTitled
        ? deriveLocalAutoTitle(msgs, fallbackTitle)
        : fallbackTitle;

      try {
        const response = await fetch('/api/ai/history', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'save',
            session: {
              schema: 1,
              id: targetId,
              title: computedTitle,
              autoTitled: isAutoTitled,
              pinned: options?.pinned ?? sessionPinnedRef.current,
              projectId: projectId || 'default',
              projectName: projectName || 'Default Workspace',
              provider: options?.provider ?? providerRef.current,
              model: options?.model ?? modelNameRef.current,
              lastMode: modeRef.current,
              messages: serializeMessagesForHistory(msgs),
            },
          }),
        });
        const data = await response.json();
        if (!response.ok || !data.ok) return;

        if (sessionIdRef.current === targetId && data.session) {
          setSessionTitle(data.session.title);
          sessionTitleRef.current = data.session.title;
          setAutoTitled(data.session.autoTitled);
          autoTitledRef.current = data.session.autoTitled;
          setSessionPinned(data.session.pinned);
          sessionPinnedRef.current = data.session.pinned;
        }
        setHistoryStorage({
          storageDir: typeof data.storageDir === 'string' ? data.storageDir : '',
          totalBytes: typeof data.totalBytes === 'number' ? data.totalBytes : 0,
        });
        onHistoryChanged?.();
      } catch {
        // Keep chat usable even if local history write fails transiently.
      }
    },
    [projectId, projectName, onHistoryChanged]
  );

  const applyRestoredSession = useCallback(
    (session: ChatHistorySession, options?: { fromUserResume?: boolean }) => {
      restoredFromHistoryRef.current = true;
      if (options?.fromUserResume) {
        userStartedNewChatRef.current = false;
        if (globalHistoryEnabledRef.current) {
          setTemporaryMode(false);
          temporaryModeRef.current = false;
        }
        setShowSettings(false);
      }

      sessionIdRef.current = session.id;
      setSessionId(session.id);
      sessionTitleRef.current = session.title;
      setSessionTitle(session.title);
      autoTitledRef.current = session.autoTitled;
      setAutoTitled(session.autoTitled);
      sessionPinnedRef.current = session.pinned;
      setSessionPinned(session.pinned);

      const nextProvider = session.provider;
      const profile = profiles.current[nextProvider] || {};
      const nextLocal = nextProvider === 'lmstudio' || nextProvider === 'ollama';
      const nextBaseUrl = profile.baseUrl || '';
      const nextScope = conversationScope(nextProvider, nextBaseUrl);

      if (nextScope !== scopeRef.current) {
        skipNextScopeResetRef.current = true;
      }

      const restoredMessages = deserializeMessagesFromHistory(session.messages);
      conversations.current[nextScope] = restoredMessages;

      requestEpoch.current++;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      setLoading(false);
      setStreaming(null);
      setImage(null);
      setImageError('');
      setImagePreparing(false);
      setSavedProposal(null);
      setVerification('');
      setSettingsMessage('');

      const nextApiKey = nextLocal ? '' : profile.apiKey || '';
      const nextEncKey = nextLocal ? '' : profile.encryptedKey || '';
      const nextModel = session.model
        ? session.model
        : profile.modelName
        ? profile.modelName
        : defaultModel(nextProvider);

      providerRef.current = nextProvider;
      setProvider(nextProvider);
      setBaseUrl(nextBaseUrl);
      const restoredTimeout=normalizeAITimeout(profile.timeoutSeconds);
      setTimeoutSeconds(restoredTimeout);
      setTimeoutInput(String(restoredTimeout));
      apiKeyRef.current = nextApiKey;
      setApiKey(nextApiKey);
      encryptedKeyRef.current = nextEncKey;
      setEncryptedKey(nextEncKey);
      setMasterPass('');
      modelNameRef.current = nextModel;
      setModelName(nextModel);

      const restoredMode = normalizeAssistantMode(
        session.lastMode ??
          [...restoredMessages].reverse().find(m => m.id !== 'welcome' && m.mode)?.mode,
        'ask'
      );
      modeRef.current = restoredMode;
      setMode(restoredMode);
      const restoredWriteOpts = [...restoredMessages]
        .reverse()
        .find(m => m.mode === 'write' && m.writeOptions)?.writeOptions;
      if (restoredWriteOpts) {
        const normalizedOpts = normalizeWriteOptions(restoredWriteOpts);
        writeOptionsRef.current = normalizedOpts;
        setWriteOptions(normalizedOpts);
      }
      writeOptionsDirtyRef.current = Boolean(restoredWriteOpts);
      const restoredFollowUps = [...restoredMessages]
        .reverse()
        .find(m => m.sender === 'assistant' && !m.error && !m.stopped && m.followUps?.length)?.followUps;
      setLastValidFollowUps(restoredFollowUps ? restoredFollowUps.slice(0, 3) : []);
      setPromptsOpen(false);
      setContextSummaryOpen(false);

      setMessages(restoredMessages);
    },
    [setShowSettings]
  );

  const saveProposal = async () => {
    if (!savedProposal) return;
    try {
      const minimal = minimalAIEdit(savedProposal.target, savedProposal.code);
      const search = minimal.target.document.slice(minimal.target.from, minimal.target.to);
      if (!search || search.length > 12000 || minimal.code.length > 12000) {
        throw new Error(
          'Save a smaller focused change. Insertion-only proposals stay in the inline editor.'
        );
      }
      const url = '/api/projects/' + encodeURIComponent(projectId) + '/reviews';
      const state = await (await fetch(url)).json();
      const line = minimal.target.document.slice(0, minimal.target.from).split('\n').length;
      const quote = minimal.target.document.split('\n')[line - 1].slice(0, 1000);
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add',
          revision: state.revision,
          note: {
            file: minimal.target.file,
            line,
            quote,
            message:
              'Source change proposed by Vezquill Assist. Recheck against current source before applying.',
            origin: 'ai',
            edit: { search, replace: minimal.code },
          },
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setVerification('Proposal saved in Paper review → Persistent notes.');
      const targetMsgId = savedProposal.messageId;
      setSavedProposal(null);
      const updatedMsgs = messagesRef.current.map(m =>
        m.id === targetMsgId ? { ...m, editOutcome: 'saved' as const } : m
      );
      setMessages(updatedMsgs);
      void persistSession(updatedMsgs);
    } catch (problem) {
      setVerification((problem as Error).message);
    }
  };

  const syncConfigFromStorage = useCallback((preserveProviderIfRestored = false) => {
    try {
      const prevProvider = providerRef.current;
      const prevEncryptedKey = encryptedKeyRef.current;
      const prevApiKey = apiKeyRef.current;

      if (prevProvider) {
        const prevLocal = prevProvider === 'lmstudio' || prevProvider === 'ollama';
        profiles.current[prevProvider] = {
          ...profiles.current[prevProvider],
          apiKey: prevLocal ? '' : prevApiKey,
          encryptedKey: prevLocal ? '' : prevEncryptedKey,
        };
      }

      const prevProfileEncryptedKeys: Partial<Record<AIConfig['provider'], string>> = {};
      for (const option of providerOptions) {
        const provKey = option.value as AIConfig['provider'];
        prevProfileEncryptedKeys[provKey] = profiles.current[provKey]?.encryptedKey || '';
      }

      const storedProfiles = JSON.parse(readPreference('vezquill_ai_profiles') || '{}') as Record<
        string,
        ProviderProfile
      >;
      const sanitizedProfiles = Object.fromEntries(
        Object.entries(storedProfiles).map(([name, profile]) => [
          name,
          {
            encryptedKey: profile.encryptedKey || '',
            baseUrl: profile.baseUrl || '',
            modelName: profile.modelName || '',
            ...(profile.timeoutSeconds !== undefined
              ? { timeoutSeconds: normalizeAITimeout(profile.timeoutSeconds) }
              : {}),
          },
        ])
      );
      localStorage.setItem('vezquill_ai_profiles', JSON.stringify(sanitizedProfiles));
      for (const [key, value] of Object.entries(sanitizedProfiles)) {
        const provKey = key as AIConfig['provider'];
        const profLocal = provKey === 'lmstudio' || provKey === 'ollama';
        const profKeyChanged = (value.encryptedKey || '') !== (prevProfileEncryptedKeys[provKey] || '');
        profiles.current[provKey] = {
          ...value,
          apiKey: profLocal || profKeyChanged ? '' : profiles.current[provKey]?.apiKey,
        };
      }

      const savedConfig = readPreference('vezquill_ai_config');
      if (!savedConfig) return;
      const parsed = JSON.parse(savedConfig);
      const savedProvider: AIConfig['provider'] = providerOptions.some(
        option => option.value === parsed.provider
      )
        ? parsed.provider
        : 'gemini';
      const local = savedProvider === 'lmstudio' || savedProvider === 'ollama';
      const sessionKey = local ? '' : getActiveCredential(savedProvider, parsed.baseUrl || '') || parsed.apiKey || '';

      if (parsed.apiKey && !local) {
        delete parsed.apiKey;
        localStorage.setItem('vezquill_ai_config', JSON.stringify(parsed));
        setSettingsMessage(
          'Your previously stored key is now session-only. Set a master password to save it encrypted.'
        );
      }

      if (parsed.timeoutSeconds !== undefined) {
        const normalized = normalizeAITimeout(parsed.timeoutSeconds);
        setTimeoutSeconds(normalized);
        setTimeoutInput(String(normalized));
      }
      if (parsed.defaultWriteKind && (preserveProviderIfRestored || !writeOptionsDirtyRef.current)) {
        setWriteOptions(prev => normalizeWriteOptions({ ...prev, kind: parsed.defaultWriteKind,
          length: parsed.defaultWriteLength, scope: parsed.defaultWriteScope }));
      }

      if (preserveProviderIfRestored && isSourceSharing(parsed.defaultSourceSharing)) {
        setSourceSharing(parsed.defaultSourceSharing);
      }
      if (parsed.workerMode !== undefined) {
        const normalizedWorker = normalizeWorkerConcurrencyMode(parsed.workerMode);
        setWorkerMode(normalizedWorker);
        workerModeRef.current = normalizedWorker;
      }
      if (typeof parsed.followUpSuggestions === 'boolean') {
        setFollowUpSuggestionsEnabled(parsed.followUpSuggestions);
        followUpSuggestionsEnabledRef.current = parsed.followUpSuggestions;
      }

      const sessionCrawler = getSessionCrawlerConfig();
      const resolvedCrawlerEndpoint =
        typeof parsed.crawlerEndpoint === 'string' && parsed.crawlerEndpoint.trim()
          ? parsed.crawlerEndpoint.trim()
          : sessionCrawler.endpoint;
      const nextEncryptedCrawlerToken =
        typeof parsed.encryptedCrawlerToken === 'string' ? parsed.encryptedCrawlerToken : '';
      setCrawlerEndpoint(resolvedCrawlerEndpoint);
      crawlerEndpointRef.current = resolvedCrawlerEndpoint;
      setCrawlerToken(sessionCrawler.token);
      crawlerTokenRef.current = sessionCrawler.token;
      setEncryptedCrawlerToken(nextEncryptedCrawlerToken);
      encryptedCrawlerTokenRef.current = nextEncryptedCrawlerToken;
      if (resolvedCrawlerEndpoint && resolvedCrawlerEndpoint !== sessionCrawler.endpoint) {
        setSessionCrawlerConfig({ endpoint: resolvedCrawlerEndpoint });
      }

      const savedModel =
        parsed.modelName === 'gemini-1.5-flash' && savedProvider === 'gemini'
          ? defaultModel('gemini')
          : parsed.modelName || defaultModel(savedProvider);

      const prevSavedBaseUrl = (profiles.current[savedProvider]?.baseUrl || '').trim().replace(/\/+$/, '');
      const nextSavedBaseUrl = (parsed.baseUrl || '').trim().replace(/\/+$/, '');
      const endpointChanged = prevSavedBaseUrl !== nextSavedBaseUrl;
      const nextEncryptedKey = local ? '' : parsed.encryptedKey || '';
      const prevSavedEncryptedKey =
        savedProvider === prevProvider
          ? prevEncryptedKey
          : prevProfileEncryptedKeys[savedProvider] || '';
      const keyChanged = nextEncryptedKey !== prevSavedEncryptedKey || endpointChanged;
      const explicitSettingsUpdate = !preserveProviderIfRestored;

      // Never allow stale in-memory profile keys to survive clearing or switching endpoints in Global Settings.
      const resolvedMemoryKey = sessionKey
        ? sessionKey
        : local || keyChanged || explicitSettingsUpdate
        ? ''
        : profiles.current[savedProvider]?.apiKey || '';

      profiles.current[savedProvider] = {
        ...profiles.current[savedProvider],
        apiKey: resolvedMemoryKey,
        encryptedKey: nextEncryptedKey,
        baseUrl: parsed.baseUrl || '',
        modelName: savedModel,
        ...(parsed.timeoutSeconds !== undefined
          ? { timeoutSeconds: normalizeAITimeout(parsed.timeoutSeconds) }
          : {}),
      };

      if (preserveProviderIfRestored && restoredFromHistoryRef.current) {
        return;
      }

      if (sessionKey) {
        apiKeyRef.current = sessionKey;
        setApiKey(sessionKey);
        if (savedProvider !== prevProvider || endpointChanged) {
          setMasterPass('');
        }
      } else if (savedProvider !== prevProvider) {
        apiKeyRef.current = resolvedMemoryKey;
        setApiKey(resolvedMemoryKey);
        setMasterPass('');
      } else if (local || keyChanged || explicitSettingsUpdate) {
        apiKeyRef.current = '';
        setApiKey('');
        if (keyChanged) {
          setMasterPass('');
        }
      }

      providerRef.current = savedProvider;
      setProvider(savedProvider);
      encryptedKeyRef.current = nextEncryptedKey;
      setEncryptedKey(nextEncryptedKey);
      setBaseUrl(parsed.baseUrl || '');
      modelNameRef.current = savedModel;
      setModelName(savedModel);
    } catch {
      // Ignore malformed stored AI preferences.
    }
  }, []);

  // Load config on mount
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      syncConfigFromStorage(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [syncConfigFromStorage]);

  // Subscribe to global chat history toggle & global settings updates
  useEffect(() => {
    const unsubHistory = subscribeAiChatHistoryEnabled(enabled => {
      setGlobalHistoryEnabled(enabled);
      globalHistoryEnabledRef.current = enabled;
    });

    const onConfigUpdated = () => {
      if (savingLocalConfigRef.current) return;
      syncConfigFromStorage(false);
    };

    const onHistoryCleared = () => {
      setHistoryStorage(prev => ({ ...prev, totalBytes: 0 }));
      const nextId = createSessionUuid();
      sessionIdRef.current = nextId;
      setSessionId(nextId);
      sessionTitleRef.current = 'New conversation';
      setSessionTitle('New conversation');
      autoTitledRef.current = true;
      setAutoTitled(true);
      sessionPinnedRef.current = false;
      setSessionPinned(false);
      void refreshStorageStats();
    };

    window.addEventListener('vezquill:ai-config-updated', onConfigUpdated);
    window.addEventListener('vezquill:ai-history-cleared', onHistoryCleared);
    return () => {
      unsubHistory();
      window.removeEventListener('vezquill:ai-config-updated', onConfigUpdated);
      window.removeEventListener('vezquill:ai-history-cleared', onHistoryCleared);
    };
  }, [syncConfigFromStorage, refreshStorageStats]);

  // Auto-restore latest saved thread for this paper on open/reload
  useEffect(() => {
    userStartedNewChatRef.current = false;
    restoredFromHistoryRef.current = false;
    if (!projectId || resumeSessionId) return;
    if (!readAiChatHistoryEnabled() || temporaryModeRef.current) return;

    const controller = new AbortController();
    fetch(`/api/ai/history?projectId=${encodeURIComponent(projectId)}`, {
      signal: controller.signal,
    })
      .then(async res => {
        const data = await res.json();
        if (!res.ok || !data.ok) return null;
        if (typeof data.storageDir === 'string' || typeof data.totalBytes === 'number') {
          setHistoryStorage({
            storageDir: typeof data.storageDir === 'string' ? data.storageDir : '',
            totalBytes: typeof data.totalBytes === 'number' ? data.totalBytes : 0,
          });
        }
        const list = Array.isArray(data.sessions) ? data.sessions : [];
        if (!list.length) return null;
        const sortedByRecent = [...list].sort(
          (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
        );
        const latest = sortedByRecent[0];
        if (!latest?.id) return null;
        const detailRes = await fetch(`/api/ai/history/${encodeURIComponent(latest.id)}`, {
          signal: controller.signal,
        });
        const detail = await detailRes.json();
        if (!detailRes.ok || !detail.ok || !detail.session) return null;
        return detail.session as ChatHistorySession;
      })
      .then(session => {
        if (!session || controller.signal.aborted) return;
        if (userStartedNewChatRef.current || loadingRef.current) return;
        if (!messagesRef.current.every(m => m.id === 'welcome')) return;
        applyRestoredSession(session);
      })
      .catch(() => {
        // Ignore aborted or transient fetch errors on auto-restore.
      });

    return () => controller.abort();
  }, [projectId, resumeSessionId, applyRestoredSession]);

  // Resume specific session when requested externally (e.g. WorkspaceNavigator AI Chats tab)
  useEffect(() => {
    if (!resumeSessionId) {
      lastResumeSessionIdRef.current = null;
      return;
    }
    if (resumeSessionId === lastResumeSessionIdRef.current) return;
    lastResumeSessionIdRef.current = resumeSessionId;

    const controller = new AbortController();
    fetch(`/api/ai/history/${encodeURIComponent(resumeSessionId)}`, {
      signal: controller.signal,
    })
      .then(async res => {
        const data = await res.json();
        if (!res.ok || !data.ok || !data.session) return null;
        return data.session as ChatHistorySession;
      })
      .then(session => {
        if (!session || controller.signal.aborted) return;
        applyRestoredSession(session, { fromUserResume: true });
      })
      .catch(() => {});

    return () => controller.abort();
  }, [resumeSessionId, applyRestoredSession]);

  const attachImage = async (file?: File) => {
    if (!file || !imageAllowed || loading) return;
    const epoch = ++imageEpoch.current;
    setImagePreparing(true);
    setImageError('');
    try {
      const prepared = await prepareReferenceImage(file);
      if (epoch === imageEpoch.current) setImage(prepared);
    } catch (error) {
      if (epoch === imageEpoch.current) setImageError((error as Error).message);
    } finally {
      if (epoch === imageEpoch.current) setImagePreparing(false);
    }
  };

  const pasteImage = (event: React.ClipboardEvent<HTMLElement>) => {
    if (showSettings) return;
    const files = Array.from(event.clipboardData.items)
      .filter(item => item.kind === 'file')
      .map(item => item.getAsFile())
      .filter((file): file is File => Boolean(file));
    if (!files.length) return; // Leave ordinary text paste to the focused field.
    event.preventDefault();
    if (files.length !== 1 || !['image/png','image/jpeg','image/webp'].includes(files[0].type)) {
      setImageError('Paste one PNG, JPEG or WebP image. Other attachments are not supported.');
      return;
    }
    if (!imageAllowed) {
      setImageError(imageHint);
      return;
    }
    if (loading || imagePreparing) {
      setImageError('Wait for the current request or image preparation to finish.');
      return;
    }
    void attachImage(files[0]);
  };

  const changeProvider = (value: string) => {
    const next = value as AIConfig['provider'];
    if (next === provider) {
      if (next === 'lmstudio' || next === 'ollama') setRefreshModels(v => v + 1);
      return;
    }
    profiles.current[provider] = { apiKey, encryptedKey, baseUrl, modelName, timeoutSeconds };
    const profile = profiles.current[next] || {};
    const local = next === 'lmstudio' || next === 'ollama';
    const nextApiKey = local ? '' : profile.apiKey || '';
    const nextEncKey = local ? '' : profile.encryptedKey || '';
    const nextModel =
      next === 'gemini' && profile.modelName === 'gemini-1.5-flash'
        ? defaultModel(next)
        : profile.modelName || defaultModel(next);
    providerRef.current = next;
    setProvider(next);
    setMasterPass('');
    setSettingsMessage('');
    apiKeyRef.current = nextApiKey;
    setApiKey(nextApiKey);
    encryptedKeyRef.current = nextEncKey;
    setEncryptedKey(nextEncKey);
    const nextTimeout = normalizeAITimeout(profile.timeoutSeconds);
    setTimeoutSeconds(nextTimeout);
    setTimeoutInput(String(nextTimeout));
    setBaseUrl(profile.baseUrl || '');
    modelNameRef.current = nextModel;
    setModelName(nextModel);
    setModels([]);
    setModelsError('');
  };

  useEffect(() => {
    if (!isOpen || !isLocal) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setModelsLoading(true);
      setModelsError('');
      setModels([]);
      try {
        const query = new URLSearchParams({ provider, ...(baseUrl ? { baseUrl } : {}) });
        const response = await fetch(`/api/ai/local?${query}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not detect models.');
        if (controller.signal.aborted) return;
        setModels(data.models);
        setModelDetails(data.modelDetails || []);
        setModelName(current => preferredLocalModel(current, data.models, data.modelDetails));
        if (!data.models.length) {
          setModelsError('Server connected, but no chat models are available. Load a model and refresh.');
        }
      } catch (error) {
        if (!controller.signal.aborted) setModelsError((error as Error).message);
      } finally {
        if (!controller.signal.aborted) setModelsLoading(false);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, isLocal, provider, baseUrl, refreshModels]);

  const saveSettings = async () => {
    try {
      const parsedInput = timeoutInput.trim() === '' ? timeoutSeconds : Number(timeoutInput);
      const normalizedTimeout = normalizeAITimeout(parsedInput);
      setTimeoutSeconds(normalizedTimeout);
      setTimeoutInput(String(normalizedTimeout));
      let cipher = encryptedKey;
      if (isLocal) cipher = '';
      else if (apiKey) cipher = masterPass ? await encryptApiKey(apiKey, masterPass) : '';
      else if (cipher && masterPass && !cipher.startsWith('v3:')) {
        cipher = await encryptApiKey(await decryptApiKey(cipher, masterPass), masterPass);
      }
      let existingParsed: Record<string, unknown> = {};
      try {
        const existingRaw = readPreference('vezquill_ai_config');
        if (existingRaw) existingParsed = JSON.parse(existingRaw) as Record<string, unknown>;
      } catch {
        // Ignore malformed existing config
      }
      const trimmedCrawlerEndpoint = crawlerEndpoint.trim();
      let resolvedCrawlerToken = crawlerToken.trim();
      let nextCrawlerCipher = encryptedCrawlerToken;
      if (resolvedCrawlerToken) {
        nextCrawlerCipher = masterPass ? await encryptApiKey(resolvedCrawlerToken, masterPass) : '';
      } else if (nextCrawlerCipher && masterPass) {
        resolvedCrawlerToken = await decryptApiKey(nextCrawlerCipher, masterPass);
        if (!nextCrawlerCipher.startsWith('v3:')) {
          nextCrawlerCipher = await encryptApiKey(resolvedCrawlerToken, masterPass);
        }
      }
      setSessionCrawlerConfig({ endpoint: trimmedCrawlerEndpoint, token: resolvedCrawlerToken });
      setEncryptedCrawlerToken(nextCrawlerCipher);
      encryptedCrawlerTokenRef.current = nextCrawlerCipher;
      if (resolvedCrawlerToken) {
        setCrawlerToken(resolvedCrawlerToken);
        crawlerTokenRef.current = resolvedCrawlerToken;
      }

      // CRITICAL PRIVACY INVARIANT: never store plaintext apiKey, crawlerToken, or masterPass in localStorage.
      localStorage.setItem(
        'vezquill_ai_config',
        JSON.stringify({
          provider,
          encryptedKey: cipher,
          baseUrl,
          modelName,
          timeoutSeconds: normalizedTimeout,
          workerMode,
          ...(existingParsed.defaultSourceSharing ? { defaultSourceSharing: existingParsed.defaultSourceSharing } : {}),
          ...(trimmedCrawlerEndpoint ? { crawlerEndpoint: trimmedCrawlerEndpoint } : {}),
          ...(nextCrawlerCipher ? { encryptedCrawlerToken: nextCrawlerCipher } : {}),
        })
      );
      profiles.current[provider] = {
        apiKey: isLocal ? '' : apiKey,
        encryptedKey: cipher,
        baseUrl,
        modelName,
        timeoutSeconds: normalizedTimeout,
      };
      localStorage.setItem(
        'vezquill_ai_profiles',
        JSON.stringify(
          Object.fromEntries(
            Object.entries(profiles.current).map(([name, profile]) => [
              name,
              {
                encryptedKey: profile.encryptedKey || '',
                baseUrl: profile.baseUrl || '',
                modelName: profile.modelName || '',
                timeoutSeconds: profile.timeoutSeconds ?? normalizedTimeout,
              },
            ])
          )
        )
      );
      setMasterPass('');
      encryptedKeyRef.current = cipher;
      setEncryptedKey(cipher);
      setSettingsMessage(
        (apiKey || resolvedCrawlerToken) && !masterPass
          ? 'Credentials without a master password stay only in memory for this session.'
          : ''
      );
      setSettingsToast({ id: Date.now(), text: 'Settings saved' });
      savingLocalConfigRef.current = true;
      try {
        window.dispatchEvent(
          new CustomEvent('vezquill:ai-config-updated', {
            detail: { provider, baseUrl, modelName, timeoutSeconds: normalizedTimeout, crawlerEndpoint: trimmedCrawlerEndpoint },
          })
        );
      } finally {
        savingLocalConfigRef.current = false;
      }
      if (isLocal || !apiKey || masterPass) setShowSettings(false);
    } catch (err) {
      setSettingsMessage((err as Error).message);
    }
  };

  const handleTestCrawler = async () => {
    setCrawlerTesting(true);
    setCrawlerStatus('');
    try {
      let token = crawlerTokenRef.current.trim() || getSessionCrawlerConfig().token.trim();
      if (!token && encryptedCrawlerTokenRef.current && masterPassRef.current) {
        token = await decryptApiKey(encryptedCrawlerTokenRef.current, masterPassRef.current);
        setCrawlerToken(token);
        crawlerTokenRef.current = token;
      }
      const endpoint = crawlerEndpointRef.current.trim() || getSessionCrawlerConfig().endpoint.trim();
      setSessionCrawlerConfig({ endpoint, token });
      const res = await fetch('/api/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'crawler-check',
          crawler: { endpoint: endpoint || undefined, token: token || undefined },
        }),
      });
      const data = (await res.json()) as { ok?: boolean; ready?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not reach Crawl4AI bridge.');
      }
      if (data.ready) setPrivateCrawlInstalled(prev => prev || isManagedPrivateEndpoint(crawlerEndpointRef.current));
      setCrawlerStatus(
        data.ready
          ? 'Crawl4AI bridge connected and ready.'
          : 'Bridge reachable, but crawl4ai is not installed yet. See setup guide.'
      );
    } catch (err) {
      setCrawlerStatus((err as Error).message || 'Could not test Crawl4AI bridge.');
    } finally {
      setCrawlerTesting(false);
    }
  };

  const requestTarget = useCallback(
    (finalizePending = false, overrideSharing?: SourceSharing) => {
      const effectiveSharing = normalizeSourceSharing(overrideSharing ?? sourceSharing, 'auto');
      if (effectiveSharing === 'none') return null;
      const current = getEditTarget(finalizePending);
      if (!current) return null;
      if (effectiveSharing === 'document') {
        return { ...current, from: 0, to: current.document.length };
      }
      if (effectiveSharing === 'selection') {
        if (!selectedText || current.from >= current.to) return null;
        return current;
      }
      // Automatic: live selection only, never silently expand or reuse a stale range.
      if (selectedText && current.from < current.to) return current;
      return null;
    },
    [sourceSharing, getEditTarget, selectedText]
  );

  const runPrompt = useCallback(
    async (payload: RetryPayload, replaceMessageId?: string, baseMessagesSnapshot?: Message[]) => {
      const epoch = ++requestEpoch.current;
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      stoppedByUserRef.current = false;

      if (replaceMessageId) {
        const nextBase = (baseMessagesSnapshot ?? messagesRef.current).filter(
          m => m.id !== replaceMessageId
        );
        messagesRef.current = nextBase;
        setMessages(nextBase);
      }

      setLoading(true);
      setPromptsOpen(false);
      setContextSummaryOpen(false);
      const startedAt = Date.now();
      let partialReasoning = '';
      let partialContent = '';
      let collectedSources: AIWebSource[] = [];
      let collectedResearchNotice = '';
      let latestResearchProgress: ResearchProgressSnapshot | undefined;
      let latestCoverage: CoverageReport | undefined;
      setStreaming({
        stage: 'connecting',
        startedAt,
        elapsed: 0,
        reasoning: '',
        content: '',
        editSource: payload.editSource,
        mode: payload.mode,
      });

      const activeProvider = providerRef.current;
      const activeModel = modelNameRef.current;

      try {
        const config = await resolveAIConfig(
          activeProvider,
          {
            apiKey,
            encryptedKey,
            masterPass,
            baseUrl,
            modelName: activeModel,
            timeoutSeconds,
            workerMode: payload.workerMode ?? workerModeRef.current,
            longDocument: payload.longDocument,
          },
          decryptApiKey
        );

        let webResearch: AIWebResearchConfig | undefined;
        if (payload.webResearchEnabled) {
          if (activeProvider === 'lmstudio' || activeProvider === 'ollama') {
            let resolvedToken = crawlerTokenRef.current.trim() || getSessionCrawlerConfig().token.trim();
            if (!resolvedToken && encryptedCrawlerTokenRef.current && masterPassRef.current) {
              resolvedToken = await decryptApiKey(encryptedCrawlerTokenRef.current, masterPassRef.current);
              setCrawlerToken(resolvedToken);
              crawlerTokenRef.current = resolvedToken;
              setSessionCrawlerConfig({ token: resolvedToken });
            }
            const endpoint = crawlerEndpointRef.current.trim() || getSessionCrawlerConfig().endpoint.trim();
            webResearch = {
              enabled: true,
              ...(payload.crawlerUrls.length ? { urls: payload.crawlerUrls } : {}),
              crawler: {
                ...(endpoint ? { endpoint } : {}),
                ...(resolvedToken ? { token: resolvedToken } : {}),
              },
            };
          } else {
            webResearch = { enabled: true };
          }
        }

        const responseText = await streamAIPrompt(
          { ...config, ...(webResearch ? { webResearch } : {}) },
          payload.prompt,
          {
            selectedText: payload.resolvedScope === 'selection' ? payload.requestSelection : undefined,
            fullDocument: payload.resolvedScope === 'document' ? payload.requestSelection : undefined,
            activeFile: payload.resolvedScope === 'none' ? undefined : payload.requestFile,
            mode: payload.mode,
            ...(payload.mode === 'write' && payload.writeOptions ? { writeOptions: payload.writeOptions } : {}),
            suggestFollowUps: followUpSuggestionsEnabledRef.current,
            compilerErrors:
              payload.editSource && payload.includeDiagnostics ? payload.diagnosticsSnapshot : undefined,
          },
          payload.history,
          payload.requestImage ? [payload.requestImage] : [],
          event => {
            if (epoch !== requestEpoch.current) return;
            if (event.type === 'status') {
              setStreaming(current => (current ? { ...current, stage: event.stage } : null));
            } else if (event.type === 'reasoning') {
              partialReasoning += event.text;
              setStreaming(current =>
                current ? { ...current, stage: 'reasoning', reasoning: current.reasoning + event.text } : null
              );
            } else if (event.type === 'sources') {
              collectedSources = normalizeWebSources(event.sources);
              setStreaming(current => (current ? { ...current, sources: collectedSources } : null));
            } else if (event.type === 'research_status') {
              collectedResearchNotice = event.message;
              setStreaming(current => (current ? { ...current, researchNotice: event.message } : null));
            } else if (event.type === 'research_progress') {
              latestResearchProgress = event.progress;
              if (event.progress.coverage) latestCoverage = event.progress.coverage;
              setStreaming(current => (current ? { ...current, researchProgress: event.progress } : null));
            } else if (event.type === 'coverage') {
              latestCoverage = event.coverage;
              setStreaming(current => (current ? { ...current, coverage: event.coverage } : null));
            } else if (event.type === 'long_progress') {
              setStreaming(current => (current ? { ...current, longProgress: event.progress } : null));
            } else if (event.type === 'delta') {
              partialContent += event.text;
              setStreaming(current =>
                current ? { ...current, stage: 'generating', content: current.content + event.text } : null
              );
            }
          },
          controller.signal
        );
        if (epoch !== requestEpoch.current) return;

        const elapsedSeconds = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
        const parsedResponse = parseAssistantResponse(responseText, { mode: payload.mode });
        const proposal =
          payload.editSource && payload.target ? parseFocusedEdit(parsedResponse.visibleText, payload.target) : null;
        const hasDiffChange = Boolean(
          proposal &&
            payload.target &&
            proposal.code !== payload.target.document.slice(payload.target.from, payload.target.to)
        );
        const validFollowUps =
          !parsedResponse.followUpsMalformed && parsedResponse.followUps.length > 0
            ? parsedResponse.followUps
            : undefined;
        if (validFollowUps) {
          setLastValidFollowUps(validFollowUps);
        }
        const assistantMsg: Message = {
          id: (Date.now() + 1).toString(),
          sender: 'assistant',
          content: proposal ? proposal.summary : parsedResponse.visibleText,
          reasoning: partialReasoning || undefined,
          isAcademic: payload.academic,
          mode: payload.mode,
          ...(payload.mode === 'write' && payload.writeOptions ? { writeOptions: payload.writeOptions } : {}),
          ...(validFollowUps ? { followUps: validFollowUps } : {}),
          contextSnippet: payload.requestSelection || undefined,
          editTarget: payload.editSource ? payload.target || undefined : undefined,
          editOutcome: hasDiffChange ? 'proposed' : undefined,
          ...(collectedSources.length ? { sources: collectedSources } : {}),
          ...(collectedResearchNotice ? { researchNotice: collectedResearchNotice } : {}),
          ...(latestCoverage ? { coverage: latestCoverage } : {}),
          ...(latestResearchProgress
            ? {
                researchSummary: {
                  totalChunks: latestResearchProgress.totalChunks,
                  completedChunks: latestResearchProgress.completedChunks,
                  pendingChunks: latestResearchProgress.pendingChunks,
                  failedChunks: latestResearchProgress.failedChunks,
                  skippedChunks: latestResearchProgress.skippedChunks,
                  effectiveConcurrency: latestResearchProgress.effectiveConcurrency,
                  concurrencyReason: latestResearchProgress.concurrencyReason,
                  chunks: latestResearchProgress.chunks,
                },
              }
            : {}),
          elapsedSeconds,
          provider: activeProvider,
          model: activeModel || undefined,
          timestamp: new Date().toLocaleTimeString(),
        };

        setStreaming(null);
        const nextMessages = [...messagesRef.current, assistantMsg];
        messagesRef.current = nextMessages;
        setMessages(nextMessages);
        void persistSession(nextMessages);

        if (hasDiffChange && proposal && payload.target) {
          setSavedProposal({ messageId: assistantMsg.id, target: payload.target, code: proposal.code });
          onRequestDiff(payload.target, proposal.code);
          if (payload.includeDiagnostics) {
            setVerification('Testing the candidate with your selected engine…');
            try {
              const result = await verifyCandidate(payload.target, proposal.code);
              if (epoch === requestEpoch.current) setVerification(result.message);
            } catch (problem) {
              if (epoch === requestEpoch.current) setVerification((problem as Error).message);
            }
            if (epoch === requestEpoch.current) setIncludeDiagnostics(false);
          }
          if (!docked) onClose();
        }
      } catch (err) {
        if (epoch !== requestEpoch.current) return;
        setStreaming(null);
        const elapsedSeconds = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
        const classified = classifyAIError(
          err,
          timeoutSeconds,
          isLocal,
          stoppedByUserRef.current,
          activeProvider === 'lmstudio' ? 'LM Studio' : activeProvider === 'ollama' ? 'Ollama' : activeProvider
        );
        if (classified.kind === 'timeout' && isLocal) {
          classified.hint = partialContent || partialReasoning
            ? 'Generation started. Increase Request timeout or try a shorter selection.'
            : 'No output arrived. Check whether the model has finished loading before retrying.';
        }
        if (classified.kind === 'stopped') {
          const cleanPartial = stripStreamingFollowUpMarker(partialContent);
          const stoppedMsg: Message = {
            stopped: true,
            id: (Date.now() + 1).toString(),
            sender: 'assistant',
            content: cleanPartial
              ? `${cleanPartial}\n\n---\n*Generation stopped.*`
              : 'Generation stopped.',
            reasoning: partialReasoning || undefined,
            isAcademic: false,
            mode: payload.mode,
            elapsedSeconds,
            provider: activeProvider,
            model: activeModel || undefined,
            timestamp: new Date().toLocaleTimeString(),
            retryPayload: payload,
          };
          const nextMessages = [...messagesRef.current, stoppedMsg];
          messagesRef.current = nextMessages;
          setMessages(nextMessages);
          void persistSession(nextMessages);
        } else {
          const cleanPartial = stripStreamingFollowUpMarker(partialContent);
          const errMsg: Message = {
            error: true,
            id: (Date.now() + 1).toString(),
            sender: 'assistant',
            content: `${cleanPartial ? cleanPartial + '\n\n---\n' : ''}⚠️ Error: ${classified.message}${classified.hint ? `\n\n${classified.hint}` : ''}`,
            reasoning: partialReasoning || undefined,
            isAcademic: false,
            mode: payload.mode,
            elapsedSeconds,
            provider: activeProvider,
            model: activeModel || undefined,
            timestamp: new Date().toLocaleTimeString(),
            retryPayload: payload,
          };
          const nextMessages = [...messagesRef.current, errMsg];
          messagesRef.current = nextMessages;
          setMessages(nextMessages);
          void persistSession(nextMessages);
        }
      } finally {
        if (abortControllerRef.current === controller) abortControllerRef.current = null;
        if (epoch === requestEpoch.current) {
          setLoading(false);
          setStreaming(null);
        }
      }
    },
    [
      apiKey,
      encryptedKey,
      masterPass,
      baseUrl,
      timeoutSeconds,
      isLocal,
      persistSession,
      onRequestDiff,
      verifyCandidate,
      docked,
      onClose,
    ]
  );

  const handleSend = useCallback(
    async (
      overridePromptText?: string,
      overrideOpts?: {
        mode?: AIAssistantMode;
        editSource?: boolean;
        writeOptions?: AIWriteOptions;
        sourceSharing?: SourceSharing;
        includeDiagnostics?: boolean;
      }
    ) => {
      const trimmed = (overridePromptText ?? prompt).trim();
      const effectiveMode: AIAssistantMode =
        overrideOpts?.mode ??
        (overrideOpts?.editSource !== undefined
          ? overrideOpts.editSource
            ? 'edit'
            : 'ask'
          : mode);
      const effectiveEditSource = effectiveMode === 'edit';
      const effectiveWriteOptions =
        effectiveMode === 'write'
          ? normalizeWriteOptions(overrideOpts?.writeOptions ?? writeOptions)
          : undefined;
      const effectiveSourceSharing = normalizeSourceSharing(overrideOpts?.sourceSharing ?? sourceSharing, 'auto');
      const effectiveIncludeDiagnostics = overrideOpts?.includeDiagnostics ?? includeDiagnostics;

      if (!trimmed || loading || imagePreparing || (image && !imageAllowed)) return;
      if (isLocal && (modelsLoading || !models.includes(modelName))) {
        setSettingsMessage(modelsError || 'Select an available local model before sending.');
        setShowSettings(true);
        return;
      }

      const snap = getEditorSnapshot?.() ?? null;
      const targetDoc = snap ? snap.document : projectFiles[activeFile] || '';
      const hasHistoryMsgs = messagesRef.current.some(m => m.id !== 'welcome' && !m.error && !m.stopped);
      const liveSelText = snap ? snap.selectedText : selectedText;
      const liveSelRange = snap && snap.selectionFrom < snap.selectionTo
        ? { from: snap.selectionFrom, to: snap.selectionTo }
        : null;

      let resolved = resolveAssistantContext({
        mode: effectiveMode,
        sourceSharing: effectiveSourceSharing,
        projectId: snap?.projectId || projectId,
        activeFile: snap?.file || activeFile,
        documentText: targetDoc,
        selectedText: liveSelText,
        selectionRange: liveSelRange,
        fileReadOnly: snap?.readOnly,
        sourceChipCleared,
        confirmedScopeExpansion: false,
        includeHistory,
        hasHistory: hasHistoryMsgs,
        includeDiagnostics: effectiveIncludeDiagnostics,
        diagnostics,
        diagnosticsStale,
        webResearchEnabled,
        image,
        intent: 'send',
      });

      if (resolved.status === 'confirm-expand' && resolved.expandTo) {
        const expandChoice = await choose({
          title: 'Expand source context?',
          message: resolved.message || `Share the current ${resolved.expandTo} to propose an inline edit?`,
          choices: [
            { id: 'cancel', label: 'Cancel', variant: 'secondary' },
            {
              id: 'expand',
              label: resolved.expandTo === 'selection' ? 'Share selection' : 'Share active document',
              variant: 'primary',
            },
          ],
        });
        if (expandChoice !== 'expand') {
          setContextHint('');
          setSettingsMessage('Kept current scope — no source expanded or sent.');
          return;
        }
        resolved = resolveAssistantContext({
          mode: effectiveMode,
          sourceSharing: effectiveSourceSharing,
          projectId: snap?.projectId || projectId,
          activeFile: snap?.file || activeFile,
          documentText: targetDoc,
          selectedText: liveSelText,
          selectionRange: liveSelRange,
          fileReadOnly: snap?.readOnly,
          sourceChipCleared: false,
          confirmedScopeExpansion: true,
          includeHistory,
          hasHistory: hasHistoryMsgs,
          includeDiagnostics: effectiveIncludeDiagnostics,
          diagnostics,
          diagnosticsStale,
          webResearchEnabled,
          image,
          intent: 'send',
        });
      }

      if (resolved.status !== 'ready') {
        setSettingsMessage(resolved.message || 'Select valid source content before requesting an edit.');
        return;
      }

      setContextHint(resolved.hint || '');
      // Use the same authorized range as the outgoing payload, even after the editor loses focus.
      const target = resolved.editTarget;
      const requestSelection =
        resolved.resolvedScope === 'selection'
          ? resolved.selectedText || ''
          : resolved.resolvedScope === 'document'
          ? resolved.fullDocument || ''
          : '';
      const requestFile = resolved.activeFile || activeFile;
      const requestImage = image;
      const academic =
        isAcademicPrompt(trimmed) ||
        Boolean(requestSelection || requestImage) ||
        messagesRef.current.some(message => message.id !== 'welcome' && message.isAcademic);
      // Historical raw attachments are not reattached. Prior answers can still contain source text.
      const history: AIChatTurn[] = resolved.includeHistory
        ? messagesRef.current
            .filter(message => message.id !== 'welcome' && !message.error && !message.stopped)
            .map(message => ({ role: message.sender, content: message.content }))
        : [];

      const userMsg: Message = {
        id: Date.now().toString(),
        sender: 'user',
        content: trimmed,
        isAcademic: academic,
        mode: effectiveMode,
        ...(effectiveWriteOptions ? { writeOptions: effectiveWriteOptions } : {}),
        contextSnippet: requestSelection || undefined,
        editTarget: target || undefined,
        provider,
        model: modelName || undefined,
        timestamp: new Date().toLocaleTimeString(),
        image: requestImage || undefined,
      };

      const settingsUrls = webResearchEnabled
        ? crawlerUrlsText
            .split(/\r?\n/)
            .map(u => u.trim())
            .filter(Boolean)
        : [];
      const extractedPromptUrls: string[] = [];
      let skippedPromptUrls = 0;
      if (webResearchEnabled) {
        const rawMatches = trimmed.match(/https?:\/\/[^\s<>"{}|\\^`]+/gi) || [];
        for (const raw of rawMatches) {
          const cleaned = raw.replace(/[).,;:\]}>'"]+$/g, '');
          const safe = reviewURL(cleaned);
          if (safe) {
            extractedPromptUrls.push(safe);
          } else {
            skippedPromptUrls += 1;
          }
        }
      }
      const crawlerUrls = webResearchEnabled
        ? Array.from(new Set([...settingsUrls, ...extractedPromptUrls])).slice(0, 20)
        : [];
      if (webResearchEnabled && skippedPromptUrls > 0) {
        setSettingsToast({
          id: Date.now(),
          text: `Skipped ${skippedPromptUrls} non-HTTPS or private link${skippedPromptUrls === 1 ? '' : 's'} for security.`,
        });
      }

      const payload: RetryPayload = {
        prompt: trimmed,
        mode: effectiveMode,
        editSource: effectiveEditSource,
        ...(effectiveWriteOptions ? { writeOptions: effectiveWriteOptions } : {}),
        sourceSharing: effectiveSourceSharing,
        resolvedScope: resolved.resolvedScope,
        includeHistory: resolved.includeHistory,
        includeDiagnostics: resolved.includeDiagnostics,
        webResearchEnabled,
        longDocument: effectiveMode === 'write' && longDocument,
        workerMode: workerModeRef.current,
        crawlerUrls,
        requestSelection,
        requestFile,
        requestImage,
        target,
        academic,
        history,
        diagnosticsSnapshot: diagnostics,
        sourceChipCleared,
      };

      const nextMessages = [...messagesRef.current, userMsg];
      messagesRef.current = nextMessages;
      setMessages(nextMessages);
      setPrompt('');
      setPromptsOpen(false);
      setContextSummaryOpen(false);
      setImage(null);
      setSettingsMessage('');
      await runPrompt(payload);
    },
    [setShowSettings,
      prompt,
      mode,
      writeOptions,
      sourceSharing,
      includeDiagnostics,
      webResearchEnabled,
      crawlerUrlsText,
      loading,
      imagePreparing,
      image,
      imageAllowed,
      isLocal,
      modelsLoading,
      models,
      modelName,
      modelsError,
      getEditorSnapshot,
      projectFiles,
      projectId,
      sourceChipCleared,
      choose,
      selectedText,
      diagnosticsStale,
      diagnostics,
      activeFile,
      includeHistory,
      provider,
      longDocument,
      runPrompt,
    ]
  );

  const handleSendRef = useRef(handleSend);
  useEffect(() => {
    handleSendRef.current = handleSend;
  }, [handleSend]);
  const editSourceRef = useRef(editSource);
  useEffect(() => {
    editSourceRef.current = editSource;
  }, [editSource]);
  const sourceSharingRef = useRef(sourceSharing);
  useEffect(() => {
    sourceSharingRef.current = sourceSharing;
  }, [sourceSharing]);
  const includeDiagnosticsRef = useRef(includeDiagnostics);
  useEffect(() => {
    includeDiagnosticsRef.current = includeDiagnostics;
  }, [includeDiagnostics]);
  const selectedTextRef = useRef(selectedText);
  useEffect(() => {
    selectedTextRef.current = selectedText;
  }, [selectedText]);

  // External prompt triggers (e.g. Quick-AI pill, ProblemsPanel Fix with Assist, Editor context menu)
  const [appliedExternalPromptId, setAppliedExternalPromptId] = useState<number | null>(null);
  if (externalPrompt && externalPrompt.id !== appliedExternalPromptId) {
    setAppliedExternalPromptId(externalPrompt.id);
    setShowSettings(false);
    setSettingsMessage('');

    const nextMode: AIAssistantMode =
      externalPrompt.editSource === true
        ? 'edit'
        : externalPrompt.editSource === false
        ? 'ask'
        : mode;
    const nextEditSource = nextMode === 'edit';
    const nextSourceSharing =
      externalPrompt.sourceSharing ??
      (nextEditSource && sourceSharing === 'none'
        ? selectedText
          ? 'selection'
          : 'document'
        : sourceSharing);
    const nextIncludeDiagnostics = externalPrompt.includeDiagnostics ?? includeDiagnostics;

    setMode(nextMode);
    setSourceSharing(nextSourceSharing);
    setIncludeDiagnostics(nextIncludeDiagnostics);
    setPrompt(externalPrompt.prompt);
  }

  const handledExternalActionIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isOpen || !externalPrompt || externalPrompt.id === handledExternalActionIdRef.current) {
      return;
    }
    handledExternalActionIdRef.current = externalPrompt.id;
    if (externalPrompt.autoSend) {
      const nextMode: AIAssistantMode =
        externalPrompt.editSource === true
          ? 'edit'
          : externalPrompt.editSource === false
          ? 'ask'
          : modeRef.current;
      const nextEditSource = nextMode === 'edit';
      const currentSharing = sourceSharingRef.current;
      const nextSourceSharing =
        externalPrompt.sourceSharing ??
        (nextEditSource && currentSharing === 'none'
          ? selectedTextRef.current
            ? 'selection'
            : 'document'
          : currentSharing);
      const nextIncludeDiagnostics =
        externalPrompt.includeDiagnostics ?? includeDiagnosticsRef.current;
      void handleSendRef.current(externalPrompt.prompt, {
        mode: nextMode,
        editSource: nextEditSource,
        sourceSharing: nextSourceSharing,
        includeDiagnostics: nextIncludeDiagnostics,
      });
    } else if (!showSettings) {
      composerInput.current?.focus();
    }
  }, [isOpen, externalPrompt, showSettings]);

  const handleStop = () => {
    if (!loading) return;
    stoppedByUserRef.current = true;
    abortControllerRef.current?.abort();
  };

  const handleCodeBlockAction = useCallback(
    async (req: CodeBlockActionRequest, messageSourceFile?: string, incomplete = false) => {
      if (!onApplyCodeBlock) return;
      const snap = getEditorSnapshot?.();
      const result = await onApplyCodeBlock({
        action: req.action,
        code: req.code,
        language: req.language,
        sourceFile: messageSourceFile || activeFile,
        sourceProjectId: snap?.projectId || projectId,
        expectedRevision: snap?.revision,
        expectedDocument: snap?.document,
        selectionFrom: snap?.selectionFrom,
        selectionTo: snap?.selectionTo,
        incomplete,
      });
      if (result?.message) {
        setSettingsToast({ id: Date.now(), text: result.message });
      }
    },
    [onApplyCodeBlock, getEditorSnapshot, activeFile, projectId]
  );

  const handleRetry = useCallback(
    async (msg: Message) => {
      if (loadingRef.current || !msg.retryPayload) return;
      const retrySrc = msg.retryPayload;
      const snap = getEditorSnapshot?.() ?? null;
      const targetDoc = snap ? snap.document : projectFiles[activeFile] || '';
      const liveSelText = snap ? snap.selectedText : selectedText;
      const liveSelRange = snap && snap.selectionFrom < snap.selectionTo
        ? { from: snap.selectionFrom, to: snap.selectionTo }
        : null;
      const resolved = resolveAssistantContext({
        mode: retrySrc.mode ?? (retrySrc.editSource ? 'edit' : 'ask'),
        sourceSharing: normalizeSourceSharing(retrySrc.sourceSharing, 'auto'),
        projectId: snap?.projectId || projectId,
        activeFile: snap?.file || activeFile,
        documentText: targetDoc,
        selectedText: liveSelText,
        selectionRange: liveSelRange,
        fileReadOnly: snap?.readOnly,
        sourceChipCleared: retrySrc.sourceChipCleared,
        confirmedScopeExpansion: retrySrc.editSource && retrySrc.resolvedScope !== 'none',
        includeHistory: retrySrc.includeHistory,
        hasHistory: retrySrc.history.length > 0,
        includeDiagnostics: retrySrc.includeDiagnostics,
        diagnostics: retrySrc.diagnosticsSnapshot,
        diagnosticsStale,
        webResearchEnabled: retrySrc.webResearchEnabled,
        image: retrySrc.requestImage,
        intent: 'send',
      });
      if (resolved.status !== 'ready') {
        setSettingsMessage(resolved.message || 'Source changed since the original attempt. Update selection before retrying.');
        return;
      }
      const nextPayload: RetryPayload = {
        ...retrySrc,
        resolvedScope: resolved.resolvedScope,
        requestSelection:
          resolved.resolvedScope === 'selection'
            ? resolved.selectedText || ''
            : resolved.resolvedScope === 'document'
            ? resolved.fullDocument || ''
            : '',
        requestFile: resolved.activeFile || activeFile,
        target: resolved.editTarget,
        includeHistory: resolved.includeHistory,
        includeDiagnostics: resolved.includeDiagnostics,
      };
      await runPrompt(nextPayload, msg.id);
    },
    [runPrompt, getEditorSnapshot, projectFiles, activeFile, selectedText, projectId, diagnosticsStale]
  );

  const handleCopy = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(current => (current === id ? null : current)), 2000);
    } catch {
      showContextMenuToast('Use Ctrl+C / Cmd+C or allow clipboard permission');
    }
  }, [showContextMenuToast]);

  const handleReviewWriteOutput = useCallback(
    (latexCode: string) => {
      const rawTarget = getEditTarget(false);
      if (!rawTarget) {
        setSettingsMessage('Open a source file in the editor before reviewing generated LaTeX.');
        return;
      }
      const target: AIEditTarget =
        selectedText && rawTarget.from < rawTarget.to
          ? rawTarget
          : { ...rawTarget, from: 0, to: rawTarget.document.length };
      onRequestDiff(target, latexCode);
      if (!docked) onClose();
    },
    [getEditTarget, selectedText, onRequestDiff, docked, onClose]
  );

  const handleNewChat = () => {
    requestEpoch.current++;
    imageEpoch.current++;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setLoading(false);
    setStreaming(null);

    const shouldPersist =
      globalHistoryEnabledRef.current &&
      !temporaryModeRef.current &&
      messagesRef.current.some(m => m.id !== 'welcome');
    const snapshotMessages = shouldPersist ? [...messagesRef.current] : null;
    const snapshotMeta = shouldPersist
      ? {
          id: sessionIdRef.current,
          title: sessionTitleRef.current,
          autoTitled: autoTitledRef.current,
          pinned: sessionPinnedRef.current,
          provider: providerRef.current,
          model: modelNameRef.current,
        }
      : null;

    userStartedNewChatRef.current = true;
    const freshId = createSessionUuid();
    sessionIdRef.current = freshId;
    setSessionId(freshId);
    sessionTitleRef.current = 'New conversation';
    setSessionTitle('New conversation');
    autoTitledRef.current = true;
    setAutoTitled(true);
    sessionPinnedRef.current = false;
    setSessionPinned(false);

    const welcome = [createWelcomeMessage()];
    conversations.current[scopeRef.current] = welcome;
    messagesRef.current = welcome;
    setMessages(welcome);
    setImage(null);
    setImageError('');
    setImagePreparing(false);
    setPrompt('');
    setPromptsOpen(false);
    setContextSummaryOpen(false);
    setLastValidFollowUps([]);
    writeOptionsDirtyRef.current = false;
    setVerification('');
    setSavedProposal(null);
    setSettingsMessage('');
    if (!showSettings) {
      requestAnimationFrame(() => composerInput.current?.focus());
    }

    if (snapshotMessages && snapshotMeta) {
      void persistSession(snapshotMessages, snapshotMeta);
    }
  };

  const handleToggleMode = () => {
    if (!globalHistoryEnabled) {
      if (onOpenGlobalSettings) {
        onOpenGlobalSettings('ai');
      } else {
        setShowSettings(true);
      }
      return;
    }
    const nextTemp = !temporaryMode;
    setTemporaryMode(nextTemp);
    temporaryModeRef.current = nextTemp;
    if (!nextTemp && messagesRef.current.some(m => m.id !== 'welcome')) {
      void persistSession(messagesRef.current, { forceSave: true });
    }
  };

  const handleClearAllHistory = async () => {
    if (historyBusy) return;
    const confirmed = await ask({
      title: 'Delete all chat history?',
      message:
        'Permanently delete every locally saved Vezquill Assist conversation across all papers? This cannot be undone.',
      confirmLabel: 'Delete all history',
    });
    if (!confirmed) return;

    setHistoryBusy(true);
    setSettingsMessage('');
    try {
      const response = await fetch('/api/ai/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear-all', confirm: true }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Could not clear chat history.');
      }
      setHistoryStorage({
        storageDir: typeof data.storageDir === 'string' ? data.storageDir : historyStorage.storageDir,
        totalBytes: typeof data.totalBytes === 'number' ? data.totalBytes : 0,
      });
      const freshId = createSessionUuid();
      sessionIdRef.current = freshId;
      setSessionId(freshId);
      sessionTitleRef.current = 'New conversation';
      setSessionTitle('New conversation');
      autoTitledRef.current = true;
      setAutoTitled(true);
      sessionPinnedRef.current = false;
      setSessionPinned(false);
      setSettingsToast({ id: Date.now(), text: 'All chat history deleted' });
      window.dispatchEvent(new Event('vezquill:ai-history-cleared'));
      onHistoryChanged?.();
    } catch (err) {
      setSettingsMessage((err as Error).message);
    } finally {
      setHistoryBusy(false);
    }
  };

  // Register right-click context menu zone for 'chat'
  useContextMenuZone('chat', info => {
    const bubble = info.target?.closest<HTMLElement>('[data-chat-msg-id]');
    if (!bubble) return null;

    const msgId = bubble.getAttribute('data-chat-msg-id') || '';
    const msgContent = bubble.getAttribute('data-chat-msg-content') || '';
    const retryable = bubble.getAttribute('data-chat-retryable') === 'true';
    const msg = messagesRef.current.find(m => m.id === msgId);
    if (!msg && !msgContent) return null;

    const items = [
      {
        id: 'chat-copy-message',
        label: 'Copy message',
        disabled: !msgContent,
        onSelect: () => handleCopy(msgId, msgContent),
      },
      {
        id: 'chat-copy-selection',
        label: 'Copy selected text',
        disabled: !info.selectedText,
        onSelect: async () => {
          if (!info.selectedText) return;
          try {
            await navigator.clipboard.writeText(info.selectedText);
          } catch {
            showContextMenuToast('Use Ctrl+C / Cmd+C or allow clipboard permission');
          }
        },
      },
    ];

    if (retryable && msg?.retryPayload && !loadingRef.current) {
      items.push({
        id: 'chat-retry-turn',
        label: 'Retry turn',
        disabled: false,
        onSelect: () => handleRetry(msg),
      });
    }

    items.push({
      id: 'chat-insert-quote',
      label: 'Insert quote into Assist',
      disabled: !(info.selectedText || msgContent),
      onSelect: async () => {
        const source = (info.selectedText || msgContent).trim();
        if (!source) return;
        const quoted = source
          .split('\n')
          .map(line => `> ${line}`)
          .join('\n');
        setShowSettings(false);
        setPrompt(prev => (prev.trim() ? `${prev.trimEnd()}\n\n${quoted}\n\n` : `${quoted}\n\n`));
        requestAnimationFrame(() => composerInput.current?.focus());
      },
    });

    return items;
  });

  if (!isOpen) return null;

  const stageLabel =
    streaming?.stage === 'connecting' && isLocal
      ? modelDetails.find(item => item.id === modelName)?.loaded === false
        ? 'Waiting for model load and first response...'
        : 'Waiting for first response...'
      : streaming?.stage === 'reasoning'
      ? 'Reasoning…'
      : streaming?.stage === 'generating'
      ? 'Generating…'
      : 'Connecting…';

  const effectiveSaved = globalHistoryEnabled && !temporaryMode;

  return (
    <section
      id="vezquill-assist-panel"
      className="assist-panel"
      aria-label="Vezquill Assist"
      onPaste={pasteImage}
      onKeyDown={event => {
        if ((event.target as HTMLElement).closest('dialog, .chat-history-panel, .paper-review-panel')) {
          event.stopPropagation();
          return;
        }
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        if ((event.target as HTMLElement).closest('.custom-select')?.querySelector('[aria-expanded="true"]')) {
          return;
        }
        if (showSettings) {
          event.preventDefault();
          setShowSettings(false);
          return;
        }
        event.preventDefault();
        onClose();
      }}
    >
      {dialog}
      {settingsToast && (
        <div className="assist-settings-toast" role="status">
          <Check size={14} />
          {settingsToast.text}
        </div>
      )}

      {/* Header */}
      <div className="assistant-header flex items-center justify-between px-3 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
          <div className="assist-avatar-badge">
            <Mascot size={20} />
          </div>
          <div className="assistant-brand-copy min-w-0 flex-1 overflow-hidden">
            <span className="text-sm font-bold text-white" title="Vezquill Assist">Assist</span>
            <span className="badge-emerald">{provider.toUpperCase()}</span>
          </div>
        </div>

        <div className="assist-header-controls">
          {showSettings ? (
            <button
              type="button"
              className="btn-secondary assistant-back-button"
              onClick={() => setShowSettings(false)}
            >
              <ArrowLeft size={14} />
              Back to chat
            </button>
          ) : (
            <>
              <button type="button" className="btn-icon" title="AI settings" aria-label="Assistant settings" onClick={() => setShowSettings(true)}><Settings size={16} /></button>
              <button
                type="button"
                className="assist-new-chat-btn"
                title="Start a new chat"
                aria-label="New chat"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  handleNewChat();
                }}
              >
                <Plus size={13} aria-hidden="true" />
                <span>New chat</span>
              </button>
              <div className="assist-more-menu-wrap" ref={headerMenuRef}>
                <button
                  type="button"
                  className="btn-icon"
                  title="Chat options, history & settings"
                  aria-label="Assistant menu"
                  aria-haspopup="menu"
                  aria-expanded={headerMenuOpen}
                  onClick={() => setHeaderMenuOpen(v => !v)}
                >
                  <MoreHorizontal size={16} />
                </button>
                {headerMenuOpen && (
                  <div className="assist-header-menu" role="menu" aria-label="Assistant options">
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={globalHistoryEnabled && effectiveSaved}
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        handleToggleMode();
                      }}
                    >
                      <Bookmark size={14} aria-hidden="true" />
                      <span>Save this chat</span>
                      <span className="assist-menu-tag">
                        {!globalHistoryEnabled ? 'Off' : effectiveSaved ? 'Saved' : 'Temp'}
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setHistoryModalOpen(true);
                      }}
                    >
                      <History size={14} aria-hidden="true" />
                      <span>Chat history</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setReviewStarted(true);
                        setReviewOpen(true);
                      }}
                    >
                      <BookOpen size={14} aria-hidden="true" />
                      <span>Paper review</span>
                    </button>

                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  onClose();
                }}
                className="btn-icon hover:text-rose-400"
                aria-label="Close Drawer"
                title="Close Drawer"
              >
                <X size={17} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Settings Modal / Overlay inside drawer */}
      {showSettings ? (
        <div className="assist-settings flex-1 overflow-y-auto p-3.5 flex flex-col gap-3 text-xs">
          <div className="vq-assist-settings-head">
            <span className="studio-eyebrow">CONFIGURATION / PROVIDER</span>
            <span className="vq-assist-settings-title">Assistant settings</span>
          </div>

          <div id="assist-sharing-options" className="assist-context-controls">
            <Dropdown
              label="Source context"
              value={sourceSharing}
              options={[
                {
                  value: 'auto',
                  label: 'Automatic',
                  detail: 'Live selection in Ask; selection or active document in Edit',
                },
                { value: 'none', label: 'No source', detail: 'Only your message and enabled recent chat' },
                {
                  value: 'selection',
                  label: 'Selection',
                  detail: 'Currently selected text only (never reuses stale ranges)',
                },
                {
                  value: 'document',
                  label: 'Active document',
                  detail: 'Share the active file; never other project files',
                },
              ]}
              onChange={value => {
                setSourceSharing(normalizeSourceSharing(value, 'auto'));
                setSourceChipCleared(false);
                setContextHint('');
                setShowSourcePreview(false);
                setSettingsMessage('');
              }}
            />
            <Checkbox checked={includeHistory} onChange={setIncludeHistory}>
              Include recent chat
            </Checkbox>
            <small>Recent replies may contain previously shared source. Images are not resent.</small>
            {sourceSharing !== 'none' && (
              <button
                type="button"
                className="assist-source-preview-toggle"
                onClick={() => {
                  setShowSourcePreview(value => {
                    const next = !value;
                    if (next) {
                      setSourcePreviewText(
                        sharedSource(sourceSharing, selectedText, requestTarget()) || 'No source selected.'
                      );
                    }
                    return next;
                  });
                }}
                aria-expanded={showSourcePreview}
              >
                {showSourcePreview ? 'Hide' : 'Preview'} source to share
              </button>
            )}
            {showSourcePreview && (
              <pre className="assist-source-preview">
                {sourcePreviewText || 'No source selected.'}
              </pre>
            )}
          </div>

          {(diagnostics || includeDiagnostics) && (
            <details className="repair-controls">
              <summary>Compiler repair pipeline</summary>
              <p>
                Approve the displayed errors and source, then send an Edit request. The proposed candidate is
                test-compiled without replacing your PDF.
              </p>
              <pre>{diagnostics || 'No current compiler errors.'}</pre>
              <Checkbox checked={includeDiagnostics} onChange={setIncludeDiagnostics}>
                Include these compiler errors
              </Checkbox>
              <button
                type="button"
                className="btn-secondary"
                disabled={!diagnostics || diagnosticsStale || loading}
                onClick={() => {
                  setMode('edit');
                  setSourceSharing('document');
                  setIncludeDiagnostics(true);
                  setShowSettings(false);
                  setPrompt('Fix the approved compiler errors with focused changes only. Preserve unrelated source.');
                }}
              >
                Prepare focused repair
              </button>
              {diagnosticsStale && <p>Source changed. Recompile before using these errors.</p>}
            </details>
          )}

          <div className="vq-assist-card">
            <Dropdown label="Provider" value={provider} options={providerOptions} onChange={changeProvider} />

          {(provider === 'gemini' || provider === 'openai') && (
            <label className="flex flex-col gap-1">
              <span className="text-slate-300 font-semibold">API Key</span>
              <input
                id="assist-api-key"
                name="apiKey"
                type="password"
                placeholder="Enter API Key..."
                value={apiKey}
                onChange={e => {
                  apiKeyRef.current = e.target.value;
                  setApiKey(e.target.value);
                }}
                className="input-dark"
              />
            </label>
          )}

          {(provider === 'ollama' || provider === 'lmstudio' || provider === 'openai') && (
            <label className="flex flex-col gap-1">
              <span className="text-slate-300 font-semibold">Base URL / Endpoint</span>
              <input
                id="assist-base-url"
                name="baseUrl"
                type="text"
                placeholder={
                  provider === 'ollama'
                    ? 'http://localhost:11434'
                    : provider === 'lmstudio'
                    ? 'http://localhost:1234/v1'
                    : 'https://api.openai.com/v1'
                }
                value={baseUrl}
                onChange={e => setBaseUrl(e.target.value)}
                className="input-dark font-mono text-[11px]"
              />
            </label>
          )}

          {isLocal ? (
            <div className="local-model-settings">
              <Dropdown
                label="Local model"
                value={modelName}
                options={models.map(model => {
                  const detail = modelDetails.find(item => item.id === model);
                  return {
                    value: model,
                    label: detail?.label || model,
                    capability: detail?.vision || 'unknown',
                    detail: `${model} · ${detail?.loaded ? 'Loaded' : 'Available on this computer'}`,
                  };
                })}
                onChange={setModelName}
                disabled={modelsLoading || !models.length}
                placeholder={modelsLoading ? 'Detecting models…' : models.length ? 'Choose a model' : 'No models detected'}
              />
              <div className="local-model-status">
                <span role="status">
                  {modelsLoading
                    ? 'Connecting to your local server…'
                    : modelsError || `${models.length} chat ${models.length === 1 ? 'model' : 'models'} detected`}
                </span>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setRefreshModels(value => value + 1)}
                  disabled={modelsLoading}
                >
                  Refresh
                </button>
              </div>
            </div>
          ) : (
            <label className="flex flex-col gap-1">
              <span className="text-slate-300 font-semibold">Model Name</span>
              <input
                id="assist-model-name"
                name="modelName"
                type="text"
                placeholder={provider === 'gemini' ? 'gemini-3.8-flash' : 'model-id'}
                value={modelName}
                onChange={e => setModelName(e.target.value)}
                className="input-dark font-mono text-[11px]"
              />
            </label>
          )}
          </div>

          <div className="assist-timeout-settings">
            <div className="flex items-center justify-between">
              <span className="text-slate-300 font-semibold">Request timeout</span>
              <span className="text-slate-400">{formatAITimeout(timeoutSeconds)}</span>
            </div>
            <div className="assist-timeout-presets" role="group" aria-label="Timeout presets">
              {timeoutPresets.map(preset => (
                <button
                  key={preset.value}
                  type="button"
                  className="assist-timeout-preset"
                  aria-pressed={timeoutSeconds === preset.value}
                  onClick={() => {
                    setTimeoutSeconds(preset.value);
                    setTimeoutInput(String(preset.value));
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-slate-400">Custom seconds (30–3600, or 0 for no limit)</span>
              <NumberStepper
                ariaLabel="Request timeout in seconds"
                min={0}
                max={3600}
                step={30}
                inputStep={1}
                defaultValue={DEFAULT_AI_TIMEOUT_SECONDS}
                value={timeoutInput}
                inputClassName="input-dark"
                onChange={raw => {
                  setTimeoutInput(raw);
                  if (raw.trim() === '') return;
                  const val = Number(raw);
                  if (Number.isFinite(val) && val >= 0) setTimeoutSeconds(Math.min(3600, Math.round(val)));
                }}
                onBlur={() => {
                  const normalized = normalizeAITimeout(
                    timeoutInput.trim() === '' ? timeoutSeconds : Number(timeoutInput)
                  );
                  setTimeoutSeconds(normalized);
                  setTimeoutInput(String(normalized));
                }}
              />
            </div>
            <small className="text-slate-400">Default 10 min (600 s). Shared across Vezquill Assist and Paper Review.</small>
          </div>

          <div className="vq-assist-card">
            <Dropdown
              label="Research workers"
              value={workerMode}
              options={workerConcurrencyOptions}
              onChange={value => {
                const next = normalizeWorkerConcurrencyMode(value);
                setWorkerMode(next);
                workerModeRef.current = next;
              }}
            />
            <small className="text-slate-400">
              Controls parallel passage reading when sources exceed model context. Backs off under memory, active chat, or rate pressure without changing your model.
            </small>
          </div>

          <div className="assist-history-settings-box">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-slate-200 font-semibold">Web research (Crawl4AI)</span>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setCrawlGuideOpen(true)}
              >
                <BookOpen size={13} aria-hidden="true" />
                Crawl4AI setup guide
              </button>
            </div>
            <span className="text-slate-400">
              {isLocal
                ? 'Local models search public web/academic sources through your loopback Crawl4AI bridge. Shares endpoint & token with Settings.'
                : 'Cloud providers (Gemini / OpenAI) use native web search when Web research is toggled on in chat.'}
            </span>
            {isLocal && (
              <>
                <label className="flex flex-col gap-1">
                  <span className="text-slate-300 font-semibold">Crawler bridge endpoint</span>
                  <input
                    id="assist-crawler-endpoint"
                    name="crawlerEndpoint"
                    type="text"
                    className="input-dark font-mono text-[11px]"
                    placeholder="http://127.0.0.1:8769"
                    value={crawlerEndpoint}
                    onChange={e => {
                      setCrawlerEndpoint(e.target.value);
                      crawlerEndpointRef.current = e.target.value;
                      setSessionCrawlerConfig({ endpoint: e.target.value.trim() });
                    }}
                  />
                </label>
                <div className="flex flex-col gap-1">
                  <label htmlFor="assist-crawler-token" className="text-slate-300 font-semibold">Crawler access token</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="assist-crawler-token"
                      name="crawlerToken"
                      type={showCrawlerToken ? 'text' : 'password'}
                      autoComplete="off"
                      className="input-dark flex-1 min-w-0 font-mono text-[11px]"
                      placeholder={
                        encryptedCrawlerToken
                          ? 'Encrypted token saved — enter token or unlock below'
                          : 'VEZQUILL_CRAWL_TOKEN or CRAWL4AI_API_TOKEN'
                      }
                      value={crawlerToken}
                      onChange={e => {
                        setCrawlerToken(e.target.value);
                        crawlerTokenRef.current = e.target.value;
                        setSessionCrawlerConfig({ token: e.target.value.trim() });
                      }}
                    />
                    <button
                      type="button"
                      className="btn-icon shrink-0"
                      aria-label={showCrawlerToken ? 'Hide crawler token' : 'Show crawler token'}
                      title={showCrawlerToken ? 'Hide token' : 'Show token'}
                      onClick={() => setShowCrawlerToken(v => !v)}
                    >
                      {showCrawlerToken ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                    <button
                      type="button"
                      className="btn-icon shrink-0"
                      aria-label="Copy crawler token"
                      title="Copy crawler token"
                      disabled={!crawlerToken.trim()}
                      onClick={() => {
                        if (!crawlerToken.trim()) return;
                        void navigator.clipboard?.writeText(crawlerToken.trim());
                        setCopiedCrawlerToken(true);
                        setTimeout(() => setCopiedCrawlerToken(false), 1800);
                      }}
                    >
                      {copiedCrawlerToken ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                    {privateCrawlInstalled && isManagedPrivateEndpoint(crawlerEndpoint) ? (
                      <button
                        type="button"
                        className="btn-secondary shrink-0"
                        disabled={crawlerRotating}
                        title="Generate a new token and restart the private Crawl4AI bridge with it"
                        onClick={() => {
                          void (async () => {
                            setCrawlerRotating(true);
                            setCrawlerStatus('Rotating token & restarting private bridge…');
                            try {
                              const nextToken = generateCrawlerToken();
                              const res = await fetch('/api/crawl4ai', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ action: 'start-bridge', token: nextToken }),
                              });
                              const data = (await res.json()) as { ok?: boolean; endpoint?: string; token?: string; error?: string };
                              if (!res.ok || !data.ok || !data.endpoint || !data.token) {
                                throw new Error(data.error || 'Could not restart bridge with the rotated token.');
                              }
                              setCrawlerEndpoint(data.endpoint);
                              crawlerEndpointRef.current = data.endpoint;
                              setCrawlerToken(data.token);
                              crawlerTokenRef.current = data.token;
                              setShowCrawlerToken(true);
                              setSessionCrawlerConfig({ endpoint: data.endpoint, token: data.token });
                              setCrawlerStatus('Rotated token and restarted private Crawl4AI bridge.');
                            } catch (err) {
                              setCrawlerStatus((err as Error).message || 'Could not rotate token.');
                            } finally {
                              setCrawlerRotating(false);
                            }
                          })();
                        }}
                      >
                        {crawlerRotating ? 'Rotating…' : 'Rotate'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary shrink-0"
                        title="Generate a random 32-character token for your custom or Docker Crawl4AI bridge"
                        onClick={() => {
                          const generated = generateCrawlerToken();
                          setCrawlerToken(generated);
                          crawlerTokenRef.current = generated;
                          setShowCrawlerToken(true);
                          setSessionCrawlerConfig({ endpoint: crawlerEndpointRef.current.trim(), token: generated });
                          setCrawlerStatus('Generated a new 32-char token for this custom/Docker endpoint. Restart your container or bridge with this same token.');
                        }}
                      >
                        Generate
                      </button>
                    )}
                  </div>
                  {privateCrawlInstalled && isManagedPrivateEndpoint(crawlerEndpoint) && (
                    <span className="text-[11px] text-slate-400">
                      Managed private bridge (:8769) — rotating automatically restarts the bridge.
                    </span>
                  )}
                </div>
                <label className="flex flex-col gap-1">
                  <span className="text-slate-300 font-semibold">Optional source URLs (one per line, up to 20)</span>
                  <textarea
                    id="assist-crawler-urls"
                    name="crawlerUrls"
                    rows={4}
                    className="input-dark assist-urls-textarea"
                    placeholder="Leave blank for automatic query discovery, or paste public HTTPS URLs…"
                    value={crawlerUrlsText}
                    onChange={e => setCrawlerUrlsText(e.target.value)}
                  />
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={crawlerTesting}
                    onClick={() => void handleTestCrawler()}
                  >
                    {crawlerTesting ? 'Testing bridge…' : 'Test bridge'}
                  </button>
                  {crawlerStatus && (
                    <span className="text-slate-300" role="status">{crawlerStatus}</span>
                  )}
                </div>
              </>
            )}
          </div>

          {(!isLocal || Boolean(encryptedCrawlerToken || crawlerToken.trim())) && (
            <div className="vq-assist-card">
              <label htmlFor="assist-master-password" className="flex flex-col gap-1.5">
                <span className="text-slate-300 font-semibold">Master password</span>
                <input
                  id="assist-master-password"
                  name="masterPassword"
                  type="password"
                  autoComplete="off"
                  className="input-dark"
                  value={masterPass}
                  onChange={e => setMasterPass(e.target.value)}
                  placeholder={
                    encryptedKey || encryptedCrawlerToken
                      ? 'Unlock your saved credentials'
                      : 'Optional: encrypt saved key or crawler token'
                  }
                />
                <span className="text-[11px] text-slate-400 leading-relaxed">
                  Never stored. Without a password, new secrets stay only in this tab.
                </span>
              </label>
            </div>
          )}

          <div className="assist-history-settings-box">
            <Checkbox
              checked={globalHistoryEnabled}
              onChange={checked => {
                const next = writeAiChatHistoryEnabled(checked);
                setGlobalHistoryEnabled(next);
                globalHistoryEnabledRef.current = next;
              }}
            >
              Save chat history locally
            </Checkbox>
            <div className="assist-history-storage-meta">
              {historyStorage.storageDir
                ? `Path: ${historyStorage.storageDir} (${formatBytes(historyStorage.totalBytes)})`
                : `Size: ${formatBytes(historyStorage.totalBytes)} · Stored outside project workspaces`}
            </div>
            <div className="assist-history-settings-actions">
              <button
                type="button"
                className="btn-secondary is-danger"
                disabled={historyBusy}
                onClick={() => void handleClearAllHistory()}
              >
                Delete all chat history
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onOpenGlobalSettings?.('ai')}
              >
                All Settings…
              </button>
            </div>
          </div>

          {settingsMessage && <p role="status">{settingsMessage}</p>}
          <button
            type="button"
            onClick={saveSettings}
            className="btn-primary mt-3 justify-center"
          >
            Save Provider Configuration
          </button>
        </div>
      ) : (
        <>
          {/* Messages list */}
          <div
            role="log"
            aria-label="Assistant conversation"
            tabIndex={0}
            data-context-zone="chat"
            className="flex-1 overflow-y-auto p-4 flex flex-col gap-3"
          >
            {messages.map(msg => (
              <div
                key={msg.id}
                className={`flex flex-col gap-1.5 ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
              >
                {/* Context badge if present */}
                {msg.contextSnippet && msg.sender === 'user' && (
                  <div className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-[10px] text-indigo-300">
                    <FileText size={11} />
                    <span>Included {msg.contextSnippet.split('\n').length} selected lines</span>
                  </div>
                )}

                <div
                  data-context-zone="chat"
                  data-chat-msg-id={msg.id}
                  data-chat-msg-content={msg.content}
                  data-chat-retryable={msg.retryPayload && !loading ? 'true' : 'false'}
                  className={`p-3 rounded-2xl text-xs leading-relaxed max-w-[92%] select-text ${
                    msg.sender === 'user'
                      ? 'bg-emerald-600 text-white rounded-br-sm shadow-md'
                      : 'glass-card text-slate-200 rounded-bl-sm'
                  }`}
                  style={{
                    wordBreak: 'break-word',
                  }}
                >
                  {msg.image && (
                    <NextImage
                      unoptimized
                      width={msg.image.width}
                      height={msg.image.height}
                      className="assist-message-image"
                      src={`data:${msg.image.mimeType || 'image/png'};base64,${msg.image.data}`}
                      alt="Attached reference"
                    />
                  )}
                  {msg.reasoning && (
                    <details className="assist-reasoning">
                      <summary>Reasoning ({msg.reasoning.length.toLocaleString()} chars)</summary>
                      <pre>{msg.reasoning}</pre>
                    </details>
                  )}
                  {msg.sender === 'assistant' ? (
                    <ChatMarkdown
                      content={msg.content}
                      incomplete={Boolean(msg.stopped || msg.error)}
                      onCodeAction={
                        onApplyCodeBlock
                          ? req => void handleCodeBlockAction(req, msg.editTarget?.file || activeFile, Boolean(msg.stopped || msg.error))
                          : undefined
                      }
                      onClipboardError={message => showContextMenuToast(message)}
                    />
                  ) : (
                    <div className="whitespace-pre-wrap">{msg.content}</div>
                  )}

                  {msg.researchNotice && (
                    <div className="assist-sources-box" role="status" aria-label="External web research status">
                      <span className="assist-sources-label">
                        {isLocal ? 'External search (local model)' : 'Web search'}: {msg.researchNotice}
                      </span>
                    </div>
                  )}

                  {msg.sources && msg.sources.length > 0 && (
                    <div className="assist-sources-box" aria-label="Retrieved web sources">
                      <span className="assist-sources-label">Retrieved sources</span>
                      <div className="assist-sources-list">
                        {msg.sources.map(src => (
                          <button
                            key={src.id + src.url}
                            type="button"
                            className="assist-source-chip"
                            title={src.url}
                            onClick={async () => {
                              const safeUrl = safeExternalUrl(src.url);
                              if (!safeUrl) return;
                              const ok = await ask({
                                title: 'Open research source?',
                                message: safeUrl,
                                confirmLabel: 'Open source',
                                cancelLabel: 'Cancel',
                              });
                              if (ok) window.open(safeUrl, '_blank', 'noopener,noreferrer');
                            }}
                          >
                            <ExternalLink size={11} aria-hidden="true" />
                            <span>{src.id}: {src.title || src.url}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {(msg.researchSummary || msg.coverage) && (
                    <details className="assist-research-progress">
                      <summary>
                        <span>
                          Research coverage:{' '}
                          {msg.coverage
                            ? `${msg.coverage.coveragePercent}% (${msg.coverage.processedChunks}/${msg.coverage.totalChunks} sections)`
                            : `${msg.researchSummary?.completedChunks}/${msg.researchSummary?.totalChunks} sections`}
                          {msg.researchSummary && msg.researchSummary.failedChunks > 0
                            ? ` · ${msg.researchSummary.failedChunks} failed`
                            : ''}
                          {msg.coverage?.partialCoverage ? ' · Partial' : ''}
                        </span>
                      </summary>
                      <div className="assist-research-progress-body">
                        {msg.researchSummary && (
                          <p className="assist-research-meta">
                            Workers: {msg.researchSummary.effectiveConcurrency} ({msg.researchSummary.concurrencyReason})
                          </p>
                        )}
                        {msg.coverage?.partialReasons?.length ? (
                          <ul className="assist-research-warnings">
                            {msg.coverage.partialReasons.map((reason, idx) => (
                              <li key={idx}>{reason}</li>
                            ))}
                          </ul>
                        ) : null}
                        {msg.researchSummary?.chunks?.length ? (
                          <ul className="assist-research-chunks">
                            {msg.researchSummary.chunks.map(chunk => (
                              <li key={chunk.chunkId} data-status={chunk.status}>
                                <span className="assist-chunk-status">{chunk.status}</span>
                                <span className="assist-chunk-title">
                                  {chunk.sourceId}: {chunk.sectionTitle}
                                </span>
                                {chunk.error && <small>{chunk.error}</small>}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    </details>
                  )}

                  {/* Actions for assistant messages */}
                  {msg.sender === 'assistant' && msg.id !== 'welcome' && (() => {
                    const writeOutputs = msg.mode === 'write' && !msg.error && !msg.stopped
                      ? extractWriteOutputs(msg.content)
                      : { latex: '', bibtex: '' };
                    const hasActiveEmpty = (projectFiles[activeFile] ?? '').length === 0;
                    const writeReviewLabel = selectedText
                      ? 'Review & replace selection'
                      : hasActiveEmpty
                      ? 'Review & insert'
                      : 'Review & replace document';
                    return (
                      <div className="flex flex-wrap items-center gap-2 mt-3 pt-2 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.content)}
                          className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-white"
                        >
                          {copiedId === msg.id ? (
                            <Check size={12} className="text-emerald-400" />
                          ) : (
                            <Copy size={12} />
                          )}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        {writeOutputs.latex && (
                          <>
                            <button
                              type="button"
                              className="assist-write-action flex items-center gap-1 text-[11px]"
                              onClick={() => handleReviewWriteOutput(writeOutputs.latex)}
                            >
                              <FileCode2 size={12} aria-hidden="true" />
                              <span>{writeReviewLabel}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopy(`${msg.id}-latex`, writeOutputs.latex)}
                              className="flex items-center gap-1 text-[11px] text-slate-300 hover:text-white"
                            >
                              {copiedId === `${msg.id}-latex` ? (
                                <Check size={12} className="text-emerald-400" />
                              ) : (
                                <Copy size={12} />
                              )}
                              <span>{copiedId === `${msg.id}-latex` ? 'LaTeX copied' : 'Copy LaTeX'}</span>
                            </button>
                          </>
                        )}
                        {writeOutputs.bibtex && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(`${msg.id}-bibtex`, writeOutputs.bibtex)}
                            className="flex items-center gap-1 text-[11px] text-slate-300 hover:text-white"
                          >
                            {copiedId === `${msg.id}-bibtex` ? (
                              <Check size={12} className="text-emerald-400" />
                            ) : (
                              <Copy size={12} />
                            )}
                            <span>{copiedId === `${msg.id}-bibtex` ? 'BibTeX copied' : 'Copy BibTeX'}</span>
                          </button>
                        )}
                        {msg.retryPayload && !loading && (
                          <button
                            type="button"
                            onClick={() => void handleRetry(msg)}
                            className="assist-retry-button flex items-center gap-1 text-[11px] text-slate-300 hover:text-white"
                          >
                            <RotateCcw size={12} />
                            <span>Retry</span>
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
                <span className="text-[9px] text-slate-500 px-1">{msg.timestamp}</span>
              </div>
            ))}

            {loading && streaming && (
              <div className="assist-stream-card flex flex-col gap-2 p-3 rounded-2xl rounded-bl-sm glass-card text-xs text-slate-200 max-w-[92%]">
                <div className="assist-stream-header" role="status">
                  <Sparkles size={14} className="text-emerald-400 animate-spin" />
                  <span>{stageLabel}</span>
                  <time className="assist-stream-elapsed">{formatElapsed(streaming.elapsed)}</time>
                </div>
                {streaming.reasoning && (
                  <details className="assist-reasoning">
                    <summary>Reasoning ({streaming.reasoning.length.toLocaleString()} chars)</summary>
                    <pre>{streaming.reasoning}</pre>
                  </details>
                )}
                {streaming.researchNotice && (
                  <div className="assist-sources-box" role="status" aria-label="External web research status">
                    <span className="assist-sources-label">
                      {isLocal ? 'External search (local model)' : 'Web search'}: {streaming.researchNotice}
                    </span>
                  </div>
                )}
                {streaming.sources && streaming.sources.length > 0 && (
                  <div className="assist-sources-box" aria-label="Retrieved web sources">
                    <span className="assist-sources-label">Retrieved sources ({streaming.sources.length})</span>
                  </div>
                )}
                {streaming.researchProgress && (
                  <details className="assist-research-progress" open>
                    <summary>
                      <span>
                        {streaming.researchProgress.stage}: {streaming.researchProgress.completedChunks}/
                        {streaming.researchProgress.totalChunks} done · {streaming.researchProgress.pendingChunks} pending
                        {streaming.researchProgress.failedChunks > 0
                          ? ` · ${streaming.researchProgress.failedChunks} failed`
                          : ''}
                        {` · ${streaming.researchProgress.effectiveConcurrency} worker${streaming.researchProgress.effectiveConcurrency === 1 ? '' : 's'}`}
                      </span>
                      <button
                        type="button"
                        className="assist-progress-cancel"
                        onClick={e => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleStop();
                        }}
                      >
                        Cancel
                      </button>
                    </summary>
                    <div className="assist-research-progress-body">
                      <p className="assist-research-meta">
                        {streaming.researchProgress.concurrencyReason}
                      </p>
                      <ul className="assist-research-chunks">
                        {streaming.researchProgress.chunks.map(chunk => (
                          <li key={chunk.chunkId} data-status={chunk.status}>
                            <span className="assist-chunk-status">{chunk.status}</span>
                            <span className="assist-chunk-title">
                              {chunk.sourceId}: {chunk.sectionTitle}
                            </span>
                            {chunk.error && <small>{chunk.error}</small>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </details>
                )}
                {streaming.longProgress && (
                  <details className="assist-research-progress" open>
                    <summary>
                      <span>
                        Long document ({streaming.longProgress.stage}):{' '}
                        {streaming.longProgress.completedSections}/{streaming.longProgress.totalSections} sections
                        {streaming.longProgress.currentSectionTitle
                          ? ` · ${streaming.longProgress.currentSectionTitle}`
                          : ''}
                      </span>
                      <button
                        type="button"
                        className="assist-progress-cancel"
                        onClick={e => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleStop();
                        }}
                      >
                        Cancel
                      </button>
                    </summary>
                  </details>
                )}
                {streaming.content &&
                  (streaming.editSource ? (
                    <p className="text-slate-400">
                      Receiving focused edit ({streaming.content.length.toLocaleString()} chars)…
                    </p>
                  ) : (
                    <ChatMarkdown
                      content={stripStreamingFollowUpMarker(streaming.content)}
                      incomplete
                      onCodeAction={onApplyCodeBlock ? req => void handleCodeBlockAction(req, activeFile, true) : undefined}
                      onClipboardError={message => showContextMenuToast(message)}
                    />
                  ))}
              </div>
            )}

            <div ref={conversationEnd} />
          </div>

          {settingsHost && createPortal(
            <details className="gs-advanced">
              <summary>Current chat · Writing and research</summary>
              <div className="gs-advanced-body">
                <small>Changes apply immediately to this chat.</small>
                <div id="assist-write-options-panel" className="assist-write-options-panel" role="region" aria-label="Write options">
                  <div className="assist-write-row">
                    <span className="assist-write-label">Format</span>
                    <div className="assist-write-pills" role="group" aria-label="Output kind">
                      {AI_WRITE_KINDS.map(kind => (
                        <button
                          key={kind}
                          type="button"
                          aria-pressed={writeOptions.kind === kind}
                          onClick={() => {
                            writeOptionsDirtyRef.current = true;
                            setWriteOptions(prev => ({ ...prev, kind }));
                          }}
                        >
                          {WRITE_KIND_LABELS[kind]}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="assist-write-row-grid">
                    <div className="assist-write-row">
                      <span className="assist-write-label">LaTeX</span>
                      <div className="assist-write-pills" role="group" aria-label="LaTeX scope">
                        <button
                          type="button"
                          aria-pressed={writeOptions.scope === 'full'}
                          onClick={() => {
                            writeOptionsDirtyRef.current = true;
                            setWriteOptions(prev => ({ ...prev, scope: 'full' }));
                          }}
                        >
                          Full LaTeX
                        </button>
                        <button
                          type="button"
                          aria-pressed={writeOptions.scope === 'body'}
                          onClick={() => {
                            writeOptionsDirtyRef.current = true;
                            setWriteOptions(prev => ({ ...prev, scope: 'body' }));
                          }}
                        >
                          Body only
                        </button>
                      </div>
                    </div>
                    <div className="assist-write-row">
                      <span className="assist-write-label">Length</span>
                      <div className="assist-write-pills" role="group" aria-label="Draft length">
                        {AI_WRITE_LENGTHS.map(length => (
                          <button
                            key={length}
                            type="button"
                            aria-pressed={writeOptions.length === length}
                            onClick={() => {
                            writeOptionsDirtyRef.current = true;
                            setWriteOptions(prev => ({ ...prev, length }));
                          }}
                          >
                            {WRITE_LENGTH_LABELS[length]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="assist-write-row">
                    <span className="assist-write-label">References</span>
                    <div className="assist-write-pills" role="group" aria-label="References mode">
                      {AI_WRITE_REFERENCES.map(refMode => (
                        <button
                          key={refMode}
                          type="button"
                          aria-pressed={writeOptions.references === refMode}
                          onClick={() => {
                            writeOptionsDirtyRef.current = true;
                            setWriteOptions(prev => ({ ...prev, references: refMode }));
                          }}
                        >
                          {WRITE_REFERENCE_LABELS[refMode]}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="assist-write-bib-row">
                    <Checkbox
                      checked={writeOptions.separateBibtex}
                      onChange={checked => {
                        writeOptionsDirtyRef.current = true;
                        setWriteOptions(prev => ({ ...prev, separateBibtex: checked }));
                      }}
                    >
                      Separate BibTeX block
                    </Checkbox>
                    <Checkbox
                      checked={longDocument}
                      onChange={setLongDocument}
                    >
                      Long document pipeline (outline + shared citations)
                    </Checkbox>
                  </div>
                </div>
                {isLocal && (                <label className="flex flex-col gap-1">
                  <span className="text-slate-300 font-semibold">Optional source URLs (one per line, up to 20)</span>
                  <textarea
                    id="assist-crawler-urls"
                    name="crawlerUrls"
                    rows={4}
                    className="input-dark assist-urls-textarea"
                    placeholder="Leave blank for automatic query discovery, or paste public HTTPS URLs…"
                    value={crawlerUrlsText}
                    onChange={e => setCrawlerUrlsText(e.target.value)}
                  />
                </label>)}
              </div>
            </details>, settingsHost)}

          {/* Input Area: Ask / Write / Edit, icon-only Globe, Saved / Temp */}
          <div className="assist-footer-stack" ref={contextSummaryRef}>
            <div ref={promptsPopoverRef} hidden={!promptsOpen || !!prompt.length || loading}>
              <div className="assist-prompts-popover" role="region" aria-label="Quick prompts">
                {(() => {
                  if (loading) return null;
                  const lastAssistant = [...messages].reverse().find(m => m.sender === 'assistant' && m.id !== 'welcome');
                  if (!followUpSuggestionsEnabled || !lastAssistant || lastAssistant.stopped || lastAssistant.error) {
                    return (
                      <PromptCarousel
                        chatKey={sessionId}
                        hasImage={Boolean(image)}
                        hasDiagnostics={Boolean(diagnostics && !diagnosticsStale)}
                        firstButtonRef={promptsFirstItemRef}
                        onSelect={(value, meta) => {
                          setPrompt(value);
                          if (meta?.mode) setMode(meta.mode);
                          setPromptsOpen(false);
                          requestAnimationFrame(() => composerInput.current?.focus());
                        }}
                      />
                    );
                  }
                  const activeFollowUps = lastAssistant.followUps?.length
                    ? lastAssistant.followUps
                    : lastValidFollowUps.length > 0
                    ? lastValidFollowUps
                    : getFallbackFollowUps(lastAssistant.mode ?? mode, {
                        hasLatex: extractWriteOutputs(lastAssistant.content).latex.length > 0,
                        hasBibtex: extractWriteOutputs(lastAssistant.content).bibtex.length > 0,
                        hasDiagnostics: Boolean(diagnostics),
                        hasSources: Boolean(lastAssistant.sources?.length),
                        writeKind: (lastAssistant.writeOptions || writeOptions).kind,
                      });
                  if (!activeFollowUps.length) return null;
                  return (
                    <div className="assist-followups" role="region" aria-label="Follow-up suggestions">
                      {activeFollowUps.map((suggestion, index) => (
                        <button
                          key={suggestion}
                          ref={index === 0 ? promptsFirstItemRef : undefined}
                          type="button"
                          className="assist-followup-chip"
                          onClick={() => {
                            setPrompt(suggestion);
                            setPromptsOpen(false);
                            requestAnimationFrame(() => composerInput.current?.focus());
                          }}
                        >
                          {suggestion}
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
            {contextSummaryOpen && (
              <div className="assist-context-popover" role="dialog" aria-label="Outgoing context options">
                <div className="assist-context-popover-head">
                  <span>Shared with next request</span>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label="Close context options"
                    onClick={() => {
                      setContextSummaryOpen(false);
                      requestAnimationFrame(() => contextSummaryTriggerRef.current?.focus());
                    }}
                  >
                    <X size={13} />
                  </button>
                </div>
                {(() => {
                  const previewDoc = projectFiles[activeFile] || '';
                  const previewResolution = resolveAssistantContext({
                    mode,
                    sourceSharing,
                    projectId,
                    activeFile,
                    documentText: previewDoc,
                    selectedText,
                    sourceChipCleared,
                    includeHistory,
                    hasHistory: messages.some(m => m.id !== 'welcome' && !m.error && !m.stopped),
                    includeDiagnostics,
                    diagnostics,
                    diagnosticsStale,
                    webResearchEnabled,
                    image,
                    intent: 'preview',
                  });
                  const hasSourceChip = previewResolution.resolvedScope !== 'none' && previewResolution.lineCount > 0;
                  const hintText = contextHint || previewResolution.hint || '';
                  return (
                    <div className="assist-context-area">
                      <div className="assist-context-chips" aria-label="Context included in next message">
                        {hasSourceChip && (
                          <span className="assist-context-chip">
                            <FileText size={11} aria-hidden="true" />
                            <span>
                              {activeFile} · {previewResolution.lineCount} {previewResolution.lineCount === 1 ? 'line' : 'lines'}
                              {previewResolution.resolvedScope === 'selection' ? ' (sel)' : ''}
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove ${activeFile} context`}
                              title="Remove source context from next message"
                              onClick={() => {
                                setSourceChipCleared(true);
                                setContextHint('Source context chip removed — next send excludes file content.');
                              }}
                            >
                              <X size={11} aria-hidden="true" />
                            </button>
                          </span>
                        )}
                        {previewResolution.includeHistory && (
                          <span className="assist-context-chip" title="Recent chat history may contain previously shared source text.">
                            <span>Recent chat</span>
                            <button
                              type="button"
                              aria-label="Remove recent chat history from next message"
                              onClick={() => setIncludeHistory(false)}
                            >
                              <X size={11} aria-hidden="true" />
                            </button>
                          </span>
                        )}
                        {includeDiagnostics && editSource && (
                          <span className="assist-context-chip">
                            <span>Diagnostics</span>
                            <button
                              type="button"
                              aria-label="Remove compiler diagnostics from next message"
                              onClick={() => setIncludeDiagnostics(false)}
                            >
                              <X size={11} aria-hidden="true" />
                            </button>
                          </span>
                        )}
                        {image && (
                          <span className="assist-context-chip">
                            <span>Image</span>
                            <button
                              type="button"
                              aria-label="Remove attached image"
                              onClick={() => setImage(null)}
                            >
                              <X size={11} aria-hidden="true" />
                            </button>
                          </span>
                        )}
                      </div>
                      {previewResolution.includeHistory && (
                        <p className="assist-history-warn">History may include previously shared source text.</p>
                      )}
                      {hintText && (
                        <p className="assist-context-hint" role="status">{hintText}</p>
                      )}
                    </div>
                  );
                })()}
                <div className="assist-write-pills" role="group" aria-label="Quick source sharing">
                  {(['auto', 'none', 'selection', 'document'] as const).map(opt => (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={sourceSharing === opt}
                      onClick={() => {
                        setSourceSharing(opt);
                        setSourceChipCleared(false);
                        setShowSourcePreview(false);
                        setContextHint('');
                        setSettingsMessage('');
                      }}
                    >
                      {opt === 'auto' ? 'Auto' : opt === 'none' ? 'No source' : opt === 'selection' ? 'Selection' : 'Document'}
                    </button>
                  ))}
                </div>
                <Checkbox checked={includeHistory} onChange={setIncludeHistory}>
                  Include recent chat
                </Checkbox>
                {showSourcePreview && (
                  <pre className="assist-source-preview">
                    {sourcePreviewText || 'No source selected.'}
                  </pre>
                )}
                {(diagnostics || includeDiagnostics) && (
                  <details className="repair-controls">
                    <summary>Compiler repair pipeline</summary>
                    <p>
                      Approve the displayed errors and source, then send an Edit request. The proposed candidate is
                      test-compiled without replacing your PDF.
                    </p>
                    <pre>{diagnostics || 'No current compiler errors.'}</pre>
                    <Checkbox checked={includeDiagnostics} onChange={setIncludeDiagnostics}>
                      Include these compiler errors
                    </Checkbox>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={!diagnostics || diagnosticsStale || loading}
                      onClick={() => {
                        setMode('edit');
                        setSourceSharing('document');
                        setIncludeDiagnostics(true);
                        setContextSummaryOpen(false);
                        setPrompt('Fix the approved compiler errors with focused changes only. Preserve unrelated source.');
                      }}
                    >
                      Prepare focused repair
                    </button>
                    {diagnosticsStale && <p>Source changed. Recompile before using these errors.</p>}
                  </details>
                )}
                <div className="assist-context-popover-actions">
                  {sourceSharing !== 'none' ? (
                    <button
                      type="button"
                      className="assist-source-preview-toggle"
                      onClick={() => {
                        setShowSourcePreview(value => {
                          const next = !value;
                          if (next) {
                            setSourcePreviewText(
                              sharedSource(sourceSharing, selectedText, requestTarget()) || 'No source selected.'
                            );
                          }
                          return next;
                        });
                      }}
                      aria-expanded={showSourcePreview}
                    >
                      {showSourcePreview ? 'Hide preview' : 'Preview source to share'}
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setContextSummaryOpen(false);
                      setShowSettings(true);
                    }}
                  >
                    Assistant settings…
                  </button>
                </div>
              </div>
            )}
          <div className="assist-edit-mode" role="group" aria-label="Assistant mode">
            <button type="button" aria-pressed={mode === 'ask'} onClick={() => setMode('ask')}>
              Ask
            </button>
            <button
              type="button"
              aria-pressed={mode === 'write'}
              title="Generate LaTeX articles, sections, equations, diagrams, reports or slides"
              onClick={() => setMode('write')}
            >
              Write
            </button>
            <button
              type="button"
              aria-pressed={mode === 'edit'}
              title="Propose focused source changes inline"
              onClick={() => {
                setMode('edit');
                setSourceChipCleared(false);
                if (sourceSharing === 'none') {
                  setSourceSharing('auto');
                }
              }}
            >
              <span>Edit</span>
            </button>
            <button
              type="button"
              className="assist-web-toggle is-icon-only"
              aria-pressed={webResearchEnabled}
              aria-label={webResearchEnabled ? 'Web research enabled' : 'Web research disabled'}
              title={
                isLocal
                  ? 'Web research (Crawl4AI bridge): search public web/academic sources'
                  : 'Web research: enable provider web search grounding'
              }
              onClick={() => setWebResearchEnabled(v => !v)}
            >
              <Globe size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="assist-mode-pill"
              data-mode={!globalHistoryEnabled ? 'disabled' : effectiveSaved ? 'saved' : 'temporary'}
              aria-label={
                !globalHistoryEnabled
                  ? 'Chat history disabled in settings'
                  : effectiveSaved
                  ? 'Saved chat mode — click to switch to temporary'
                  : 'Temporary chat mode — click to save chat'
              }
              title={
                !globalHistoryEnabled
                  ? 'Local chat history is disabled in Settings — click to configure'
                  : effectiveSaved
                  ? 'Saved to local chat history — click to make this thread temporary'
                  : 'Temporary thread (not saved) — click to save locally'
              }
              onClick={handleToggleMode}
            >
              <Bookmark size={11} aria-hidden="true" />
              <span>
                {!globalHistoryEnabled ? (
                  <>
                    <span className="assist-label-ext">History </span>
                    {globalHistoryEnabled ? '' : 'off'}
                  </>
                ) : effectiveSaved ? (
                  'Saved'
                ) : (
                  <>
                    Temp<span className="assist-label-ext">orary</span>
                  </>
                )}
              </span>
            </button>
          </div>
          {verification && (
            <p className="repair-verification" role="status">
              {verification}
            </p>
          )}
          {savedProposal && (
            <button type="button" className="btn-secondary save-proposal" onClick={saveProposal}>
              Save proposed change for later review
            </button>
          )}
          {settingsMessage && (
            <p className="px-3 text-xs text-amber-300" role="status">
              {settingsMessage}
            </p>
          )}
          {image && (
            <div className="assist-image-preview">
              <NextImage
                unoptimized
                width={image.width}
                height={image.height}
                src={`data:${image.mimeType || 'image/png'};base64,${image.data}`}
                alt="Reference ready to send"
              />
              <span>
                Reference image
                <small>
                  {image.width} × {image.height} · metadata removed
                </small>
              </span>
              <button
                type="button"
                className="btn-icon"
                aria-label="Remove reference image"
                onClick={() => setImage(null)}
              >
                <Trash2 size={15} />
              </button>
            </div>
          )}
          {imageError && (
            <p className="assist-image-error" role="alert">
              {imageError}
            </p>
          )}
          {webResearchEnabled && isLocal && !crawlerToken.trim() && (
            <div className="assist-web-banner" role="status">
              <span>{encryptedCrawlerToken ? 'Unlock web research' : 'Web setup required'}</span><span>

                <button type="button" onClick={() => setShowSettings(true)}>
                  Settings
                </button>
              </span>
            </div>
          )}

          {/* Clickable context summary */}
          <div className="assist-context-summary-wrap">
            <button
              ref={contextSummaryTriggerRef}
              type="button"
              className="assist-context-summary assist-scope-summary px-3 py-1 text-xs"
              aria-expanded={contextSummaryOpen}
              aria-label="Context sharing summary — click to inspect or change"
              onClick={() => {
                setPromptsOpen(false);
                setContextSummaryOpen(open => !open);
              }}
            >
              {(() => {
                const summaryRes = resolveAssistantContext({
                  mode,
                  sourceSharing,
                  projectId,
                  activeFile,
                  documentText: projectFiles[activeFile] || '',
                  selectedText,
                  sourceChipCleared,
                  includeHistory,
                  hasHistory: messages.some(m => m.id !== 'welcome' && !m.error && !m.stopped),
                  includeDiagnostics,
                  diagnostics,
                  diagnosticsStale,
                  webResearchEnabled,
                  image,
                  intent: 'preview',
                });
                const scopeLabel =
                  summaryRes.resolvedScope === 'selection'
                    ? 'Selection'
                    : summaryRes.resolvedScope === 'document'
                    ? activeFile
                    : 'Message only';
                return (
                  <>
                    {scopeLabel}
                    {summaryRes.includeHistory ? ' · History' : ''}
                    {summaryRes.webResearchEnabled ? ' · External search' : ''}
                    {summaryRes.includeDiagnostics ? ' · Diagnostics' : ''}
                    {summaryRes.hasImage ? ' · Image' : ''}
                  </>
                );
              })()}
            </button>
          </div>
          </div>
          <div className="assist-composer p-3 border-t border-white/10 flex items-center gap-2">
            <input
              id="assist-reference-image"
              name="referenceImage"
              ref={imageInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void attachImage(file);
              }}
            />
            <button
              type="button"
              className="btn-icon assist-attach-image"
              aria-label="Attach reference image"
              title={imageHint}
              disabled={!imageAllowed || loading || imagePreparing}
              onClick={() => imageInput.current?.click()}
            >
              <ImagePlus size={18} />
            </button>
            <div className="assist-input-wrap">
              <textarea
                id="assist-composer-input"
                name="assistantPrompt"
                ref={composerInput}
                aria-label="Message Vezquill Assist"
                value={prompt}
                onChange={e => {
                  const nextVal = e.target.value;
                  setPrompt(nextVal);
                  if (nextVal.length > 0 && promptsOpen) {
                    setPromptsOpen(false);
                  }
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !eventMatchesSend(e)) return;
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  editSource
                    ? 'Describe a change…'
                    : mode === 'write'
                    ? 'Write in LaTeX…'
                    : selectedText
                    ? 'Ask about selection…'
                    : 'Ask Vezquill Assist…'
                }
                rows={1}
                className={`input-dark flex-1 resize-none text-xs${!prompt.length && !loading ? ' has-inline-sparkle' : ''}`}
              />
              {!prompt.length && !loading && (
                <button
                  ref={promptsToggleRef}
                  type="button"
                  className="btn-icon assist-prompts-toggle assist-prompts-inline"
                  aria-label="Quick prompts"
                  aria-expanded={promptsOpen}
                  title="Quick prompts"
                  onClick={() => {
                    setContextSummaryOpen(false);
                    setPromptsOpen(open => !open);
                  }}
                >
                  <Sparkles size={15} />
                </button>
              )}
            </div>
            {loading ? (
              <button
                type="button"
                onClick={handleStop}
                aria-label="Stop generation"
                title="Stop generation"
                className="btn-primary assist-stop-button"
              >
                <Square size={15} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSend()}
                disabled={!prompt.trim() || imagePreparing || Boolean(image && !imageAllowed)}
                aria-label="Send message"
                className="btn-primary"
              >
                <Send size={16} />
              </button>
            )}
          </div>
        </>
      )}

      {reviewStarted && (
        <PaperReviewPanel
          open={reviewOpen}
          onClose={() => setReviewOpen(false)}
          files={projectFiles}
          activeFile={activeFile}
          currentProvider={provider}
          currentModel={modelName}
          currentBaseUrl={baseUrl}
          timeoutSeconds={timeoutSeconds}
          getConfig={() =>
            resolveAIConfig(
              provider,
              { apiKey, encryptedKey, masterPass, baseUrl, modelName, timeoutSeconds },
              decryptApiKey
            )
          }
          onJump={onJumpToSource}
          projectId={projectId}
          cursorLine={cursorLine}
          applySavedEdit={applySavedEdit}
        />
      )}

      <AIChatHistoryModal
        open={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        currentProjectId={projectId || 'default'}
        currentProjectName={projectName || 'Default Workspace'}
        activeSessionId={sessionId}
        onResumeSession={session => applyRestoredSession(session, { fromUserResume: true })}
        onRenamedSession={session => {
          if (session.id === sessionIdRef.current) {
            sessionTitleRef.current = session.title;
            setSessionTitle(session.title);
            autoTitledRef.current = session.autoTitled;
            setAutoTitled(session.autoTitled);
          }
          onHistoryChanged?.();
        }}
        onDeletedSession={deletedId => {
          if (deletedId === sessionIdRef.current) {
            const freshId = createSessionUuid();
            sessionIdRef.current = freshId;
            setSessionId(freshId);
            sessionTitleRef.current = 'New conversation';
            setSessionTitle('New conversation');
            autoTitledRef.current = true;
            setAutoTitled(true);
            sessionPinnedRef.current = false;
            setSessionPinned(false);
          }
          void refreshStorageStats();
          onHistoryChanged?.();
        }}
      />

      <Crawl4AIGuideModal
        open={crawlGuideOpen}
        onClose={() => setCrawlGuideOpen(false)}
        onConfigured={({ endpoint, token, mode }) => {
          if (mode === 'local') setPrivateCrawlInstalled(true);
          setCrawlerEndpoint(endpoint);
          crawlerEndpointRef.current = endpoint;
          setCrawlerToken(token);
          crawlerTokenRef.current = token;
          setSessionCrawlerConfig({ endpoint, token });
          setCrawlerStatus(
            mode === 'docker'
              ? 'Official Crawl4AI Docker container connected on 127.0.0.1:11235.'
              : 'Private Crawl4AI bridge connected on 127.0.0.1:8769.'
          );
        }}
        onDisconnected={({ action }) => {
          if (action === 'uninstall-local') {
            setPrivateCrawlInstalled(false);
            setCrawlerEndpoint('');
            crawlerEndpointRef.current = '';
            setCrawlerToken('');
            crawlerTokenRef.current = '';
            setEncryptedCrawlerToken('');
            setSessionCrawlerConfig({ endpoint: '', token: '' });
            setWebResearchEnabled(false);
            try {
              const raw = localStorage.getItem('vezquill_ai_config');
              if (raw) {
                const parsed = JSON.parse(raw) as Record<string, unknown>;
                delete parsed.crawlerEndpoint;
                delete parsed.encryptedCrawlerToken;
                localStorage.setItem('vezquill_ai_config', JSON.stringify(parsed));
              }
            } catch { /* Ignore storage issues. */ }
            setCrawlerStatus('Private local Crawl4AI runtime removed. Set up a runtime to use Web research.');
          } else {
            setCrawlerStatus('Private local Crawl4AI bridge is stopped. Start it from the setup guide before using Web research.');
          }
        }}
      />
    </section>
  );
};

function eventMatchesSend(e: React.KeyboardEvent<HTMLTextAreaElement>) {
  return e.key === 'Enter' && !e.shiftKey;
}
