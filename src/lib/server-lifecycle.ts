import { getTotalActiveJobs, registerActivityHook } from './request-limits';

export const DEFAULT_TAB_TTL_MS = 4 * 60 * 1000;
export const DEFAULT_IDLE_CHECK_MS = 5 * 60 * 1000;
export const DEFAULT_IDLE_LIMIT = 5;
export const DEFAULT_SLEEP_GRACE_MS = 60 * 1000;

const CLIENT_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;
const LIFECYCLE_KEY = Symbol.for('vezquill.serverLifecycle');

export function isValidClientId(value: unknown): value is string {
  return typeof value === 'string' && CLIENT_ID_RE.test(value);
}

export function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  min = 50,
  max = 24 * 60 * 60 * 1000
): number {
  if (!raw || !/^\d+$/.test(raw.trim())) return fallback;
  const parsed = Number(raw.trim());
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

export interface LifecycleOptions {
  idleShutdownEnabled?: boolean;
  tabTtlMs?: number;
  checkIntervalMs?: number;
  idleLimit?: number;
  sleepGraceMs?: number;
  now?: () => number;
  getActiveJobs?: () => number;
  onIdleShutdown?: () => void;
}

export interface LifecycleTickResult {
  triggered: boolean;
  reason:
    | 'disabled'
    | 'shutting-down'
    | 'sleep-wake-reset'
    | 'active-tabs'
    | 'active-jobs'
    | 'window-incomplete'
    | 'idle-tick'
    | 'idle-limit-reached';
  consecutiveIdleCount: number;
}

export interface LifecycleSnapshot {
  idleShutdownEnabled: boolean;
  activeTabs: number;
  activeJobs: number;
  consecutiveIdleCount: number;
  idleLimit: number;
  checkIntervalMs: number;
  tabTtlMs: number;
  sleepGraceMs: number;
  lastActivityAt: number;
  lastTickAt: number;
  shuttingDown: boolean;
}

export function createLifecycleManager(options: LifecycleOptions = {}) {
  const idleShutdownEnabled =
    options.idleShutdownEnabled ?? process.env.VEZQUILL_IDLE_SHUTDOWN === '1';
  const tabTtlMs =
    options.tabTtlMs ?? parsePositiveInt(process.env.VEZQUILL_TAB_TTL_MS, DEFAULT_TAB_TTL_MS);
  const checkIntervalMs =
    options.checkIntervalMs ??
    parsePositiveInt(process.env.VEZQUILL_IDLE_CHECK_MS, DEFAULT_IDLE_CHECK_MS);
  const idleLimit =
    options.idleLimit ??
    parsePositiveInt(process.env.VEZQUILL_IDLE_LIMIT, DEFAULT_IDLE_LIMIT, 1, 1000);
  const sleepGraceMs =
    options.sleepGraceMs ??
    parsePositiveInt(process.env.VEZQUILL_SLEEP_GRACE_MS, DEFAULT_SLEEP_GRACE_MS);
  const now = options.now ?? (() => Date.now());
  const getActiveJobs = options.getActiveJobs ?? getTotalActiveJobs;
  const onIdleShutdown =
    options.onIdleShutdown ??
    (() => {
      if (process.connected && typeof process.send === 'function') {
        try {
          process.send({ action: 'idle-shutdown' });
        } catch {
          // Supervisor channel already closed.
        }
      }
      if (process.env.VEZQUILL_IDLE_SHUTDOWN === '1') {
        setTimeout(() => process.exit(0), 2500).unref();
      }
    });

  const activeTabs = new Map<string, number>();
  let lastActivityAt = now();
  let lastTickAt = lastActivityAt;
  let consecutiveIdleCount = 0;
  let shuttingDown = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  function pruneExpiredTabs(ts = now()) {
    for (const [id, seenAt] of activeTabs.entries()) {
      if (ts - seenAt > tabTtlMs) {
        activeTabs.delete(id);
      }
    }
  }

  function noteActivity(ts = now()) {
    lastActivityAt = Math.max(lastActivityAt, ts);
    consecutiveIdleCount = 0;
  }

  function heartbeat(clientId: string, ts = now()) {
    if (!isValidClientId(clientId)) {
      throw new Error('Invalid client tab identifier.');
    }
    pruneExpiredTabs(ts);
    activeTabs.set(clientId, ts);
    noteActivity(ts);
    return { activeTabs: activeTabs.size };
  }

  function bye(clientId: string, ts = now()) {
    if (!isValidClientId(clientId)) {
      throw new Error('Invalid client tab identifier.');
    }
    activeTabs.delete(clientId);
    pruneExpiredTabs(ts);
    if (activeTabs.size === 0) {
      lastActivityAt = Math.max(lastActivityAt, ts);
      consecutiveIdleCount = 0;
    }
    return { activeTabs: activeTabs.size };
  }

  function stopWatchdog() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function markShuttingDown() {
    shuttingDown = true;
    stopWatchdog();
  }

  function evaluateTick(ts = now()): LifecycleTickResult {
    if (!idleShutdownEnabled) {
      return { triggered: false, reason: 'disabled', consecutiveIdleCount };
    }
    if (shuttingDown) {
      return { triggered: false, reason: 'shutting-down', consecutiveIdleCount };
    }
    const wallDelta = ts - lastTickAt;
    lastTickAt = ts;

    // Sleep/hibernate guard: if wall-clock jumped more than checkInterval + sleepGrace,
    // reset idle progress so waking Chrome gets a clean chance to re-heartbeat.
    if (wallDelta > checkIntervalMs + sleepGraceMs) {
      consecutiveIdleCount = 0;
      lastActivityAt = Math.max(lastActivityAt, ts);
      return { triggered: false, reason: 'sleep-wake-reset', consecutiveIdleCount: 0 };
    }

    pruneExpiredTabs(ts);
    const activeJobs = getActiveJobs();
    if (activeTabs.size > 0 || activeJobs > 0) {
      consecutiveIdleCount = 0;
      lastActivityAt = Math.max(lastActivityAt, ts);
      return {
        triggered: false,
        reason: activeJobs > 0 ? 'active-jobs' : 'active-tabs',
        consecutiveIdleCount: 0,
      };
    }

    const jitterSlack = Math.min(1000, Math.floor(checkIntervalMs * 0.05));
    if (ts - lastActivityAt < checkIntervalMs - jitterSlack) {
      return { triggered: false, reason: 'window-incomplete', consecutiveIdleCount };
    }

    consecutiveIdleCount += 1;
    if (consecutiveIdleCount >= idleLimit) {
      shuttingDown = true;
      stopWatchdog();
      onIdleShutdown();
      return { triggered: true, reason: 'idle-limit-reached', consecutiveIdleCount };
    }
    return { triggered: false, reason: 'idle-tick', consecutiveIdleCount };
  }

  function startWatchdog() {
    if (!idleShutdownEnabled || timer || shuttingDown) return;
    lastTickAt = now();
    timer = setInterval(() => {
      evaluateTick();
    }, checkIntervalMs);
    timer.unref?.();
  }

  function snapshot(ts = now()): LifecycleSnapshot {
    pruneExpiredTabs(ts);
    return {
      idleShutdownEnabled,
      activeTabs: activeTabs.size,
      activeJobs: getActiveJobs(),
      consecutiveIdleCount,
      idleLimit,
      checkIntervalMs,
      tabTtlMs,
      sleepGraceMs,
      lastActivityAt,
      lastTickAt,
      shuttingDown,
    };
  }

  return {
    heartbeat,
    bye,
    noteActivity,
    markShuttingDown,
    evaluateTick,
    startWatchdog,
    stopWatchdog,
    snapshot,
  };
}

export type LifecycleManager = ReturnType<typeof createLifecycleManager>;

export function getLifecycleManager(): LifecycleManager {
  const globalRegistry = globalThis as Record<symbol, unknown>;
  let manager = globalRegistry[LIFECYCLE_KEY] as LifecycleManager | undefined;
  if (!manager) {
    manager = createLifecycleManager();
    globalRegistry[LIFECYCLE_KEY] = manager;
    registerActivityHook(() => manager?.noteActivity());
  }
  return manager;
}

export function ensureLifecycleWatchdog() {
  const manager = getLifecycleManager();
  manager.startWatchdog();
  return manager;
}
