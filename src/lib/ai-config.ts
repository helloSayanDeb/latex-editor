import { DEFAULT_AI_TIMEOUT_SECONDS, normalizeAITimeout, type AIConfig } from './ai-providers';
import { normalizeWorkerConcurrencyMode, type WorkerConcurrencyMode } from './research-chunker';

export type AIProvider = AIConfig['provider'];
export type AIMode = 'ask' | 'write' | 'edit';
export type AISourceSharingDefault = 'auto' | 'none' | 'selection' | 'document';
export type AIParallelResearchMode = 'auto' | 'sequential' | 'balanced' | 'maximum';
export type AIContextBudgetMode = 'auto' | 'compact' | 'standard' | 'large';
export type AIWriteKind =
  | 'article'
  | 'paper'
  | 'section'
  | 'equation'
  | 'diagram'
  | 'report'
  | 'slides'
  | 'custom';
export type AIWriteScope = 'body' | 'full';
export type AIWriteLength = 'short' | 'medium' | 'long';

export interface AIProviderProfile {
  apiKey?: string;
  encryptedKey?: string;
  baseUrl?: string;
  modelName?: string;
  timeoutSeconds?: number;
}

export interface AIStoredPreferences {
  schemaVersion: 2;
  // Group 1: Provider & Models
  provider: AIProvider;
  encryptedKey: string;
  baseUrl: string;
  modelName: string;
  // Group 2: Generation
  defaultMode: AIMode;
  temperature: number;
  timeoutSeconds: number;
  followUpSuggestions: boolean;
  // Group 3: Source & Context
  defaultSourceSharing: AISourceSharingDefault;
  includeHistoryByDefault: boolean;
  confirmScopeExpansion: boolean;
  // Group 4: Web Research
  defaultWebResearch: boolean;
  crawlerEndpoint: string;
  encryptedCrawlerToken: string;
  // Group 5: Performance
  parallelResearchMode: AIParallelResearchMode;
  contextBudgetMode: AIContextBudgetMode;
  // Group 6: Writing
  defaultWriteKind: AIWriteKind;
  defaultWriteScope: AIWriteScope;
  defaultWriteLength: AIWriteLength;
  defaultBibtexSeparate: boolean;
}

export interface AIProviderCapabilities {
  isLocal: boolean;
  supportsApiKey: boolean;
  supportsBaseUrl: boolean;
  supportsLocalDiscovery: boolean;
  defaultBaseUrl: string;
  defaultModel: string;
  costSummary: string;
  webSearchSummary: string;
}

export const AI_PROVIDER_CAPABILITIES: Record<AIProvider, AIProviderCapabilities> = {
  gemini: {
    isLocal: false,
    supportsApiKey: true,
    supportsBaseUrl: false,
    supportsLocalDiscovery: false,
    defaultBaseUrl: '',
    defaultModel: 'gemini-3.8-flash',
    costSummary: 'Cloud API billed by your Google AI Studio / Gemini account per token.',
    webSearchSummary: 'Uses Google Search grounding when Web Research is enabled.',
  },
  openai: {
    isLocal: false,
    supportsApiKey: true,
    supportsBaseUrl: true,
    supportsLocalDiscovery: false,
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    costSummary: 'Cloud API billed by your OpenAI account (or compatible endpoint) per token.',
    webSearchSummary: 'Uses OpenAI native web search when Web Research is enabled.',
  },
  lmstudio: {
    isLocal: true,
    supportsApiKey: false,
    supportsBaseUrl: true,
    supportsLocalDiscovery: true,
    defaultBaseUrl: 'http://localhost:1234/v1',
    defaultModel: '',
    costSummary: 'Local inference on this computer (no API fees; no key required).',
    webSearchSummary: 'Uses your optional loopback Crawl4AI bridge for external web research.',
  },
  ollama: {
    isLocal: true,
    supportsApiKey: false,
    supportsBaseUrl: true,
    supportsLocalDiscovery: true,
    defaultBaseUrl: 'http://localhost:11434',
    defaultModel: '',
    costSummary: 'Local inference on this computer (no API fees; no key required).',
    webSearchSummary: 'Uses your optional loopback Crawl4AI bridge for external web research.',
  },
};

