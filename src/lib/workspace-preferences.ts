import { PREFERENCES_CHANGE_EVENT, readPreference } from './preferences';
import {
  DEFAULT_AI_STORED_PREFERENCES,
  migrateAIConfig,
  sanitizeAIProfiles,
  serializeAIConfigForStorage,
  type AIProvider,
  type AIProviderProfile,
  type AIStoredPreferences,
  type MigratedAIConfigResult,
} from './ai-config';

export { PREFERENCES_CHANGE_EVENT } from './preferences';
export {
  CONTEXT_MENU_STORAGE_KEY,
  CONTEXT_MENU_EVENT,
  CONTEXT_MENU_ZONES,
  DEFAULT_CONTEXT_MENU_POLICY,
  readContextMenuPolicy,
  writeContextMenuPolicy,
  resetContextMenuPolicy,
  isContextMenuZoneEnabled,
  subscribeContextMenuPolicy,
  type ContextMenuZone,
  type ContextMenuPolicy,
} from './context-menu-policy';

export type FeatureTriMode = 'auto' | 'manual' | 'off';
export type CsvPasteMode = 'prompt' | 'auto' | 'off';
export type ZenReadingWidth = 'comfortable' | 'wide';
export type WorkbenchLayoutMode = 'islands' | 'flush';

export interface EditorProductivityPreferences {
  mathPreviewMode: FeatureTriMode;
  quickAiPillMode: FeatureTriMode;
  csvPasteMode: CsvPasteMode;
  multiFileTabs: boolean;
  zenReadingWidth: ZenReadingWidth;
}

export const EDITOR_PRODUCTIVITY_STORAGE_KEY = 'vezquill_editor_productivity';
export const EDITOR_PRODUCTIVITY_EVENT = 'vezquill_editor_productivity';

export const AI_CHAT_HISTORY_ENABLED_STORAGE_KEY = 'vezquill_ai_chat_history_enabled';
export const AI_CHAT_HISTORY_ENABLED_EVENT = 'vezquill_ai_chat_history_enabled';

export const CUSTOM_CURSOR_STORAGE_KEY = 'vezquill_custom_cursor';
export const CUSTOM_CURSOR_EVENT = 'vezquill_custom_cursor';

export const WORKBENCH_LAYOUT_STORAGE_KEY = 'vezquill_workbench_layout';
export const WORKBENCH_LAYOUT_EVENT = 'vezquill_workbench_layout';

export const AI_CONFIG_STORAGE_KEY = 'vezquill_ai_config';
export const AI_PROFILES_STORAGE_KEY = 'vezquill_ai_profiles';
export const AI_CONFIG_EVENT = 'vezquill:ai-config-updated';

export const DEFAULT_EDITOR_PRODUCTIVITY_PREFERENCES: EditorProductivityPreferences = {
  mathPreviewMode: 'auto',
  quickAiPillMode: 'auto',
  csvPasteMode: 'prompt',
  multiFileTabs: true,
  zenReadingWidth: 'comfortable',
};

export const DEFAULT_AI_CHAT_HISTORY_ENABLED = true;
export const DEFAULT_CUSTOM_CURSOR_ENABLED = true;
export const DEFAULT_WORKBENCH_LAYOUT: WorkbenchLayoutMode = 'islands';

let activeDispatchKey: string | null = null;

function isTriMode(value: unknown): value is FeatureTriMode {
  return value === 'auto' || value === 'manual' || value === 'off';
}

function isCsvPasteMode(value: unknown): value is CsvPasteMode {
  return value === 'prompt' || value === 'auto' || value === 'off';
}

function isZenReadingWidth(value: unknown): value is ZenReadingWidth {
  return value === 'comfortable' || value === 'wide';
}

function sanitizeProductivityPreferences(raw: unknown): EditorProductivityPreferences {
  const result: EditorProductivityPreferences = { ...DEFAULT_EDITOR_PRODUCTIVITY_PREFERENCES };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return result;
  }
  const record = raw as Record<string, unknown>;
  if (isTriMode(record.mathPreviewMode)) {
    result.mathPreviewMode = record.mathPreviewMode;
  }
  if (isTriMode(record.quickAiPillMode)) {
    result.quickAiPillMode = record.quickAiPillMode;
  }
  if (isCsvPasteMode(record.csvPasteMode)) {
    result.csvPasteMode = record.csvPasteMode;
  }
  if (typeof record.multiFileTabs === 'boolean') {
    result.multiFileTabs = record.multiFileTabs;
  }
  if (isZenReadingWidth(record.zenReadingWidth)) {
    result.zenReadingWidth = record.zenReadingWidth;
  }
  return result;
}

