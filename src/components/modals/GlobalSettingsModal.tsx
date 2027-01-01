'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  FileText,
  Gauge,
  Globe,
  HardDrive,
  MousePointerClick,
  PenLine,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { CompileAlerts } from '@/components/CompileAlerts';
import { AccentPicker } from '@/components/AccentPicker';
import { useAppDialog } from '@/components/AppDialog';
import { Checkbox } from '@/components/Checkbox';
import { Dropdown } from '@/components/Dropdown';
import { NumberStepper } from '@/components/NumberStepper';
import { normalizeCredentialEndpoint, setActiveCredential } from '@/lib/ai-config';
import { Crawl4AIGuideModal } from '@/components/modals/Crawl4AIGuideModal';
import { VezquillSetup } from '@/components/modals/VezquillSetup';
import { useBackdropDismiss, usePanelFocus } from '@/components/modals/usePanelFocus';
import { ModalWindowControls } from '@/components/modals/ModalWindowControls';
import { preferredLocalModel, type AIModel, type AIReasoningEffort } from '@/lib/ai-images';
import {
  AI_PROVIDER_CAPABILITIES,
  DEFAULT_AI_STORED_PREFERENCES,
  DEFAULT_CLOUD_PROVIDER,
  DEFAULT_LOCAL_PROVIDER,
  ANTHROPIC_CURATED_MODELS,
  OPENROUTER_CURATED_MODELS,
  type AIContextBudgetMode,
  type AIMode,
  type AIParallelResearchMode,
  type AIProviderProfile,
  type AISourceSharingDefault,
  type AIWriteKind,
  type AIWriteLength,
  type AIWriteScope,
  defaultModelForProvider,
  isLocalAIProvider,
  migrateAIConfig,
  normalizeTemperature,
  sanitizeAIProfiles,
  serializeAIConfigForStorage,
} from '@/lib/ai-config';
import {
  type AIConfig,
  DEFAULT_AI_TIMEOUT_SECONDS,
  decryptApiKey,
  normalizeReasoningEffort,
  encryptApiKey,
  formatAITimeout,
  normalizeAITimeout,
} from '@/lib/ai-providers';
import {
  generateCrawlerToken,
  getSessionCrawlerConfig,
  isManagedPrivateEndpoint,
  probeCrawl4AIState,
  setSessionCrawlerConfig,
} from '@/lib/crawler-session';
import {
  refreshCrawl4AIStatus,
  refreshSystemStatus,
  updateCrawl4AIStatusOptimistic,
} from '@/lib/live-status';
import {
  CONTEXT_MENU_ZONES,
  type ContextMenuPolicy,
  type ContextMenuZone,
  readContextMenuPolicy,
  resetContextMenuPolicy,
  subscribeContextMenuPolicy,
  writeContextMenuPolicy,
} from '@/lib/context-menu-policy';
import { readPreference } from '@/lib/preferences';
import type { ProjectMetadata } from '@/lib/project-store';
import {
  type CsvPasteMode,
  type EditorProductivityPreferences,
  type FeatureTriMode,
  type WorkbenchLayoutMode,
  type ZenReadingWidth,
  applyWorkbenchLayout,
  readAiChatHistoryEnabled,
  readCustomCursorEnabled,
  readEditorProductivityPreferences,
  readWorkbenchLayout,
  subscribeAiChatHistoryEnabled,
  subscribeCustomCursorEnabled,
  subscribeEditorProductivityPreferences,
  subscribeWorkbenchLayout,
  writeAiChatHistoryEnabled,
  writeCustomCursorEnabled,
  writeEditorProductivityPreferences,
  writeWorkbenchLayout,
} from '@/lib/workspace-preferences';
import './GlobalSettings.css';

function PackageSettings() {
  const [mode,setMode]=useState(()=>{
    try {
      if(localStorage.getItem('vezquill-manual-packages')==='1')return 'ask';
      return localStorage.getItem('vezquill-timed-install')==='off'?'review':'timed';
    } catch { return 'ask'; }
  });
  const [error,setError]=useState(false);
  function change(next:string){
    try {
      localStorage.setItem('vezquill-timed-install',next==='timed'?'on':'off');
      localStorage.setItem('vezquill-manual-packages',next==='ask'?'1':'0');
      setMode(next);
      setError(false);
    } catch { setError(true); }
  }
  return <div className="gs-section">
    <div className="gs-section-head"><div>
      <h3>Packages &amp; notifications</h3>
      <p>Only compile trusted documents. Changes apply immediately in this browser.</p>
    </div></div>
    <div className="gs-zone-grid" role="group" aria-label="Missing package handling">
      <button
        type="button"
        className={`gs-zone-card gs-choice-card${mode==='timed' ? ' is-selected' : ''}`}
        aria-pressed={mode==='timed'}
        onClick={()=>change(mode==='timed'?'review':'timed')}
      >
        <div className="gs-choice-head">
          <strong>Auto-install missing packages</strong>
          <span className="gs-choice-pill">{mode==='timed' ? 'Active' : 'Off'}</span>
        </div>
        <small>After you click Compile, unique matches install after 10 seconds. Multiple matches always need your choice.</small>
      </button>
      <button
        type="button"
        className={`gs-zone-card gs-choice-card${mode==='ask' ? ' is-selected' : ''}`}
        aria-pressed={mode==='ask'}
        onClick={()=>change(mode==='ask'?'review':'ask')}
      >
        <div className="gs-choice-head">
          <strong>Ask before searching package catalogs</strong>
          <span className="gs-choice-pill">{mode==='ask' ? 'Active' : 'Off'}</span>
        </div>
        <small>Disables automatic installation. Turn both options off to search automatically and review each installation.</small>
      </button>
    </div>
    {mode==='review'&&<p className="gs-help">Review mode active: Vezquill searches automatically and asks before installing each package.</p>}
    {error&&<p role="alert">Browser storage is unavailable. Could not save this preference.</p>}
    <CompileAlerts/>
  </div>;
}

export type GlobalSettingsTab = 'tex' | 'ai' | 'productivity' | 'context-menus' | 'storage';

export interface GlobalSettingsModalProps {
  chatSettingsRef?: React.RefCallback<HTMLDivElement>;
  open: boolean;
  initialTab?: GlobalSettingsTab;
  engineCheckOnly?: boolean;
  onClose: () => void;
  onEnginesSaved?: () => void;
  onStorageChanged?: () => void;
}

type SystemSnapshot = {
  settings?: {
    defaultEngine?: ProjectMetadata['engine'];
    backupMinutes?: number;
    previewDays?: number;
  };
  chatHistoryDir?: string;
  chatHistoryBytes?: number;
};

const TABS: { id: GlobalSettingsTab; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'tex', label: 'TeX Engines & Appearance', icon: Cpu },
  { id: 'ai', label: 'AI Assistant & History', icon: Sparkles },
  { id: 'productivity', label: 'Editor & Productivity', icon: Sliders },
  { id: 'context-menus', label: 'Right-Click Controls', icon: MousePointerClick },
  { id: 'storage', label: 'Backups & Storage', icon: HardDrive },
];

const LOCAL_PROVIDER_OPTIONS = [
  { value: 'lmstudio', label: 'LM Studio (recommended)', detail: 'Models on this computer · no key needed' },
  { value: 'ollama', label: 'Ollama', detail: 'Models on this computer · no key needed' },
];

const CLOUD_PROVIDER_OPTIONS = [
  { value: 'openrouter', label: 'OpenRouter (recommended)', detail: 'One key · GPT, Claude, Gemini, DeepSeek + web plugin' },
  { value: 'gemini', label: 'Google Gemini', detail: 'Google AI Studio · native Google Search grounding' },
  { value: 'openai', label: 'OpenAI', detail: 'API key · native web_search or compatible endpoint' },
  { value: 'anthropic', label: 'Anthropic Claude', detail: 'API key · native web_search server tool' },
];

const TIMEOUT_PRESETS = [
  { label: '2 min', value: 120 },
  { label: '5 min', value: 300 },
  { label: '10 min', value: 600 },
  { label: '20 min', value: 1200 },
  { label: 'No limit', value: 0 },
];

const SOURCE_SHARING_OPTIONS = [
  { value: 'auto', label: 'Auto (recommended)', detail: 'Use selection when highlighted, or active file only when Edit needs it' },
  { value: 'none', label: 'No source', detail: 'Only your message and enabled recent chat' },
  { value: 'selection', label: 'Selection', detail: 'Selected text or the last valid edit range' },
  { value: 'document', label: 'Active document', detail: 'Share the active file; never other project files' },
];

const DEFAULT_MODE_OPTIONS: { value: AIMode; label: string; detail: string }[] = [
  { value: 'ask', label: 'Ask', detail: 'Explain, diagnose, and give examples without editing files' },
  { value: 'write', label: 'Write', detail: 'Draft sections, equations, diagrams, or full papers' },
  { value: 'edit', label: 'Edit source', detail: 'Propose focused inline diffs for your approval' },
];

const REASONING_EFFORT_META: Record<AIReasoningEffort, { label: string; detail: string }> = {
  none: { label: 'Off / Fast', detail: 'Skip thinking tokens for fast replies (recommended for Qwen 3.5 local)' },
  low: { label: 'Low', detail: 'Brief reasoning before answering' },
  medium: { label: 'Medium', detail: 'Balanced reasoning depth and speed' },
  high: { label: 'High', detail: 'Deeper step-by-step reasoning' },
  xhigh: { label: 'Extra High', detail: 'Maximum reasoning depth (slowest)' },
  auto: { label: 'Auto (server default)', detail: 'Let the model/server choose its default thinking mode' },
};

const PARALLEL_MODE_OPTIONS: { value: AIParallelResearchMode; label: string; detail: string }[] = [
  { value: 'auto', label: 'Auto', detail: 'Adapts worker concurrency with rate-limit backoff' },
  { value: 'sequential', label: 'Sequential (1)', detail: 'One source/chunk at a time for low-memory setups' },
  { value: 'balanced', label: 'Balanced (≤3)', detail: 'Up to 3 parallel workers with backoff' },
  { value: 'maximum', label: 'Maximum (≤4)', detail: 'Up to 4 parallel workers when resources allow' },
];

const CONTEXT_BUDGET_OPTIONS: { value: AIContextBudgetMode; label: string; detail: string }[] = [
  { value: 'auto', label: 'Auto (model limit)', detail: 'Use loaded model metadata with conservative fallback' },
  { value: 'compact', label: 'Compact', detail: 'Smaller chunks for fast local inference or lower token cost' },
  { value: 'standard', label: 'Standard', detail: 'Balanced chunk size with overlap' },
  { value: 'large', label: 'Large', detail: 'Larger context windows on high-memory models' },
];

const WRITE_KIND_OPTIONS: { value: AIWriteKind; label: string; detail: string }[] = [
  { value: 'article', label: 'Article', detail: 'Structured academic or technical article' },
  { value: 'paper', label: 'Paper', detail: 'Full research paper with abstract and references' },
  { value: 'section', label: 'Section', detail: 'Focused section or subsection draft' },
  { value: 'equation', label: 'Equation', detail: 'Derivations and amsmath formulations' },
  { value: 'diagram', label: 'Diagram', detail: 'TikZ / CircuiTikZ vector figures' },
  { value: 'report', label: 'Report', detail: 'Technical or lab report structure' },
  { value: 'slides', label: 'Slides', detail: 'Beamer presentation frames' },
  { value: 'custom', label: 'Custom', detail: 'Follow prompt format instructions' },
];

