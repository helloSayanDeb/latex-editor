const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const loaded = new Map();
function loadTS(file) {
  const filename = path.resolve(file);
  if (loaded.has(filename)) return loaded.get(filename).exports;
  const m = new Module(filename, module);
  m.filename = filename;
  m.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded.set(filename, m);
  const resolveLocal = base => {
    for (const candidate of [base, base + '.ts', base + '.tsx', path.join(base, 'index.ts')]) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
    return null;
  };
  m.require = name => {
    if (name.endsWith('.json')) return require(path.resolve(path.dirname(filename), name));
    if (name.startsWith('.')) {
      const target = resolveLocal(path.resolve(path.dirname(filename), name));
      return target ? loadTS(target) : require(path.resolve(path.dirname(filename), name));
    }
    if (name.startsWith('@/')) {
      const target = resolveLocal(path.resolve('src', name.slice(2)));
      return target ? loadTS(target) : require(name);
    }
    return require(name);
  };
  m._compile(
    ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText,
    filename
  );
  return m.exports;
}

const {
  createLifecycleManager,
  DEFAULT_TAB_TTL_MS,
  DEFAULT_IDLE_CHECK_MS,
  DEFAULT_IDLE_LIMIT,
  DEFAULT_SLEEP_GRACE_MS,
  isValidClientId,
  parsePositiveInt,
  ensureLifecycleWatchdog,
  getLifecycleManager,
} = loadTS('src/lib/server-lifecycle.ts');
const { acquireJob, getTotalActiveJobs, registerActivityHook, notifyServerActivity } = loadTS('src/lib/request-limits.ts');
const { POST: systemPost, GET: systemGet } = loadTS('src/app/api/system/route.ts');
const { NextRequest } = require('next/server');

