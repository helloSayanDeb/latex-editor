export type LiveCrawl4AIStatus = {
  checked: boolean;
  privateInstalled: boolean;
  bridgeRunning: boolean;
  bridgeHealthy: boolean;
  dockerExists: boolean;
  dockerHealthy: boolean;
  running: boolean;
  ready: boolean;
  checkedAt: number;
};

export type LiveSystemStatus = {
  checked: boolean;
  enginesReady: number;
  engineTotal: number;
  engines: Record<string, boolean>;
  engineVersions: Record<string, string | null>;
  checkedAt: number;
};

export type LiveStatusSnapshot = {
  crawl4ai: LiveCrawl4AIStatus;
  system: LiveSystemStatus;
};

const DEFAULT_CRAWL4AI: LiveCrawl4AIStatus = {
  checked: false,
  privateInstalled: false,
  bridgeRunning: false,
  bridgeHealthy: false,
  dockerExists: false,
  dockerHealthy: false,
  running: false,
  ready: false,
  checkedAt: 0,
};

const DEFAULT_SYSTEM: LiveSystemStatus = {
  checked: false,
  enginesReady: 0,
  engineTotal: 3,
  engines: {},
  engineVersions: {},
  checkedAt: 0,
};

let snapshot: LiveStatusSnapshot = {
  crawl4ai: { ...DEFAULT_CRAWL4AI },
  system: { ...DEFAULT_SYSTEM },
};

const listeners = new Set<(next: LiveStatusSnapshot) => void>();
let crawlInFlight: Promise<LiveCrawl4AIStatus> | null = null;
let systemInFlight: Promise<LiveSystemStatus> | null = null;
let subscriberCount = 0;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let focusHandler: (() => void) | null = null;
let visHandler: (() => void) | null = null;

function emit() {
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch { /* Keep broadcasting to remaining subscribers. */ }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('vezquill:live-status-updated', { detail: snapshot }));
  }
}

export function getLiveStatusSnapshot(): LiveStatusSnapshot {
  return snapshot;
}