const WRITE_SCOPE_OPTIONS: { value: AIWriteScope; label: string }[] = [
  { value: 'body', label: 'Body only' },
  { value: 'full', label: 'Full document' },
];

const WRITE_LENGTH_OPTIONS: { value: AIWriteLength; label: string }[] = [
  { value: 'short', label: 'Short' },
  { value: 'medium', label: 'Medium' },
  { value: 'long', label: 'Long' },
];

const CONTEXT_ZONE_META: Record<ContextMenuZone, { label: string; detail: string }> = {
  documents: {
    label: 'Documents & Folders',
    detail: 'Paper cards and folder items on the dashboard library.',
  },
  editor: {
    label: 'Code Editor',
    detail: 'CodeMirror source editor actions, LaTeX Quick-Wrap, SyncTeX, and Assist.',
  },
  tabs: {
    label: 'Open File Tabs',
    detail: 'Close tab, close other tabs, and copy filename actions.',
  },
  pdf: {
    label: 'PDF Preview',
    detail: 'Jump to source line, zoom controls, PDF diff, and download.',
  },
  files: {
    label: 'File Tree',
    detail: 'Open, create, copy filename, and delete files in the project sidebar.',
  },
  chat: {
    label: 'AI Assist Chat',
    detail: 'Copy message, copy selection, retry turn, and quote into Assist.',
  },
  inputs: {
    label: 'Text Inputs',
    detail: 'Cut, copy, paste, and select all inside text fields and textareas.',
  },
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
}

