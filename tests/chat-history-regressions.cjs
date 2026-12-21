const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

const repoRoot = path.resolve(__dirname, '..');
const tmpParent = path.join(repoRoot, 'tmp');
fs.mkdirSync(tmpParent, { recursive: true });
const testRoot = fs.mkdtempSync(path.join(tmpParent, 'chat-history-test-'));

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

const prevEnv = {
  VEZQUILL_APP_ROOT: process.env.VEZQUILL_APP_ROOT,
  VEZQUILL_DATA_DIR: process.env.VEZQUILL_DATA_DIR,
  VEZQUILL_CHAT_HISTORY_DIR: process.env.VEZQUILL_CHAT_HISTORY_DIR,
  LOCALAPPDATA: process.env.LOCALAPPDATA,
  XDG_DATA_HOME: process.env.XDG_DATA_HOME,
};

function restoreEnv(key, val) {
  if (val === undefined) delete process.env[key];
  else process.env[key] = val;
}

(async () => {
  const dataDir = path.join(testRoot, 'data');
  const historyDir = path.join(testRoot, 'custom-chat-history');
  fs.mkdirSync(dataDir, { recursive: true });

  process.env.VEZQUILL_DATA_DIR = dataDir;
  process.env.VEZQUILL_CHAT_HISTORY_DIR = historyDir;

  const store = load('src/lib/chat-history-store.ts');
  const historyRoute = load('src/app/api/ai/history/route.ts');
  const historyByIdRoute = load('src/app/api/ai/history/[id]/route.ts');
  const projectStore = load('src/lib/project-store.ts');
  const projectLibrary = load('src/lib/project-library.ts');
  const { NextRequest } = require('next/server');

  // 1. OS path resolution precedence & production source/chat-history auto-migration
  delete process.env.VEZQUILL_APP_ROOT;
  assert.equal(store.chatHistoryDir(), path.resolve(historyDir));

  delete process.env.VEZQUILL_CHAT_HISTORY_DIR;
  assert.equal(store.chatHistoryDir(), path.join(path.resolve(dataDir), 'chat-history'));

  delete process.env.VEZQUILL_DATA_DIR;
  if (process.platform === 'win32') {
    const fakeLocalAppData = path.join(testRoot, 'fake-localappdata');
    process.env.LOCALAPPDATA = fakeLocalAppData;
    assert.equal(store.chatHistoryDir(), path.join(fakeLocalAppData, 'Vezquill', 'chat-history'));
  } else if (process.platform === 'darwin') {
    assert.equal(store.chatHistoryDir(), path.join(os.homedir(), 'Library', 'Application Support', 'Vezquill', 'chat-history'));
  } else {
    const fakeXdg = path.join(testRoot, 'fake-xdg');
    process.env.XDG_DATA_HOME = fakeXdg;
    assert.equal(store.chatHistoryDir(), path.join(fakeXdg, 'Vezquill', 'chat-history'));
  }

  // Production contract: when VEZQUILL_DATA_DIR === VEZQUILL_APP_ROOT (installed source/ dir),
  // chat-history MUST resolve to OS personal dir outside source/ AND auto-migrate legacy sessions.
  const fakeInstallSource = path.join(testRoot, 'install-source');
  const legacySessionsDir = path.join(fakeInstallSource, 'chat-history', 'sessions');
  fs.mkdirSync(legacySessionsDir, { recursive: true });
  const legacyId = crypto.randomUUID();
  fs.writeFileSync(
    path.join(legacySessionsDir, `${legacyId}.json`),
    JSON.stringify({
      schema: 1,
      id: legacyId,
      title: 'Legacy Source Session',
      autoTitled: false,
      pinned: false,
      projectId: 'legacy-proj',
      projectName: 'Legacy Paper',
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-10T10:00:00.000Z',
      messages: [
        {
          id: 'legacy-m1',
          sender: 'user',
          content: 'Verify legacy source/chat-history migration',
          isAcademic: true,
          timestamp: '2026-12-10T10:00:00.000Z',
        },
      ],
    })
  );
  fs.writeFileSync(path.join(fakeInstallSource, 'chat-history', 'index.json'), JSON.stringify({ schema: 1, sessions: [] }));
  const prodFakeLocal = path.join(testRoot, 'prod-localappdata');
  const prodFakeXdg = path.join(testRoot, 'prod-xdg');
  if (process.platform === 'win32') process.env.LOCALAPPDATA = prodFakeLocal;
  else process.env.XDG_DATA_HOME = prodFakeXdg;
  process.env.VEZQUILL_APP_ROOT = fakeInstallSource;
  process.env.VEZQUILL_DATA_DIR = fakeInstallSource;
  const resolvedProdDir = store.chatHistoryDir();
  assert.equal(resolvedProdDir, store.osChatHistoryDir());
  assert.equal(resolvedProdDir.startsWith(fakeInstallSource), false, 'Production chat-history must stay outside VEZQUILL_APP_ROOT');
  const migratedList = store.listSessions();
  assert.equal(migratedList.sessions.some((s) => s.id === legacyId), true, 'Legacy session should auto-migrate');
  assert.equal(fs.existsSync(path.join(resolvedProdDir, 'sessions', `${legacyId}.json`)), true);
  assert.equal(fs.existsSync(path.join(legacySessionsDir, `${legacyId}.json`)), false);
  const migratedFile = path.join(resolvedProdDir,'sessions',legacyId+'.json');
  const originalBytes = fs.readFileSync(migratedFile);
  fs.mkdirSync(legacySessionsDir,{recursive:true});
  const incoming = path.join(legacySessionsDir,legacyId+'.json');
  fs.writeFileSync(incoming,originalBytes);
  const beforeRetry = migratedList.sessions.length;
  assert.equal(store.listSessions().sessions.length,beforeRetry);
  fs.mkdirSync(legacySessionsDir,{recursive:true});
  const other = JSON.stringify({...JSON.parse(originalBytes),title:'Recovered second conversation'});
  fs.writeFileSync(incoming,other);
  assert.equal(store.listSessions().sessions.length,beforeRetry+1);
  fs.mkdirSync(legacySessionsDir,{recursive:true});
  fs.writeFileSync(incoming,other);
  assert.equal(store.listSessions().sessions.length,beforeRetry+1);
  assert.deepEqual(fs.readFileSync(migratedFile),originalBytes);
  const migratedLoaded = store.getSession(legacyId);
  assert.ok(migratedLoaded && migratedLoaded.messages[0].content.includes('legacy source/chat-history'));

  // Restore isolated directories before writing any test fixture files
  restoreEnv('VEZQUILL_APP_ROOT', prevEnv.VEZQUILL_APP_ROOT);
  process.env.VEZQUILL_DATA_DIR = dataDir;
  process.env.VEZQUILL_CHAT_HISTORY_DIR = historyDir;
  restoreEnv('LOCALAPPDATA', prevEnv.LOCALAPPDATA);
  restoreEnv('XDG_DATA_HOME', prevEnv.XDG_DATA_HOME);
  console.log('PASS OS path resolution precedence & production source/chat-history auto-migration');

  // 2. Schema round-trip, auto-title, and >4500 char message preservation without truncation
  const longContent = 'Long assistant derivation: ' + 'x'.repeat(4800) + ' END_MARKER_4800';
  const longReasoning = 'Stepwise reasoning trace: ' + 'r'.repeat(4600) + ' REASONING_END';
  const sessionId = crypto.randomUUID();
  const saved = store.saveSession({
    id: sessionId,
    projectId: 'paper-alpha',
    projectName: 'Quantum Optics Paper',
    provider: 'openai',
    model: 'gpt-5',
    messages: [
      {
        id: 'welcome',
        sender: 'assistant',
        content: 'Welcome to Vezquill Assist',
        isAcademic: true,
        timestamp: '2026-12-15T10:00:00.000Z',
      },
      {
        id: 'u1',
        sender: 'user',
        content: '   Derive   the   Euler-Lagrange   equations   for   coupled   oscillators   in   detail   please   ',
        isAcademic: true,
        contextSnippet: '\\begin{equation} L = T - V \\end{equation}',
        timestamp: '2026-12-15T10:01:00.000Z',
        image: {
          data: 'data:image/png;base64,iVBORw0KGgo=',
          mimeType: 'image/png',
          name: 'diagram.png',
          width: 320,
          height: 240,
        },
      },
      {
        id: 'a1',
        sender: 'assistant',
        content: longContent,
        reasoning: longReasoning,
        isAcademic: true,
        timestamp: '2026-12-15T10:02:00.000Z',
        editTarget: {
          project: 'paper-alpha',
          file: 'main.tex',
          document: '\\section{Intro}',
          from: 0,
          to: 14,
        },
        editOutcome: 'accepted',
        elapsedSeconds: 4.2,
        provider: 'openai',
        model: 'gpt-5',
        sources: [{ id: 'S1', url: 'https://example.org/euler-lagrange', title: 'Euler-Lagrange Notes' }],
      },
    ],
  });

  assert.equal(saved.session.schema, 1);
  assert.equal(saved.session.id, sessionId);
  assert.equal(saved.session.autoTitled, true);
  assert.ok(saved.session.title.length <= 72);
  assert.ok(saved.session.title.startsWith('Derive the Euler-Lagrange equations'));
  assert.equal(saved.storageDir, path.resolve(historyDir));
  assert.ok(saved.totalBytes > 0);

  const loadedSession = store.getSession(sessionId);
  assert.ok(loadedSession);
  assert.equal(loadedSession.messages.length, 3);
  assert.equal(loadedSession.messages[1].image.mimeType, 'image/png');
  assert.equal(loadedSession.messages[1].image.width, 320);
  assert.equal(loadedSession.messages[2].content.length, longContent.length);
  assert.ok(loadedSession.messages[2].content.endsWith('END_MARKER_4800'));
  assert.equal(loadedSession.messages[2].reasoning.length, longReasoning.length);
  assert.ok(loadedSession.messages[2].reasoning.endsWith('REASONING_END'));
  assert.deepEqual(loadedSession.messages[2].editTarget, {
    project: 'paper-alpha',
    file: 'main.tex',
    document: '\\section{Intro}',
    from: 0,
    to: 14,
  });
  assert.equal(loadedSession.messages[2].editOutcome, 'accepted');
  assert.equal(loadedSession.messages[2].elapsedSeconds, 4.2);
  assert.deepEqual(loadedSession.messages[2].sources, [
    { id: 'S1', url: 'https://example.org/euler-lagrange', title: 'Euler-Lagrange Notes' },
  ]);
  console.log('PASS schema round-trip, auto-title, and >4500 char content/reasoning preservation');

  // 3. Secret scrubbing across nested objects, arrays, and long strings
  const secretScrubCheck = store.scrubSecrets({
    apiKey: 'top-secret-apikey',
    encryptedKey: 'v3:encrypted',
    masterPass: 'my-master-password',
    crawlerToken: 'secret-crawler-tok',
    encryptedCrawlerToken: 'v3:enc-crawler',
    nested: {
      deep: [
        {
          api_key: 'snake-api-key',
          encrypted_key: 'snake-encrypted',
          master_pass: 'snake-master',
          crawler_token: 'snake-crawler-token',
          'x-crawler-token': 'crawl-header-secret',
          authorization: 'Bearer header-secret-xyz',
          'x-goog-api-key': 'AIzaSyFakeSecretKey12345678901234',
          note: 'keep-me',
        },
      ],
    },
  });
  assert.equal('apiKey' in secretScrubCheck, false);
  assert.equal('encryptedKey' in secretScrubCheck, false);
  assert.equal('masterPass' in secretScrubCheck, false);
  assert.equal('crawlerToken' in secretScrubCheck, false);
  assert.equal('encryptedCrawlerToken' in secretScrubCheck, false);
  assert.deepEqual(secretScrubCheck.nested.deep[0], { note: 'keep-me' });

  const secretSessionId = crypto.randomUUID();
  const longWithTokens =
    'Prefix ' +
    'z'.repeat(4700) +
    ' Bearer super_secret_token_999 sk-abcdefghijklmnop1234 AIzaSyTestKey1234567890abcdef x-crawler-token: crawl_secret_456 VEZQUILL_CRAWL_TOKEN=crawl_env_789 END_AFTER_TOKENS';
  store.saveSession({
    id: secretSessionId,
    projectId: 'paper-alpha',
    projectName: 'Quantum Optics Paper',
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    apiKey: 'raw-api-key-leak',
    encryptedKey: 'raw-encrypted-leak',
    masterPass: 'raw-master-leak',
    crawlerToken: 'raw-crawler-tok-leak',
    encryptedCrawlerToken: 'raw-enc-crawler-leak',
    messages: [
      {
        id: 'sec-1',
        sender: 'user',
        content: longWithTokens,
        reasoning: 'Auth Bearer tok12345678 and sk-secretkey9876543210',
        contextSnippet: 'AIzaSyContextLeak1234567890123456',
        isAcademic: true,
        timestamp: new Date().toISOString(),
        apiKey: 'msg-apikey-leak',
        encryptedKey: 'msg-encrypted-leak',
        masterPass: 'msg-master-leak',
        extraMeta: {
          nested: {
            masterPass: 'deep-master-leak',
            apiKey: 'deep-apikey-leak',
          },
        },
      },
    ],
  });

  const rawSessionFile = fs.readFileSync(path.join(historyDir, 'sessions', `${secretSessionId}.json`), 'utf8');
  const rawIndexFile = fs.readFileSync(path.join(historyDir, 'index.json'), 'utf8');
  for (const forbidden of [
    'apiKey',
    'encryptedKey',
    'masterPass',
    'crawlerToken',
    'encryptedCrawlerToken',
    'raw-api-key-leak',
    'raw-encrypted-leak',
    'raw-master-leak',
    'raw-crawler-tok-leak',
    'raw-enc-crawler-leak',
    'msg-apikey-leak',
    'deep-master-leak',
    'super_secret_token_999',
    'sk-abcdefghijklmnop1234',
    'sk-secretkey9876543210',
    'AIzaSyTestKey1234567890abcdef',
    'AIzaSyContextLeak1234567890123456',
    'crawl_secret_456',
    'crawl_env_789',
  ]) {
    assert.equal(rawSessionFile.includes(forbidden), false, `Session file leaked ${forbidden}`);
    assert.equal(rawIndexFile.includes(forbidden), false, `Index file leaked ${forbidden}`);
  }
  const parsedSecretSession = store.getSession(secretSessionId);
  assert.ok(parsedSecretSession.messages[0].content.length > 4700);
  assert.ok(parsedSecretSession.messages[0].content.endsWith('END_AFTER_TOKENS'));
  assert.match(parsedSecretSession.messages[0].content, /Bearer \[redacted\]/);
  console.log('PASS deep secret scrubbing & token redaction without truncating >4500 char messages');

  // 4. UUID validation & symlink rejection
  for (const badId of ['', 'not-a-uuid', '../escape', '12345678-1234-1234-1234-12345678901g']) {
    assert.equal(store.isValidSessionId(badId), false);
    assert.throws(() => store.getSession(badId), /Invalid chat session ID/);
    assert.throws(() => store.updateSessionMeta(badId, { title: 'x' }), /Invalid chat session ID/);
    assert.throws(() => store.deleteSession(badId), /Invalid chat session ID/);
  }
  assert.throws(
    () => store.saveSession({ id: '../evil', messages: [{ id: '1', sender: 'user', content: 'hi', isAcademic: true, timestamp: new Date().toISOString() }] }),
    /Invalid chat session ID/
  );

  // Symlink guard checks (skip gracefully if OS denies symlink creation without admin/Developer Mode)
  const symlinkTestDir = path.join(testRoot, 'symlink-check');
  const symlinkTarget = path.join(testRoot, 'symlink-target');
  fs.mkdirSync(symlinkTarget, { recursive: true });
  let symlinksSupported = true;
  try {
    fs.symlinkSync(symlinkTarget, symlinkTestDir, 'junction');
  } catch {
    symlinksSupported = false;
  }
  if (symlinksSupported) {
    fs.rmSync(symlinkTestDir, { recursive: true, force: true });
    // Symlinked chatHistoryDir
    try {
      fs.symlinkSync(symlinkTarget, symlinkTestDir, 'dir');
      process.env.VEZQUILL_CHAT_HISTORY_DIR = symlinkTestDir;
      assert.throws(() => store.listSessions(), /Refusing symlinked/);
    } catch (err) {
      if (err.code !== 'EPERM') throw err;
    } finally {
      process.env.VEZQUILL_CHAT_HISTORY_DIR = historyDir;
      fs.rmSync(symlinkTestDir, { recursive: true, force: true });
    }
    // Symlinked session file
    const linkUuid = crypto.randomUUID();
    const linkTargetFile = path.join(symlinkTarget, 'real.json');
    fs.writeFileSync(linkTargetFile, '{}');
    const linkSessionPath = path.join(historyDir, 'sessions', `${linkUuid}.json`);
    try {
      fs.symlinkSync(linkTargetFile, linkSessionPath, 'file');
      assert.throws(() => store.getSession(linkUuid), /Refusing symlinked/);
    } catch (err) {
      if (err.code !== 'EPERM') throw err;
    } finally {
      fs.rmSync(linkSessionPath, { force: true });
    }
  }
  console.log('PASS UUID validation and symlink guard checks');

  // 5. Self-healing index.json rebuild (deleted, corrupted JSON, stale entries, untracked session file)
  const indexPath = path.join(historyDir, 'index.json');
  fs.rmSync(indexPath, { force: true });
  let listed = store.listSessions();
  assert.equal(listed.sessions.length, 2);
  assert.equal(fs.existsSync(indexPath), true);

  fs.writeFileSync(indexPath, '{corrupted json', 'utf8');
  listed = store.listSessions();
  assert.equal(listed.sessions.length, 2);

  const ghostId = crypto.randomUUID();
  fs.writeFileSync(
    indexPath,
    JSON.stringify({
      schema: 1,
      updatedAt: new Date().toISOString(),
      sessions: [
        {
          id: ghostId,
          title: 'Ghost',
          autoTitled: true,
          pinned: false,
          projectId: 'p',
          projectName: 'P',
          provider: 'gemini',
          model: 'm',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          messageCount: 1,
          preview: 'ghost',
        },
      ],
    })
  );
  listed = store.listSessions();
  assert.equal(listed.sessions.length, 2);
  assert.equal(listed.sessions.some((s) => s.id === ghostId), false);

  const untrackedId = crypto.randomUUID();
  fs.writeFileSync(
    path.join(historyDir, 'sessions', `${untrackedId}.json`),
    JSON.stringify({
      schema: 1,
      id: untrackedId,
      title: 'Untracked Direct Session',
      autoTitled: false,
      pinned: false,
      projectId: 'paper-beta',
      projectName: 'Topology Notes',
      provider: 'ollama',
      model: 'qwen3',
      createdAt: '2026-12-14T10:00:00.000Z',
      updatedAt: '2026-12-14T10:00:00.000Z',
      messages: [
        {
          id: 'm1',
          sender: 'user',
          content: 'Check homology groups',
          reasoning: 'Hidden cohomology check',
          isAcademic: true,
          timestamp: '2026-12-14T10:00:00.000Z',
        },
      ],
    })
  );
  listed = store.listSessions();
  assert.equal(listed.sessions.length, 3);
  assert.ok(listed.sessions.some((s) => s.id === untrackedId));
  console.log('PASS self-healing index.json rebuild across deletion, corruption, stale refs, and untracked files');

  // 6. Search across message contents & reasoning, filter, rename/pin, single delete
  const byContent = store.listSessions({ q: 'end_marker_4800' });
  assert.equal(byContent.sessions.length, 1);
  assert.equal(byContent.sessions[0].id, sessionId);

  const byReasoning = store.listSessions({ q: 'cohomology check' });
  assert.equal(byReasoning.sessions.length, 1);
  assert.equal(byReasoning.sessions[0].id, untrackedId);

  const byProvider = store.listSessions({ provider: 'ollama' });
  assert.equal(byProvider.sessions.length, 1);
  assert.equal(byProvider.sessions[0].id, untrackedId);

  const byProject = store.listSessions({ projectId: 'paper-alpha' });
  assert.equal(byProject.sessions.length, 2);

  const renamed = store.updateSessionMeta(untrackedId, { title: 'Pinned Topology Thread', pinned: true });
  assert.ok(renamed);
  assert.equal(renamed.title, 'Pinned Topology Thread');
  assert.equal(renamed.autoTitled, false);
  assert.equal(renamed.pinned, true);

  const afterPin = store.listSessions();
  assert.equal(afterPin.sessions[0].id, untrackedId, 'Pinned session must sort first');

  assert.equal(store.deleteSession(secretSessionId), true);
  assert.equal(store.deleteSession(secretSessionId), false);
  assert.equal(store.getSession(secretSessionId), null);
  console.log('PASS search (content + reasoning), filters, pin/rename ordering, and single delete');

  // 7. Project deletion decoupling (deleteProject + permanent purge preserve chat-history)
  // Test both when chat-history is under VEZQUILL_DATA_DIR/chat-history AND when custom
  process.env.VEZQUILL_CHAT_HISTORY_DIR = '';
  const decoupledChatId = crypto.randomUUID();
  projectStore.saveProject('decouple-paper', {
    name: 'Decoupled Paper',
    files: { 'main.tex': '\\documentclass{article}\\begin{document}Hi\\end{document}' },
  });
  store.saveSession({
    id: decoupledChatId,
    projectId: 'decouple-paper',
    projectName: 'Decoupled Paper',
    provider: 'lmstudio',
    model: 'local-model',
    messages: [{ id: 'u1', sender: 'user', content: 'Keep this chat forever', isAcademic: true, timestamp: new Date().toISOString() }],
  });
  assert.equal(projectStore.deleteProject('decouple-paper'), true);
  projectLibrary.purge('decouple-paper', true);
  assert.equal(projectStore.getProject('decouple-paper'), null);
  const survived = store.getSession(decoupledChatId);
  assert.ok(survived, 'Chat session must survive project deletion and recycle purge');
  assert.equal(survived.projectId, 'decouple-paper');
  assert.ok(store.listSessions().sessions.some((s) => s.id === decoupledChatId));
  process.env.VEZQUILL_CHAT_HISTORY_DIR = historyDir;
  console.log('PASS project deletion and permanent purge decoupling');

  // 8. Next.js /api/ai/history and /api/ai/history/[id] route handlers
  const apiListRes = await historyRoute.GET(new NextRequest('http://127.0.0.1/api/ai/history?q=Pinned'));
  assert.equal(apiListRes.status, 200);
  const apiListJson = await apiListRes.json();
  assert.equal(apiListJson.ok, true);
  assert.equal(apiListJson.sessions.length, 1);
  assert.equal(apiListJson.sessions[0].id, untrackedId);

  const badSaveRes = await historyRoute.POST(
    new NextRequest('http://127.0.0.1/api/ai/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save', session: { title: 'No messages' } }),
    })
  );
  assert.equal(badSaveRes.status, 400);

  const apiSaveRes = await historyRoute.POST(
    new NextRequest('http://127.0.0.1/api/ai/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save',
        session: {
          projectId: 'api-paper',
          projectName: 'API Paper',
          provider: 'gemini',
          model: 'gemini-3.8-flash',
          apiKey: 'must-be-scrubbed',
          messages: [{ id: 'm1', sender: 'user', content: 'API route test message', isAcademic: true, timestamp: new Date().toISOString() }],
        },
      }),
    })
  );
  assert.equal(apiSaveRes.status, 200);
  const apiSaveJson = await apiSaveRes.json();
  assert.equal(apiSaveJson.ok, true);
  assert.ok(store.isValidSessionId(apiSaveJson.session.id));
  assert.equal('apiKey' in apiSaveJson.session, false);
  const apiId = apiSaveJson.session.id;

  const badGetById = await historyByIdRoute.GET(new NextRequest(`http://127.0.0.1/api/ai/history/bad-id`), {
    params: Promise.resolve({ id: 'bad-id' }),
  });
  assert.equal(badGetById.status, 400);

  const missingId = crypto.randomUUID();
  const notFoundGet = await historyByIdRoute.GET(new NextRequest(`http://127.0.0.1/api/ai/history/${missingId}`), {
    params: Promise.resolve({ id: missingId }),
  });
  assert.equal(notFoundGet.status, 404);

  const okGet = await historyByIdRoute.GET(new NextRequest(`http://127.0.0.1/api/ai/history/${apiId}`), {
    params: Promise.resolve({ id: apiId }),
  });
  assert.equal(okGet.status, 200);
  assert.equal((await okGet.json()).session.id, apiId);

  const emptyPatch = await historyByIdRoute.PATCH(
    new NextRequest(`http://127.0.0.1/api/ai/history/${apiId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }),
    { params: Promise.resolve({ id: apiId }) }
  );
  assert.equal(emptyPatch.status, 400);

  const okPatch = await historyByIdRoute.PATCH(
    new NextRequest(`http://127.0.0.1/api/ai/history/${apiId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'API Renamed Thread', pinned: true }),
    }),
    { params: Promise.resolve({ id: apiId }) }
  );
  assert.equal(okPatch.status, 200);
  const okPatchJson = await okPatch.json();
  assert.equal(okPatchJson.session.title, 'API Renamed Thread');
  assert.equal(okPatchJson.session.autoTitled, false);
  assert.equal(okPatchJson.session.pinned, true);

  const okDelete = await historyByIdRoute.DELETE(new NextRequest(`http://127.0.0.1/api/ai/history/${apiId}`, { method: 'DELETE' }), {
    params: Promise.resolve({ id: apiId }),
  });
  assert.equal(okDelete.status, 200);

  const afterDelGet = await historyByIdRoute.GET(new NextRequest(`http://127.0.0.1/api/ai/history/${apiId}`), {
    params: Promise.resolve({ id: apiId }),
  });
  assert.equal(afterDelGet.status, 404);

  // clear-all requires confirm: true
  const unconfirmedClear = await historyRoute.POST(
    new NextRequest('http://127.0.0.1/api/ai/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'clear-all', confirm: false }),
    })
  );
  assert.equal(unconfirmedClear.status, 400);

  const confirmedClear = await historyRoute.POST(
    new NextRequest('http://127.0.0.1/api/ai/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'clear-all', confirm: true }),
    })
  );
  assert.equal(confirmedClear.status, 200);
  const clearJson = await confirmedClear.json();
  assert.equal(clearJson.ok, true);
  assert.equal(clearJson.deletedCount, 2);
  assert.equal(fs.existsSync(historyDir), true);
  assert.equal(store.listSessions().sessions.length, 0);
  console.log('PASS /api/ai/history and /api/ai/history/[id] route handlers (GET, POST save/clear-all, PATCH, DELETE)');

  // Optional isolated live server check (only when --live and VEZQUILL_TEST_URL are explicitly provided)
  if (process.argv.includes('--live') && process.env.VEZQUILL_TEST_URL) {
    const targetUrl = new URL(process.env.VEZQUILL_TEST_URL);
    if (targetUrl.port === '2303') {
      throw new Error('Refusing to run chat-history-regressions against live port 2303');
    }
    const base = targetUrl.origin;
    const page = await fetch(base + '/');
    await page.body?.cancel();
    const cookie = page.headers.get('set-cookie')?.match(/vezquill_session=[a-f0-9]{64}/)?.[0];
    assert.ok(cookie, 'Expected vezquill_session cookie from isolated test server');

    const resSave = await fetch(base + '/api/ai/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        action: 'save',
        session: {
          projectId: 'live-test',
          projectName: 'Live Test',
          provider: 'gemini',
          model: 'gemini-3.8-flash',
          messages: [{ id: '1', sender: 'user', content: 'Live isolated check', isAcademic: true, timestamp: new Date().toISOString() }],
        },
      }),
    });
    assert.equal(resSave.status, 200);
    const liveSaved = await resSave.json();
    const resDel = await fetch(`${base}/api/ai/history/${liveSaved.session.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie },
    });
    assert.equal(resDel.status, 200);
    console.log('PASS optional isolated live /api/ai/history round-trip');
  }
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    restoreEnv('VEZQUILL_APP_ROOT', prevEnv.VEZQUILL_APP_ROOT);
    restoreEnv('VEZQUILL_DATA_DIR', prevEnv.VEZQUILL_DATA_DIR);
    restoreEnv('VEZQUILL_CHAT_HISTORY_DIR', prevEnv.VEZQUILL_CHAT_HISTORY_DIR);
    restoreEnv('LOCALAPPDATA', prevEnv.LOCALAPPDATA);
    restoreEnv('XDG_DATA_HOME', prevEnv.XDG_DATA_HOME);
    try {
      globalThis.vezquillWorkspaceLock?.close?.();
      delete globalThis.vezquillWorkspaceLock;
    } catch {}
    fs.rmSync(testRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  });
