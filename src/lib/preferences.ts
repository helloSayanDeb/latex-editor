export const PREFERENCES_CHANGE_EVENT = 'vezquill:preferences-change';

// Migrate recognized preferences by schema suffix on this app's origin.
// Keep existing values and leave the previous entry available as a rollback copy.
export function readPreference(key: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  // Never migrate credentials from unrelated applications sharing this origin.
  if (key === 'vezquill_ai_config' || key === 'vezquill_ai_profiles') {
    const legacy = key.replace('vezquill', 'lemmata');
    const current = localStorage.getItem(key);
    const old = localStorage.getItem(legacy);
    for (const [name, value] of [[key,current],[legacy,old]] as const) {
      if (!value) continue;
      try {
        const safe = JSON.stringify(JSON.parse(value), (field, data) => field === 'apiKey' ? undefined : data);
        if (safe !== value) localStorage.setItem(name, safe);
        if (name === legacy && current === null) localStorage.setItem(key, safe);
      } catch { /* Preserve malformed entries for recovery. */ }
    }
    // The caller may use an old key for this session only.
    return current ?? old;
  }
  const current = localStorage.getItem(key);
  if (current !== null) return current;
  const suffix = key.slice('vezquill'.length);
  if (!['_assistant_width', '_mobile_continue', '-spelling-ignored'].includes(suffix)) return null;
  const candidates = Object.keys(localStorage).filter(name => name !== key && name.endsWith(suffix));
  if (candidates.length !== 1) return null;
  const saved = localStorage.getItem(candidates[0]);
  if (saved !== null) localStorage.setItem(key, saved);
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