export function GlobalSettingsModal({
  open,
  chatSettingsRef,
  initialTab = 'tex',
  engineCheckOnly = false,
  onClose,
  onEnginesSaved,
  onStorageChanged,
}: GlobalSettingsModalProps): React.JSX.Element | null {
  const [filterTabs,filterSections]=useState('');
  const [activeTab, setActiveTab] = useState<GlobalSettingsTab>(initialTab);
  const tabsNavRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open || engineCheckOnly) return;
    const nav = tabsNavRef.current;
    if (!nav) return;
    const activeEl = nav.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!activeEl) return;
    const frame = requestAnimationFrame(() => {
      activeEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [open, activeTab, engineCheckOnly, filterTabs]);
  const [wasOpen, setWasOpen] = useState(open);
  const [prevInitialTab, setPrevInitialTab] = useState(initialTab);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setActiveTab(initialTab);
    }
  }
  if (initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab);
    if (open) {
      setActiveTab(initialTab);
    }
  }

  const { ask, dialog } = useAppDialog();
  const [confirming, setConfirming] = useState(false);
  const [crawlGuideOpen, setCrawlGuideOpen] = useState(false);
  const [, setAiDirty] = useState(false);

  // System & storage state
  const [defaultEngine, setDefaultEngine] = useState<ProjectMetadata['engine']>('pdflatex');
  const [backupMinutes, setBackupMinutes] = useState<number>(5);
  const [previewDays, setPreviewDays] = useState<number>(0);
  const [chatHistoryDir, setChatHistoryDir] = useState<string>('');
  const [chatHistoryBytes, setChatHistoryBytes] = useState<number>(0);
  const [storageBusy, setStorageBusy] = useState(false);
  const [storageMessage, setStorageMessage] = useState('');

  // AI settings state
  const [provider, setProvider] = useState<AIConfig['provider']>(DEFAULT_LOCAL_PROVIDER);
  const [apiKey, setApiKey] = useState('');
  const [encryptedKey, setEncryptedKey] = useState('');
  const [masterPass, setMasterPass] = useState('');
  const [baseUrl, setBaseUrl] = useState(AI_PROVIDER_CAPABILITIES[DEFAULT_LOCAL_PROVIDER].defaultBaseUrl);
  const [modelName, setModelName] = useState('');
  const [defaultMode, setDefaultMode] = useState<AIMode>(DEFAULT_AI_STORED_PREFERENCES.defaultMode);
  const [temperature, setTemperature] = useState<number>(DEFAULT_AI_STORED_PREFERENCES.temperature);
  const [followUpSuggestions, setFollowUpSuggestions] = useState<boolean>(
    DEFAULT_AI_STORED_PREFERENCES.followUpSuggestions
  );
  const [timeoutSeconds, setTimeoutSeconds] = useState<number>(DEFAULT_AI_TIMEOUT_SECONDS);
  const [timeoutInput, setTimeoutInput] = useState<string>(String(DEFAULT_AI_TIMEOUT_SECONDS));
  const [reasoningEffort, setReasoningEffort] = useState<AIReasoningEffort>(
    DEFAULT_AI_STORED_PREFERENCES.reasoningEffort
  );
  const [defaultSourceSharing, setDefaultSourceSharing] = useState<AISourceSharingDefault>(
    DEFAULT_AI_STORED_PREFERENCES.defaultSourceSharing
  );
  const [includeHistoryByDefault, setIncludeHistoryByDefault] = useState<boolean>(
    DEFAULT_AI_STORED_PREFERENCES.includeHistoryByDefault
  );
  const [confirmScopeExpansion, setConfirmScopeExpansion] = useState<boolean>(
    DEFAULT_AI_STORED_PREFERENCES.confirmScopeExpansion
  );
  const [defaultWebResearch, setDefaultWebResearch] = useState<boolean>(
    DEFAULT_AI_STORED_PREFERENCES.defaultWebResearch
  );
  const [parallelResearchMode, setParallelResearchMode] = useState<AIParallelResearchMode>(
    DEFAULT_AI_STORED_PREFERENCES.parallelResearchMode
  );
  const [contextBudgetMode, setContextBudgetMode] = useState<AIContextBudgetMode>(
    DEFAULT_AI_STORED_PREFERENCES.contextBudgetMode
  );
  const [defaultWriteKind, setDefaultWriteKind] = useState<AIWriteKind>(
    DEFAULT_AI_STORED_PREFERENCES.defaultWriteKind
  );
  const [defaultWriteScope, setDefaultWriteScope] = useState<AIWriteScope>(
    DEFAULT_AI_STORED_PREFERENCES.defaultWriteScope
  );
  const [defaultWriteLength, setDefaultWriteLength] = useState<AIWriteLength>(
    DEFAULT_AI_STORED_PREFERENCES.defaultWriteLength
  );
  const [defaultBibtexSeparate, setDefaultBibtexSeparate] = useState<boolean>(
    DEFAULT_AI_STORED_PREFERENCES.defaultBibtexSeparate
  );
  const [crawlerEndpoint, setCrawlerEndpoint] = useState('');
  const [crawlerToken, setCrawlerToken] = useState('');
  const [encryptedCrawlerToken, setEncryptedCrawlerToken] = useState('');
  const [crawlerCheckStatus, setCrawlerCheckStatus] = useState('');
  const [crawlerChecking, setCrawlerChecking] = useState(false);
  const [crawlerRotating, setCrawlerRotating] = useState(false);
  const [privateCrawlInstalled, setPrivateCrawlInstalled] = useState(false);
  const [showCrawlerToken, setShowCrawlerToken] = useState(false);
  const [copiedCrawlerToken, setCopiedCrawlerToken] = useState(false);
  const [aiMessage, setAiMessage] = useState('');
  const savedCrawlerRef = useRef<{ endpoint: string; token: string }>({ endpoint: '', token: '' });

  useEffect(() => {
    if (!open || activeTab !== 'ai') return;
    const controller = new AbortController();
    void probeCrawl4AIState(controller.signal).then(state => {
      if (!controller.signal.aborted) {
        setPrivateCrawlInstalled(state.privateInstalled);
      }
    });
    return () => controller.abort();
  }, [open, activeTab, crawlGuideOpen]);
  const [aiSaving, setAiSaving] = useState(false);
  const profilesRef = useRef<Partial<Record<AIConfig['provider'], AIProviderProfile>>>({});
  const savedEndpointsRef = useRef<Partial<Record<AIConfig['provider'], string>>>({});
  const lastLocalProviderRef = useRef<AIConfig['provider']>(DEFAULT_LOCAL_PROVIDER);
  const lastCloudProviderRef = useRef<AIConfig['provider']>(DEFAULT_CLOUD_PROVIDER);
  const [expanded, setExpanded] = useState(false);
  const autoSaveReadyRef = useRef(false);

  // Local model discovery state
  const isLocal = isLocalAIProvider(provider);
  const providerCaps = AI_PROVIDER_CAPABILITIES[provider];
  const [localModelsList, setLocalModelsList] = useState<string[]>([]);
  const [localModelDetails, setLocalModelDetails] = useState<AIModel[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState('');
  const [refreshModelsTick, setRefreshModelsTick] = useState(0);

  // Workspace preferences state
  const [chatHistoryEnabled, setChatHistoryEnabled] = useState<boolean>(() => readAiChatHistoryEnabled());
  const [customCursorEnabled, setCustomCursorEnabled] = useState<boolean>(() => readCustomCursorEnabled());
  const [workbenchLayout, setWorkbenchLayout] = useState<WorkbenchLayoutMode>(() => readWorkbenchLayout());
  const [historyClearing, setHistoryClearing] = useState(false);
  const [historyStatus, setHistoryStatus] = useState('');
  const [productivity, setProductivity] = useState<EditorProductivityPreferences>(() =>
    readEditorProductivityPreferences()
  );
  const [contextMenus, setContextMenus] = useState<ContextMenuPolicy>(() => readContextMenuPolicy());

  // Subscribe to workspace preferences so external changes reflect live
  useEffect(() => {
    const unsubProd = subscribeEditorProductivityPreferences(setProductivity);
    const unsubMenu = subscribeContextMenuPolicy(setContextMenus);
    const unsubHist = subscribeAiChatHistoryEnabled(setChatHistoryEnabled);
    const unsubCursor = subscribeCustomCursorEnabled(setCustomCursorEnabled);
    const unsubLayout = subscribeWorkbenchLayout(mode => {
      setWorkbenchLayout(mode);
      applyWorkbenchLayout(mode);
    });
    return () => {
      unsubProd();
      unsubMenu();
      unsubHist();
      unsubCursor();
      unsubLayout();
    };
  }, []);

  const loadAiPreferences = useCallback(() => {
    try {
      const parsedProfiles = sanitizeAIProfiles(readPreference('vezquill_ai_profiles'));
      profilesRef.current = parsedProfiles;
      savedEndpointsRef.current = Object.fromEntries(
        Object.entries(parsedProfiles).map(([k, v]) => [k, v?.baseUrl || ''])
      ) as Partial<Record<AIConfig['provider'], string>>;
      // Strip any legacy plaintext apiKey from localStorage immediately.
      localStorage.setItem('vezquill_ai_profiles', JSON.stringify(parsedProfiles));

      const savedConfig = readPreference('vezquill_ai_config');
      if (savedConfig) {
        const { preferences: prefs, sessionApiKey, migrated, strippedPlaintextSecret } = migrateAIConfig(savedConfig);
        if (migrated) {
          localStorage.setItem('vezquill_ai_config', serializeAIConfigForStorage(prefs));
        }
        setProvider(prefs.provider);
        const local = isLocalAIProvider(prefs.provider);
        if (local) lastLocalProviderRef.current = prefs.provider;
        else lastCloudProviderRef.current = prefs.provider;
        setEncryptedKey(!local && prefs.encryptedKey ? prefs.encryptedKey : '');
        if (!local && sessionApiKey) {
          setApiKey(sessionApiKey);
          setAiMessage('Your previously stored key is now session-only. Set a master password to save it encrypted.');
        } else {
          setApiKey('');
        }
        if (strippedPlaintextSecret && local) {
          setAiMessage('Migrated local provider configuration safely (cloud keys removed).');
        }
        setBaseUrl(prefs.baseUrl);
        setModelName(prefs.modelName);
        setDefaultMode(prefs.defaultMode);
        setTemperature(prefs.temperature);
        setFollowUpSuggestions(prefs.followUpSuggestions);
        setTimeoutSeconds(prefs.timeoutSeconds);
        setTimeoutInput(String(prefs.timeoutSeconds));
        setReasoningEffort(prefs.reasoningEffort);
        setDefaultSourceSharing(prefs.defaultSourceSharing);
        setIncludeHistoryByDefault(prefs.includeHistoryByDefault);
        setConfirmScopeExpansion(prefs.confirmScopeExpansion);
        setDefaultWebResearch(prefs.defaultWebResearch);
        setParallelResearchMode(prefs.parallelResearchMode);
        setContextBudgetMode(prefs.contextBudgetMode);
        setDefaultWriteKind(prefs.defaultWriteKind);
        setDefaultWriteScope(prefs.defaultWriteScope);
        setDefaultWriteLength(prefs.defaultWriteLength);
        setDefaultBibtexSeparate(prefs.defaultBibtexSeparate);

        const sessionCrawler = getSessionCrawlerConfig();
        const resolvedCrawlerEndpoint = prefs.crawlerEndpoint || sessionCrawler.endpoint;
        setCrawlerEndpoint(resolvedCrawlerEndpoint);
        setCrawlerToken(sessionCrawler.token);
        savedCrawlerRef.current = { endpoint: resolvedCrawlerEndpoint, token: sessionCrawler.token };
        setEncryptedCrawlerToken(prefs.encryptedCrawlerToken);
        setSessionCrawlerConfig({ endpoint: resolvedCrawlerEndpoint });
        profilesRef.current[prefs.provider] = {
          encryptedKey: !local && prefs.encryptedKey ? prefs.encryptedKey : '',
          baseUrl: prefs.baseUrl,
          modelName: prefs.modelName,
          timeoutSeconds: prefs.timeoutSeconds,
          reasoningEffort: prefs.reasoningEffort,
        };
        savedEndpointsRef.current[prefs.provider] = prefs.baseUrl;
      } else {
        const sessionCrawler = getSessionCrawlerConfig();
        setDefaultMode(DEFAULT_AI_STORED_PREFERENCES.defaultMode);
        setTemperature(DEFAULT_AI_STORED_PREFERENCES.temperature);
        setFollowUpSuggestions(DEFAULT_AI_STORED_PREFERENCES.followUpSuggestions);
        setDefaultSourceSharing(DEFAULT_AI_STORED_PREFERENCES.defaultSourceSharing);
        setIncludeHistoryByDefault(DEFAULT_AI_STORED_PREFERENCES.includeHistoryByDefault);
        setConfirmScopeExpansion(DEFAULT_AI_STORED_PREFERENCES.confirmScopeExpansion);
        setDefaultWebResearch(DEFAULT_AI_STORED_PREFERENCES.defaultWebResearch);
        setParallelResearchMode(DEFAULT_AI_STORED_PREFERENCES.parallelResearchMode);
        setContextBudgetMode(DEFAULT_AI_STORED_PREFERENCES.contextBudgetMode);
        setDefaultWriteKind(DEFAULT_AI_STORED_PREFERENCES.defaultWriteKind);
        setDefaultWriteScope(DEFAULT_AI_STORED_PREFERENCES.defaultWriteScope);
        setDefaultWriteLength(DEFAULT_AI_STORED_PREFERENCES.defaultWriteLength);
        setDefaultBibtexSeparate(DEFAULT_AI_STORED_PREFERENCES.defaultBibtexSeparate);
        setCrawlerEndpoint(sessionCrawler.endpoint);
        setCrawlerToken(sessionCrawler.token);
        savedCrawlerRef.current = { endpoint: sessionCrawler.endpoint, token: sessionCrawler.token };
        setEncryptedCrawlerToken('');
      }
      setAiDirty(false);
      setCrawlerCheckStatus('');
    } catch {
      // Ignore malformed stored AI preferences
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const frame = requestAnimationFrame(() => {
      loadAiPreferences();
      setProductivity(readEditorProductivityPreferences());
      setContextMenus(readContextMenuPolicy());
      setChatHistoryEnabled(readAiChatHistoryEnabled());
      setCustomCursorEnabled(readCustomCursorEnabled());
      setAiMessage('');
      setStorageMessage('');
      setHistoryStatus('');
    });
    Promise.all([
      fetch('/api/system', { cache: 'no-store', signal: controller.signal }),
      fetch('/api/ai/history', { cache: 'no-store', signal: controller.signal }).catch(() => null),
    ])
      .then(async ([sysRes, histRes]) => {
        if (controller.signal.aborted) return;
        if (sysRes.ok) {
          const sysData = (await sysRes.json()) as SystemSnapshot;
          if (!controller.signal.aborted) {
            if (sysData.settings?.defaultEngine) setDefaultEngine(sysData.settings.defaultEngine);
            if (typeof sysData.settings?.backupMinutes === 'number') setBackupMinutes(sysData.settings.backupMinutes);
            if (typeof sysData.settings?.previewDays === 'number') setPreviewDays(sysData.settings.previewDays);
            else setPreviewDays(0);
            if (sysData.chatHistoryDir) setChatHistoryDir(sysData.chatHistoryDir);
            if (typeof sysData.chatHistoryBytes === 'number') setChatHistoryBytes(sysData.chatHistoryBytes);
          }
        }
        if (histRes && histRes.ok && !controller.signal.aborted) {
          const histData = (await histRes.json()) as { storageDir?: string; totalBytes?: number };
          if (!controller.signal.aborted) {
            if (histData.storageDir) setChatHistoryDir(histData.storageDir);
            if (typeof histData.totalBytes === 'number') setChatHistoryBytes(histData.totalBytes);
          }
        }
      })
      .catch(() => {
        // Ignore abort / transient fetch issues
      });
    return () => {
      cancelAnimationFrame(frame);
      controller.abort();
    };
  }, [open, loadAiPreferences]);

  // Local model discovery when AI tab is active and local provider selected
  useEffect(() => {
    if (!open || activeTab !== 'ai' || !isLocal) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setModelsLoading(true);
      setModelsError('');
      setLocalModelsList([]);
      try {
        const query = new URLSearchParams({ provider, ...(baseUrl ? { baseUrl } : {}) });
        const response = await fetch(`/api/ai/local?${query}`, { signal: controller.signal });
        const data = (await response.json()) as {
          error?: string;
          models?: string[];
          modelDetails?: AIModel[];
        };
        if (!response.ok) throw new Error(data.error || 'Could not detect models.');
        if (controller.signal.aborted) return;
        const nextModels = data.models || [];
        setLocalModelsList(nextModels);
        setLocalModelDetails(data.modelDetails || []);
        setModelName(current => preferredLocalModel(current, nextModels, data.modelDetails));
        if (!nextModels.length) {
          setModelsError('Server connected, but no chat models are available. Load a model and refresh.');
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setModelsError((err as Error).message || 'Could not detect local models.');
        }
      } finally {
        if (!controller.signal.aborted) setModelsLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, activeTab, isLocal, provider, baseUrl, refreshModelsTick]);

  const handleSaveAiSettings = async (): Promise<boolean> => {
    setAiSaving(true);
    setAiMessage('');
    try {
      const parsedInput = timeoutInput.trim() === '' ? timeoutSeconds : Number(timeoutInput);
      const normalizedTimeout = normalizeAITimeout(parsedInput);
      setTimeoutSeconds(normalizedTimeout);
      setTimeoutInput(String(normalizedTimeout));

      const effectiveBaseUrl = !AI_PROVIDER_CAPABILITIES[provider].supportsBaseUrl ? '' : baseUrl.trim();
      const prevSavedEndpoint =
        (savedEndpointsRef.current[provider] || '').trim() || providerCaps.defaultBaseUrl;
      const nextSavedEndpoint = effectiveBaseUrl || providerCaps.defaultBaseUrl;
      const endpointChanged =
        !isLocal &&
        providerCaps.supportsBaseUrl &&
        normalizeCredentialEndpoint(prevSavedEndpoint) !== normalizeCredentialEndpoint(nextSavedEndpoint);

      let unlockedKey = isLocal ? '' : apiKey.trim();
      let cipher = encryptedKey;
      let endpointClearedKey = false;
      if (isLocal) {
        cipher = '';
      } else if (endpointChanged && !unlockedKey) {
        if (cipher) endpointClearedKey = true;
        cipher = '';
        unlockedKey = '';
      } else if (unlockedKey) {
        cipher = masterPass ? await encryptApiKey(unlockedKey, masterPass) : '';
      } else if (cipher && masterPass) {
        unlockedKey = await decryptApiKey(cipher, masterPass);
        if (!cipher.startsWith('v3:')) cipher = await encryptApiKey(unlockedKey, masterPass);
      }

      const trimmedEndpoint = crawlerEndpoint.trim();
      let resolvedCrawlerToken = crawlerToken.trim();
      let crawlerCipher = encryptedCrawlerToken;
      if (resolvedCrawlerToken) {
        crawlerCipher = masterPass ? await encryptApiKey(resolvedCrawlerToken, masterPass) : '';
      } else if (crawlerCipher && masterPass) {
        resolvedCrawlerToken = await decryptApiKey(crawlerCipher, masterPass);
        if (!crawlerCipher.startsWith('v3:')) {
          crawlerCipher = await encryptApiKey(resolvedCrawlerToken, masterPass);
        }
      }
      setSessionCrawlerConfig({ endpoint: trimmedEndpoint, token: resolvedCrawlerToken });
      savedCrawlerRef.current = { endpoint: trimmedEndpoint, token: resolvedCrawlerToken };

      const normalizedTemp = normalizeTemperature(temperature);
      const storedPrefs = {
        schemaVersion: 2 as const,
        provider,
        encryptedKey: cipher,
        baseUrl: effectiveBaseUrl,
        modelName,
        defaultMode,
        temperature: normalizedTemp,
        timeoutSeconds: normalizedTimeout,
        reasoningEffort,
        followUpSuggestions,
        defaultSourceSharing,
        includeHistoryByDefault,
        confirmScopeExpansion,
        defaultWebResearch,
        crawlerEndpoint: trimmedEndpoint,
        encryptedCrawlerToken: crawlerCipher,
        parallelResearchMode,
        contextBudgetMode,
        defaultWriteKind,
        defaultWriteScope,
        defaultWriteLength,
        defaultBibtexSeparate,
      };

      // CRITICAL PRIVACY INVARIANT: never store plaintext apiKey, crawlerToken, or masterPass in localStorage.
      localStorage.setItem('vezquill_ai_config', serializeAIConfigForStorage(storedPrefs));
      profilesRef.current[provider] = {
        apiKey: isLocal ? '' : apiKey.trim(),
        encryptedKey: cipher,
        baseUrl: effectiveBaseUrl,
        modelName,
        timeoutSeconds: normalizedTimeout,
        reasoningEffort,
      };
      savedEndpointsRef.current[provider] = effectiveBaseUrl;
      localStorage.setItem('vezquill_ai_profiles', JSON.stringify(sanitizeAIProfiles(profilesRef.current)));

      setActiveCredential(provider, effectiveBaseUrl, unlockedKey);
      setBaseUrl(effectiveBaseUrl);
      setTemperature(normalizedTemp);
      setEncryptedKey(cipher);
      setEncryptedCrawlerToken(crawlerCipher);
      if (resolvedCrawlerToken) setCrawlerToken(resolvedCrawlerToken);
      setMasterPass('');
      setAiDirty(false);
      setAiMessage(
        endpointClearedKey
          ? 'Endpoint changed — previous saved key was cleared so it cannot be sent to a different endpoint.'
          : (apiKey.trim() || resolvedCrawlerToken) && !masterPass
          ? 'Settings saved. Credentials without a master password stay session-only in memory.'
          : 'AI provider settings saved.'
      );
      window.dispatchEvent(
        new CustomEvent('vezquill:status-toast', {
          detail: {
            text: endpointClearedKey
              ? 'Endpoint changed — saved key cleared'
              : (apiKey.trim() || resolvedCrawlerToken) && !masterPass
              ? 'Settings saved (session-only credentials)'
              : 'Settings saved',
          },
        })
      );
      window.dispatchEvent(
        new CustomEvent('vezquill:ai-config-updated', {
          detail: {
            provider,
            baseUrl: effectiveBaseUrl,
            modelName,
            defaultMode,
            temperature: normalizedTemp,
            timeoutSeconds: normalizedTimeout,
            reasoningEffort,
            followUpSuggestions,
            defaultSourceSharing,
            includeHistoryByDefault,
            confirmScopeExpansion,
            defaultWebResearch,
            parallelResearchMode,
            contextBudgetMode,
            defaultWriteKind,
            defaultWriteScope,
            defaultWriteLength,
            defaultBibtexSeparate,
            crawlerEndpoint: trimmedEndpoint,
          },
        })
      );
      return true;
    } catch (err) {
      setAiMessage((err as Error).message || 'Could not save AI settings.');
      return false;
    } finally {
      setAiSaving(false);
    }
  };

  // Listen for direct "Open Hub" jumps from Assist popover.
  useEffect(() => {
    const openHub = () => setCrawlGuideOpen(true);
    window.addEventListener('vezquill:open-web-hub', openHub);
    return () => window.removeEventListener('vezquill:open-web-hub', openHub);
  }, []);

  // Hybrid auto-save (~250ms debounced) for harmless AI preferences; secrets/endpoints use inline Save credentials.
  useEffect(() => {
    if (!open || activeTab !== 'ai') return;
    if (!autoSaveReadyRef.current) {
      autoSaveReadyRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      try {
        const effectiveBaseUrl = !AI_PROVIDER_CAPABILITIES[provider].supportsBaseUrl ? '' : baseUrl.trim();
        const prevProfile = profilesRef.current[provider] || {};
        const normalizedTemp = normalizeTemperature(temperature);
        const normalizedTimeout = normalizeAITimeout(timeoutSeconds);
        const prefs = {
          schemaVersion: 2 as const,
          provider,
          encryptedKey: isLocalAIProvider(provider) ? '' : encryptedKey,
          baseUrl: effectiveBaseUrl,
          modelName,
          defaultMode,
          temperature: normalizedTemp,
          timeoutSeconds: normalizedTimeout,
          reasoningEffort,
          followUpSuggestions,
          defaultSourceSharing,
          includeHistoryByDefault,
          confirmScopeExpansion,
          defaultWebResearch,
          crawlerEndpoint: crawlerEndpoint.trim(),
          encryptedCrawlerToken,
          parallelResearchMode,
          contextBudgetMode,
          defaultWriteKind,
          defaultWriteScope,
          defaultWriteLength,
          defaultBibtexSeparate,
        };
        localStorage.setItem('vezquill_ai_config', serializeAIConfigForStorage(prefs));
        profilesRef.current[provider] = {
          ...prevProfile,
          encryptedKey: isLocalAIProvider(provider) ? '' : prevProfile.encryptedKey || encryptedKey,
          baseUrl: effectiveBaseUrl,
          modelName,
          timeoutSeconds: normalizedTimeout,
          reasoningEffort,
        };
        localStorage.setItem('vezquill_ai_profiles', JSON.stringify(sanitizeAIProfiles(profilesRef.current)));
        window.dispatchEvent(
          new CustomEvent('vezquill:ai-config-updated', {
            detail: {
              provider,
              baseUrl: effectiveBaseUrl,
              modelName,
              defaultMode,
              temperature: normalizedTemp,
              timeoutSeconds: normalizedTimeout,
              reasoningEffort,
              followUpSuggestions,
              defaultSourceSharing,
              includeHistoryByDefault,
              confirmScopeExpansion,
              defaultWebResearch,
              parallelResearchMode,
              contextBudgetMode,
              defaultWriteKind,
              defaultWriteScope,
              defaultWriteLength,
              defaultBibtexSeparate,
              crawlerEndpoint: crawlerEndpoint.trim(),
            },
          })
        );
      } catch { /* Ignore quota errors during background preference auto-save. */ }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    open, activeTab, provider, modelName, defaultMode, temperature, timeoutSeconds, reasoningEffort,
    followUpSuggestions, defaultSourceSharing, includeHistoryByDefault, confirmScopeExpansion,
    defaultWebResearch, parallelResearchMode, contextBudgetMode, defaultWriteKind,
    defaultWriteScope, defaultWriteLength, defaultBibtexSeparate, baseUrl, encryptedKey,
    crawlerEndpoint, encryptedCrawlerToken,
  ]);

  const attemptClose = async () => {
    if (confirming || crawlGuideOpen || aiSaving) return;
    setAiDirty(false);
    onClose();
  };

  const panelRef = usePanelFocus<HTMLElement>(open, () => {
    void attemptClose();
  }, confirming || crawlGuideOpen || aiSaving);
  const backdropDismiss = useBackdropDismiss(() => {
    void attemptClose();
  }, confirming || crawlGuideOpen || aiSaving);

  if (!open) return null;

  const handleProviderChange = (value: string) => {
    const next = value as AIConfig['provider'];
    if (isLocalAIProvider(provider)) lastLocalProviderRef.current = provider;
    else lastCloudProviderRef.current = provider;
    if (isLocalAIProvider(next)) lastLocalProviderRef.current = next;
    else lastCloudProviderRef.current = next;
    profilesRef.current[provider] = {
      apiKey,
      encryptedKey,
      baseUrl: !AI_PROVIDER_CAPABILITIES[provider].supportsBaseUrl ? '' : baseUrl,
      modelName,
      timeoutSeconds,
      reasoningEffort,
    };
    const profile = profilesRef.current[next] || {};
    const nextIsLocal = isLocalAIProvider(next);
    setProvider(next);
    setMasterPass('');
    setAiMessage('');
    setApiKey(nextIsLocal ? '' : profile.apiKey || '');
    setEncryptedKey(nextIsLocal ? '' : profile.encryptedKey || '');
    setBaseUrl(!AI_PROVIDER_CAPABILITIES[next].supportsBaseUrl ? '' : profile.baseUrl || '');
    setModelName(
      next === 'gemini' && profile.modelName === 'gemini-1.5-flash'
        ? defaultModelForProvider(next)
        : profile.modelName || defaultModelForProvider(next)
    );
    const normalized = normalizeAITimeout(profile.timeoutSeconds);
    setTimeoutSeconds(normalized);
    setTimeoutInput(String(normalized));
    setReasoningEffort(normalizeReasoningEffort(profile.reasoningEffort, DEFAULT_AI_STORED_PREFERENCES.reasoningEffort));
    setLocalModelsList([]);
    setModelsError('');
    setAiDirty(true);
  };

  const handleResetAiDefaults = () => {
    setDefaultMode(DEFAULT_AI_STORED_PREFERENCES.defaultMode);
    setTemperature(DEFAULT_AI_STORED_PREFERENCES.temperature);
    setFollowUpSuggestions(DEFAULT_AI_STORED_PREFERENCES.followUpSuggestions);
    setTimeoutSeconds(DEFAULT_AI_STORED_PREFERENCES.timeoutSeconds);
    setTimeoutInput(String(DEFAULT_AI_STORED_PREFERENCES.timeoutSeconds));
    setReasoningEffort(DEFAULT_AI_STORED_PREFERENCES.reasoningEffort);
    setDefaultSourceSharing(DEFAULT_AI_STORED_PREFERENCES.defaultSourceSharing);
    setIncludeHistoryByDefault(DEFAULT_AI_STORED_PREFERENCES.includeHistoryByDefault);
    setConfirmScopeExpansion(DEFAULT_AI_STORED_PREFERENCES.confirmScopeExpansion);
    setDefaultWebResearch(DEFAULT_AI_STORED_PREFERENCES.defaultWebResearch);
    setParallelResearchMode(DEFAULT_AI_STORED_PREFERENCES.parallelResearchMode);
    setContextBudgetMode(DEFAULT_AI_STORED_PREFERENCES.contextBudgetMode);
    setDefaultWriteKind(DEFAULT_AI_STORED_PREFERENCES.defaultWriteKind);
    setDefaultWriteScope(DEFAULT_AI_STORED_PREFERENCES.defaultWriteScope);
    setDefaultWriteLength(DEFAULT_AI_STORED_PREFERENCES.defaultWriteLength);
    setDefaultBibtexSeparate(DEFAULT_AI_STORED_PREFERENCES.defaultBibtexSeparate);
    setAiDirty(true);
    setAiMessage('AI defaults restored in form. Click Save AI Settings to apply (saved chats, accent, and layout stay intact).');
  };

  const handleTestCrawler = async () => {
    setCrawlerChecking(true);
    setCrawlerCheckStatus('');
    try {
      let token = crawlerToken.trim();
      if (!token && encryptedCrawlerToken && masterPass) {
        token = await decryptApiKey(encryptedCrawlerToken, masterPass);
        setCrawlerToken(token);
      }
      setSessionCrawlerConfig({ endpoint: crawlerEndpoint.trim(), token });
      const response = await fetch('/api/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'crawler-check',
          crawler: { endpoint: crawlerEndpoint.trim() || undefined, token: token || undefined },
        }),
      });
      const data = (await response.json()) as { ok?: boolean; ready?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Could not reach Crawl4AI bridge.');
      }
      if (data.ready) setPrivateCrawlInstalled(prev => prev || isManagedPrivateEndpoint(crawlerEndpoint));
      setCrawlerCheckStatus(
        data.ready
          ? 'Crawl4AI bridge connected and ready.'
          : 'Bridge reachable, but crawl4ai package is not installed yet. See setup guide.'
      );
    } catch (err) {
      setCrawlerCheckStatus((err as Error).message || 'Could not test Crawl4AI bridge.');
    } finally {
      setCrawlerChecking(false);
    }
  };

  const handleToggleChatHistory = (enabled: boolean) => {
    const saved = writeAiChatHistoryEnabled(enabled);
    setChatHistoryEnabled(saved);
    setHistoryStatus(saved ? 'Local chat history enabled.' : 'Local chat history paused. New chats stay temporary.');
  };

  const handleClearAllChatHistory = async () => {
    setConfirming(true);
    try {
      const answer = await ask({
        title: 'Delete all saved AI chat history?',
        message:
          'This permanently deletes all saved conversations in your personal chat-history folder. Your LaTeX papers and snapshots are not affected.',
        confirmLabel: 'Delete all chat history',
        cancelLabel: 'Cancel',
        tone: 'danger',
      });
      if (!answer) return;
      setHistoryClearing(true);
      const response = await fetch('/api/ai/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear-all', confirm: true }),
      });
      const result = (await response.json()) as {
        ok?: boolean;
        error?: string;
        storageDir?: string;
        totalBytes?: number;
        deletedCount?: number;
      };
      if (!response.ok || !result.ok) {
        throw new Error(result.error || 'Could not delete chat history.');
      }
      if (result.storageDir) setChatHistoryDir(result.storageDir);
      setChatHistoryBytes(result.totalBytes ?? 0);
      setHistoryStatus(
        `Deleted ${result.deletedCount ?? 0} saved conversation${result.deletedCount === 1 ? '' : 's'}.`
      );
      onStorageChanged?.();
      window.dispatchEvent(new Event('vezquill:ai-history-cleared'));
    } catch (err) {
      setHistoryStatus((err as Error).message || 'Could not delete chat history.');
    } finally {
      setHistoryClearing(false);
      setConfirming(false);
    }
  };

  const handleEngineChoose = async (engine: ProjectMetadata['engine']) => {
    try {
      const response = await fetch('/api/system', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'configure', defaultEngine: engine }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || 'Could not save default TeX engine.');
      setDefaultEngine(engine);
      void refreshSystemStatus({ force: true });
      onEnginesSaved?.();
    } catch {
      // VezquillSetup shows its own inline feedback if needed
    }
  };

  const handleConfigureSystem = async (patch: { backupMinutes?: number; previewDays?: number }) => {
    setStorageBusy(true);
    setStorageMessage('');
    try {
      const response = await fetch('/api/system', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'configure', ...patch }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || 'Could not update storage settings.');
      if (patch.backupMinutes !== undefined) setBackupMinutes(patch.backupMinutes);
      if (patch.previewDays !== undefined) setPreviewDays(patch.previewDays);
      setStorageMessage('Backup and cache settings saved.');
      onStorageChanged?.();
    } catch (err) {
      setStorageMessage((err as Error).message || 'Could not update storage settings.');
    } finally {
      setStorageBusy(false);
    }
  };

  const handlePurgePreviews = async () => {
    setConfirming(true);
    try {
      const answer = await ask({
        title: 'Clear recorded preview caches?',
        message:
          'Recompile to restore PDF navigation. Source files, snapshots, and AI chat history are kept.',
        confirmLabel: 'Clear preview caches',
      });
      if (!answer) return;
      setStorageBusy(true);
      const response = await fetch('/api/system', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'purge-previews', confirm: true }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; removed?: number };
      if (!response.ok || !data.ok) throw new Error(data.error || 'Could not clear preview caches.');
      setStorageMessage(`Cleared ${data.removed ?? 0} preview cache${data.removed === 1 ? '' : 's'}.`);
      onStorageChanged?.();
    } catch (err) {
      setStorageMessage((err as Error).message || 'Could not clear preview caches.');
    } finally {
      setStorageBusy(false);
      setConfirming(false);
    }
  };

  const updateProductivity = (patch: Partial<EditorProductivityPreferences>) => {
    setProductivity(writeEditorProductivityPreferences(patch));
  };

  const updateContextZone = (zone: ContextMenuZone, enabled: boolean) => {
    setContextMenus(writeContextMenuPolicy({ [zone]: enabled }));
  };

  return (
    <div
      className="global-settings-backdrop"
      {...backdropDismiss}
    >
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={engineCheckOnly ? 'TeX Engine Check' : 'Vezquill Settings'}
        className={`global-settings-modal${engineCheckOnly ? ' global-settings-modal--engine-only' : ''}${expanded && !engineCheckOnly ? ' is-modal-expanded' : ''}`}
      >
        <header className="global-settings-header">
          <div className="vq-modal-head-leading">
            <ModalWindowControls
              onClose={() => void attemptClose()}
              closeLabel={engineCheckOnly ? 'Close engine check' : 'Close settings'}
              expandable={!engineCheckOnly}
              expanded={expanded}
              onToggleExpand={() => setExpanded(v => !v)}
            />
            <div>
              <h2>{engineCheckOnly ? 'TeX Engine Check' : 'Vezquill Settings'}</h2>
              <p>
                {engineCheckOnly
                  ? 'Detect installed compilers, inspect tool paths, or verify welcome package compilation.'
                  : 'Configure TeX engines, appearance, AI providers, editor productivity, context menus, and storage.'}
              </p>
            </div>
          </div>
        </header>

        <div className={`global-settings-body${engineCheckOnly ? ' global-settings-body--single' : ''}`}>
          {!engineCheckOnly && (
            <div className="global-settings-tabs-wrap">
            <nav ref={tabsNavRef} className="global-settings-tabs" role="tablist" aria-label="Settings sections">
              <input className="vq-filter" type="search" placeholder="Find settings" aria-label="Find settings" value={filterTabs} onChange={e=>filterSections(e.target.value)}/>
              {TABS.filter(tab=>tab.label.toLowerCase().includes(filterTabs.trim().toLowerCase())).map(tab => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    id={`gs-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    aria-controls={`gs-panel-${tab.id}`}
                    className="gs-tab"
                    onClick={() => setActiveTab(tab.id)}
                  >
                    <Icon size={16} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
            </div>
          )}

          {engineCheckOnly ? (
            <div className="global-settings-panel">
              <div className="gs-section">
                <div className="gs-section-head">
                  <div>
                    <h3>TeX Engines &amp; Verification</h3>
                    <p>Choose your default compiler, inspect tool paths, or verify welcome package compilation.</p>
                  </div>
                </div>
                <VezquillSetup
                  embedded
                  engine={defaultEngine}
                  onChoose={handleEngineChoose}
                  onClose={onClose}
                />
              </div>
            </div>
          ) : (
          <div
            role="tabpanel"
            id={`gs-panel-${activeTab}`}
            aria-labelledby={`gs-tab-${activeTab}`}
            className="global-settings-panel"
          >
            {activeTab === 'tex' && (
              <>
                <div className="gs-banner">
                  <span>Need to configure Gemini, OpenAI, Ollama, LM Studio, or local chat history?</span>
                  <button type="button" className="btn-secondary" onClick={() => setActiveTab('ai')}>
                    <Sparkles size={14} /> Go to AI Settings
                  </button>
                </div>

                <div className="gs-section">
                  <div className="gs-section-head">
                    <div>
                      <h3>Appearance</h3>
                      <p>Choose the accent palette and cursor style used across the Dashboard and LaTeX workstation.</p>
                    </div>
                  </div>
                  <AccentPicker />
                  <div className="gs-setting-item">
                    <div className="gs-setting-copy">
                      <strong>Custom SVG cursor</strong>
                      <small>
                        Use Vezquill’s accent-tinted geometric vector cursors across the app. Turn off to revert to your
                        operating system cursor.
                      </small>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={customCursorEnabled}
                      aria-label="Custom SVG cursor"
                      className="ios-switch"
                      onClick={() => setCustomCursorEnabled(writeCustomCursorEnabled(!customCursorEnabled))}
                    />
                  </div>
                  <div className="gs-setting-item">
                    <div className="gs-setting-copy">
                      <strong>Floating glass islands</strong>
                      <small>
                        Detached rounded Liquid Glass panels for Explorer, Editor, PDF preview, Assist, and the status
                        dock. Turn off for the classic flush non-island workbench layout.
                      </small>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={workbenchLayout === 'islands'}
                      aria-label="Floating glass islands"
                      className="ios-switch"
                      onClick={() => {
                        const next: WorkbenchLayoutMode = workbenchLayout === 'islands' ? 'flush' : 'islands';
                        setWorkbenchLayout(writeWorkbenchLayout(next));
                      }}
                    />
                  </div>
                </div>

                <PackageSettings/>

                <div className="gs-section">
                  <div className="gs-section-head">
                    <div>
                      <h3>TeX Engines &amp; Verification</h3>
                      <p>Choose your default compiler, inspect tool paths, or verify welcome package compilation.</p>
                    </div>
                  </div>
                  <VezquillSetup
                    embedded
                    engine={defaultEngine}
                    onChoose={handleEngineChoose}
                    onClose={onClose}
                  />
                </div>
              </>
            )}

            {activeTab === 'ai' && (
              <>
                <div ref={chatSettingsRef} className="workspace-chat-options" />
                <section className="gs-section" aria-labelledby="gs-ai-provider-heading">
                  <div className="gs-section-head">
                    <div>
                      <h3 id="gs-ai-provider-heading" className="gs-section-title">
                        <Sparkles size={16} aria-hidden="true" />
                        <span>Provider &amp; Models</span>
                      </h3>
                      <p>
                        Choose an on-device server for offline local inference or connect a cloud API key. Managed AI
                        runtime installation and hardware model downloads are deferred to a later phase; connect an
                        already-installed LM Studio or Ollama server here.
                      </p>
                    </div>
                  </div>

                  <div className="gs-zone-grid" role="group" aria-label="AI provider category">
                    <button
                      type="button"
                      className={`gs-zone-card gs-choice-card${isLocal ? ' is-selected' : ''}`}
                      aria-pressed={isLocal}
                      onClick={() => {
                        if (!isLocal) handleProviderChange(lastLocalProviderRef.current || DEFAULT_LOCAL_PROVIDER);
                      }}
                    >
                      <div className="gs-choice-head">
                        <strong>Local</strong>
                        <span className="gs-choice-pill">{isLocal ? 'Active' : 'Off'}</span>
                      </div>
                      <small>Run LM Studio or Ollama on this computer. Free and private — no API key needed.</small>
                    </button>
                    <button
                      type="button"
                      className={`gs-zone-card gs-choice-card${!isLocal ? ' is-selected' : ''}`}
                      aria-pressed={!isLocal}
                      onClick={() => {
                        if (isLocal) handleProviderChange(lastCloudProviderRef.current || DEFAULT_CLOUD_PROVIDER);
                      }}
                    >
                      <div className="gs-choice-head">
                        <strong>Cloud</strong>
                        <span className="gs-choice-pill">{!isLocal ? 'Active' : 'Off'}</span>
                      </div>
                      <small>Connect OpenRouter, Gemini, OpenAI, or Anthropic. Uses each provider&apos;s native web search.</small>
                    </button>
                  </div>

                  <Dropdown
                    label={isLocal ? 'Local server' : 'Cloud provider'}
                    value={provider}
                    options={isLocal ? LOCAL_PROVIDER_OPTIONS : CLOUD_PROVIDER_OPTIONS}
                    onChange={handleProviderChange}
                  />

                  <div className="gs-info-strip" role="note">
                    <span>{providerCaps.costSummary}</span>
                  </div>

                  {!isLocal && providerCaps.supportsApiKey && (
                    <div className="gs-field">
                      <label htmlFor="gs-api-key" className="gs-field-label">API Key (masked)</label>
                      <input
                        id="gs-api-key"
                        name="aiApiKey"
                        type="password"
                        autoComplete="off"
                        className="input-dark"
                        placeholder={encryptedKey ? 'Encrypted key saved — enter new key to replace' : `Enter ${provider === 'openrouter' ? 'OpenRouter' : provider === 'anthropic' ? 'Anthropic' : provider === 'openai' ? 'OpenAI' : 'Gemini'} API key...`}
                        value={apiKey}
                        onChange={e => { setApiKey(e.target.value); setAiDirty(true); }}
                      />
                      <span className="gs-help">
                        Preferences auto-save. Click <strong>Save credentials</strong> below to store/encrypt your API key, endpoint, or master password (sent directly to the selected provider).
                      </span>
                      <div className="gs-inline-actions">
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={aiSaving}
                          onClick={() => void handleSaveAiSettings()}
                        >
                          {aiSaving ? 'Saving…' : 'Save credentials'}
                        </button>
                        {aiMessage && <span className="gs-help" role="status">{aiMessage}</span>}
                      </div>
                    </div>
                  )}

                  {isLocal ? (
                    <div className="local-model-settings">
                      <Dropdown
                        label="Local model"
                        value={modelName}
                        options={localModelsList.map(model => {
                          const detail = localModelDetails.find(item => item.id === model);
                          return {
                            value: model,
                            label: detail?.label || model,
                            capability: detail?.vision || 'unknown',
                            detail: `${model} · ${detail?.loaded ? 'Loaded' : 'Available on this computer'}`,
                          };
                        })}
                        onChange={val => { setModelName(val); setAiDirty(true); }}
                        disabled={modelsLoading || !localModelsList.length}
                        placeholder={modelsLoading ? 'Detecting models…' : localModelsList.length ? 'Choose a model' : 'No models detected'}
                      />
                      <div className="local-model-status">
                        <span role="status">
                          {modelsLoading
                            ? 'Connecting to your local server…'
                            : modelsError ||
                              `${localModelsList.length} chat ${localModelsList.length === 1 ? 'model' : 'models'} detected`}
                        </span>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={() => setRefreshModelsTick(v => v + 1)}
                          disabled={modelsLoading}
                        >
                          Refresh
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="gs-field">
                      {(provider === 'openrouter' || provider === 'anthropic') && (
                        <Dropdown
                          label="Quick-pick model"
                          value={(provider === 'openrouter' ? OPENROUTER_CURATED_MODELS : ANTHROPIC_CURATED_MODELS).some(m => m.value === modelName) ? modelName : ''}
                          options={(provider === 'openrouter' ? OPENROUTER_CURATED_MODELS : ANTHROPIC_CURATED_MODELS).map(m => ({ value: m.value, label: m.label, detail: m.value }))}
                          onChange={val => { setModelName(val); setAiDirty(true); }}
                          placeholder="Choose a suggested model or type any ID below"
                        />
                      )}
                      <label htmlFor="gs-model-name" className="gs-field">
                        <span className="gs-field-label">Model Name</span>
                        <input
                          id="gs-model-name"
                          name="aiModelName"
                          type="text"
                          className="input-dark"
                          placeholder={defaultModelForProvider(provider)}
                          value={modelName}
                          onChange={e => { setModelName(e.target.value); setAiDirty(true); }}
                        />
                      </label>
                    </div>
                  )}

                  <details className="gs-advanced">
                    <summary>Advanced provider &amp; credential options</summary>
                    <div className="gs-advanced-body">
                      {providerCaps.supportsBaseUrl && (
                        <label htmlFor="gs-base-url" className="gs-field">
                          <span className="gs-field-label">Base URL / Endpoint</span>
                          <input
                            id="gs-base-url"
                            name="aiBaseUrl"
                            type="text"
                            className="input-dark"
                            placeholder={providerCaps.defaultBaseUrl}
                            value={baseUrl}
                            onChange={e => { setBaseUrl(e.target.value); setAiDirty(true); }}
                          />
                        </label>
                      )}

                      <label htmlFor="gs-master-pass" className="gs-field">
                        <span className="gs-field-label">Master password (masked)</span>
                        <input
                          id="gs-master-pass"
                          name="aiMasterPassword"
                          type="password"
                          autoComplete="off"
                          className="input-dark"
                          value={masterPass}
                          onChange={e => { setMasterPass(e.target.value); setAiDirty(true); }}
                          placeholder={
                            encryptedKey || encryptedCrawlerToken
                              ? 'Enter master password to unlock or re-encrypt'
                              : 'Optional: encrypt saved API key or crawler token'
                          }
                        />
                        <span className="gs-help">
                          Never stored. Without a password, secrets stay only in memory and are omitted from browser
                          storage.
                        </span>
                      </label>
                      <div className="gs-inline-actions">
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={aiSaving}
                          onClick={() => void handleSaveAiSettings()}
                        >
                          {aiSaving ? 'Saving…' : 'Save credentials'}
                        </button>
                      </div>
                    </div>
                  </details>
                </section>

                <section className="gs-section" aria-labelledby="gs-ai-generation-heading">
                  <div className="gs-section-head">
                    <div>
                      <h3 id="gs-ai-generation-heading" className="gs-section-title">
                        <Sliders size={16} aria-hidden="true" />
                        <span>Generation</span>
                      </h3>
                      <p>
                        Set the starting assistant mode and request timeout. Partial answers are preserved if a stream
                        is stopped or interrupted.
                      </p>
                    </div>
                  </div>

                  <Dropdown
                    label="Default assistant mode"
                    value={defaultMode}
                    options={DEFAULT_MODE_OPTIONS}
                    onChange={val => { setDefaultMode(val as AIMode); setAiDirty(true); }}
                  />

                  {(() => {
                    const selectedDetail = isLocal ? localModelDetails.find(item => item.id === modelName) : undefined;
                    const serverOptions = selectedDetail?.reasoningOptions;
                    const allowedEfforts: AIReasoningEffort[] = serverOptions?.length
                      ? serverOptions
                      : ['none', 'low', 'medium', 'high', 'xhigh', 'auto'];
                    const orderedEfforts = (['none', 'low', 'medium', 'high', 'xhigh', 'auto'] as AIReasoningEffort[])
                      .filter(lvl => allowedEfforts.includes(lvl));
                    const effectiveValue = orderedEfforts.includes(reasoningEffort) ? reasoningEffort : 'auto';
                    const serverHint = isLocal
                      ? selectedDetail?.serverReasoningLabels?.length
                        ? `Server reports: ${selectedDetail.serverReasoningLabels.join(' / ')}${selectedDetail.defaultReasoning ? ` (default: ${selectedDetail.defaultReasoning})` : ''}. Unsupported levels fall back automatically.`
                        : selectedDetail
                        ? 'No reasoning flag reported by server for this model — unsupported levels fall back safely.'
                        : 'Select a local model to inspect its server-reported thinking capability.'
                      : 'Passed directly to the cloud provider (unsupported levels fall back automatically on HTTP 400).';
                    return (
                      <div className="gs-field">
                        <Dropdown
                          label="Thinking / reasoning effort"
                          value={effectiveValue}
                          options={orderedEfforts.map(lvl => ({
                            value: lvl,
                            label: REASONING_EFFORT_META[lvl].label,
                            detail: REASONING_EFFORT_META[lvl].detail,
                          }))}
                          onChange={val => {
                            setReasoningEffort(normalizeReasoningEffort(val));
                            setAiDirty(true);
                          }}
                        />
                        <span className="gs-help">{serverHint}</span>
                      </div>
                    );
                  })()}

                  <div className="assist-timeout-settings">
                    <div className="gs-row-between">
                      <span className="gs-field-label">Request timeout</span>
                      <span className="gs-help">{formatAITimeout(timeoutSeconds)}</span>
                    </div>
                    <div className="assist-timeout-presets" role="group" aria-label="Timeout presets">
                      {TIMEOUT_PRESETS.map(preset => (
                        <button
                          key={preset.value}
                          type="button"
                          className="assist-timeout-preset"
                          aria-pressed={timeoutSeconds === preset.value}
                          onClick={() => {
                            setTimeoutSeconds(preset.value);
                            setTimeoutInput(String(preset.value));
                            setAiDirty(true);
                          }}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <div className="gs-field">
                      <span className="gs-help">Custom seconds (30–3600, or 0 for no limit)</span>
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
                          setAiDirty(true);
                          if (raw.trim() === '') return;
                          const val = Number(raw);
                          if (Number.isFinite(val) && val >= 0) {
                            setTimeoutSeconds(Math.min(3600, Math.round(val)));
                          }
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
                  </div>

                  <details className="gs-advanced">
                    <summary>Advanced generation options</summary>
                    <div className="gs-advanced-body">
                      <div className="gs-field">
                        <div className="gs-row-between">
                          <span className="gs-field-label">Sampling temperature</span>
                          <span className="gs-help">{temperature.toFixed(2)}</span>
                        </div>
                        <NumberStepper
                          ariaLabel="Sampling temperature"
                          min={0}
                          max={1.5}
                          step={0.1}
                          inputStep={0.05}
                          defaultValue={DEFAULT_AI_STORED_PREFERENCES.temperature}
                          value={String(temperature)}
                          inputClassName="input-dark"
                          onChange={raw => {
                            const val = Number(raw);
                            if (Number.isFinite(val)) {
                              setTemperature(normalizeTemperature(val));
                              setAiDirty(true);
                            }
                          }}
                        />
                        <span className="gs-help">
                          Lower values (0.1–0.3) keep LaTeX syntax and focused edits predictable.
                        </span>
                      </div>

                      <Checkbox
                        checked={followUpSuggestions}
                        onChange={checked => { setFollowUpSuggestions(checked); setAiDirty(true); }}
                      >
                        Show up to 3 follow-up suggestion chips after completed responses
                      </Checkbox>
                    </div>
                  </details>
                </section>

                <section className="gs-section" aria-labelledby="gs-ai-context-heading">
                  <div className="gs-section-head">
                    <div>
                      <h3 id="gs-ai-context-heading" className="gs-section-title">
                        <FileText size={16} aria-hidden="true" />
                        <span>Source &amp; Context</span>
                      </h3>
                      <p>
                        Control which document content may be shared by default. Per-message scope overrides and context
                        chips in Vezquill Assist apply only to that turn or chat and never silently alter these defaults.
                      </p>
                    </div>
                  </div>

                  <Dropdown
                    label="Default source context"
                    value={defaultSourceSharing}
                    options={SOURCE_SHARING_OPTIONS}
                    onChange={val => { setDefaultSourceSharing(val as AISourceSharingDefault); setAiDirty(true); }}
                  />

                  <details className="gs-advanced">
                    <summary>Advanced context &amp; scope override options</summary>
                    <div className="gs-advanced-body">
                      <Checkbox
                        checked={includeHistoryByDefault}
                        onChange={checked => { setIncludeHistoryByDefault(checked); setAiDirty(true); }}
                      >
                        Include recent conversation turns by default
                      </Checkbox>
                      <Checkbox
                        checked={confirmScopeExpansion}
                        onChange={checked => { setConfirmScopeExpansion(checked); setAiDirty(true); }}
                      >
                        Ask confirmation before expanding source scope beyond current selection
                      </Checkbox>
                    </div>
                  </details>
                </section>

                <section className="gs-section" aria-labelledby="gs-ai-web-heading">
                  <div className="gs-section-head">
                    <div>
                      <h3 id="gs-ai-web-heading" className="gs-section-title">
                        <Globe size={16} aria-hidden="true" />
                        <span>{isLocal ? 'Local Web Research Hub' : 'Native Cloud Web Search'}</span>
                      </h3>
                      <p>
                        {isLocal
                          ? 'Opt-in external research for LM Studio and Ollama. Queries free keyless APIs (Wikipedia, Wikidata, OpenAlex, arXiv, Crossref, PubMed, Europe PMC, Open Library, GDELT, Google News RSS, Hacker News, Stack Exchange) simultaneously with Crawl4AI full-page reading. For website-specific data, paste explicit URLs (comma or newline separated, up to 50).'
                          : `Uses the selected cloud provider's built-in search API — no local Crawl4AI or SearXNG setup needed. ${providerCaps.webSearchSummary}`}
                      </p>
                    </div>
                    {isLocal && (
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setCrawlGuideOpen(true)}
                      >
                        <BookOpen size={14} aria-hidden="true" />
                        Local Web Hub setup
                      </button>
                    )}
                  </div>

                  <Checkbox
                    checked={defaultWebResearch}
                    onChange={checked => { setDefaultWebResearch(checked); setAiDirty(true); }}
                  >
                    Enable Web Research by default for new chats
                  </Checkbox>

                  {isLocal && (
                    <details className="gs-advanced">
                      <summary>Advanced bridge &amp; optional external search providers</summary>
                      <div className="gs-advanced-body">
                        <label htmlFor="gs-searxng-url" className="gs-field">
                          <span className="gs-field-label">Optional external SearXNG URL (session-only)</span>
                          <input
                            id="gs-searxng-url"
                            name="searxngUrl"
                            type="text"
                            className="input-dark"
                            placeholder="https://searx.example.org or http://127.0.0.1:8888"
                            value={getSessionCrawlerConfig().searxngUrl || ''}
                            onChange={e => setSessionCrawlerConfig({ searxngUrl: e.target.value.trim() })}
                          />
                        </label>
                        <label htmlFor="gs-brave-key" className="gs-field">
                          <span className="gs-field-label">Optional Brave Search API key (session-only)</span>
                          <input
                            id="gs-brave-key"
                            name="braveApiKey"
                            type="password"
                            autoComplete="off"
                            className="input-dark"
                            placeholder="Your own Brave Search API key"
                            value={getSessionCrawlerConfig().braveApiKey || ''}
                            onChange={e => setSessionCrawlerConfig({ braveApiKey: e.target.value.trim() })}
                          />
                        </label>
                        <label htmlFor="gs-tavily-key" className="gs-field">
                          <span className="gs-field-label">Optional Tavily Search API key (session-only)</span>
                          <input
                            id="gs-tavily-key"
                            name="tavilyApiKey"
                            type="password"
                            autoComplete="off"
                            className="input-dark"
                            placeholder="Your own Tavily API key"
                            value={getSessionCrawlerConfig().tavilyApiKey || ''}
                            onChange={e => setSessionCrawlerConfig({ tavilyApiKey: e.target.value.trim() })}
                          />
                        </label>
                        <label htmlFor="gs-crawler-endpoint" className="gs-field">
                          <span className="gs-field-label">Local Web Hub bridge endpoint</span>
                        <input
                          id="gs-crawler-endpoint"
                          name="crawlerEndpoint"
                          type="text"
                          className="input-dark"
                          placeholder="http://127.0.0.1:8769"
                          value={crawlerEndpoint}
                          onChange={e => {
                            setCrawlerEndpoint(e.target.value);
                            setSessionCrawlerConfig({ endpoint: e.target.value.trim() });
                            setAiDirty(true);
                          }}
                        />
                      </label>

                      <div className="gs-field">
                        <label htmlFor="gs-crawler-token" className="gs-field-label">Crawler access token (masked)</label>
                        <div className="gs-inline-actions">
                          <input
                            id="gs-crawler-token"
                            type={showCrawlerToken ? 'text' : 'password'}
                            autoComplete="off"
                            className="input-dark"
                            style={{ flex: '1 1 200px', minWidth: 0, fontFamily: 'var(--font-mono, monospace)' }}
                            placeholder={
                              encryptedCrawlerToken
                                ? 'Encrypted token saved — enter new token to replace'
                                : 'VEZQUILL_CRAWL_TOKEN or CRAWL4AI_API_TOKEN (24+ chars)'
                            }
                            value={crawlerToken}
                            onChange={e => {
                              setCrawlerToken(e.target.value);
                              setSessionCrawlerConfig({ token: e.target.value.trim() });
                              setAiDirty(true);
                            }}
                          />
                          <button
                            type="button"
                            className="btn-icon shrink-0"
                            aria-label={showCrawlerToken ? 'Hide crawler token' : 'Show crawler token'}
                            title={showCrawlerToken ? 'Hide token' : 'Show token'}
                            onClick={() => setShowCrawlerToken(v => !v)}
                          >
                            {showCrawlerToken ? <EyeOff size={15} /> : <Eye size={15} />}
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
                            {copiedCrawlerToken ? <Check size={15} /> : <Copy size={15} />}
                          </button>
                          {privateCrawlInstalled && isManagedPrivateEndpoint(crawlerEndpoint) ? (
                            <button
                              type="button"
                              className="btn-secondary"
                              disabled={crawlerRotating}
                              title="Generate a new token and restart the private Crawl4AI bridge with it"
                              onClick={() => {
                                void (async () => {
                                  setCrawlerRotating(true);
                                  setCrawlerCheckStatus('Rotating token & restarting private bridge…');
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
                                    setCrawlerToken(data.token);
                                    setShowCrawlerToken(true);
                                    setSessionCrawlerConfig({ endpoint: data.endpoint, token: data.token });
                                    updateCrawl4AIStatusOptimistic({ privateInstalled: true, bridgeRunning: true, bridgeHealthy: true });
                                    void refreshCrawl4AIStatus({ force: true });
                                    savedCrawlerRef.current = { endpoint: data.endpoint, token: data.token };
                                    setAiDirty(true);
                                    setCrawlerCheckStatus('Rotated token and restarted private Crawl4AI bridge.');
                                  } catch (err) {
                                    setCrawlerCheckStatus((err as Error).message || 'Could not rotate token.');
                                  } finally {
                                    setCrawlerRotating(false);
                                  }
                                })();
                              }}
                            >
                              {crawlerRotating ? 'Rotating…' : 'Rotate & restart bridge'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn-secondary"
                              title="Generate a random 32-character token for your custom or Docker Crawl4AI bridge"
                              onClick={() => {
                                const token = generateCrawlerToken();
                                setCrawlerToken(token);
                                setShowCrawlerToken(true);
                                setSessionCrawlerConfig({ endpoint: crawlerEndpoint.trim(), token });
                                setAiDirty(true);
                                setCrawlerCheckStatus('Generated a new 32-char token for this custom/Docker endpoint. Restart your container or bridge with this same token, then click Test bridge.');
                              }}
                            >
                              Generate token
                            </button>
                          )}
                        </div>
                        {privateCrawlInstalled && isManagedPrivateEndpoint(crawlerEndpoint) && (
                          <span className="gs-help">
                            Managed private bridge on :8769 — rotating automatically restarts the bridge with the new token.
                          </span>
                        )}
                      </div>

                      <div className="gs-inline-actions">
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={crawlerChecking}
                          onClick={() => void handleTestCrawler()}
                        >
                          {crawlerChecking ? 'Testing bridge…' : 'Test bridge'}
                        </button>
                        {crawlerCheckStatus && (
                          <span className="gs-help" role="status">{crawlerCheckStatus}</span>
                        )}
                      </div>
                    </div>
                    </details>
                  )}
                </section>

                <section className="gs-section" aria-labelledby="gs-ai-perf-heading">
                  <div className="gs-section-head">
                    <div>
                      <h3 id="gs-ai-perf-heading" className="gs-section-title">
                        <Gauge size={16} aria-hidden="true" />
                        <span>Performance</span>
                      </h3>
                      <p>
                        Manage model context limits, chunking budgets, and parallel research workers. When a model does
                        not report its context size, Vezquill uses a conservative fallback to avoid truncation failures.
                      </p>
                    </div>
                  </div>

                  <Dropdown
                    label="Parallel research workers"
                    value={parallelResearchMode}
                    options={PARALLEL_MODE_OPTIONS}
                    onChange={val => { setParallelResearchMode(val as AIParallelResearchMode); setAiDirty(true); }}
                  />

                  <details className="gs-advanced">
                    <summary>Advanced context &amp; model-limit options</summary>
                    <div className="gs-advanced-body">
                      <Dropdown
                        label="Context budget mode"
                        value={contextBudgetMode}
                        options={CONTEXT_BUDGET_OPTIONS}
                        onChange={val => { setContextBudgetMode(val as AIContextBudgetMode); setAiDirty(true); }}
                      />
                      <span className="gs-help">
                        Vision image uploads require a model with verified vision capability; unverified models keep
                        text-only chat enabled.
                      </span>
                    </div>
                  </details>
                </section>

                <section className="gs-section" aria-labelledby="gs-ai-writing-heading">
                  <div className="gs-section-head">
                    <div>
                      <h3 id="gs-ai-writing-heading" className="gs-section-title">
                        <PenLine size={16} aria-hidden="true" />
                        <span>Writing</span>
                      </h3>
                      <p>
                        Default document structure for Write mode. Changing current chat options applies only
                        to that conversation.
                      </p>
                    </div>
                  </div>

                  <Dropdown
                    label="Default document type"
                    value={defaultWriteKind}
                    options={WRITE_KIND_OPTIONS}
                    onChange={val => { setDefaultWriteKind(val as AIWriteKind); setAiDirty(true); }}
                  />

                  <details className="gs-advanced">
                    <summary>Advanced writing defaults</summary>
                    <div className="gs-advanced-body">
                      <div className="gs-setting-item">
                        <div className="gs-setting-copy">
                          <strong>Default draft scope</strong>
                          <small>Choose whether Write mode drafts document body content or a full preamble + document.</small>
                        </div>
                        <div className="gs-segmented" role="group" aria-label="Default draft scope">
                          {WRITE_SCOPE_OPTIONS.map(opt => (
                            <button
                              key={opt.value}
                              type="button"
                              aria-pressed={defaultWriteScope === opt.value}
                              onClick={() => { setDefaultWriteScope(opt.value); setAiDirty(true); }}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="gs-setting-item">
                        <div className="gs-setting-copy">
                          <strong>Default draft length</strong>
                          <small>Target detail level for generated sections and reports.</small>
                        </div>
                        <div className="gs-segmented" role="group" aria-label="Default draft length">
                          {WRITE_LENGTH_OPTIONS.map(opt => (
                            <button
                              key={opt.value}
                              type="button"
                              aria-pressed={defaultWriteLength === opt.value}
                              onClick={() => { setDefaultWriteLength(opt.value); setAiDirty(true); }}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <Checkbox
                        checked={defaultBibtexSeparate}
                        onChange={checked => { setDefaultBibtexSeparate(checked); setAiDirty(true); }}
                      >
                        Prepare separate BibTeX entries by default when citations are included
                      </Checkbox>
                    </div>
                  </details>
                </section>

                <section className="gs-section" aria-labelledby="gs-ai-privacy-heading">
                  <div className="gs-section-head">
                    <div>
                      <h3 id="gs-ai-privacy-heading" className="gs-section-title">
                        <ShieldCheck size={16} aria-hidden="true" />
                        <span>Privacy &amp; Storage</span>
                      </h3>
                      <p>
                        <strong>Saved</strong> conversations are stored locally outside the Vezquill installation and
                        project folders so updates, repairs, and uninstalls keep your chat history intact.{' '}
                        <strong>Temporary</strong> threads stay only in this browser tab and are never written to disk.
                      </p>
                    </div>
                  </div>

                  <Checkbox checked={chatHistoryEnabled} onChange={handleToggleChatHistory}>
                    Save chat history locally
                  </Checkbox>

                  <div className="gs-storage-box">
                    <div>
                      <span className="gs-help">Personal chat-history folder</span>
                      <code className="gs-storage-path">{chatHistoryDir || 'Loading…'}</code>
                    </div>
                    <span className="gs-storage-size">{formatBytes(chatHistoryBytes)}</span>
                  </div>

                  {historyStatus && (
                    <div className="gs-status" role="status">
                      {historyStatus}
                    </div>
                  )}

                  <div className="gs-actions">
                    <button
                      type="button"
                      className="gs-danger-btn"
                      disabled={historyClearing}
                      onClick={handleClearAllChatHistory}
                    >
                      <Trash2 size={14} />
                      {historyClearing ? 'Deleting…' : 'Delete all chat history'}
                    </button>
                  </div>

                  <details className="gs-advanced">
                    <summary>Recovery &amp; preference reset</summary>
                    <div className="gs-advanced-body">
                      <p className="gs-help">
                        Reset AI settings back to stable defaults without touching saved conversations, workspace
                        accent, or Floating Glass Islands layout.
                      </p>
                      <div className="gs-actions">
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={handleResetAiDefaults}
                        >
                          <RotateCcw size={14} />
                          Reset AI defaults
                        </button>
                      </div>
                    </div>
                  </details>
                </section>

                <div className="gs-ai-save-bar">
                  <div className="gs-status" role="status">
                    {aiMessage || 'Preferences auto-save automatically. Use Save credentials for API keys, endpoints, or passwords.'}
                  </div>
                </div>
              </>
            )}

            {activeTab === 'productivity' && (
              <>
                <div className="gs-banner">
                  <span>Changes apply immediately to every open LaTeX editor tab.</span>
                  <button type="button" className="btn-secondary" onClick={() => setActiveTab('ai')}>
                    <Sparkles size={14} /> Go to AI Settings
                  </button>
                </div>

                <div className="gs-section">
                  <div className="gs-section-head">
                    <div>
                      <h3>Editor &amp; Productivity</h3>
                      <p>Control inline math previews, selection quick-AI, table pasting, tabs, and Zen reading width.</p>
                    </div>
                  </div>

                  <div className="gs-setting-item">
                    <div className="gs-setting-copy">
                      <strong>Live Inline Math Preview</strong>
                      <small>Render KaTeX equations above the active math expression while editing.</small>
                    </div>
                    <div className="gs-segmented" role="group" aria-label="Live Inline Math Preview">
                      {(
                        [
                          { value: 'auto', label: 'Auto' },
                          { value: 'manual', label: 'On-demand' },
                          { value: 'off', label: 'Off' },
                        ] as { value: FeatureTriMode; label: string }[]
                      ).map(opt => (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={productivity.mathPreviewMode === opt.value}
                          onClick={() => updateProductivity({ mathPreviewMode: opt.value })}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="gs-setting-item">
                    <div className="gs-setting-copy">
                      <strong>Floating Quick-AI Selection Pill</strong>
                      <small>Quick actions (Polish, Shorten, Explain math) when selecting LaTeX source.</small>
                    </div>
                    <div className="gs-segmented" role="group" aria-label="Floating Quick-AI Selection Pill">
                      {(
                        [
                          { value: 'auto', label: 'Auto' },
                          { value: 'manual', label: 'On-demand' },
                          { value: 'off', label: 'Off' },
                        ] as { value: FeatureTriMode; label: string }[]
                      ).map(opt => (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={productivity.quickAiPillMode === opt.value}
                          onClick={() => updateProductivity({ quickAiPillMode: opt.value })}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="gs-setting-item">
                    <div className="gs-setting-copy">
                      <strong>Spreadsheet / CSV Table Paste</strong>
                      <small>Detect tables with evenly spaced columns in spreadsheet, TSV or CSV data. Choose Prompt to review each conversion. LaTeX source stays unchanged.</small>
                    </div>
                    <div className="gs-segmented" role="group" aria-label="Spreadsheet / CSV Table Paste">
                      {(
                        [
                          { value: 'prompt', label: 'Prompt' },
                          { value: 'auto', label: 'Auto' },
                          { value: 'off', label: 'Off' },
                        ] as { value: CsvPasteMode; label: string }[]
                      ).map(opt => (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={productivity.csvPasteMode === opt.value}
                          onClick={() => updateProductivity({ csvPasteMode: opt.value })}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="gs-setting-item">
                    <div className="gs-setting-copy">
                      <strong>Multi-File Editor Tabs</strong>
                      <small>Keep recently opened project files pinned in a tab strip above the editor.</small>
                    </div>
                    <Checkbox
                      checked={productivity.multiFileTabs}
                      onChange={checked => updateProductivity({ multiFileTabs: checked })}
                    >
                      Enabled
                    </Checkbox>
                  </div>

                  <div className="gs-setting-item">
                    <div className="gs-setting-copy">
                      <strong>Zen Reading Width</strong>
                      <small>Column width used when Focus / Zen writing mode (Alt+Shift+Z) is active.</small>
                    </div>
                    <div className="gs-segmented" role="group" aria-label="Zen Reading Width">
                      {(
                        [
                          { value: 'comfortable', label: 'Comfortable (72ch)' },
                          { value: 'wide', label: 'Wide' },
                        ] as { value: ZenReadingWidth; label: string }[]
                      ).map(opt => (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={productivity.zenReadingWidth === opt.value}
                          onClick={() => updateProductivity({ zenReadingWidth: opt.value })}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'context-menus' && (
              <div className="gs-section">
                <div className="gs-section-head">
                  <div>
                    <h3>Right-Click Controls</h3>
                    <p>
                      Native browser context menus stay suppressed in Strict Desktop Mode. Choose which zones display
                      custom Vezquill context menus.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setContextMenus(resetContextMenuPolicy())}
                  >
                    <RotateCcw size={14} /> Reset defaults
                  </button>
                </div>

                <div className="gs-zone-grid">
                  {CONTEXT_MENU_ZONES.map(zone => (
                    <div key={zone} className="gs-zone-card">
                      <Checkbox
                        checked={contextMenus[zone]}
                        onChange={checked => updateContextZone(zone, checked)}
                      >
                        {CONTEXT_ZONE_META[zone].label}
                      </Checkbox>
                      <small>{CONTEXT_ZONE_META[zone].detail}</small>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'storage' && (
              <>
                <div className="gs-section">
                  <div className="gs-section-head">
                    <div>
                      <h3>Automatic Snapshots &amp; Preview Caches</h3>
                      <p>Configure snapshot frequency and automatic cleanup of generated PDF and SyncTeX caches.</p>
                    </div>
                  </div>

                  <Dropdown
                    label="Snapshot interval"
                    value={String(backupMinutes)}
                    disabled={storageBusy}
                    onChange={val => void handleConfigureSystem({ backupMinutes: Number(val) })}
                    options={[1, 5, 15, 30].map(n => ({ value: String(n), label: `${n} min` }))}
                  />

                  <Dropdown
                    label="Clear PDF and SyncTeX caches on dashboard visits"
                    value={String(previewDays)}
                    disabled={storageBusy}
                    onChange={val => void handleConfigureSystem({ previewDays: Number(val) })}
                    options={[
                      { value: '0', label: 'Keep until cleared' },
                      { value: '1', label: 'After 1 day' },
                      { value: '7', label: 'After 7 days' },
                      { value: '30', label: 'After 30 days' },
                    ]}
                  />

                  <div className="gs-actions">
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={storageBusy}
                      onClick={handlePurgePreviews}
                    >
                      Clear preview caches
                    </button>
                  </div>

                  {storageMessage && (
                    <div className="gs-status" role="status">
                      {storageMessage}
                    </div>
                  )}
                </div>

                <div className="gs-section">
                  <div className="gs-section-head">
                    <div>
                      <h3>Personal AI Chat History Storage</h3>
                      <p>
                        Stored outside your installation and project folders. Never deleted by updates, repairs, or
                        uninstallation.
                      </p>
                    </div>
                  </div>

                  <div className="gs-storage-box">
                    <div>
                      <span className="gs-help">chat-history folder</span>
                      <code className="gs-storage-path">{chatHistoryDir || 'Loading…'}</code>
                    </div>
                    <span className="gs-storage-size">{formatBytes(chatHistoryBytes)}</span>
                  </div>
                </div>
              </>
            )}
          </div>
          )}
        </div>
      </section>
      {dialog}
      <Crawl4AIGuideModal
        open={crawlGuideOpen}
        onClose={() => setCrawlGuideOpen(false)}
        onConfigured={({ endpoint, token }) => {
          setPrivateCrawlInstalled(true);
          setCrawlerEndpoint(endpoint);
          setCrawlerToken(token);
          setSessionCrawlerConfig({ endpoint, token });
          updateCrawl4AIStatusOptimistic({ privateInstalled: true, bridgeRunning: true, bridgeHealthy: true });
          void refreshCrawl4AIStatus({ force: true });
          savedCrawlerRef.current = { endpoint, token };
          setAiDirty(true);
          setCrawlerCheckStatus('All-in-one Local Web Research Hub is running on 127.0.0.1:8769.');
        }}
        onDisconnected={({ action }) => {
          if (action === 'uninstall-local') {
            setPrivateCrawlInstalled(false);
            setCrawlerEndpoint('');
            setCrawlerToken('');
            setEncryptedCrawlerToken('');
            setSessionCrawlerConfig({ endpoint: '', token: '' });
            savedCrawlerRef.current = { endpoint: '', token: '' };
            try {
              const raw = localStorage.getItem('vezquill_ai_config');
              if (raw) {
                const parsed = JSON.parse(raw) as Record<string, unknown>;
                delete parsed.crawlerEndpoint;
                delete parsed.encryptedCrawlerToken;
                localStorage.setItem('vezquill_ai_config', JSON.stringify(parsed));
              }
            } catch { /* Ignore storage issues. */ }
            setCrawlerCheckStatus('Local Web Research Hub removed. Re-install it anytime from Local Web Hub setup.');
            updateCrawl4AIStatusOptimistic({ privateInstalled: false, bridgeRunning: false, bridgeHealthy: false });
            void refreshCrawl4AIStatus({ force: true });
          } else {
            updateCrawl4AIStatusOptimistic({ bridgeRunning: false, bridgeHealthy: false });
            void refreshCrawl4AIStatus({ force: true });
            setCrawlerCheckStatus('Local Web Research Hub bridge is stopped. Start it before crawling explicit webpages.');
          }
        }}
      />
    </div>
  );
}
