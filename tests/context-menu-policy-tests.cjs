const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const ts = require('typescript');

const repoRoot = path.resolve(__dirname, '..');
const loaded = new Map();
function load(file) {
  const filename = path.resolve(repoRoot, file);
  if (loaded.has(filename)) return loaded.get(filename).exports;
  const m = new Module(filename, module);
  loaded.set(filename, m);
  m.filename = filename;
  m.paths = module.paths;
  m.require = (name) => {
    if (name.startsWith('.')) return load(path.resolve(path.dirname(filename), name + '.ts'));
    if (name.startsWith('@/')) return load(path.resolve(repoRoot, 'src', name.slice(2) + '.ts'));
    return require(name);
  };
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  m._compile(compiled.outputText, filename);
  return m.exports;
}

function createWindowMock() {
  const store = new Map();
  const target = new EventTarget();
  const localStorage = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    key(index) {
      return Array.from(store.keys())[index] ?? null;
    },
    get length() {
      return store.size;
    },
  };
  const win = {
    localStorage,
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  };
  return { win, store };
}

const prevWindow = global.window;
const prevLocalStorage = global.localStorage;

try {
  const { win, store } = createWindowMock();
  global.window = win;
  global.localStorage = win.localStorage;

  const policyMod = load('src/lib/context-menu-policy.ts');
  const prefsMod = load('src/lib/workspace-preferences.ts');

  // 1. Default 7-zone policy
  const expectedZones = ['documents', 'editor', 'tabs', 'pdf', 'files', 'chat', 'inputs'];
  assert.deepEqual([...policyMod.CONTEXT_MENU_ZONES], expectedZones);
  const defaults = policyMod.readContextMenuPolicy();
  assert.deepEqual(defaults, {
    documents: true,
    editor: true,
    tabs: true,
    pdf: true,
    files: true,
    chat: true,
    inputs: true,
  });
  for (const zone of expectedZones) {
    assert.equal(policyMod.isContextMenuZoneEnabled(zone), true);
  }

  // 2. Per-zone toggle persistence & sanitization
  const emittedDirect = [];
  const emittedUnified = [];
  const subscribedPolicies = [];

  const onDirect = () => emittedDirect.push(policyMod.readContextMenuPolicy());
  const onUnified = (ev) => emittedUnified.push(ev.detail);
  win.addEventListener('vezquill_context_menus', onDirect);
  win.addEventListener('vezquill:preferences-change', onUnified);
  const unsubPolicy = policyMod.subscribeContextMenuPolicy((next) => subscribedPolicies.push(next));

  const updated = policyMod.writeContextMenuPolicy({ editor: false, chat: false });
  assert.equal(updated.editor, false);
  assert.equal(updated.chat, false);
  assert.equal(updated.documents, true);
  assert.equal(policyMod.isContextMenuZoneEnabled('editor'), false);
  assert.equal(policyMod.isContextMenuZoneEnabled('documents'), true);
  assert.deepEqual(JSON.parse(store.get('vezquill_context_menus')), updated);

  assert.equal(emittedDirect.length, 1);
  assert.equal(emittedUnified.length, 1);
  assert.equal(emittedUnified[0].key, 'vezquill_context_menus');
  assert.deepEqual(emittedUnified[0].value, updated);
  assert.equal(subscribedPolicies.length, 1, 'Subscriber should fire once per write (no duplicate self-echo)');

  // Corrupted/partial storage falls back cleanly per zone
  store.set('vezquill_context_menus', JSON.stringify({ editor: 'invalid', pdf: false, extra: true }));
  const sanitizedPolicy = policyMod.readContextMenuPolicy();
  assert.equal(sanitizedPolicy.editor, true);
  assert.equal(sanitizedPolicy.pdf, false);
  assert.equal('extra' in sanitizedPolicy, false);

  store.set('vezquill_context_menus', '{not-json');
  assert.deepEqual(policyMod.readContextMenuPolicy(), policyMod.DEFAULT_CONTEXT_MENU_POLICY);

  // 3. Reset defaults + live event emission
  policyMod.writeContextMenuPolicy({ documents: false, inputs: false });
  const reset = policyMod.resetContextMenuPolicy();
  assert.deepEqual(reset, policyMod.DEFAULT_CONTEXT_MENU_POLICY);
  assert.deepEqual(JSON.parse(store.get('vezquill_context_menus')), policyMod.DEFAULT_CONTEXT_MENU_POLICY);
  assert.equal(emittedDirect.length, 3);
  assert.equal(emittedUnified.length, 3);
  assert.equal(subscribedPolicies.length, 3);

  // Cross-tab storage event handling
  const storageEv = new Event('storage');
  storageEv.key = 'vezquill_context_menus';
  store.set('vezquill_context_menus', JSON.stringify({ ...policyMod.DEFAULT_CONTEXT_MENU_POLICY, tabs: false }));
  win.dispatchEvent(storageEv);
  assert.equal(subscribedPolicies.length, 4);
  assert.equal(subscribedPolicies[3].tabs, false);

  const unrelatedStorageEv = new Event('storage');
  unrelatedStorageEv.key = 'unrelated_key';
  win.dispatchEvent(unrelatedStorageEv);
  assert.equal(subscribedPolicies.length, 4);

  unsubPolicy();
  win.removeEventListener('vezquill_context_menus', onDirect);
  win.removeEventListener('vezquill:preferences-change', onUnified);
  policyMod.writeContextMenuPolicy({ files: false });
  assert.equal(subscribedPolicies.length, 4, 'Unsubscribed listener must not fire');
  console.log('PASS 7-zone context-menu policy defaults, persistence, sanitization, reset, and live events');

  // 4. workspace-preferences.ts defaults, writes, sanitization, and event emission
  assert.deepEqual(prefsMod.readEditorProductivityPreferences(), {
    mathPreviewMode: 'auto',
    quickAiPillMode: 'auto',
    csvPasteMode: 'prompt',
    multiFileTabs: true,
    zenReadingWidth: 'comfortable',
  });
  assert.equal(prefsMod.readAiChatHistoryEnabled(), true);

  const prodDirectEvents = [];
  const prodUnifiedEvents = [];
  const prodSubCalls = [];
  const historyDirectEvents = [];
  const historyUnifiedEvents = [];
  const historySubCalls = [];

  const onProdDirect = () => prodDirectEvents.push(prefsMod.readEditorProductivityPreferences());
  const onHistoryDirect = () => historyDirectEvents.push(prefsMod.readAiChatHistoryEnabled());
  const onGlobalPref = (ev) => {
    if (ev.detail?.key === 'vezquill_editor_productivity') prodUnifiedEvents.push(ev.detail);
    if (ev.detail?.key === 'vezquill_ai_chat_history_enabled') historyUnifiedEvents.push(ev.detail);
  };
  win.addEventListener('vezquill_editor_productivity', onProdDirect);
  win.addEventListener('vezquill_ai_chat_history_enabled', onHistoryDirect);
  win.addEventListener('vezquill:preferences-change', onGlobalPref);

  const unsubProd = prefsMod.subscribeEditorProductivityPreferences((p) => prodSubCalls.push(p));
  const unsubHist = prefsMod.subscribeAiChatHistoryEnabled((enabled) => historySubCalls.push(enabled));

  const nextProd = prefsMod.writeEditorProductivityPreferences({
    mathPreviewMode: 'manual',
    quickAiPillMode: 'off',
    csvPasteMode: 'auto',
    multiFileTabs: false,
    zenReadingWidth: 'wide',
  });
  assert.deepEqual(nextProd, {
    mathPreviewMode: 'manual',
    quickAiPillMode: 'off',
    csvPasteMode: 'auto',
    multiFileTabs: false,
    zenReadingWidth: 'wide',
  });
  assert.deepEqual(JSON.parse(store.get('vezquill_editor_productivity')), nextProd);
  assert.equal(prodDirectEvents.length, 1);
  assert.equal(prodUnifiedEvents.length, 1);
  assert.equal(prodUnifiedEvents[0].key, 'vezquill_editor_productivity');
  assert.deepEqual(prodUnifiedEvents[0].value, nextProd);
  assert.equal(prodSubCalls.length, 1);

  // Invalid fields ignored
  const partialIgnored = prefsMod.writeEditorProductivityPreferences({
    mathPreviewMode: 'bogus',
    csvPasteMode: 'bogus',
    zenReadingWidth: 'narrow',
  });
  assert.deepEqual(partialIgnored, nextProd);

  // Reset productivity preferences
  const resetProd = prefsMod.resetEditorProductivityPreferences();
  assert.deepEqual(resetProd, prefsMod.DEFAULT_EDITOR_PRODUCTIVITY_PREFERENCES);
  assert.equal(prodDirectEvents.length, 3);
  assert.equal(prodUnifiedEvents.length, 3);
  assert.equal(prodSubCalls.length, 3);

  // Toggle vezquill_ai_chat_history_enabled
  assert.equal(prefsMod.writeAiChatHistoryEnabled(false), false);
  assert.equal(store.get('vezquill_ai_chat_history_enabled'), 'false');
  assert.equal(prefsMod.readAiChatHistoryEnabled(), false);
  assert.equal(historyDirectEvents.length, 1);
  assert.equal(historyUnifiedEvents.length, 1);
  assert.equal(historyUnifiedEvents[0].key, 'vezquill_ai_chat_history_enabled');
  assert.equal(historyUnifiedEvents[0].value, false);
  assert.deepEqual(historySubCalls, [false]);

  assert.equal(prefsMod.writeAiChatHistoryEnabled(true), true);
  assert.equal(store.get('vezquill_ai_chat_history_enabled'), 'true');
  assert.equal(prefsMod.readAiChatHistoryEnabled(), true);
  assert.deepEqual(historySubCalls, [false, true]);

  // JSON boolean string & invalid string handling
  store.set('vezquill_ai_chat_history_enabled', 'false');
  assert.equal(prefsMod.readAiChatHistoryEnabled(), false);
  store.set('vezquill_ai_chat_history_enabled', '"not-a-bool"');
  assert.equal(prefsMod.readAiChatHistoryEnabled(), true);

  // Re-exported context menu helpers match
  assert.equal(prefsMod.CONTEXT_MENU_STORAGE_KEY, policyMod.CONTEXT_MENU_STORAGE_KEY);
  assert.equal(typeof prefsMod.writeContextMenuPolicy, 'function');

  unsubProd();
  unsubHist();
  win.removeEventListener('vezquill_editor_productivity', onProdDirect);
  win.removeEventListener('vezquill_ai_chat_history_enabled', onHistoryDirect);
  win.removeEventListener('vezquill:preferences-change', onGlobalPref);

  console.log('PASS workspace-preferences persistence, validation, reset, and custom event emission');
} finally {
  if (prevWindow === undefined) delete global.window;
  else global.window = prevWindow;
  if (prevLocalStorage === undefined) delete global.localStorage;
  else global.localStorage = prevLocalStorage;
}
