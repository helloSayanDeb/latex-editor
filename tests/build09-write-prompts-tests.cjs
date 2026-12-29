'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function loadTS(file) {
  const filename = path.resolve(file);
  const m = new Module(filename, module);
  m.filename = filename;
  m.paths = module.paths;
  m.require = name => {
    if (name === 'react') return require('react');
    if (name === 'lucide-react') return new Proxy({}, { get: () => () => null });
    if (name.startsWith('./') || name.startsWith('../')) {
      const base = path.resolve(path.dirname(filename), name);
      if (fs.existsSync(base + '.ts')) return loadTS(base + '.ts');
      if (fs.existsSync(base + '.tsx')) return loadTS(base + '.tsx');
    }
    if (name.startsWith('@/')) {
      const base = path.resolve('src', name.slice(2));
      if (fs.existsSync(base + '.ts')) return loadTS(base + '.ts');
      if (fs.existsSync(base + '.tsx')) return loadTS(base + '.tsx');
    }
    return require(name);
  };
  m._compile(
    ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    }).outputText,
    filename
  );
  return m.exports;
}

const conv = loadTS('src/lib/ai-conversation.ts');
const carousel = loadTS('src/components/ai/PromptCarousel.tsx');

// 1. Mode & Write options normalization / validation
assert.equal(conv.normalizeAssistantMode('ask'), 'ask');
assert.equal(conv.normalizeAssistantMode('write'), 'write');
assert.equal(conv.normalizeAssistantMode('edit'), 'edit');
assert.equal(conv.normalizeAssistantMode('invalid', 'ask'), 'ask');
assert.deepEqual(conv.AI_WRITE_KINDS, ['article', 'paper', 'section', 'equation', 'diagram', 'report', 'slides', 'custom']);
assert.equal(conv.validateWriteOptions(undefined).ok, true);
assert.equal(conv.validateWriteOptions({ kind: 'slides', scope: 'body', length: 'concise', references: 'bibtex', separateBibtex: true }).ok, true);
assert.equal(conv.validateWriteOptions({ kind: 'novel' }).ok, false);
assert.equal(conv.validateWriteOptions({ scope: 'snippet' }).ok, false);
assert.equal(conv.validateWriteOptions({ length: 'huge' }).ok, false);
assert.equal(conv.validateWriteOptions({ references: 'invented' }).ok, false);
assert.equal(conv.validateWriteOptions({ separateBibtex: 'yes' }).ok, false);
assert.equal(conv.validateWriteOptions([]).ok, false);

// 2. Write prompt safeguards (no invented citations when evidence unavailable; separate BibTeX; Edit remains focused)
const writeNoEvidence = conv.contextualPrompt('Draft a survey paper', {
  mode: 'write',
  writeOptions: { kind: 'paper', scope: 'full', length: 'detailed', references: 'bibtex', separateBibtex: true },
  suggestFollowUps: true,
});
assert.match(writeNoEvidence, /WRITE MODE/);
assert.match(writeNoEvidence, /Do NOT invent citations/);
assert.match(writeNoEvidence, /separate fenced ```bibtex code block/i);
assert.match(writeNoEvidence, /<<<VEZQUILL_FOLLOWUPS>>>/);

const writeBodyOnly = conv.contextualPrompt('Add a section', {
  mode: 'write',
  writeOptions: { kind: 'section', scope: 'body', length: 'concise', references: 'none', separateBibtex: false },
});
assert.match(writeBodyOnly, /body-only LaTeX content without \\documentclass/i);
assert.match(writeBodyOnly, /Do not add a bibliography or invent citations/i);

const editPrompt = conv.contextualPrompt('Fix typo', {
  mode: 'edit',
  selectedText: 'teh paper',
  activeFile: 'main.tex',
  suggestFollowUps: true,
});
assert.match(editPrompt, /EDIT SOURCE MODE/);
assert.match(editPrompt, /No complete document replacement/);
assert.match(editPrompt, /"followUps"/);

// 3. Follow-up parsing separation, sanitization, malformed/partial/streaming stripping
const validAnswer = [
  'Here is a LaTeX snippet:',
  '```latex',
  '\\section{Intro}',
  '```',
  '<<<VEZQUILL_FOLLOWUPS>>>',
  '["Expand the introduction","Add an equation","Check required packages"]',
  '<<<END_VEZQUILL_FOLLOWUPS>>>',
].join('\n');
const parsed = conv.parseAssistantResponse(validAnswer, { mode: 'write' });
assert.equal(parsed.followUpsMalformed, false);
assert.equal(parsed.followUps.length, 3);
assert.equal(parsed.visibleText.includes('VEZQUILL_FOLLOWUPS'), false);
assert.deepEqual(conv.extractWriteOutputs(validAnswer), { latex: '\\section{Intro}', bibtex: '' });