export const DEFAULT_AI_STORED_PREFERENCES: AIStoredPreferences = {
  schemaVersion: 2,
  provider: 'gemini',
  encryptedKey: '',
  baseUrl: '',
  modelName: 'gemini-3.8-flash',
  defaultMode: 'ask',
  temperature: 0.3,
  timeoutSeconds: DEFAULT_AI_TIMEOUT_SECONDS,
  followUpSuggestions: false,
  defaultSourceSharing: 'auto',
  includeHistoryByDefault: true,
  confirmScopeExpansion: true,
  defaultWebResearch: false,
  crawlerEndpoint: '',
  encryptedCrawlerToken: '',
  parallelResearchMode: 'auto',
  contextBudgetMode: 'auto',
  defaultWriteKind: 'article',
  defaultWriteScope: 'body',
  defaultWriteLength: 'medium',
  defaultBibtexSeparate: false,
};

const VALID_PROVIDERS = new Set<AIProvider>(['gemini', 'openai', 'lmstudio', 'ollama']);
const VALID_MODES = new Set<AIMode>(['ask', 'write', 'edit']);
const VALID_SHARING = new Set<AISourceSharingDefault>(['auto', 'none', 'selection', 'document']);
const VALID_PARALLEL = new Set<AIParallelResearchMode>(['auto', 'sequential', 'balanced', 'maximum']);
const VALID_BUDGET = new Set<AIContextBudgetMode>(['auto', 'compact', 'standard', 'large']);
const VALID_WRITE_KINDS = new Set<AIWriteKind>([
  'article',
  'paper',
  'section',
  'equation',
  'diagram',
  'report',
  'slides',
  'custom',
]);
const VALID_WRITE_SCOPES = new Set<AIWriteScope>(['body', 'full']);
const VALID_WRITE_LENGTHS = new Set<AIWriteLength>(['short', 'medium', 'long']);

export function isLocalAIProvider(provider: AIProvider): boolean {
  return provider === 'lmstudio' || provider === 'ollama';
}

export function defaultModelForProvider(provider: AIProvider): string {
  return AI_PROVIDER_CAPABILITIES[provider].defaultModel;
}

export function normalizeTemperature(value: unknown, fallback = DEFAULT_AI_STORED_PREFERENCES.temperature): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(1.5, Math.max(0, n)) * 100) / 100;
}

export function parallelWorkerCap(mode: AIParallelResearchMode): number {
  if (mode === 'sequential') return 1;
  if (mode === 'balanced') return 3;
  if (mode === 'maximum') return 4;
  return 3; // 'auto' safe bounded default
}

export interface MigratedAIConfigResult {
  preferences: AIStoredPreferences;
  sessionApiKey: string;
  migrated: boolean;
  strippedPlaintextSecret: boolean;
}

/**
 * Safely migrates v1/unversioned `vezquill_ai_config` objects into v2 `AIStoredPreferences`.
 * Preserves valid model selection, provider, timeouts, and stored sharing scope (`none`/`selection`/`document`/`auto`),
 * while stripping any legacy plaintext `apiKey`, `crawlerToken`, or `masterPass` from persistent storage.
 */
