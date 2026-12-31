'use strict';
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
  m.require = name => {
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

(async () => {
  const {
    AI_PROVIDER_CAPABILITIES,
    DEFAULT_AI_STORED_PREFERENCES,
    applyPerMessageOverrides,
    migrateAIConfig,
    parallelWorkerCap,
    resolveAIConfig,
    sanitizeAIProfiles,
    serializeAIConfigForStorage,
  } = load('src/lib/ai-config.ts');

  // 1. Legacy v1 migration preserves model, timeout, and sharing scope while scrubbing plaintext secrets.
  {
    const legacyGemini = {
      provider: 'gemini',
      apiKey: 'AIzaSyFakeLegacyPlaintextKey12345',
      encryptedKey: 'v3:cipher',
      modelName: 'gemini-1.5-flash',
      timeoutSeconds: 900,
      defaultSourceSharing: 'selection',
      crawlerEndpoint: 'http://127.0.0.1:8769',
      crawlerToken: 'plain-crawler-secret',
    };
    const res = migrateAIConfig(legacyGemini);
    assert.equal(res.migrated, true);
    assert.equal(res.strippedPlaintextSecret, true);
    assert.equal(res.sessionApiKey, 'AIzaSyFakeLegacyPlaintextKey12345');
    assert.equal(res.preferences.schemaVersion, 2);
    assert.equal(res.preferences.modelName, 'gemini-3.8-flash');
    assert.equal(res.preferences.timeoutSeconds, 900);
    assert.equal(res.preferences.defaultSourceSharing, 'selection');
    assert.equal(res.preferences.baseUrl, '');
    const stored = serializeAIConfigForStorage(res.preferences);
    assert(!stored.includes('AIzaSyFakeLegacyPlaintextKey12345'), 'Plaintext API key must never serialize');
    assert(!stored.includes('plain-crawler-secret'), 'Plaintext crawler token must never serialize');
  }

  // 2. Local provider migration preserves custom model selection & sharing, strips any stray cloud secrets.
  {
    const legacyLocal = {
      provider: 'lmstudio',
      apiKey: 'stray-key',
      encryptedKey: 'v3:stray',
      baseUrl: 'http://localhost:1234/v1',
      modelName: 'qwen/qwen3-coder-30b',
      defaultSourceSharing: 'document',
    };
    const res = migrateAIConfig(legacyLocal);
    assert.equal(res.preferences.provider, 'lmstudio');
    assert.equal(res.preferences.modelName, 'qwen/qwen3-coder-30b');
    assert.equal(res.preferences.baseUrl, 'http://localhost:1234/v1');
    assert.equal(res.preferences.defaultSourceSharing, 'document');
    assert.equal(res.preferences.encryptedKey, '');
    assert.equal(res.sessionApiKey, '');
  }

  // 3. Malformed storage entries recover cleanly without throwing.
  for (const malformed of ['', '{bad-json', '[]', '123', null, undefined]) {
    const res = migrateAIConfig(malformed);
    assert.deepEqual(res.preferences, DEFAULT_AI_STORED_PREFERENCES);
    assert.equal(res.sessionApiKey, '');
  }

  // 4. Profiles sanitization strips plaintext apiKey and Gemini baseUrl.
  {
    const sanitized = sanitizeAIProfiles({
      gemini: { apiKey: 'secret', encryptedKey: 'v3:gem', baseUrl: 'https://ignored.invalid', modelName: 'gemini-1.5-flash', timeoutSeconds: 450 },
      ollama: { apiKey: 'secret', encryptedKey: 'v3:oll', baseUrl: 'http://localhost:11434', modelName: 'llama3.2' },
      unknown_provider: { modelName: 'bad' },
    });
    assert.equal(sanitized.gemini.apiKey, undefined);
    assert.equal(sanitized.gemini.baseUrl, '');
    assert.equal(sanitized.gemini.modelName, 'gemini-3.8-flash');
    assert.equal(sanitized.gemini.encryptedKey, 'v3:gem');
    assert.equal(sanitized.ollama.encryptedKey, '');
    assert.equal(sanitized.ollama.modelName, 'llama3.2');
    assert.equal(sanitized.unknown_provider, undefined);
  }

  // 5. Supported provider capabilities & resolveAIConfig isolation.
  assert.equal(AI_PROVIDER_CAPABILITIES.gemini.supportsApiKey, true);
  assert.equal(AI_PROVIDER_CAPABILITIES.gemini.supportsBaseUrl, false);
  assert.equal(AI_PROVIDER_CAPABILITIES.openai.supportsApiKey, true);
  assert.equal(AI_PROVIDER_CAPABILITIES.openai.supportsBaseUrl, true);
  assert.equal(AI_PROVIDER_CAPABILITIES.lmstudio.supportsApiKey, false);
  assert.equal(AI_PROVIDER_CAPABILITIES.ollama.supportsApiKey, false);
  assert.equal(parallelWorkerCap('sequential'), 1);
  assert.equal(parallelWorkerCap('balanced'), 3);
  assert.equal(parallelWorkerCap('maximum'), 4);

  {
    const resolvedLocal = await resolveAIConfig(
      'ollama',
      {
        apiKey: 'cloud-key',
        encryptedKey: 'v3:cipher',
        masterPass: 'pass',
        baseUrl: 'http://localhost:11434',
        modelName: 'qwen3:8b',
        timeoutSeconds: 300,
      },
      async () => {
        throw new Error('Must not decrypt cloud secret for local provider');
      }
    );
    assert.equal(resolvedLocal.apiKey, undefined);
    assert.equal(resolvedLocal.model, 'qwen3:8b');
  }

  // 6. Workspace preference migration preserves accent, layout, productivity, and chat-history toggle,
  //    and per-message overrides never silently mutate saved defaults.
  const originalLocalStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const originalWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const storageMap = {
    'vezquill-accent': 'cyan',
    vezquill_workbench_layout: 'flush',
    vezquill_ai_chat_history_enabled: 'false',
    vezquill_editor_productivity: JSON.stringify({ mathPreviewMode: 'manual', multiFileTabs: false }),
    vezquill_ai_config: JSON.stringify({
      provider: 'ollama',
      apiKey: 'legacy-secret',
      modelName: 'deepseek-r1:14b',
      baseUrl: 'http://127.0.0.1:11434',
      defaultSourceSharing: 'none',
      timeoutSeconds: 480,
    }),
    vezquill_ai_profiles: JSON.stringify({
      openai: { apiKey: 'plain-oa', encryptedKey: 'v3:oa', modelName: 'gpt-4o' },
    }),
  };
  const mockStorage = new Proxy(
    {
      getItem: key => (Object.prototype.hasOwnProperty.call(storageMap, key) ? storageMap[key] : null),
      setItem: (key, value) => { storageMap[key] = String(value); },
      removeItem: key => { delete storageMap[key]; },
    },
    {
      ownKeys: () => Reflect.ownKeys(storageMap),
      getOwnPropertyDescriptor: (_t, prop) =>
        Object.prototype.hasOwnProperty.call(storageMap, prop)
          ? { enumerable: true, configurable: true, value: storageMap[prop] }
          : Reflect.getOwnPropertyDescriptor(_t, prop),
    }
  );
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: mockStorage },
    configurable: true,
    writable: true,
  });

  try {
    const {
      migrateWorkspacePreferences,
      readStoredAIConfig,
      resetStoredAIConfigDefaults,
    } = load('src/lib/workspace-preferences.ts');

    const migrated = migrateWorkspacePreferences();
    assert.equal(migrated.ai.preferences.provider, 'ollama');
    assert.equal(migrated.ai.preferences.modelName, 'deepseek-r1:14b');
    assert.equal(migrated.ai.preferences.defaultSourceSharing, 'none');
    assert.equal(migrated.ai.preferences.timeoutSeconds, 480);
    assert.equal(migrated.workbenchLayout, 'flush');
    assert.equal(migrated.chatHistoryEnabled, false);
    assert.equal(migrated.productivity.mathPreviewMode, 'manual');
    assert.equal(migrated.productivity.multiFileTabs, false);
    assert.equal(storageMap['vezquill-accent'], 'cyan');
    assert(!storageMap.vezquill_ai_config.includes('legacy-secret'));
    assert(!storageMap.vezquill_ai_profiles.includes('plain-oa'));

    // Per-message overrides must not mutate stored preferences.
    const beforeRaw = storageMap.vezquill_ai_config;
    const savedSnapshot = Object.freeze({ ...migrated.ai.preferences });
    const effective = applyPerMessageOverrides(savedSnapshot, {
      mode: 'edit',
      sourceSharing: 'document',
      webResearchEnabled: true,
      includeHistory: false,
      temporary: true,
      writeKind: 'paper',
      writeScope: 'full',
      writeLength: 'long',
      bibtexSeparate: true,
    });
    assert.equal(effective.mode, 'edit');
    assert.equal(effective.sourceSharing, 'document');
    assert.equal(effective.webResearchEnabled, true);
    assert.equal(effective.temporary, true);
    assert.equal(storageMap.vezquill_ai_config, beforeRaw);
    assert.equal(readStoredAIConfig().preferences.defaultSourceSharing, 'none');
    assert.equal(readStoredAIConfig().preferences.defaultMode, 'ask');

    // Resetting AI defaults preserves accent, layout, productivity, and chat-history setting.
    const reset = resetStoredAIConfigDefaults();
    assert.equal(reset.provider, 'lmstudio');
    assert.equal(reset.defaultSourceSharing, 'auto');
    assert.equal(storageMap['vezquill-accent'], 'cyan');
    assert.equal(storageMap.vezquill_workbench_layout, 'flush');
    assert.equal(storageMap.vezquill_ai_chat_history_enabled, 'false');
  } finally {
    if (originalWindowDesc) {
      Object.defineProperty(globalThis, 'window', originalWindowDesc);
    } else {
      delete globalThis.window;
    }
    if (originalLocalStorageDesc) {
      Object.defineProperty(globalThis, 'localStorage', originalLocalStorageDesc);
    } else {
      delete globalThis.localStorage;
    }
  }

  // 8. Friendly API error classifier parses raw JSON errors and maps 401/402/404/429/529/context cleanly.
  {
    const { classifyAIError, AIProviderError } = load('src/lib/ai-providers.ts');
    const r429 = classifyAIError(new AIProviderError('{"error":{"message":"Too many requests today"}}', 429, 'OpenRouter'), 600, false, false, 'OpenRouter');
    assert.equal(r429.kind, 'rate_limit');
    assert.equal(r429.status, 429);
    assert.equal(r429.message, 'Too many requests today');
    const r402 = classifyAIError(new AIProviderError('{"error":{"message":"Insufficient credits"}}', 402, 'OpenRouter'), 600, false, false, 'OpenRouter');
    assert.equal(r402.kind, 'billing');
    const r529 = classifyAIError(new AIProviderError('{"error":{"type":"overloaded_error","message":"Overloaded"}}', 529, 'Anthropic'), 600, false, false, 'Anthropic');
    assert.equal(r529.kind, 'overloaded');
    const r401 = classifyAIError(new AIProviderError('{"error":{"message":"Invalid API key"}}', 401, 'Anthropic'), 600, false, false, 'Anthropic');
    assert.equal(r401.kind, 'auth');
    const r404 = classifyAIError(new AIProviderError('{"error":{"message":"model not found"}}', 404, 'OpenAI'), 600, false, false, 'OpenAI');
    assert.equal(r404.kind, 'not_found');
    const rCtx = classifyAIError(new Error('Prompt exceeds n_ctx context window'), 600, true, false, 'LM Studio');
    assert.equal(rCtx.kind, 'context_length');
  }

  // 7. GlobalSettingsModal UI structure check for all 7 groups, collapsed advanced sections, & explanations.
  const modalSrc = fs.readFileSync(path.join(repoRoot, 'src/components/modals/GlobalSettingsModal.tsx'), 'utf8');
  for (const heading of [
    'Provider &amp; Models',
    'Generation',
    'Source &amp; Context',
    'Local Web Research Hub',
    'Performance',
    'Writing',
    'Privacy &amp; Storage',
  ]) {
    assert(modalSrc.includes(heading), `Missing AI Settings group heading: ${heading}`);
  }
  const advancedCount = (modalSrc.match(/className="gs-advanced"/g) || []).length;
  assert(advancedCount >= 6, `Expected collapsed <details className="gs-advanced"> blocks, found ${advancedCount}`);
  assert(/deferred to a later phase/i.test(modalSrc), 'Must document managed installation deferral');
  assert(/local inference/i.test(modalSrc), 'Must explain local inference');
  assert(/external research for LM Studio and Ollama|sends search queries externally/i.test(modalSrc), 'Must explain external web search');
  assert(/never silently alter/i.test(modalSrc), 'Must explain per-message scope overrides');
  assert(/model context limits/i.test(modalSrc), 'Must explain model limits');
  assert(/Temporary/.test(modalSrc) && /Saved/.test(modalSrc), 'Must explain Saved vs Temporary');

  console.log('PASS Build 12 preference migration, secret stripping, per-message override isolation, provider gating, and 7-group GlobalSettingsModal structure');
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