// Follow-up marker inside a code block must NOT be stripped
const markerInCode = '```text\n<<<VEZQUILL_FOLLOWUPS>>>\n["literal"]\n<<<END_VEZQUILL_FOLLOWUPS>>>\n```';
assert.equal(conv.stripStreamingFollowUpMarker(markerInCode), markerInCode);
assert.equal(conv.parseAssistantResponse(markerInCode).followUps.length, 0);

// Malformed & partial markers excluded cleanly
const unclosed = 'Partial text\n<<<VEZQUILL_FOLLOWUPS>>>\n["unfinished';
assert.equal(conv.stripStreamingFollowUpMarker(unclosed), 'Partial text');
const parsedUnclosed = conv.parseAssistantResponse(unclosed);
assert.equal(parsedUnclosed.followUpsMalformed, true);
assert.deepEqual(parsedUnclosed.followUps, []);
assert.equal(parsedUnclosed.visibleText, 'Partial text');

const badJson = 'Answer\n<<<VEZQUILL_FOLLOWUPS>>>\n{not json}\n<<<END_VEZQUILL_FOLLOWUPS>>>';
const parsedBad = conv.parseAssistantResponse(badJson);
assert.equal(parsedBad.followUpsMalformed, true);
assert.deepEqual(parsedBad.followUps, []);
assert.equal(parsedBad.visibleText, 'Answer');

// XSS / duplicate / oversized follow-up sanitization
assert.deepEqual(
  conv.sanitizeFollowUps(['<script>alert(1)</script>', 'javascript:void(0)', 'Valid step', 'valid step', 'x', 'a'.repeat(150), 'Second step']),
  ['Valid step', 'Second step']
);

// Edit JSON with followUps parsed separately without breaking focused patch
const editTarget = { project: 'p', file: 'main.tex', document: 'Hello teh world', from: 0, to: 15 };
const editRaw = JSON.stringify({
  summary: 'Fixed typo',
  edits: [{ search: 'teh', replace: 'the' }],
  followUps: ['Compile to verify', 'Check grammar nearby'],
});
const editParsed = conv.parseAssistantResponse(editRaw, { mode: 'edit' });
assert.deepEqual(editParsed.followUps, ['Compile to verify', 'Check grammar nearby']);
const patch = conv.parseFocusedEdit(editRaw, editTarget);
assert.equal(patch.code, 'Hello the world');

// Extract LaTeX and separate BibTeX blocks cleanly
const withBib = [
  '```latex',
  '\\documentclass{article}\\begin{document}Hi\\end{document}',
  '```',
  '```bibtex',
  '% No verified sources provided.',
  '```',
].join('\n');
const extracted = conv.extractWriteOutputs(withBib);
assert.equal(extracted.latex, '\\documentclass{article}\\begin{document}Hi\\end{document}');
assert.equal(extracted.bibtex, '% No verified sources provided.');

// Code blocks exclude follow-up metadata
assert.equal(conv.extractCodeBlocks(validAnswer).length, 1);
assert.equal(conv.extractCodeBlocks(validAnswer)[0].code, '\\section{Intro}');

// Local fallbacks return up to 3 relevant suggestions
assert.equal(conv.getFallbackFollowUps('ask', { hasDiagnostics: true }).length, 3);
assert.equal(conv.getFallbackFollowUps('write', { writeKind: 'diagram', hasBibtex: true }).length, 3);
assert.equal(conv.getFallbackFollowUps('edit').length, 3);