export function subscribeLiveStatus(listener: (next: LiveStatusSnapshot) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function ingestCrawl4AIStatus(raw: {
  privateInstall?: { installed?: boolean };
  bridge?: { running?: boolean; healthy?: boolean };
  docker?: { containerExists?: boolean; healthy?: boolean };
}) {
  const privateInstalled = Boolean(raw.privateInstall?.installed);
  const bridgeRunning = Boolean(raw.bridge?.running);
  const bridgeHealthy = Boolean(raw.bridge?.healthy);
  const dockerExists = Boolean(raw.docker?.containerExists);
  const dockerHealthy = Boolean(raw.docker?.healthy);
  const running = bridgeRunning || bridgeHealthy || dockerHealthy;
  const ready = privateInstalled || running || dockerExists;
  snapshot = {
    ...snapshot,
    crawl4ai: {
      checked: true,
      privateInstalled,
      bridgeRunning,
      bridgeHealthy,
      dockerExists,
      dockerHealthy,
      running,
      ready,
      checkedAt: Date.now(),
    },
  };
  emit();
  return snapshot.crawl4ai;
}

export function updateCrawl4AIStatusOptimistic(patch: Partial<LiveCrawl4AIStatus>) {
  const next = {
    ...snapshot.crawl4ai,
    ...patch,
    checked: true,
    checkedAt: Date.now(),
  };
  next.running = next.bridgeRunning || next.bridgeHealthy || next.dockerHealthy;
  next.ready = next.privateInstalled || next.running || next.dockerExists;
  snapshot = { ...snapshot, crawl4ai: next };
  emit();
  return next;
}

export function ingestSystemStatus(raw: {
  engines?: Record<string, boolean> | null;
  engineVersions?: Record<string, string | null> | null;
}) {
  const keys = ['pdflatex', 'xelatex', 'lualatex'];
  const versions = raw.engineVersions && typeof raw.engineVersions === 'object' ? raw.engineVersions : snapshot.system.engineVersions;
  const engines: Record<string, boolean> =
    raw.engines && typeof raw.engines === 'object'
      ? { ...raw.engines }
      : Object.fromEntries(keys.map(k => [k, Boolean(versions[k])]));
  const enginesReady = keys.filter(k => Boolean(engines[k] || versions[k])).length;
  snapshot = {
    ...snapshot,
    system: {
      checked: true,
      enginesReady,
      engineTotal: keys.length,
      engines,
      engineVersions: { ...versions },
      checkedAt: Date.now(),
    },
  };
  emit();
  return snapshot.system;
}

export async function refreshCrawl4AIStatus(opts?: { force?: boolean; signal?: AbortSignal }): Promise<LiveCrawl4AIStatus> {
  if (typeof window === 'undefined') return snapshot.crawl4ai;
  const age = Date.now() - snapshot.crawl4ai.checkedAt;
  if (!opts?.force && snapshot.crawl4ai.checked && age < 4000) return snapshot.crawl4ai;
  if (crawlInFlight) return crawlInFlight;
  crawlInFlight = (async () => {
    try {
      const res = await fetch('/api/crawl4ai', { cache: 'no-store', signal: opts?.signal });
      if (!res.ok) return snapshot.crawl4ai;
      const data = (await res.json()) as {
        ok?: boolean;
        privateInstall?: { installed?: boolean };
        bridge?: { running?: boolean; healthy?: boolean };
        docker?: { containerExists?: boolean; healthy?: boolean };
      };
      if (!data?.ok) return snapshot.crawl4ai;
      return ingestCrawl4AIStatus(data);
    } catch {
      return snapshot.crawl4ai;
    } finally {
      crawlInFlight = null;
    }
  })();
  return crawlInFlight;
}

export async function refreshSystemStatus(opts?: { force?: boolean; signal?: AbortSignal }): Promise<LiveSystemStatus> {
  if (typeof window === 'undefined') return snapshot.system;
  const age = Date.now() - snapshot.system.checkedAt;
  if (!opts?.force && snapshot.system.checked && age < 4000) return snapshot.system;
  if (systemInFlight) return systemInFlight;
  systemInFlight = (async () => {
    try {
      const res = await fetch('/api/system', { cache: 'no-store', signal: opts?.signal });
      if (!res.ok) return snapshot.system;
      const data = (await res.json()) as { ok?: boolean; engines?: Record<string, boolean>; engineVersions?: Record<string, string | null> };
      if (!data?.ok) return snapshot.system;
      return ingestSystemStatus(data);
    } catch {
      return snapshot.system;
    } finally {
      systemInFlight = null;
    }
  })();
  return systemInFlight;
}

export function startLiveStatusPolling(intervalMs = 15_000): () => void {
  if (typeof window === 'undefined') return () => {};
  subscriberCount += 1;

  const refreshVisible = () => {
    if (document.visibilityState !== 'visible') return;
    void refreshCrawl4AIStatus();
    void refreshSystemStatus();
  };

  if (subscriberCount === 1) {
    refreshVisible();
    pollTimer = setInterval(refreshVisible, intervalMs);
    focusHandler = () => {
      void refreshCrawl4AIStatus({ force: true });
      void refreshSystemStatus({ force: true });
    };
    visHandler = () => {
      if (document.visibilityState === 'visible') {
        void refreshCrawl4AIStatus({ force: true });
        void refreshSystemStatus({ force: true });
      }
    };
    window.addEventListener('focus', focusHandler);
    document.addEventListener('visibilitychange', visHandler);
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    subscriberCount = Math.max(0, subscriberCount - 1);
    if (subscriberCount === 0) {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (focusHandler) {
        window.removeEventListener('focus', focusHandler);
        focusHandler = null;
      }
      if (visHandler) {
        document.removeEventListener('visibilitychange', visHandler);
        visHandler = null;
      }
    }
  };
}