async function testLifecycleUnit() {
  assert.equal(DEFAULT_TAB_TTL_MS, 4 * 60 * 1000);
  assert.equal(DEFAULT_IDLE_CHECK_MS, 5 * 60 * 1000);
  assert.equal(DEFAULT_IDLE_LIMIT, 5);
  assert.equal(DEFAULT_SLEEP_GRACE_MS, 60 * 1000);
  assert.equal(isValidClientId('tab-12345678'), true);
  assert.equal(isValidClientId('bad'), false);
  assert.equal(isValidClientId('../evil'), false);

  let nowMs = 1_000_000;
  let jobs = 0;
  let shutdownCalls = 0;
  const mgr = createLifecycleManager({
    idleShutdownEnabled: true,
    now: () => nowMs,
    getActiveJobs: () => jobs,
    onIdleShutdown: () => {
      shutdownCalls += 1;
    },
  });

  // Invalid clientId rejected
  assert.throws(() => mgr.heartbeat('short'), /Invalid client tab identifier/);
  assert.throws(() => mgr.bye('bad/id'), /Invalid client tab identifier/);

  // Disabled mode never triggers
  const disabledMgr = createLifecycleManager({ idleShutdownEnabled: false, now: () => nowMs });
  nowMs += DEFAULT_IDLE_CHECK_MS;
  assert.equal(disabledMgr.evaluateTick().reason, 'disabled');

  // Heartbeat registration + 4-minute TTL
  nowMs = 1_000_000;
  assert.deepEqual(mgr.heartbeat('tab-alpha-01'), { activeTabs: 1 });
  assert.deepEqual(mgr.heartbeat('tab-beta-002'), { activeTabs: 2 });

  // At +3m59s (within 4m TTL), tabs are still active and prevent idle progression
  nowMs += 3 * 60 * 1000 + 59 * 1000;
  let tick = mgr.evaluateTick();
  assert.equal(tick.triggered, false);
  assert.equal(tick.reason, 'active-tabs');
  assert.equal(tick.consecutiveIdleCount, 0);

  // At exactly 4m00s from heartbeat, tab is still valid (ts - seenAt === tabTtlMs)
  // Re-heartbeat only tab-alpha-01 at +2m, let tab-beta-002 expire at +4m01s
  nowMs = 1_000_000 + 2 * 60 * 1000;
  mgr.heartbeat('tab-alpha-01');
  nowMs = 1_000_000 + 4 * 60 * 1000 + 1;
  assert.equal(mgr.snapshot().activeTabs, 1);

  // Adding a second tab and closing only the first keeps activeTabs = 1
  mgr.heartbeat('tab-gamma-003');
  assert.deepEqual(mgr.bye('tab-alpha-01'), { activeTabs: 1 });
  assert.equal(mgr.evaluateTick().reason, 'active-tabs');

  // Explicit bye removes remaining tab and starts fresh idle countdown from 0
  assert.deepEqual(mgr.bye('tab-gamma-003'), { activeTabs: 0 });
  assert.equal(mgr.snapshot().activeTabs, 0);
  assert.equal(mgr.snapshot().consecutiveIdleCount, 0);

  // Partial window (< 5m after bye) returns window-incomplete without incrementing count
  nowMs += 2 * 60 * 1000;
  tick = mgr.evaluateTick();
  assert.equal(tick.reason, 'window-incomplete');
  assert.equal(tick.consecutiveIdleCount, 0);

  // Advance 4 consecutive 5-minute idle windows (4 * 5m = 20m -> no shutdown yet)
  for (let i = 1; i <= 4; i++) {
    nowMs += DEFAULT_IDLE_CHECK_MS;
    tick = mgr.evaluateTick();
    assert.equal(tick.triggered, false);
    assert.equal(tick.reason, 'idle-tick');
    assert.equal(tick.consecutiveIdleCount, i);
  }
  assert.equal(shutdownCalls, 0);

  // Active job resets consecutiveIdleCount back to 0
  jobs = 1;
  nowMs += DEFAULT_IDLE_CHECK_MS;
  tick = mgr.evaluateTick();
  assert.equal(tick.triggered, false);
  assert.equal(tick.reason, 'active-jobs');
  assert.equal(tick.consecutiveIdleCount, 0);
  jobs = 0;

  // Build up to 4 idle checks again, then trigger OS sleep/hibernate jump (> 5m + 1m)
  for (let i = 1; i <= 4; i++) {
    nowMs += DEFAULT_IDLE_CHECK_MS;
    assert.equal(mgr.evaluateTick().consecutiveIdleCount, i);
  }
  nowMs += DEFAULT_IDLE_CHECK_MS + DEFAULT_SLEEP_GRACE_MS + 10_000; // Laptop slept
  tick = mgr.evaluateTick();
  assert.equal(tick.triggered, false);
  assert.equal(tick.reason, 'sleep-wake-reset');
  assert.equal(tick.consecutiveIdleCount, 0);

  // Activity reset guard via noteActivity()
  nowMs += DEFAULT_IDLE_CHECK_MS;
  assert.equal(mgr.evaluateTick().consecutiveIdleCount, 1);
  mgr.noteActivity(nowMs + 1000);
  assert.equal(mgr.snapshot().consecutiveIdleCount, 0);
  nowMs += 1000;

  // Full 5 x 5 min consecutive idle auto-shutdown trigger
  for (let i = 1; i <= 4; i++) {
    nowMs += DEFAULT_IDLE_CHECK_MS;
    tick = mgr.evaluateTick();
    assert.equal(tick.triggered, false);
    assert.equal(tick.consecutiveIdleCount, i);
  }
  nowMs += DEFAULT_IDLE_CHECK_MS;
  tick = mgr.evaluateTick();
  assert.equal(tick.triggered, true);
  assert.equal(tick.reason, 'idle-limit-reached');
  assert.equal(tick.consecutiveIdleCount, 5);
  assert.equal(shutdownCalls, 1);
  assert.equal(mgr.snapshot().shuttingDown, true);

  assert.equal(parsePositiveInt(undefined, 500), 500);
  assert.equal(parsePositiveInt('abc', 500), 500);
  assert.equal(parsePositiveInt('10', 500), 500); // below min 50
  assert.equal(parsePositiveInt('250', 500), 250);

  // Subsequent ticks after shutdown stay inert
  nowMs += DEFAULT_IDLE_CHECK_MS;
  assert.equal(mgr.evaluateTick().reason, 'shutting-down');
  assert.equal(shutdownCalls, 1);

  // Real timer watchdog smoke test with short intervals
  let timerFired = 0;
  const realTimerMgr = createLifecycleManager({
    idleShutdownEnabled: true,
    tabTtlMs: 60,
    checkIntervalMs: 70,
    idleLimit: 2,
    sleepGraceMs: 5000,
    onIdleShutdown: () => {
      timerFired += 1;
    },
  });
  realTimerMgr.startWatchdog();
  await new Promise(resolve => setTimeout(resolve, 320));
  realTimerMgr.stopWatchdog();
  assert.equal(timerFired, 1);
  assert.equal(realTimerMgr.snapshot().shuttingDown, true);

  console.log('PASS lifecycle manager unit tests (TTL, bye, 5x5m idle, active jobs, OS-sleep guard, real timer watchdog)');
}