export function migrateAIConfig(raw: unknown): MigratedAIConfigResult {
  const defaults: AIStoredPreferences = { ...DEFAULT_AI_STORED_PREFERENCES };
  if (!raw) {
    return { preferences: defaults, sessionApiKey: '', migrated: false, strippedPlaintextSecret: false };
  }

  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      return { preferences: defaults, sessionApiKey: '', migrated: false, strippedPlaintextSecret: false };
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }

  if (!obj) {
    return { preferences: defaults, sessionApiKey: '', migrated: false, strippedPlaintextSecret: false };
  }

  const provider: AIProvider = VALID_PROVIDERS.has(obj.provider as AIProvider)
    ? (obj.provider as AIProvider)
    : defaults.provider;
  const local = isLocalAIProvider(provider);

  const rawLegacyKey = !local && typeof obj.apiKey === 'string' ? obj.apiKey : '';
  const hadPlaintextSecret =
    typeof obj.apiKey === 'string' ||
    typeof obj.crawlerToken === 'string' ||
    typeof obj.masterPass === 'string';

  const rawModel = typeof obj.modelName === 'string' ? obj.modelName.trim() : '';
  const modelName =
    provider === 'gemini' && rawModel === 'gemini-1.5-flash'
      ? defaultModelForProvider('gemini')
      : rawModel || defaultModelForProvider(provider);

  // Legacy configs without defaultSourceSharing defaulted to 'none'; keep explicit values intact.
  const defaultSourceSharing: AISourceSharingDefault = VALID_SHARING.has(
    obj.defaultSourceSharing as AISourceSharingDefault
  )
    ? (obj.defaultSourceSharing as AISourceSharingDefault)
    : obj.schemaVersion === 2
    ? defaults.defaultSourceSharing
    : 'none';

  const preferences: AIStoredPreferences = {
    schemaVersion: 2,
    provider,
    encryptedKey: !local && typeof obj.encryptedKey === 'string' ? obj.encryptedKey : '',
    baseUrl: provider === 'gemini' ? '' : typeof obj.baseUrl === 'string' ? obj.baseUrl.trim() : '',
    modelName,
    defaultMode: VALID_MODES.has(obj.defaultMode as AIMode)
      ? (obj.defaultMode as AIMode)
      : defaults.defaultMode,
    temperature: normalizeTemperature(obj.temperature, defaults.temperature),
    timeoutSeconds:
      obj.timeoutSeconds !== undefined
        ? normalizeAITimeout(obj.timeoutSeconds)
        : defaults.timeoutSeconds,
    followUpSuggestions:
      typeof obj.followUpSuggestions === 'boolean'
        ? obj.followUpSuggestions
        : defaults.followUpSuggestions,
    defaultSourceSharing,
    includeHistoryByDefault:
      typeof obj.includeHistoryByDefault === 'boolean'
        ? obj.includeHistoryByDefault
        : defaults.includeHistoryByDefault,
    confirmScopeExpansion:
      typeof obj.confirmScopeExpansion === 'boolean'
        ? obj.confirmScopeExpansion
        : defaults.confirmScopeExpansion,
    defaultWebResearch:
      typeof obj.defaultWebResearch === 'boolean'
        ? obj.defaultWebResearch
        : defaults.defaultWebResearch,
    crawlerEndpoint: typeof obj.crawlerEndpoint === 'string' ? obj.crawlerEndpoint.trim() : '',
    encryptedCrawlerToken:
      typeof obj.encryptedCrawlerToken === 'string' ? obj.encryptedCrawlerToken : '',
    parallelResearchMode: VALID_PARALLEL.has(obj.parallelResearchMode as AIParallelResearchMode)
      ? (obj.parallelResearchMode as AIParallelResearchMode)
      : defaults.parallelResearchMode,
    contextBudgetMode: VALID_BUDGET.has(obj.contextBudgetMode as AIContextBudgetMode)
      ? (obj.contextBudgetMode as AIContextBudgetMode)
      : defaults.contextBudgetMode,
    defaultWriteKind: VALID_WRITE_KINDS.has(obj.defaultWriteKind as AIWriteKind)
      ? (obj.defaultWriteKind as AIWriteKind)
      : defaults.defaultWriteKind,
    defaultWriteScope: VALID_WRITE_SCOPES.has(obj.defaultWriteScope as AIWriteScope)
      ? (obj.defaultWriteScope as AIWriteScope)
      : defaults.defaultWriteScope,
    defaultWriteLength: VALID_WRITE_LENGTHS.has(obj.defaultWriteLength as AIWriteLength)
      ? (obj.defaultWriteLength as AIWriteLength)
      : defaults.defaultWriteLength,
    defaultBibtexSeparate:
      typeof obj.defaultBibtexSeparate === 'boolean'
        ? obj.defaultBibtexSeparate
        : defaults.defaultBibtexSeparate,
  };

  const migrated = obj.schemaVersion !== 2 || hadPlaintextSecret || (provider === 'gemini' && rawModel === 'gemini-1.5-flash');
  return {
    preferences,
    sessionApiKey: rawLegacyKey,
    migrated,
    strippedPlaintextSecret: hadPlaintextSecret,
  };
}

