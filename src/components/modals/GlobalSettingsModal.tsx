'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  HardDrive,
  History,
  MousePointerClick,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { CompileAlerts } from '@/components/CompileAlerts';
import { AccentPicker } from '@/components/AccentPicker';
import { useAppDialog } from '@/components/AppDialog';
import { Checkbox } from '@/components/Checkbox';
import { Dropdown } from '@/components/Dropdown';
import { NumberStepper } from '@/components/NumberStepper';
import { Crawl4AIGuideModal } from '@/components/modals/Crawl4AIGuideModal';
import { VezquillSetup } from '@/components/modals/VezquillSetup';
import { useBackdropDismiss, usePanelFocus } from '@/components/modals/usePanelFocus';
import { preferredLocalModel, type AIModel } from '@/lib/ai-images';
import type { SourceSharing } from '@/lib/ai-privacy';
import {
  type AIConfig,
  DEFAULT_AI_TIMEOUT_SECONDS,
  decryptApiKey,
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
  open: boolean;
  initialTab?: GlobalSettingsTab;
  engineCheckOnly?: boolean;
  onClose: () => void;
  onEnginesSaved?: () => void;
  onStorageChanged?: () => void;
}

type ProviderProfile = {
  apiKey?: string;
  encryptedKey?: string;
  baseUrl?: string;
  modelName?: string;
  timeoutSeconds?: number;
};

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

const PROVIDER_OPTIONS = [
  { value: 'gemini', label: 'Google Gemini', detail: 'Google AI Studio · cloud' },
  { value: 'openai', label: 'OpenAI', detail: 'API key · cloud or compatible endpoint' },
  { value: 'lmstudio', label: 'LM Studio', detail: 'Models on this computer · no key needed' },
  { value: 'ollama', label: 'Ollama', detail: 'Models on this computer · no key needed' },
];

const TIMEOUT_PRESETS = [
  { label: '2 min', value: 120 },
  { label: '5 min', value: 300 },
  { label: '10 min', value: 600 },
  { label: '20 min', value: 1200 },
  { label: 'No limit', value: 0 },
];

const SOURCE_SHARING_OPTIONS = [
  { value: 'none', label: 'No source', detail: 'Only your message and enabled recent chat' },
  { value: 'selection', label: 'Selection', detail: 'Selected text or the last valid edit range' },
  { value: 'document', label: 'Active document', detail: 'Share the active file; never other project files' },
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

const defaultModelFor = (provider: AIConfig['provider']) =>
  provider === 'gemini' ? 'gemini-3.8-flash' : provider === 'openai' ? 'gpt-4o-mini' : '';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
}

function isSourceSharing(value: unknown): value is SourceSharing {
  return value === 'none' || value === 'selection' || value === 'document';
}