function dispatchPreferenceEvents(key: string, value: unknown): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
    return;
  }
  window.dispatchEvent(new Event(key));
  const previous = activeDispatchKey;
  activeDispatchKey = key;
  try {
    window.dispatchEvent(
      new CustomEvent(PREFERENCES_CHANGE_EVENT, {
        detail: { key, value },
      })
    );
  } finally {
    activeDispatchKey = previous;
  }
}

function subscribeKey<T>(key: string, readValue: () => T, cb: (value: T) => void): () => void {
  if (
    typeof window === 'undefined' ||
    typeof window.addEventListener !== 'function' ||
    typeof window.removeEventListener !== 'function'
  ) {
    return () => {};
  }

  const onDirectEvent = () => {
    cb(readValue());
  };

  const onPreferenceChange = (event: Event) => {
    if (activeDispatchKey === key) {
      return;
    }
    const detail = (event as CustomEvent<{ key?: unknown }>).detail;
    if (detail?.key === key) {
      cb(readValue());
    }
  };

  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === key) {
      cb(readValue());
    }
  };

  window.addEventListener(key, onDirectEvent);
  window.addEventListener(PREFERENCES_CHANGE_EVENT, onPreferenceChange);
  window.addEventListener('storage', onStorage);

  return () => {
    window.removeEventListener(key, onDirectEvent);
    window.removeEventListener(PREFERENCES_CHANGE_EVENT, onPreferenceChange);
    window.removeEventListener('storage', onStorage);
  };
}

export function readEditorProductivityPreferences(): EditorProductivityPreferences {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_EDITOR_PRODUCTIVITY_PREFERENCES };
  }
  try {
    const raw = window.localStorage?.getItem(EDITOR_PRODUCTIVITY_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_EDITOR_PRODUCTIVITY_PREFERENCES };
    }
    return sanitizeProductivityPreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_EDITOR_PRODUCTIVITY_PREFERENCES };
  }
}

export function writeEditorProductivityPreferences(
  next: Partial<EditorProductivityPreferences>
): EditorProductivityPreferences {
  const current = readEditorProductivityPreferences();
  const merged: EditorProductivityPreferences = { ...current };
  if (next && typeof next === 'object') {
    if (isTriMode(next.mathPreviewMode)) merged.mathPreviewMode = next.mathPreviewMode;
    if (isTriMode(next.quickAiPillMode)) merged.quickAiPillMode = next.quickAiPillMode;
    if (isCsvPasteMode(next.csvPasteMode)) merged.csvPasteMode = next.csvPasteMode;
    if (typeof next.multiFileTabs === 'boolean') merged.multiFileTabs = next.multiFileTabs;
    if (isZenReadingWidth(next.zenReadingWidth)) merged.zenReadingWidth = next.zenReadingWidth;
  }
  if (typeof window === 'undefined') {
    return merged;
  }
  try {
    window.localStorage?.setItem(EDITOR_PRODUCTIVITY_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota or disabled storage errors; still notify active listeners.
  }
  dispatchPreferenceEvents(EDITOR_PRODUCTIVITY_EVENT, merged);
  return merged;
}

export function resetEditorProductivityPreferences(): EditorProductivityPreferences {
  const defaults: EditorProductivityPreferences = { ...DEFAULT_EDITOR_PRODUCTIVITY_PREFERENCES };
  if (typeof window === 'undefined') {
    return defaults;
  }
  try {
    window.localStorage?.setItem(EDITOR_PRODUCTIVITY_STORAGE_KEY, JSON.stringify(defaults));
  } catch {
    // Ignore storage quota or disabled storage errors; still notify active listeners.
  }
  dispatchPreferenceEvents(EDITOR_PRODUCTIVITY_EVENT, defaults);
  return defaults;
}

export function subscribeEditorProductivityPreferences(
  cb: (prefs: EditorProductivityPreferences) => void
): () => void {
  return subscribeKey(EDITOR_PRODUCTIVITY_EVENT, readEditorProductivityPreferences, cb);
}

export function readAiChatHistoryEnabled(): boolean {
  if (typeof window === 'undefined') {
    return DEFAULT_AI_CHAT_HISTORY_ENABLED;
  }
  try {
    const raw = window.localStorage?.getItem(AI_CHAT_HISTORY_ENABLED_STORAGE_KEY);
    if (raw === null || raw === '') {
      return DEFAULT_AI_CHAT_HISTORY_ENABLED;
    }
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'boolean') {
      return parsed;
    }
    return DEFAULT_AI_CHAT_HISTORY_ENABLED;
  } catch {
    return DEFAULT_AI_CHAT_HISTORY_ENABLED;
  }
}