// 4. PromptCarousel curated pool (40-60), distinct sampling, deterministic stability, shuffle, local defaults
assert.ok(carousel.CURATED_PROMPTS.length >= 40 && carousel.CURATED_PROMPTS.length <= 60, `Expected 40-60 prompts, got ${carousel.CURATED_PROMPTS.length}`);
const uniquePromptIds = new Set(carousel.CURATED_PROMPTS.map(p => p.id));
assert.equal(uniquePromptIds.size, carousel.CURATED_PROMPTS.length);
const sampleA1 = carousel.sampleStarterPrompts({ seed: 42, count: 4 });
const sampleA2 = carousel.sampleStarterPrompts({ seed: 42, count: 4 });
assert.deepEqual(sampleA1.map(p => p.id), sampleA2.map(p => p.id));
assert.equal(new Set(sampleA1.map(p => p.id)).size, 4);
const shuffled = carousel.sampleStarterPrompts({ seed: 99, excludeIds: sampleA1.map(p => p.id), count: 4 });
assert.equal(shuffled.filter(p => sampleA1.some(a => a.id === p.id)).length, 0);
const imageSample = carousel.sampleStarterPrompts({ seed: 7, hasImage: true, count: 4 });
assert.ok(imageSample.some(p => p.category === 'image'));
const diagSample = carousel.sampleStarterPrompts({ seed: 7, hasDiagnostics: true, count: 4 });
assert.ok(diagSample.some(p => p.category === 'diagnostics'));

// 5. Chat history backwards compatibility (older schema 1 without mode/lastMode/followUps) & persistence filtering
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vq-b09-hist-'));
const prevHistEnv = process.env.VEZQUILL_CHAT_HISTORY_DIR;
process.env.VEZQUILL_CHAT_HISTORY_DIR = tmpDir;
try {
  const store = loadTS('src/lib/chat-history-store.ts');
  const legacyId = '11111111-1111-4111-8111-111111111111';
  const sessionsDir = path.join(tmpDir, 'sessions');
  fs.mkdirSync(sessionsDir, { recursive: true });
  fs.writeFileSync(path.join(sessionsDir, `${legacyId}.json`), JSON.stringify({
    schema: 1,
    id: legacyId,
    title: 'Legacy chat',
    autoTitled: false,
    pinned: false,
    projectId: 'p1',
    projectName: 'Paper 1',
    provider: 'lmstudio',
    model: 'local-model',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    messages: [
      { id: 'u1', sender: 'user', content: 'Hello legacy', isAcademic: true, timestamp: '12:00' },
      { id: 'a1', sender: 'assistant', content: 'Legacy reply', isAcademic: true, timestamp: '12:01' },
    ],
  }));
  const loadedLegacy = store.getSession(legacyId);
  assert.ok(loadedLegacy);
  assert.equal(loadedLegacy.lastMode, undefined);
  assert.equal(loadedLegacy.messages[0].mode, undefined);

  const b09Id = '22222222-2222-4222-8222-222222222222';
  const { session: saved } = store.saveSession({
    schema: 1,
    id: b09Id,
    title: 'Write test',
    autoTitled: false,
    pinned: false,
    projectId: 'p1',
    projectName: 'Paper 1',
    provider: 'lmstudio',
    model: 'local-model',
    lastMode: 'write',
    messages: [
      {
        id: 'u2',
        sender: 'user',
        content: 'Write an article',
        isAcademic: true,
        timestamp: '12:05',
        mode: 'write',
        writeOptions: { kind: 'article', scope: 'full', length: 'concise', references: 'none', separateBibtex: true },
      },
      {
        id: 'a2',
        sender: 'assistant',
        content: '```latex\n\\documentclass{article}\n```',
        isAcademic: true,
        timestamp: '12:06',
        mode: 'write',
        followUps: ['Check packages', 'Expand abstract'],
      },
      {
        id: 'a3',
        sender: 'assistant',
        content: 'Partial',
        isAcademic: false,
        timestamp: '12:07',
        mode: 'write',
        stopped: true,
        followUps: ['Should be dropped'],
      },
    ],
  });
  assert.equal(saved.lastMode, 'write');
  assert.deepEqual(saved.messages[1].followUps, ['Check packages', 'Expand abstract']);
  assert.equal(saved.messages[2].followUps, undefined);
  assert.equal(saved.messages[0].writeOptions.separateBibtex, true);
} finally {
  if (prevHistEnv === undefined) delete process.env.VEZQUILL_CHAT_HISTORY_DIR;
  else process.env.VEZQUILL_CHAT_HISTORY_DIR = prevHistEnv;
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log('Build 9 write mode, composer prompts, follow-ups, and history compatibility tests passed.');