async function testRequestLimitsIntegration() {
  const prevIdle = process.env.VEZQUILL_IDLE_SHUTDOWN;
  const prevRegistry = globalThis[Symbol.for('vezquill.serverLifecycle')];
  delete globalThis[Symbol.for('vezquill.serverLifecycle')];
  registerActivityHook(null);
  try {
    process.env.VEZQUILL_IDLE_SHUTDOWN = '1';
    const mgr = ensureLifecycleWatchdog();
    mgr.stopWatchdog();
    const release = acquireJob('compile', 1);
    assert.ok(release);
    assert.equal(getTotalActiveJobs(), 1);
    const futureTs = Date.now() + DEFAULT_IDLE_CHECK_MS;
    // Simulate a tick while job is held -> blocked by active-jobs
    const res = mgr.evaluateTick(futureTs);
    assert.equal(res.reason, 'active-jobs');
    assert.equal(res.consecutiveIdleCount, 0);
    release();
    assert.equal(getTotalActiveJobs(), 0);

    // Advance one idle tick, then notifyServerActivity() resets consecutiveIdleCount
    const afterIdleTs = Date.now() + DEFAULT_IDLE_CHECK_MS * 2;
    assert.equal(mgr.evaluateTick(afterIdleTs).consecutiveIdleCount, 1);
    notifyServerActivity();
    assert.equal(mgr.snapshot().consecutiveIdleCount, 0);
    mgr.stopWatchdog();
  } finally {
    delete globalThis[Symbol.for('vezquill.serverLifecycle')];
    if (prevRegistry) globalThis[Symbol.for('vezquill.serverLifecycle')] = prevRegistry;
    if (prevIdle === undefined) delete process.env.VEZQUILL_IDLE_SHUTDOWN;
    else process.env.VEZQUILL_IDLE_SHUTDOWN = prevIdle;
  }
  console.log('PASS request-limits acquireJob & activity hook integration');
}