export function writeAiChatHistoryEnabled(enabled: boolean): boolean {
  const value = Boolean(enabled);
  if (typeof window === 'undefined') {
    return value;
  }
  try {
    window.localStorage?.setItem(AI_CHAT_HISTORY_ENABLED_STORAGE_KEY, String(value));
  } catch {
    // Ignore storage quota or disabled storage errors; still notify active listeners.
  }
  dispatchPreferenceEvents(AI_CHAT_HISTORY_ENABLED_EVENT, value);
  return value;
}

export function subscribeAiChatHistoryEnabled(cb: (enabled: boolean) => void): () => void {
  return subscribeKey(AI_CHAT_HISTORY_ENABLED_EVENT, readAiChatHistoryEnabled, cb);
}

export function readCustomCursorEnabled(): boolean {
  if (typeof window === 'undefined') {
    return DEFAULT_CUSTOM_CURSOR_ENABLED;
  }
  try {
    const raw = window.localStorage?.getItem(CUSTOM_CURSOR_STORAGE_KEY);
    if (raw === null || raw === '') {
      return DEFAULT_CUSTOM_CURSOR_ENABLED;
    }
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'boolean') {
      return parsed;
    }
    return DEFAULT_CUSTOM_CURSOR_ENABLED;
  } catch {
    return DEFAULT_CUSTOM_CURSOR_ENABLED;
  }
}

export function writeCustomCursorEnabled(enabled: boolean): boolean {
  const value = Boolean(enabled);
  if (typeof window === 'undefined') {
    return value;
  }
  try {
    window.localStorage?.setItem(CUSTOM_CURSOR_STORAGE_KEY, String(value));
  } catch {
    // Ignore storage quota or disabled storage errors; still notify active listeners.
  }
  dispatchPreferenceEvents(CUSTOM_CURSOR_EVENT, value);
  return value;
}

export function subscribeCustomCursorEnabled(cb: (enabled: boolean) => void): () => void {
  return subscribeKey(CUSTOM_CURSOR_EVENT, readCustomCursorEnabled, cb);
}

export function applyWorkbenchLayout(mode: WorkbenchLayoutMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.workbenchLayout = mode;
}

export function readWorkbenchLayout(): WorkbenchLayoutMode {
  if (typeof window === 'undefined') {
    return DEFAULT_WORKBENCH_LAYOUT;
  }
  try {
    const raw = window.localStorage?.getItem(WORKBENCH_LAYOUT_STORAGE_KEY);
    if (raw === 'flush' || raw === 'islands') {
      return raw;
    }
    return DEFAULT_WORKBENCH_LAYOUT;
  } catch {
    return DEFAULT_WORKBENCH_LAYOUT;
  }
}

export function writeWorkbenchLayout(mode: WorkbenchLayoutMode): WorkbenchLayoutMode {
  const value: WorkbenchLayoutMode = mode === 'flush' ? 'flush' : 'islands';
  applyWorkbenchLayout(value);
  if (typeof window === 'undefined') {
    return value;
  }
  try {
    window.localStorage?.setItem(WORKBENCH_LAYOUT_STORAGE_KEY, value);
  } catch {
    // Ignore storage quota or disabled storage errors; still notify active listeners.
  }
  dispatchPreferenceEvents(WORKBENCH_LAYOUT_EVENT, value);
  return value;
}

