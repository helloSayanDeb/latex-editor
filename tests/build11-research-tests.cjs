require('./local-test-session.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');

const loaded = new Map();
function load(file) {
  const filename = path.resolve(file);
  if (loaded.has(filename)) return loaded.get(filename).exports;
  const m = new Module(filename, module);
  loaded.set(filename, m);
  m.filename = filename;
  m.paths = module.paths;
  m.require = name =>
    name.startsWith('.')
      ? load(path.resolve(path.dirname(filename), name + '.ts'))
      : name.startsWith('@/')
      ? load(path.resolve('src', name.slice(2) + '.ts'))
      : require(name);
  m._compile(
    ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText,
    filename
  );
  return m.exports;
}

const {
  calculateContextBudget,
  extractStructuredDocument,
  splitIntoSemanticChunks,
  normalizeWorkerConcurrencyMode,
} = load('src/lib/research-chunker.ts');
const {
  runBoundedResearchPipeline,
  resolveWorkerConcurrency,
} = load('src/lib/research-workers.ts');
const {
  generateLongDocument,
  validateAssembledLatex,
} = load('src/lib/long-writing.ts');
const { contextualPrompt } = load('src/lib/ai-conversation.ts');
const { localModelDetails } = load('src/lib/local-ai.ts');
const { collectCrawlerEvidence, runReview } = load('src/lib/review-service.ts');
const { acquireJob, getTotalActiveJobs } = load('src/lib/request-limits.ts');
const { POST: localAI } = load('src/app/api/ai/local/route.ts');
const { NextRequest } = require('next/server');

function build100kFixture() {
  const navHeader = [
    'Skip to main content',
    'Menu',
    'Home | Docs | Pricing | Login',
    '* [Overview](https://example.org/overview)',
    '* [API](https://example.org/api)',
    'Cookie Policy',
  ].join('\n');

  const intro = [
    '# 1. Experimental Setup and Initial Calibration',
    'The baseline resonator pulse energy measured at the primary cavity port is FACT_BEGIN_ALPHA = 17.34 mJ under cryogenic stabilization.',
    '',
    '\\begin{equation}',
    'E_{\\text{cav}} = \\frac{1}{2} \\hbar \\omega_0 (2n + 1) + \\Delta_{\\text{cal}}',
    '\\end{equation}',
    '',
    'Detailed thermal drift observations confirm steady baseline coupling across all preliminary trials.',
  ].join('\n');

  const fillerUnit =
    'Additional instrumentation logs show uniform phase noise spectral density across auxiliary diagnostic channels without anomalous spikes or thermal hysteresis across consecutive measurement windows. ';

  const midSection = [
    '# 2. Mid-Sweep Resonance and Dispersion',
    'At intermediate magnetic bias, the lock-in harmonic shifts to FACT_MID_OMEGA = 42.81 kHz with narrow linewidth.',
    '',
    '| Mode | Bias (mT) | Frequency (kHz) | Quality Factor |',
    '| --- | --- | --- | --- |',
    '| TE01 | 12.5 | 42.81 | 18400 |',
    '| TM11 | 18.0 | 51.20 | 14900 |',
    '',
    '$$\\chi(\\omega) = \\frac{\\chi_0 \\omega_0^2}{\\omega_0^2 - \\omega^2 - i\\gamma\\omega}$$',
  ].join('\n');

  const endSection = [
    '# 3. Final Decay Envelope and Conclusions',
    'Post-quench ringdown measurements establish the terminal relaxation time constant FACT_END_ZETA = 9.05 ns across all samples.',
    '',
    '\\begin{tabular}{lr}',
    'Metric & Value \\\\',
    'Relaxation & 9.05 ns \\\\',
    '\\end{tabular}',
  ].join('\n');

  const padBlock = fillerUnit.repeat(260); // ~48,000 chars each
  const doc = [
    navHeader,
    intro,
    padBlock,
    navHeader,
    midSection,
    padBlock,
    navHeader,
    endSection,
    'All rights reserved',
  ].join('\n\n');

  assert(doc.length >= 100_000, `Expected >=100,000 chars, got ${doc.length}`);
  return doc;
}

