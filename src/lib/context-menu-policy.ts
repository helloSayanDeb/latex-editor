import { PREFERENCES_CHANGE_EVENT } from './preferences';

export type ContextMenuZone =
  | 'documents'
  | 'editor'
  | 'tabs'
  | 'pdf'
  | 'files'
  | 'chat'
  | 'inputs';

export const CONTEXT_MENU_ZONES: readonly ContextMenuZone[] = [
  'documents',
  'editor',
  'tabs',
  'pdf',
  'files',
  'chat',
  'inputs',
] as const;

export type ContextMenuPolicy = Record<ContextMenuZone, boolean>;

export const CONTEXT_MENU_STORAGE_KEY = 'vezquill_context_menus';
export const CONTEXT_MENU_EVENT = 'vezquill_context_menus';

export const DEFAULT_CONTEXT_MENU_POLICY: ContextMenuPolicy = {
  documents: true,
  editor: true,
  tabs: true,
  pdf: true,
  files: true,
  chat: true,
  inputs: true,
};

let activeDispatchKey: string | null = null;

function sanitizePolicy(raw: unknown): ContextMenuPolicy {
  const result: ContextMenuPolicy = { ...DEFAULT_CONTEXT_MENU_POLICY };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return result;
  }
  const record = raw as Record<string, unknown>;
  for (const zone of CONTEXT_MENU_ZONES) {
    if (typeof record[zone] === 'boolean') {
      result[zone] = record[zone];
    }
  }
  return result;
}

function dispatchPolicyEvents(policy: ContextMenuPolicy): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
    return;
  }
  window.dispatchEvent(new Event(CONTEXT_MENU_EVENT));
  const previous = activeDispatchKey;
  activeDispatchKey = CONTEXT_MENU_STORAGE_KEY;
  try {
    window.dispatchEvent(
      new CustomEvent(PREFERENCES_CHANGE_EVENT, {
        detail: { key: CONTEXT_MENU_STORAGE_KEY, value: policy },
      })
    );
  } finally {
    activeDispatchKey = previous;
  }
}

export function readContextMenuPolicy(): ContextMenuPolicy {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_CONTEXT_MENU_POLICY };
  }
  try {
    const raw = window.localStorage?.getItem(CONTEXT_MENU_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_CONTEXT_MENU_POLICY };
    }
    return sanitizePolicy(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CONTEXT_MENU_POLICY };
  }
}

export function writeContextMenuPolicy(next: Partial<ContextMenuPolicy>): ContextMenuPolicy {
  const current = readContextMenuPolicy();
  const merged: ContextMenuPolicy = { ...current };
  if (next && typeof next === 'object') {
    for (const zone of CONTEXT_MENU_ZONES) {
      if (typeof next[zone] === 'boolean') {
        merged[zone] = next[zone];
      }
    }
  }
  if (typeof window === 'undefined') {
    return merged;
  }
  try {
    window.localStorage?.setItem(CONTEXT_MENU_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota or disabled storage errors; still notify active listeners.
  }
  dispatchPolicyEvents(merged);
  return merged;
}

export function resetContextMenuPolicy(): ContextMenuPolicy {
  const defaults: ContextMenuPolicy = { ...DEFAULT_CONTEXT_MENU_POLICY };
  if (typeof window === 'undefined') {
    return defaults;
  }
  try {
    window.localStorage?.setItem(CONTEXT_MENU_STORAGE_KEY, JSON.stringify(defaults));
  } catch {
    // Ignore storage quota or disabled storage errors; still notify active listeners.
  }
  dispatchPolicyEvents(defaults);
  return defaults;
}

export function isContextMenuZoneEnabled(zone: ContextMenuZone): boolean {
  return readContextMenuPolicy()[zone];
}

export function subscribeContextMenuPolicy(cb: (policy: ContextMenuPolicy) => void): () => void {
  if (
    typeof window === 'undefined' ||
    typeof window.addEventListener !== 'function' ||
    typeof window.removeEventListener !== 'function'
  ) {
    return () => {};
  }

  const onDirectEvent = () => {
    cb(readContextMenuPolicy());
  };

  const onPreferenceChange = (event: Event) => {
    if (activeDispatchKey === CONTEXT_MENU_STORAGE_KEY) {
      return;
    }
    const detail = (event as CustomEvent<{ key?: unknown }>).detail;
    if (detail?.key === CONTEXT_MENU_STORAGE_KEY) {
      cb(readContextMenuPolicy());
    }
  };

  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CONTEXT_MENU_STORAGE_KEY) {
      cb(readContextMenuPolicy());
    }
  };

  window.addEventListener(CONTEXT_MENU_EVENT, onDirectEvent);
  window.addEventListener(PREFERENCES_CHANGE_EVENT, onPreferenceChange);
  window.addEventListener('storage', onStorage);

  return () => {
    window.removeEventListener(CONTEXT_MENU_EVENT, onDirectEvent);
    window.removeEventListener(PREFERENCES_CHANGE_EVENT, onPreferenceChange);
    window.removeEventListener('storage', onStorage);
  };
}