export function subscribeWorkbenchLayout(cb: (mode: WorkbenchLayoutMode) => void): () => void {
  return subscribeKey(WORKBENCH_LAYOUT_EVENT, readWorkbenchLayout, cb);
}

function resolveStorage(): Storage | null {
  if (typeof window !== 'undefined') {
    return typeof window.localStorage !== 'undefined' ? window.localStorage : null;
  }
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  return desc && 'value' in desc && desc.value && typeof (desc.value as Storage).getItem === 'function'
    ? (desc.value as Storage)
    : null;
}

export function readStoredAIConfig(): MigratedAIConfigResult {
  const storage = resolveStorage();
  if (!storage) {
    return {
      preferences: { ...DEFAULT_AI_STORED_PREFERENCES },
      sessionApiKey: '',
      migrated: false,
      strippedPlaintextSecret: false,
    };
  }
  try {
    const raw = readPreference(AI_CONFIG_STORAGE_KEY);
    if (!raw) {
      return {
        preferences: { ...DEFAULT_AI_STORED_PREFERENCES },
        sessionApiKey: '',
        migrated: false,
        strippedPlaintextSecret: false,
      };
    }
    const result = migrateAIConfig(raw);
    if (result.migrated) {
      try {
        storage.setItem(AI_CONFIG_STORAGE_KEY, serializeAIConfigForStorage(result.preferences));
      } catch {
        // Ignore storage quota or disabled storage errors.
      }
    }
    return result;
  } catch {
    return {
      preferences: { ...DEFAULT_AI_STORED_PREFERENCES },
      sessionApiKey: '',
      migrated: false,
      strippedPlaintextSecret: false,
    };
  }
}

export function readStoredAIProfiles(): Partial<Record<AIProvider, AIProviderProfile>> {
  const storage = resolveStorage();
  if (!storage) return {};
  try {
    const raw = readPreference(AI_PROFILES_STORAGE_KEY);
    const sanitized = sanitizeAIProfiles(raw);
    const serialized = JSON.stringify(sanitized);
    if (raw !== serialized && raw !== null) {
      try {
        storage.setItem(AI_PROFILES_STORAGE_KEY, serialized);
      } catch {
        // Ignore storage errors.
      }
    }
    return sanitized;
  } catch {
    return {};
  }
}

export function writeStoredAIConfig(
  next: Partial<AIStoredPreferences>
): AIStoredPreferences {
  const { preferences: current } = readStoredAIConfig();
  const merged = migrateAIConfig({ ...current, ...next, schemaVersion: 2 }).preferences;
  const storage = resolveStorage();
  if (storage) {
    try {
      storage.setItem(AI_CONFIG_STORAGE_KEY, serializeAIConfigForStorage(merged));
    } catch {
      // Ignore storage quota errors.
    }
  }
  dispatchPreferenceEvents(AI_CONFIG_EVENT, merged);
  return merged;
}

export function resetStoredAIConfigDefaults(): AIStoredPreferences {
  const defaults: AIStoredPreferences = { ...DEFAULT_AI_STORED_PREFERENCES };
  const storage = resolveStorage();
  if (storage) {
    try {
      storage.setItem(AI_CONFIG_STORAGE_KEY, serializeAIConfigForStorage(defaults));
    } catch {
      // Ignore storage quota errors.
    }
  }
  dispatchPreferenceEvents(AI_CONFIG_EVENT, defaults);
  return defaults;
}

/**
 * Runs non-destructive preference migration across AI config, AI profiles, productivity,
 * and layout keys while preserving model selection, accent palette, existing chats, and layout.
 */
export function migrateWorkspacePreferences(): {
  ai: MigratedAIConfigResult;
  profiles: Partial<Record<AIProvider, AIProviderProfile>>;
  productivity: EditorProductivityPreferences;
  workbenchLayout: WorkbenchLayoutMode;
  chatHistoryEnabled: boolean;
} {
  const ai = readStoredAIConfig();
  const profiles = readStoredAIProfiles();
  const productivity = readEditorProductivityPreferences();
  const workbenchLayout = readWorkbenchLayout();
  const chatHistoryEnabled = readAiChatHistoryEnabled();
  return { ai, profiles, productivity, workbenchLayout, chatHistoryEnabled };
}