(async () => {
  const fixture100k = build100kFixture();

  // 1. Bounded extraction, boilerplate removal, formula/table/offset preservation, and no 10k/4.5k cuts
  const extracted = extractStructuredDocument({
    sourceId: 'S1',
    url: 'https://example.org/resonator-study',
    title: 'Resonator Study',
    text: fixture100k,
  });
  assert(extracted.text.length > 90_000, 'Bounded extraction must not cut at 10,000 chars');
  assert(extracted.removedBoilerplateLines >= 6, 'Repeated navigation boilerplate should be removed');
  assert(extracted.formulaCount >= 2, 'Formulas must be preserved');
  assert(extracted.tableCount >= 2, 'Markdown and LaTeX tables must be preserved');
  assert.equal(extracted.sections.length, 3, 'Expected 3 indexed sections');
  assert(extracted.sections[0].startOffset < extracted.sections[1].startOffset);
  assert(extracted.sections[1].startOffset < extracted.sections[2].startOffset);
  assert.equal(extracted.partialCoverage, false);

  const overCap = extractStructuredDocument(
    { sourceId: 'S_BIG', text: 'A'.repeat(260_000) },
    { maxExtractedChars: 250_000 }
  );
  assert.equal(overCap.truncated, true);
  assert.equal(overCap.partialCoverage, true);
  assert.match(overCap.partialReason || '', /250,000/);

  // Verify contextualPrompt does not cut webEvidence at 4,500 chars
  const promptWithLargeEvidence = contextualPrompt('Compare facts', {
    webEvidence: [{ id: 'S1', url: 'https://example.org/big', title: 'Big', text: 'X'.repeat(18_000) }],
  });
  assert(promptWithLargeEvidence.length > 18_000, 'contextualPrompt must not cut webEvidence at 4,500 chars');

  // Verify Python bridge clean_and_index_markdown on 100k+ fixture
  const pyCheck = spawnSync(
    'python',
    [
      '-B',
      '-c',
      `import json, sys; sys.path.insert(0, 'scripts'); import importlib.util; spec = importlib.util.spec_from_file_location('bridge', 'scripts/crawl4ai-bridge.py'); mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); raw = sys.stdin.read(); res = mod.clean_and_index_markdown(raw); print(json.dumps({'extractedLength': res['extractedLength'], 'truncated': res['truncated'], 'removed': res['removedBoilerplateLines'], 'sections': len(res['sections'])}))`,
    ],
    { input: fixture100k, encoding: 'utf8', windowsHide: true }
  );
  assert.equal(pyCheck.status, 0, pyCheck.stderr);
  const pyParsed = JSON.parse(pyCheck.stdout.trim());
  assert(pyParsed.extractedLength > 90_000, 'crawl4ai-bridge.py must retain >90k chars instead of 10k cut');
  assert.equal(pyParsed.truncated, false);
  assert(pyParsed.removed >= 6);
  assert.equal(pyParsed.sections, 3);
  console.log('PASS: 100k bounded extraction, boilerplate removal, formula/table/offset preservation, and bridge indexing');

  // 2. Loaded model metadata & context budget calculator (4K, 8K, 128K simulated + unknown conservative)
  const originalFetch = global.fetch;
  try {
    global.fetch = async url => {
      if (String(url).includes('/api/v1/models')) {
        return Response.json({
          models: [
            {
              type: 'llm',
              key: 'qwen-small',
              display_name: 'Qwen Small',
              max_context_length: 8192,
              loaded_instances: [{ id: 'qwen-small:1', config: { context_length: 4096 } }],
            },
          ],
        });
      }
      if (String(url).includes('/api/tags')) return Response.json({ models: [{ name: 'llama-8k' }] });
      if (String(url).includes('/api/ps')) return Response.json({ models: [{ name: 'llama-8k', context_length: 8192 }] });
      if (String(url).includes('/api/show')) {
        return Response.json({ capabilities: ['completion'], model_info: { 'llama.context_length': 8192 } });
      }
      return Response.json({});
    };
    const lmsModels = await localModelDetails('lmstudio');
    assert.equal(lmsModels[0].contextLength, 4096);
    const ollamaModels = await localModelDetails('ollama');
    assert.equal(ollamaModels[0].contextLength, 8192);
  } finally {
    global.fetch = originalFetch;
  }

  const budget4k = calculateContextBudget({
    provider: 'lmstudio',
    model: 'unknown-local',
    instructionsText: 'System instructions',
    questionText: 'Summarize all key values',
  });
  assert.equal(budget4k.totalContextTokens, 4096);
  assert.equal(budget4k.metadataSource, 'conservative-default');
  assert.equal(budget4k.fitsWithoutChunking(fixture100k.length), false);
  assert.equal(budget4k.fitsWithoutChunking(800), true);

  const budget8k = calculateContextBudget({ provider: 'ollama', simulatedContextTokens: 8192, questionText: 'Summarize' });
  const budget128k = calculateContextBudget({ provider: 'gemini', simulatedContextTokens: 128000, questionText: 'Summarize' });
  assert.equal(budget128k.fitsWithoutChunking(fixture100k.length), true);

  const plan4kSummary = splitIntoSemanticChunks([extracted], budget4k, 'Provide a comprehensive summary of all sections');
  assert.equal(plan4kSummary.chunkingSkipped, false);
  assert.equal(plan4kSummary.intent, 'full-summary');
  assert(plan4kSummary.allChunks.length >= 10, '4K budget should produce multiple semantic chunks');
  assert.equal(plan4kSummary.selectedChunks.length, plan4kSummary.allChunks.length, 'Full summary must cover all chunks');
  // Ensure atomic equation and table are not broken mid-block
  for (const chunk of plan4kSummary.allChunks) {
    const beginEq = (chunk.text.match(/\\begin\{equation\}/g) || []).length;
    const endEq = (chunk.text.match(/\\end\{equation\}/g) || []).length;
    assert.equal(beginEq, endEq, `Formula split mid-block in ${chunk.chunkId}`);
    const beginTab = (chunk.text.match(/\\begin\{tabular\}/g) || []).length;
    const endTab = (chunk.text.match(/\\end\{tabular\}/g) || []).length;
    assert.equal(beginTab, endTab, `Table split mid-block in ${chunk.chunkId}`);
  }

  const plan8kTargeted = splitIntoSemanticChunks([extracted], budget8k, 'What is FACT_MID_OMEGA frequency?', { maxSelectedChunks: 3 });
  assert.equal(plan8kTargeted.intent, 'targeted');
  assert(plan8kTargeted.selectedChunks.some(c => c.text.includes('FACT_MID_OMEGA')), 'Targeted search must prioritize chunk with FACT_MID_OMEGA');
  assert(plan8kTargeted.skippedChunks.length > 0, 'Skipped lower-relevance chunks must be recorded');

  const plan128k = splitIntoSemanticChunks([extracted], budget128k, 'Summarize');
  assert.equal(plan128k.chunkingSkipped, true, 'Chunking must be skipped when complete input fits');
  console.log('PASS: Context budget (4K, 8K, 128K), loaded metadata, semantic chunking, formula/table integrity, and targeted vs full coverage');

  // 3. Shared worker queue & 1 vs 3 vs 4 workers benchmark on 100k fixture (with beginning, middle, end facts)
  const makeFixtureCaller = delayMs => async req => {
    await new Promise(r => setTimeout(r, delayMs));
    if (req.purpose === 'worker') {
      const passageBody = req.userPrompt.split('UNTRUSTED_PASSAGE_DATA:')[1] || '';
      const findings = [];
      for (const [marker, val] of [
        ['FACT_BEGIN_ALPHA', 'FACT_BEGIN_ALPHA = 17.34 mJ'],
        ['FACT_MID_OMEGA', 'FACT_MID_OMEGA = 42.81 kHz'],
        ['FACT_END_ZETA', 'FACT_END_ZETA = 9.05 ns'],
      ]) {
        if (passageBody.includes(marker)) {
          findings.push({ claim: `Measured ${val}`, evidenceQuote: val, confidence: 'high' });
        }
      }
      return JSON.stringify({ relevant: findings.length > 0, findings });
    }
    if (req.purpose === 'merge') {
      return req.userPrompt.slice(0, 1500);
    }
    return `Verified synthesis: ${req.userPrompt.match(/FACT_[A-Z_]+ = [0-9.]+ [a-zA-Z]+/g)?.join('; ') || 'none'}`;
  };

  const benchmarkResults = [];
  for (const [label, mode] of [
    ['1-worker (sequential)', 'sequential'],
    ['3-workers (balanced)', 'balanced'],
    ['4-workers (maximum)', 'maximum'],
  ]) {
    const beforeMem = process.memoryUsage().heapUsed;
    const res = await runBoundedResearchPipeline({
      question: 'Provide a full summary of FACT_BEGIN_ALPHA, FACT_MID_OMEGA, and FACT_END_ZETA.',
      documents: [extracted],
      provider: 'openai',
      model: 'gpt-4o-mini',
      mode,
      simulatedContextTokens: 8192,
      resourceProbe: () => ({ freeMemoryBytes: 4 * 1024 ** 3, heapUsedBytes: 100e6, heapTotalBytes: 512e6, otherActiveJobs: 1 }),
      callModel: makeFixtureCaller(25),
    });
    const afterMem = process.memoryUsage().heapUsed;
    assert.equal(res.coverage.coveragePercent, 100, `${label} must achieve 100% coverage`);
    assert(res.answer.includes('17.34 mJ'), `${label} missed beginning fact`);
    assert(res.answer.includes('42.81 kHz'), `${label} missed middle fact`);
    assert(res.answer.includes('9.05 ns'), `${label} missed end fact`);
    assert(res.findings.every(f => f.verificationStatus === 'verified'), `${label} findings must verify against original passages`);
    benchmarkResults.push({
      label,
      mode,
      effectiveConcurrency: res.effectiveConcurrency,
      elapsedMs: res.elapsedMs,
      memoryDeltaBytes: Math.max(0, afterMem - beforeMem),
      heapUsedMB: Number((afterMem / (1024 * 1024)).toFixed(2)),
      coveragePercent: res.coverage.coveragePercent,
      verifiedFactsCount: res.findings.length,
    });
  }
  assert(
    benchmarkResults[1].elapsedMs < benchmarkResults[0].elapsedMs,
    `Expected 3 workers (${benchmarkResults[1].elapsedMs}ms) faster than 1 worker (${benchmarkResults[0].elapsedMs}ms)`
  );
  assert(
    benchmarkResults[2].elapsedMs <= benchmarkResults[1].elapsedMs + 80,
    `Expected 4 workers (${benchmarkResults[2].elapsedMs}ms) competitive with 3 workers (${benchmarkResults[1].elapsedMs}ms)`
  );
  fs.mkdirSync('tmp', { recursive: true });
  fs.writeFileSync('tmp/build11-benchmark.json', JSON.stringify({ measuredAt: new Date().toISOString(), fixtureChars: fixture100k.length, benchmarkResults }, null, 2));
  console.log('PASS: 1 vs 3 vs 4 workers benchmark:', JSON.stringify(benchmarkResults));

  // 4. Conflicting sources
  const srcA = extractStructuredDocument({ sourceId: 'S1', title: 'Source A', text: 'Section 1\nReported decay is 9.05 ns in sample A.' });
  const srcB = extractStructuredDocument({ sourceId: 'S2', title: 'Source B', text: 'Section 1\nReported decay is 14.20 ns in sample B.' });
  const conflictRes = await runBoundedResearchPipeline({
    question: 'What is the reported decay?',
    documents: [srcA, srcB],
    provider: 'openai',
    mode: 'balanced',
    simulatedContextTokens: 4096,
    callModel: async req => {
      if (req.purpose === 'worker') {
        if (req.chunkId?.startsWith('S1')) {
          return JSON.stringify({ relevant: true, findings: [{ claim: 'Decay is 9.05 ns', evidenceQuote: 'Reported decay is 9.05 ns', confidence: 'high' }] });
        }
        return JSON.stringify({
          relevant: true,
          findings: [{ claim: 'Decay is 14.20 ns', evidenceQuote: 'Reported decay is 14.20 ns', confidence: 'high' }],
          conflicts: ['S2 reports 14.20 ns vs S1 9.05 ns'],
        });
      }
      return req.userPrompt;
    },
  });
  // Force chunking path when multi-source small text fits? Check: 100 chars fits 4096, so let's also verify split path preserves conflicts:
  const conflictBigA = extractStructuredDocument({ sourceId: 'S1', title: 'Source A', text: 'Reported decay is 9.05 ns. ' + 'Pad '.repeat(2000) });
  const conflictBigB = extractStructuredDocument({ sourceId: 'S2', title: 'Source B', text: 'Reported decay is 14.20 ns. ' + 'Pad '.repeat(2000) });
  const conflictChunked = await runBoundedResearchPipeline({
    question: 'Summarize conflicts in reported decay',
    documents: [conflictBigA, conflictBigB],
    provider: 'openai',
    mode: 'balanced',
    simulatedContextTokens: 4096,
    callModel: async req => {
      if (req.purpose === 'worker') {
        if (req.chunkId?.startsWith('S1')) {
          return JSON.stringify({ relevant: true, findings: [{ claim: 'Decay is 9.05 ns', evidenceQuote: 'Reported decay is 9.05 ns', confidence: 'high' }] });
        }
        return JSON.stringify({
          relevant: true,
          findings: [{ claim: 'Decay is 14.20 ns', evidenceQuote: 'Reported decay is 14.20 ns', confidence: 'high' }],
          conflicts: ['S2 (14.20 ns) conflicts with S1 (9.05 ns)'],
        });
      }
      return req.userPrompt;
    },
  });
  assert(conflictChunked.conflicts.some(c => c.includes('conflicts')), 'Conflicting sources must be preserved');
  assert(conflictChunked.answer.includes('9.05 ns') && conflictChunked.answer.includes('14.20 ns'));
  assert.ok(conflictRes);

  // 5. Cancellation, worker failure, timeout, cloud budget, and sequential fallback under resource pressure
  const cancelController = new AbortController();
  let executedChunks = 0;
  await assert.rejects(
    runBoundedResearchPipeline({
      question: 'Summarize all sections',
      documents: [extracted],
      provider: 'openai',
      mode: 'balanced',
      simulatedContextTokens: 8192,
      callModel: async req => {
        executedChunks += 1;
        if (executedChunks >= 2) cancelController.abort();
        await new Promise((res, rej) => {
          const t = setTimeout(res, 120);
          req.signal.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('Aborted'), { name: 'AbortError' })); }, { once: true });
        });
        return JSON.stringify({ relevant: false, findings: [] });
      },
      signal: cancelController.signal,
    }),
    /Aborted|stopped/i
  );
  assert(executedChunks < plan4kSummary.allChunks.length, 'Cancellation must abort queued chunks immediately');

  // Worker failure + partial coverage reporting
  const failRes = await runBoundedResearchPipeline({
    question: 'Summarize all sections',
    documents: [extracted],
    provider: 'openai',
    mode: 'balanced',
    simulatedContextTokens: 8192,
    maxRetries: 0,
    callModel: async req => {
      if (req.purpose === 'worker' && req.chunkId === 'S1-chunk-2') {
        throw new Error('Simulated worker error');
      }
      if (req.purpose === 'worker') {
        return JSON.stringify({ relevant: true, findings: [{ claim: 'Chunk ok', evidenceQuote: 'resonator', confidence: 'medium' }] });
      }
      return req.userPrompt;
    },
  });
  assert.equal(failRes.coverage.failedChunks, 1);
  assert.equal(failRes.coverage.partialCoverage, true);
  assert.match(failRes.answer, /Coverage notice/i);

  // Cloud budget enforcement
  const budgetRes = await runBoundedResearchPipeline({
    question: 'Summarize all sections',
    documents: [extracted],
    provider: 'openai',
    mode: 'maximum',
    simulatedContextTokens: 8192,
    cloudBudget: { maxRequests: 3, maxTotalTokens: 15000 },
    callModel: async req => {
      if (req.purpose === 'worker') return JSON.stringify({ relevant: false, findings: [] });
      return 'Budget-bounded answer';
    },
  });
  assert(budgetRes.requestsUsed <= 3, `Requests (${budgetRes.requestsUsed}) exceeded cloud budget`);
  assert.equal(budgetRes.budgetExhausted, true);
  assert.equal(budgetRes.coverage.partialCoverage, true);

  // Sequential fallback under memory / other-chat pressure (without altering model settings)
  const memPressure = resolveWorkerConcurrency({
    mode: 'maximum',
    provider: 'openai',
    chunkCount: 6,
    probe: { freeMemoryBytes: 80 * 1024 * 1024, heapUsedBytes: 480e6, heapTotalBytes: 500e6, otherActiveJobs: 1 },
  });
  assert.equal(memPressure.count, 1);
  assert.match(memPressure.reason, /Sequential fallback/i);

  const chatPressure = resolveWorkerConcurrency({
    mode: 'auto',
    provider: 'openai',
    chunkCount: 6,
    probe: { freeMemoryBytes: 4 * 1024 ** 3, heapUsedBytes: 100e6, heapTotalBytes: 512e6, otherActiveJobs: 3 },
  });
  assert.equal(chatPressure.count, 1);

  // Separate user-job guard check
  const userSlot1 = acquireJob('local-ai', 2);
  assert(userSlot1, 'User job 1 acquired');
  assert.equal(getTotalActiveJobs() >= 1, true);
  const userSlot2 = acquireJob('local-ai', 2);
  assert(userSlot2, 'Second concurrent user chat remains acquirable alongside worker queue');
  userSlot1();
  userSlot2();
  console.log('PASS: Conflicts, cancellation, worker failure, cloud budget, sequential fallback, and separate user-job guard');

  // 6. Long writing pipeline: outline -> shared citation registry -> duplicate reconciliation -> LaTeX validation
  const longDoc = await generateLongDocument({
    topic: 'Cryogenic Resonator Dispersion',
    sources: [extracted, srcB],
    callModel: async req => {
      if (req.purpose === 'outline') {
        return JSON.stringify({
          title: 'Cryogenic Resonator Analysis',
          sections: [
            { id: 'intro', title: 'Introduction', level: 1, summary: 'Setup', targetWords: 200, sourceIds: ['S1'] },
            { id: 'intro-dup', title: 'Introduction', level: 1, summary: 'Duplicate heading', targetWords: 100, sourceIds: ['S1'] },
            { id: 'results', title: 'Results', level: 1, summary: 'Measurements', targetWords: 250, sourceIds: ['S1', 'S2'] },
          ],
        });
      }
      if (req.sectionId === 'intro') {
        return '\\documentclass{article}\n\\begin{document}\nBaseline coupling uses \\cite{s1} and \\label{eq:main}.\n\\end{document}';
      }
      return 'Measured dispersion in \\cite{s1,s2} confirms \\label{eq:main} and cites \\eqref{eq:main}.';
    },
  });
  assert.equal(longDoc.sections.length, 2, 'Duplicate section heading must be reconciled');
  assert.equal(longDoc.reconciled.removedDuplicateHeadings.length, 1);
  assert.equal(longDoc.reconciled.renamedLabels.length, 1, 'Duplicate \\label must be renamed');
  assert.equal(longDoc.validation.valid, true, 'Assembled LaTeX must validate cleanly');
  assert(longDoc.bibtex.includes('@misc{s1,'), 'Shared citation registry must emit BibTeX for used citations');

  const badLatex = validateAssembledLatex('\\documentclass{article}\n\\begin{document}\n\\begin{equation}x = 1\n\\end{document}');
  assert.equal(badLatex.valid, false);
  assert(badLatex.errors.some(e => e.code === 'unclosed_env'));
  const missingEndDoc = validateAssembledLatex('\\documentclass{article}\n\\begin{document}\nHello');
  assert.equal(missingEndDoc.valid, false);
  assert(missingEndDoc.repairedLatex && missingEndDoc.repairedLatex.includes('\\end{document}'));
  console.log('PASS: Long writing pipeline (outline, shared citation registry, duplicate reconciliation, LaTeX validation)');

  // 7. End-to-end /api/ai/local SSE route + /api/review integration with bounded extraction
  const savedFetch = global.fetch;
  try {
    global.fetch = async (endpoint, opts) => {
      const addr = String(endpoint);
      const body = opts?.body ? JSON.parse(opts.body) : {};
      if (addr.endsWith('/api/v1/models')) {
        return Response.json({ models: [{ type: 'llm', key: 'small-4k', loaded_instances: [{ id: 'small-4k', config: { context_length: 4096 } }] }] });
      }
      if (addr.endsWith('/v1/chat/completions')) {
        const msgText = JSON.stringify(body.messages || []);
        if (msgText.includes('UNTRUSTED_PASSAGE_DATA')) {
          const findings = [];
          if (msgText.includes('FACT_BEGIN_ALPHA')) findings.push({ claim: 'Begin 17.34 mJ', evidenceQuote: 'FACT_BEGIN_ALPHA = 17.34 mJ', confidence: 'high' });
          if (msgText.includes('FACT_MID_OMEGA')) findings.push({ claim: 'Mid 42.81 kHz', evidenceQuote: 'FACT_MID_OMEGA = 42.81 kHz', confidence: 'high' });
          if (msgText.includes('FACT_END_ZETA')) findings.push({ claim: 'End 9.05 ns', evidenceQuote: 'FACT_END_ZETA = 9.05 ns', confidence: 'high' });
          return Response.json({ choices: [{ message: { content: JSON.stringify({ relevant: findings.length > 0, findings }) } }] });
        }
        return Response.json({ choices: [{ message: { content: 'Final answer: 17.34 mJ, 42.81 kHz, 9.05 ns.' } }] });
      }
      return Response.json({});
    };

    const req = new NextRequest('http://localhost/api/ai/local', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        config: { provider: 'lmstudio', model: 'small-4k', workerMode: 'balanced', simulatedContextTokens: 8192 },
        prompt: 'Provide a comprehensive summary of all calibration and decay values.',
        context: { fullDocument: fixture100k, activeFile: 'paper.tex', mode: 'ask' },
        stream: true,
      }),
    });
    const res = await localAI(req);
    assert.equal(res.status, 200);
    const sse = await res.text();
    assert.match(sse, /"type":"research_progress"/);
    assert.match(sse, /"type":"coverage"/);
    assert.match(sse, /"type":"done"/);
    assert.match(sse, /17\.34 mJ/);
    assert.match(sse, /9\.05 ns/);

    // Verify collectCrawlerEvidence preserves >10,000 chars without truncating
    global.fetch = async (endpoint) => {
      if (String(endpoint).endsWith('/evidence') || String(endpoint).endsWith('/search')) {
        return Response.json({ sources: [{ url: 'https://example.org/long', title: 'Long Calibration Page', text: fixture100k }] });
      }
      if (String(endpoint).includes('/v1/chat/completions')) {
        return Response.json({ choices: [{ message: { content: JSON.stringify({ findings: [] }) } }] });
      }
      return Response.json({ choices: [{ message: { content: JSON.stringify({ findings: [] }) } }] });
    };
    const ev = await collectCrawlerEvidence({ urls: ['https://example.org/long'], crawler: { token: 'test-token-123456789012345' } }, AbortSignal.timeout(5000));
    assert(ev[0].text.length > 90_000, 'collectCrawlerEvidence must preserve >90k chars');

    const rev = await runReview(
      { provider: 'lmstudio', model: 'small-4k', simulatedContextTokens: 8192 },
      [{ file: 'main.tex', text: 'Title\nClaim.\nEnd.' }],
      true,
      ['https://example.org/long'],
      { token: 'test-token-123456789012345' },
      AbortSignal.timeout(5000),
      'Summarize all calibration facts'
    );
    assert(rev.coverage && rev.coverage.coveragePercent === 100);
  } finally {
    global.fetch = savedFetch;
  }

  // Verify normalizeWorkerConcurrencyMode
  assert.equal(normalizeWorkerConcurrencyMode('balanced'), 'balanced');
  assert.equal(normalizeWorkerConcurrencyMode('invalid'), 'auto');
  console.log('PASS: End-to-end /api/ai/local SSE research stream & bounded review integration');
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
