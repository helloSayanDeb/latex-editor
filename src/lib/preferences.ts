export const PREFERENCES_CHANGE_EVENT = 'vezquill:preferences-change';

// Migrate recognized preferences by schema suffix on this app's origin.
// Keep existing values and leave the previous entry available as a rollback copy.
function getSafeStorage(): Storage | null {
  if (typeof window !== 'undefined') {
    return typeof window.localStorage !== 'undefined' ? window.localStorage : null;
  }
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  return desc && 'value' in desc && desc.value && typeof (desc.value as Storage).getItem === 'function'
    ? (desc.value as Storage)
    : null;
}

export function readPreference(key: string): string | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  // Never migrate credentials from unrelated applications sharing this origin.
  if (key === 'vezquill_ai_config' || key === 'vezquill_ai_profiles') {
    const legacy = key.replace('vezquill', 'lemmata');
    const current = storage.getItem(key);
    const old = storage.getItem(legacy);
    for (const [name, value] of [[key,current],[legacy,old]] as const) {
      if (!value) continue;
      try {
        const safe = JSON.stringify(JSON.parse(value), (field, data) => field === 'apiKey' ? undefined : data);
        if (safe !== value) storage.setItem(name, safe);
        if (name === legacy && current === null) storage.setItem(key, safe);
      } catch { /* Preserve malformed entries for recovery. */ }
    }
    // The caller may use an old key for this session only.
    return current ?? old;
  }
  const current = storage.getItem(key);
  if (current !== null) return current;
  const suffix = key.slice('vezquill'.length);
  if (!['_assistant_width', '_mobile_continue', '-spelling-ignored'].includes(suffix)) return null;
  const candidates = Object.keys(storage).filter(name => name !== key && name.endsWith(suffix));
  if (candidates.length !== 1) return null;
  const saved = storage.getItem(candidates[0]);
  if (saved !== null) storage.setItem(key, saved);
  return saved;
}

export function emitPreferenceChange(key: string, value: unknown): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  window.dispatchEvent(new Event(key));
  window.dispatchEvent(
    new CustomEvent(PREFERENCES_CHANGE_EVENT, {
      detail: { key, value },
    })
  );
}
