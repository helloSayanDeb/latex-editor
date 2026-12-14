import { MAX_REQUEST_BYTES } from './local-access';
export async function readRequestText(request: Pick<Request, 'body'>, limit = MAX_REQUEST_BYTES): Promise<string> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > limit) { await reader.cancel(); throw new Error('Request body exceeds the local size limit.'); }
      parts.push(decoder.decode(chunk.value, { stream: true }));
    }
    parts.push(decoder.decode());
    return parts.join('');
  } finally { reader.releaseLock(); }
}
export async function readRequestJSON(request: Request, limit = MAX_REQUEST_BYTES) {
  return JSON.parse(await readRequestText(request, limit));
}

// Per-process resource bounds, not a multi-user rate-limit or security sandbox.
const ACTIVE_JOBS_KEY = Symbol.for('vezquill.activeJobs');
const ACTIVITY_HOOK_KEY = Symbol.for('vezquill.onActivity');
const globalRegistry = globalThis as Record<symbol, unknown>;

function activeMap(): Map<string, number> {
  let map = globalRegistry[ACTIVE_JOBS_KEY] as Map<string, number> | undefined;
  if (!(map instanceof Map)) {
    map = new Map<string, number>();
    globalRegistry[ACTIVE_JOBS_KEY] = map;
  }
  return map;
}

export function registerActivityHook(hook: (() => void) | null) {
  if (hook) globalRegistry[ACTIVITY_HOOK_KEY] = hook;
  else delete globalRegistry[ACTIVITY_HOOK_KEY];
}

export function notifyServerActivity() {
  const hook = globalRegistry[ACTIVITY_HOOK_KEY];
  if (typeof hook === 'function') {
    try { (hook as () => void)(); } catch { /* Best-effort activity touch. */ }
  }
}

export function getTotalActiveJobs(): number {
  let total = 0;
  for (const count of activeMap().values()) {
    if (count > 0) total += count;
  }
  return total;
}

export function acquireJob(kind: string, maximum: number): (() => void) | null {
  const active = activeMap();
  const count = active.get(kind) || 0;
  if (count >= maximum) return null;
  active.set(kind, count + 1);
  notifyServerActivity();
  let released = false;
  return () => {
    if (!released) {
      released = true;
      const next = Math.max(0, (active.get(kind) || 1) - 1);
      if (next === 0) active.delete(kind);
      else active.set(kind, next);
      notifyServerActivity();
    }
  };
}