async function testSystemApiRoutes() {
  const token = 'a'.repeat(64);
  const savedEnv = {
    VEZQUILL_SESSION_TOKEN: process.env.VEZQUILL_SESSION_TOKEN,
    VEZQUILL_RUN_ID: process.env.VEZQUILL_RUN_ID,
    VEZQUILL_MANAGED: process.env.VEZQUILL_MANAGED,
    VEZQUILL_IDLE_SHUTDOWN: process.env.VEZQUILL_IDLE_SHUTDOWN,
    VEZQUILL_CAN_STOP_SERVER: process.env.VEZQUILL_CAN_STOP_SERVER,
    VEZQUILL_WINDOWS_LAUNCHER: process.env.VEZQUILL_WINDOWS_LAUNCHER,
  };
  const savedSend = process.send;
  const savedConnected = Object.getOwnPropertyDescriptor(process, 'connected');
  delete globalThis[Symbol.for('vezquill.serverLifecycle')];

  try {
    process.env.VEZQUILL_SESSION_TOKEN = token;
    process.env.VEZQUILL_RUN_ID = 'run-test-123';
    process.env.VEZQUILL_MANAGED = '1';
    process.env.VEZQUILL_IDLE_SHUTDOWN = '1';
    process.env.VEZQUILL_CAN_STOP_SERVER = '1';

    const sentMessages = [];
    Object.defineProperty(process, 'connected', { value: true, configurable: true });
    process.send = msg => {
      sentMessages.push(msg);
      return true;
    };

    const makeReq = (body, { tok = token, origin = 'http://127.0.0.1:2306', site = 'same-origin', cookie } = {}) => {
      const headers = {
        'content-type': 'application/json',
        host: '127.0.0.1:2306',
      };
      if (tok) headers['x-vezquill-token'] = tok;
      if (cookie) headers.cookie = `vezquill_session=${cookie}`;
      if (origin) headers.origin = origin;
      if (site) headers['sec-fetch-site'] = site;
      return new NextRequest('http://127.0.0.1:2306/api/system', {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
    };

    // Unauthorized heartbeat rejected (401)
    let res = await systemPost(makeReq({ action: 'heartbeat', clientId: 'tab-12345678' }, { tok: null }));
    assert.equal(res.status, 401);

    // Bad token rejected (401)
    res = await systemPost(makeReq({ action: 'heartbeat', clientId: 'tab-12345678' }, { tok: 'b'.repeat(64) }));
    assert.equal(res.status, 401);

    // Cross-origin rejected (403)
    res = await systemPost(makeReq({ action: 'heartbeat', clientId: 'tab-12345678' }, { origin: 'https://evil.example' }));
    assert.equal(res.status, 403);

    // Cross-site rejected (403)
    res = await systemPost(makeReq({ action: 'heartbeat', clientId: 'tab-12345678' }, { site: 'cross-site' }));
    assert.equal(res.status, 403);

    // Valid heartbeat via cookie (like sendBeacon / browser fetch)
    res = await systemPost(makeReq({ action: 'heartbeat', clientId: 'tab-browser-001' }, { tok: null, cookie: token }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, activeTabs: 1 });

    // Invalid clientId rejected (400)
    res = await systemPost(makeReq({ action: 'heartbeat', clientId: 'bad' }));
    assert.equal(res.status, 400);

    // Valid bye decrements activeTabs
    res = await systemPost(makeReq({ action: 'bye', clientId: 'tab-browser-001' }, { tok: null, cookie: token }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, activeTabs: 0 });

    // GET /api/system exposes canStopServer & idleShutdown
    const getRes = await systemGet();
    assert.equal(getRes.status, 200);
    const sys = await getRes.json();
    assert.equal(sys.canStopServer, true);
    assert.equal(sys.idleShutdown, true);

    // Shutdown requires auth, confirm:true, matching runId, and active supervisor channel
    res = await systemPost(makeReq({ action: 'shutdown', confirm: true, runId: 'run-test-123' }, { tok: null }));
    assert.equal(res.status, 401);

    res = await systemPost(makeReq({ action: 'shutdown', confirm: false, runId: 'run-test-123' }));
    assert.equal(res.status, 400);

    res = await systemPost(makeReq({ action: 'shutdown', confirm: true, runId: 'wrong-run' }));
    assert.equal(res.status, 403);

    // Disconnected / unmanaged server refuses shutdown cleanly
    Object.defineProperty(process, 'connected', { value: false, configurable: true });
    res = await systemPost(makeReq({ action: 'shutdown', confirm: true, runId: 'run-test-123' }));
    assert.equal(res.status, 403);
    Object.defineProperty(process, 'connected', { value: true, configurable: true });

    // Valid shutdown sends IPC message and marks lifecycle shuttingDown
    res = await systemPost(makeReq({ action: 'shutdown', confirm: true, runId: 'run-test-123' }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, stopping: true });
    assert.deepEqual(sentMessages, [{ action: 'shutdown' }]);
    assert.equal(getLifecycleManager().snapshot().shuttingDown, true);
  } finally {
    delete globalThis[Symbol.for('vezquill.serverLifecycle')];
    if (savedSend === undefined) delete process.send;
    else process.send = savedSend;
    if (savedConnected) Object.defineProperty(process, 'connected', savedConnected);
    else delete process.connected;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
  console.log('PASS /api/system heartbeat, bye, auth boundary & shutdown route tests');
}

(async () => {
  await testLifecycleUnit();
  await testRequestLimitsIntegration();
  await testSystemApiRoutes();
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