/**
 * Sanitizes stored `vezquill_ai_profiles` entries, never leaving plaintext `apiKey` persisted.
 */
export function sanitizeAIProfiles(
  raw: unknown
): Partial<Record<AIProvider, AIProviderProfile>> {
  if (!raw) return {};
  let obj: Record<string, unknown> | null = null;
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }
  if (!obj) return {};

  const out: Partial<Record<AIProvider, AIProviderProfile>> = {};
  for (const [name, value] of Object.entries(obj)) {
    if (!VALID_PROVIDERS.has(name as AIProvider) || !value || typeof value !== 'object' || Array.isArray(value)) {
      continue;
    }
    const prov = name as AIProvider;
    const rec = value as Record<string, unknown>;
    const local = isLocalAIProvider(prov);
    out[prov] = {
      encryptedKey: !local && typeof rec.encryptedKey === 'string' ? rec.encryptedKey : '',
      baseUrl: prov === 'gemini' ? '' : typeof rec.baseUrl === 'string' ? rec.baseUrl.trim() : '',
      modelName:
        prov === 'gemini' && rec.modelName === 'gemini-1.5-flash'
          ? defaultModelForProvider('gemini')
          : typeof rec.modelName === 'string'
          ? rec.modelName
          : '',
      ...(rec.timeoutSeconds !== undefined
        ? { timeoutSeconds: normalizeAITimeout(rec.timeoutSeconds) }
        : {}),
    };
  }
  return out;
}

export function serializeAIConfigForStorage(prefs: AIStoredPreferences): string {
  const safe: Record<string, unknown> = {
    schemaVersion: 2,
    provider: prefs.provider,
    encryptedKey: isLocalAIProvider(prefs.provider) ? '' : prefs.encryptedKey || '',
    baseUrl: prefs.provider === 'gemini' ? '' : prefs.baseUrl || '',
    modelName: prefs.modelName || '',
    defaultMode: prefs.defaultMode,
    temperature: normalizeTemperature(prefs.temperature),
    timeoutSeconds: normalizeAITimeout(prefs.timeoutSeconds),
    followUpSuggestions: Boolean(prefs.followUpSuggestions),
    defaultSourceSharing: prefs.defaultSourceSharing,
    includeHistoryByDefault: Boolean(prefs.includeHistoryByDefault),
    confirmScopeExpansion: Boolean(prefs.confirmScopeExpansion),
    defaultWebResearch: Boolean(prefs.defaultWebResearch),
    ...(prefs.crawlerEndpoint.trim() ? { crawlerEndpoint: prefs.crawlerEndpoint.trim() } : {}),
    ...(prefs.encryptedCrawlerToken ? { encryptedCrawlerToken: prefs.encryptedCrawlerToken } : {}),
    parallelResearchMode: prefs.parallelResearchMode,
    contextBudgetMode: prefs.contextBudgetMode,
    defaultWriteKind: prefs.defaultWriteKind,
    defaultWriteScope: prefs.defaultWriteScope,
    defaultWriteLength: prefs.defaultWriteLength,
    defaultBibtexSeparate: Boolean(prefs.defaultBibtexSeparate),
  };
  return JSON.stringify(safe);
}

export interface PerMessageOverrides {
  mode?: AIMode;
  sourceSharing?: AISourceSharingDefault;
  includeHistory?: boolean;
  webResearchEnabled?: boolean;
  writeKind?: AIWriteKind;
  writeScope?: AIWriteScope;
  writeLength?: AIWriteLength;
  bibtexSeparate?: boolean;
  temporary?: boolean;
}