export function GlobalSettingsModal({
  open,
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

  const { ask, choose, dialog } = useAppDialog();
  const [confirming, setConfirming] = useState(false);
  const [crawlGuideOpen, setCrawlGuideOpen] = useState(false);
  const [aiDirty, setAiDirty] = useState(false);

  // System & storage state
  const [defaultEngine, setDefaultEngine] = useState<ProjectMetadata['engine']>('pdflatex');
  const [backupMinutes, setBackupMinutes] = useState<number>(5);
  const [previewDays, setPreviewDays] = useState<number>(0);
  const [chatHistoryDir, setChatHistoryDir] = useState<string>('');
  const [chatHistoryBytes, setChatHistoryBytes] = useState<number>(0);
  const [storageBusy, setStorageBusy] = useState(false);
  const [storageMessage, setStorageMessage] = useState('');

  // AI settings state
  const [provider, setProvider] = useState<AIConfig['provider']>('gemini');
  const [apiKey, setApiKey] = useState('');
  const [encryptedKey, setEncryptedKey] = useState('');
  const [masterPass, setMasterPass] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [modelName, setModelName] = useState('gemini-3.8-flash');
  const [timeoutSeconds, setTimeoutSeconds] = useState<number>(DEFAULT_AI_TIMEOUT_SECONDS);
  const [timeoutInput, setTimeoutInput] = useState<string>(String(DEFAULT_AI_TIMEOUT_SECONDS));
  const [defaultSourceSharing, setDefaultSourceSharing] = useState<SourceSharing>('none');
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
  const profilesRef = useRef<Partial<Record<AIConfig['provider'], ProviderProfile>>>({});

  // Local model discovery state
  const isLocal = provider === 'lmstudio' || provider === 'ollama';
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
      const parsedProfiles = JSON.parse(readPreference('vezquill_ai_profiles') || '{}') as Partial<
        Record<AIConfig['provider'], ProviderProfile>
      >;
      profilesRef.current = parsedProfiles;
      // Strip any legacy plaintext apiKey from localStorage immediately.
      localStorage.setItem(
        'vezquill_ai_profiles',
        JSON.stringify(
          Object.fromEntries(
            Object.entries(parsedProfiles).map(([name, profile]) => [
              name,
              {
                encryptedKey: profile?.encryptedKey || '',
                baseUrl: profile?.baseUrl || '',
                modelName: profile?.modelName || '',
                ...(profile?.timeoutSeconds !== undefined
                  ? { timeoutSeconds: normalizeAITimeout(profile.timeoutSeconds) }
                  : {}),
              },
            ])
          )
        )
      );

      const savedConfig = readPreference('vezquill_ai_config');
      if (savedConfig) {
        const parsed = JSON.parse(savedConfig) as {
          provider?: string;
          encryptedKey?: string;
          apiKey?: string;
          baseUrl?: string;
          modelName?: string;
          timeoutSeconds?: unknown;
          defaultSourceSharing?: unknown;
          crawlerEndpoint?: unknown;
          encryptedCrawlerToken?: unknown;
        };
        const savedProvider: AIConfig['provider'] = PROVIDER_OPTIONS.some(o => o.value === parsed.provider)
          ? (parsed.provider as AIConfig['provider'])
          : 'gemini';
        setProvider(savedProvider);
        const local = savedProvider === 'lmstudio' || savedProvider === 'ollama';
        setEncryptedKey(!local && parsed.encryptedKey ? parsed.encryptedKey : '');
        if (!local && parsed.apiKey) {
          setApiKey(parsed.apiKey);
          delete parsed.apiKey;
          localStorage.setItem('vezquill_ai_config', JSON.stringify(parsed));
          setAiMessage('Your previously stored key is now session-only. Set a master password to save it encrypted.');
        } else {
          setApiKey('');
        }
        setBaseUrl(parsed.baseUrl || '');
        const normalized =
          parsed.timeoutSeconds !== undefined
            ? normalizeAITimeout(parsed.timeoutSeconds)
            : DEFAULT_AI_TIMEOUT_SECONDS;
        setTimeoutSeconds(normalized);
        setTimeoutInput(String(normalized));
        const savedModel =
          parsed.modelName === 'gemini-1.5-flash' && savedProvider === 'gemini'
            ? defaultModelFor('gemini')
            : parsed.modelName || defaultModelFor(savedProvider);
        setModelName(savedModel);
        setDefaultSourceSharing(isSourceSharing(parsed.defaultSourceSharing) ? parsed.defaultSourceSharing : 'none');
        const sessionCrawler = getSessionCrawlerConfig();
        const resolvedCrawlerEndpoint =
          typeof parsed.crawlerEndpoint === 'string' && parsed.crawlerEndpoint.trim()
            ? parsed.crawlerEndpoint.trim()
            : sessionCrawler.endpoint;
        setCrawlerEndpoint(resolvedCrawlerEndpoint);
        setCrawlerToken(sessionCrawler.token);
        savedCrawlerRef.current = { endpoint: resolvedCrawlerEndpoint, token: sessionCrawler.token };
        setEncryptedCrawlerToken(typeof parsed.encryptedCrawlerToken === 'string' ? parsed.encryptedCrawlerToken : '');
        setSessionCrawlerConfig({ endpoint: resolvedCrawlerEndpoint });
        profilesRef.current[savedProvider] = {
          encryptedKey: !local && parsed.encryptedKey ? parsed.encryptedKey : '',
          baseUrl: parsed.baseUrl || '',
          modelName: savedModel,
          timeoutSeconds: normalized,
        };
      } else {
        const sessionCrawler = getSessionCrawlerConfig();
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

      let cipher = encryptedKey;
      if (isLocal) {
        cipher = '';
      } else if (apiKey) {
        cipher = masterPass ? await encryptApiKey(apiKey, masterPass) : '';
      } else if (cipher && masterPass && !cipher.startsWith('v3:')) {
        cipher = await encryptApiKey(await decryptApiKey(cipher, masterPass), masterPass);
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

      // CRITICAL PRIVACY INVARIANT: never store plaintext apiKey, crawlerToken, or masterPass in localStorage.
      localStorage.setItem(
        'vezquill_ai_config',
        JSON.stringify({
          provider,
          encryptedKey: cipher,
          baseUrl,
          modelName,
          timeoutSeconds: normalizedTimeout,
          defaultSourceSharing,
          ...(trimmedEndpoint ? { crawlerEndpoint: trimmedEndpoint } : {}),
          ...(crawlerCipher ? { encryptedCrawlerToken: crawlerCipher } : {}),
        })
      );
      profilesRef.current[provider] = {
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
            Object.entries(profilesRef.current).map(([name, profile]) => [
              name,
              {
                encryptedKey: profile?.encryptedKey || '',
                baseUrl: profile?.baseUrl || '',
                modelName: profile?.modelName || '',
                timeoutSeconds: profile?.timeoutSeconds ?? normalizedTimeout,
              },
            ])
          )
        )
      );

      setEncryptedKey(cipher);
      setEncryptedCrawlerToken(crawlerCipher);
      if (resolvedCrawlerToken) setCrawlerToken(resolvedCrawlerToken);
      setMasterPass('');
      setAiDirty(false);
      setAiMessage(
        (apiKey || resolvedCrawlerToken) && !masterPass
          ? 'Settings saved. Credentials without a master password stay session-only in memory.'
          : 'AI provider settings saved.'
      );
      window.dispatchEvent(
        new CustomEvent('vezquill:ai-config-updated', {
          detail: {
            provider,
            baseUrl,
            modelName,
            timeoutSeconds: normalizedTimeout,
            defaultSourceSharing,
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

  const attemptClose = async () => {
    if (confirming || crawlGuideOpen || aiSaving) return;
    if (!aiDirty) {
      onClose();
      return;
    }
    setConfirming(true);
    try {
      const choice = await choose({
        title: 'Unsaved AI settings',
        message: 'You have unsaved changes in AI Settings. Save them before closing?',
        choices: [
          { id: 'cancel', label: 'Keep editing', variant: 'secondary' },
          { id: 'discard', label: 'Discard', variant: 'danger' },
          { id: 'save', label: 'Save & close', variant: 'primary' },
        ],
      });
      if (choice === 'discard') {
        setSessionCrawlerConfig({
          endpoint: savedCrawlerRef.current.endpoint,
          token: savedCrawlerRef.current.token,
        });
        setAiDirty(false);
        onClose();
      } else if (choice === 'save') {
        const saved = await handleSaveAiSettings();
        if (saved) onClose();
      }
    } finally {
      setConfirming(false);
    }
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
    profilesRef.current[provider] = { apiKey, encryptedKey, baseUrl, modelName, timeoutSeconds };
    const profile = profilesRef.current[next] || {};
    const nextIsLocal = next === 'lmstudio' || next === 'ollama';
    setProvider(next);
    setMasterPass('');
    setAiMessage('');
    setApiKey(nextIsLocal ? '' : profile.apiKey || '');
    setEncryptedKey(nextIsLocal ? '' : profile.encryptedKey || '');
    setBaseUrl(profile.baseUrl || '');
    setModelName(
      next === 'gemini' && profile.modelName === 'gemini-1.5-flash'
        ? defaultModelFor(next)
        : profile.modelName || defaultModelFor(next)
    );
    const normalized = normalizeAITimeout(profile.timeoutSeconds);
    setTimeoutSeconds(normalized);
    setTimeoutInput(String(normalized));
    setLocalModelsList([]);
    setModelsError('');
    setAiDirty(true);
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
        className={`global-settings-modal${engineCheckOnly ? ' global-settings-modal--engine-only' : ''}`}
      >
        <header className="global-settings-header">
          <div>
            <h2>{engineCheckOnly ? 'TeX Engine Check' : 'Vezquill Settings'}</h2>
            <p>
              {engineCheckOnly
                ? 'Detect installed compilers, inspect tool paths, or verify welcome package compilation.'
                : 'Configure TeX engines, appearance, AI providers, editor productivity, context menus, and storage.'}
            </p>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label={engineCheckOnly ? 'Close engine check' : 'Close settings'}
            onClick={() => void attemptClose()}
          >
            <X size={20} />
          </button>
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
                <div className="gs-section">
                  <div className="gs-section-head">
                    <div>
                      <h3>AI Provider &amp; Credentials</h3>
                      <p>
                        Plaintext API keys are never stored in browser storage. Enter a master password to store keys
                        encrypted locally.
                      </p>
                    </div>
                  </div>

                  <Dropdown
                    label="Provider"
                    value={provider}
                    options={PROVIDER_OPTIONS}
                    onChange={handleProviderChange}
                  />

                      {!isLocal && (
                        <label className="gs-field">
                          <span className="gs-field-label">API Key</span>
                          <input
                            type="password"
                            autoComplete="off"
                            className="input-dark"
                            placeholder={encryptedKey ? 'Encrypted key saved — enter new key to replace' : 'Enter API Key...'}
                            value={apiKey}
                            onChange={e => { setApiKey(e.target.value); setAiDirty(true); }}
                          />
                        </label>
                      )}

                      {(provider === 'ollama' || provider === 'lmstudio' || provider === 'openai') && (
                        <label className="gs-field">
                          <span className="gs-field-label">Base URL / Endpoint</span>
                          <input
                            type="text"
                            className="input-dark"
                            placeholder={
                              provider === 'ollama'
                                ? 'http://localhost:11434'
                                : provider === 'lmstudio'
                                ? 'http://localhost:1234/v1'
                                : 'https://api.openai.com/v1'
                            }
                            value={baseUrl}
                            onChange={e => { setBaseUrl(e.target.value); setAiDirty(true); }}
                          />
                        </label>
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
                        <label className="gs-field">
                          <span className="gs-field-label">Model Name</span>
                          <input
                            type="text"
                            className="input-dark"
                            placeholder={provider === 'gemini' ? 'gemini-3.8-flash' : 'gpt-4o-mini'}
                            value={modelName}
                            onChange={e => { setModelName(e.target.value); setAiDirty(true); }}
                          />
                        </label>
                      )}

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

                      <Dropdown
                        label="Default source context"
                        value={defaultSourceSharing}
                        options={SOURCE_SHARING_OPTIONS}
                        onChange={val => { setDefaultSourceSharing(val as SourceSharing); setAiDirty(true); }}
                      />

                      <div className="gs-subsection">
                        <div className="gs-subsection-head">
                          <div>
                            <span className="gs-field-label">Crawl4AI Web Research Bridge (Optional)</span>
                            <p className="gs-help">
                              Enables opt-in web search &amp; page retrieval for local models (Ollama / LM Studio) and Local Paper Review.
                            </p>
                          </div>
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => setCrawlGuideOpen(true)}
                          >
                            <BookOpen size={14} aria-hidden="true" />
                            Crawl4AI setup guide
                          </button>
                        </div>

                        <label className="gs-field">
                          <span className="gs-field-label">Crawler bridge endpoint</span>
                          <input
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
                          <label htmlFor="gs-crawler-token" className="gs-field-label">Crawler access token</label>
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

                      <label className="gs-field">
                        <span className="gs-field-label">Master password</span>
                        <input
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
                          Never stored. Without a password, secrets stay only in memory and are omitted from browser storage.
                        </span>
                      </label>

                      {aiMessage && (
                        <div className="gs-status" role="status">
                          {aiMessage}
                        </div>
                      )}

                      <div className="gs-actions">
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={aiSaving}
                          onClick={() => void handleSaveAiSettings()}
                        >
                          {aiSaving ? 'Saving…' : 'Save AI Settings'}
                        </button>
                      </div>
                    </div>

                    <div className="gs-section">
                      <div className="gs-section-head">
                        <div>
                          <h3 className="gs-section-title">
                            <History size={16} aria-hidden="true" />
                            <span>Local Chat History</span>
                          </h3>
                          <p>
                            Conversations are stored outside the Vezquill installation and project folders so upgrades,
                            repairs, and uninstalls keep your chat history intact.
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
        onConfigured={({ endpoint, token, mode }) => {
          if (mode === 'local') setPrivateCrawlInstalled(true);
          setCrawlerEndpoint(endpoint);
          setCrawlerToken(token);
          setSessionCrawlerConfig({ endpoint, token });
          savedCrawlerRef.current = { endpoint, token };
          setAiDirty(true);
          setCrawlerCheckStatus(
            mode === 'docker'
              ? 'Official Crawl4AI Docker container is running and connected on 127.0.0.1:11235.'
              : 'Private local Crawl4AI bridge is running and connected on 127.0.0.1:8769.'
          );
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
            setCrawlerCheckStatus('Private local Crawl4AI runtime removed. Set up a runtime to use Web research.');
          } else {
            setCrawlerCheckStatus('Private local Crawl4AI bridge is stopped. Start it from the setup guide before using Web research.');
          }
        }}
      />
    </div>
  );
}