export interface EffectiveAssistantRequestSettings {
  mode: AIMode;
  sourceSharing: AISourceSharingDefault;
  includeHistory: boolean;
  webResearchEnabled: boolean;
  writeKind: AIWriteKind;
  writeScope: AIWriteScope;
  writeLength: AIWriteLength;
  bibtexSeparate: boolean;
  temporary: boolean;
}

/**
 * Computes effective per-turn request settings without ever mutating saved `AIStoredPreferences`.
 */
export function applyPerMessageOverrides(
  defaults: Readonly<AIStoredPreferences>,
  overrides: PerMessageOverrides = {}
): EffectiveAssistantRequestSettings {
  return {
    mode: overrides.mode && VALID_MODES.has(overrides.mode) ? overrides.mode : defaults.defaultMode,
    sourceSharing:
      overrides.sourceSharing && VALID_SHARING.has(overrides.sourceSharing)
        ? overrides.sourceSharing
        : defaults.defaultSourceSharing,
    includeHistory:
      typeof overrides.includeHistory === 'boolean'
        ? overrides.includeHistory
        : defaults.includeHistoryByDefault,
    webResearchEnabled:
      typeof overrides.webResearchEnabled === 'boolean'
        ? overrides.webResearchEnabled
        : defaults.defaultWebResearch,
    writeKind:
      overrides.writeKind && VALID_WRITE_KINDS.has(overrides.writeKind)
        ? overrides.writeKind
        : defaults.defaultWriteKind,
    writeScope:
      overrides.writeScope && VALID_WRITE_SCOPES.has(overrides.writeScope)
        ? overrides.writeScope
        : defaults.defaultWriteScope,
    writeLength:
      overrides.writeLength && VALID_WRITE_LENGTHS.has(overrides.writeLength)
        ? overrides.writeLength
        : defaults.defaultWriteLength,
    bibtexSeparate:
      typeof overrides.bibtexSeparate === 'boolean'
        ? overrides.bibtexSeparate
        : defaults.defaultBibtexSeparate,
    temporary: Boolean(overrides.temporary),
  };
}

/** Cloud credentials never participate in local-provider configuration. */
export async function resolveAIConfig(provider: AIConfig['provider'], settings: {
  apiKey: string;
  encryptedKey: string;
  masterPass: string;
  baseUrl: string;
  modelName: string;
  timeoutSeconds?: number;
  temperature?: number;
  workerMode?: WorkerConcurrencyMode;
  longDocument?: boolean;
}, unlock: (cipher: string, password: string) => Promise<string>): Promise<AIConfig> {
  const local = isLocalAIProvider(provider);
  return {
    provider,
    apiKey: local ? undefined : settings.apiKey || (settings.encryptedKey ? await unlock(settings.encryptedKey, settings.masterPass) : ''),
    baseUrl: provider === 'gemini' ? '' : settings.baseUrl,
    model: settings.modelName,
    timeoutSeconds: normalizeAITimeout(settings.timeoutSeconds),
    ...(settings.temperature !== undefined ? { temperature: normalizeTemperature(settings.temperature) } : {}),
    ...(settings.workerMode ? { workerMode: normalizeWorkerConcurrencyMode(settings.workerMode) } : {}),
    ...(settings.longDocument ? { longDocument: true } : {}),
  };
}

// Only the active provider and normalized endpoint can use the credential saved in this tab.
export function normalizeCredentialEndpoint(endpoint: string): string {
  const trimmed = (endpoint || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return trimmed.replace(/\/+$/, '').toLowerCase();
  }
}

let activeCredential: { provider: string; endpoint: string; key: string } | undefined;
export function setActiveCredential(provider: string, endpoint: string, key: string) {
  const normalizedKey = typeof key === 'string' ? key.trim() : '';
  activeCredential = normalizedKey
    ? { provider, endpoint: normalizeCredentialEndpoint(endpoint), key: normalizedKey }
    : undefined;
}
export function clearActiveCredential() {
  activeCredential = undefined;
}
export function getActiveCredential(provider: string, endpoint: string) {
  if (!activeCredential) return '';
  return activeCredential.provider === provider &&
    activeCredential.endpoint === normalizeCredentialEndpoint(endpoint)
    ? activeCredential.key
    : '';
}
