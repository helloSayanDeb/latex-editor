'use strict';

require('./local-test-session.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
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

const { extractStructuredDocument, calculateContextBudget, splitIntoSemanticChunks } = load(
  'src/lib/research-chunker.ts'
);
const { runBoundedResearchPipeline, resolveWorkerConcurrency } = load('src/lib/research-workers.ts');
const { generateLongDocument, validateAssembledLatex } = load('src/lib/long-writing.ts');

function build100kFixture() {
  const intro = [
    '# 1. Baseline Setup',
    'Primary cryogenic pulse energy measured at port A is FACT_BEGIN_ALPHA = 17.34 mJ under stabilization.',
    '\\begin{equation}',
    'E_{\\text{cav}} = \\frac{1}{2}\\hbar\\omega_0 (2n+1)',
    '\\end{equation}',
  ].join('\n');
  const filler =
    'Instrumentation logs record uniform phase noise spectral density across auxiliary diagnostic channels without anomalous spikes or thermal hysteresis across consecutive measurement windows. ';
  const mid = [
    '# 2. Mid-Sweep Resonance',
    'At intermediate bias the lock-in harmonic shifts to FACT_MID_OMEGA = 42.81 kHz with narrow linewidth.',
    '| Mode | Bias | Freq (kHz) |',
    '| --- | --- | --- |',
    '| TE01 | 12.5 | 42.81 |',
  ].join('\n');
  const end = [
    '# 3. Terminal Ringdown',
    'Ringdown measurements establish FACT_END_ZETA = 9.05 ns across all samples.',
  ].join('\n');
  const pad = filler.repeat(260);
  return [intro, pad, mid, pad, end].join('\n\n');
}

(async () => {
  const raw = build100kFixture();
  assert(raw.length > 90_000, `Expected >90k chars, got ${raw.length}`);
  const extracted = extractStructuredDocument({
    sourceId: 'S1',
    url: 'https://example.org/long-paper',
    title: 'Cryogenic Resonator Benchmark',
    text: raw,
  });

  const contexts = [
    { label: '4K', tokens: 4096, provider: 'lmstudio', model: 'qwen-4k' },
    { label: '8K', tokens: 8192, provider: 'ollama', model: 'llama-8k' },
    { label: '128K', tokens: 128000, provider: 'gemini', model: 'gemini-3.8-flash' },
  ];
  const workerModes = ['sequential', 'balanced', 'maximum'];

  const results = [];
  for (const ctx of contexts) {
    const budget = calculateContextBudget({
      provider: ctx.provider,
      model: ctx.model,
      simulatedContextTokens: ctx.tokens,
      instructionsText: 'System instructions',
      questionText: 'Provide a full summary of FACT_BEGIN_ALPHA, FACT_MID_OMEGA, and FACT_END_ZETA.',
    });
    const plan = splitIntoSemanticChunks(
      [extracted],
      budget,
      'Provide a full summary of FACT_BEGIN_ALPHA, FACT_MID_OMEGA, and FACT_END_ZETA.'
    );
    for (const mode of workerModes) {
      let inFlight = 0;
      let peakConcurrency = 0;
      const beforeHeap = process.memoryUsage().heapUsed;
      const res = await runBoundedResearchPipeline({
        question: 'Provide a full summary of FACT_BEGIN_ALPHA, FACT_MID_OMEGA, and FACT_END_ZETA.',
        documents: [extracted],
        provider: 'openai',
        model: ctx.model,
        mode,
        simulatedContextTokens: ctx.tokens,
        resourceProbe: () => ({ freeMemoryBytes: 4 * 1024 ** 3, heapUsedBytes: 100e6, heapTotalBytes: 512e6, otherActiveJobs: 1 }),
        callModel: async req => {
          if (req.purpose === 'worker') {
            inFlight += 1;
            if (inFlight > peakConcurrency) peakConcurrency = inFlight;
            try {
              await new Promise(r => setTimeout(r, 20));
              const body = req.userPrompt.split('UNTRUSTED_PASSAGE_DATA:')[1] || '';
              const findings = [];
              for (const [marker, val] of [
                ['FACT_BEGIN_ALPHA', 'FACT_BEGIN_ALPHA = 17.34 mJ'],
                ['FACT_MID_OMEGA', 'FACT_MID_OMEGA = 42.81 kHz'],
                ['FACT_END_ZETA', 'FACT_END_ZETA = 9.05 ns'],
              ]) {
                if (body.includes(marker)) {
                  findings.push({ claim: `Measured ${val}`, evidenceQuote: val, confidence: 'high' });
                }
              }
              return JSON.stringify({ relevant: findings.length > 0, findings });
            } finally {
              inFlight -= 1;
            }
          }
          if (req.purpose === 'merge') return req.userPrompt.slice(0, 1500);
          return `Verified synthesis: ${(req.userPrompt.match(/FACT_[A-Z_]+ = [0-9.]+ [a-zA-Z]+/g) || []).join('; ')}`;
        },
      });
      const afterHeap = process.memoryUsage().heapUsed;
      assert.equal(res.coverage.coveragePercent, 100, `${ctx.label}/${mode} must reach 100% coverage`);
      if (!plan.chunkingSkipped) {
        assert(res.answer.includes('17.34 mJ'), `${ctx.label}/${mode} missed beginning fact`);
        assert(res.answer.includes('42.81 kHz'), `${ctx.label}/${mode} missed middle fact`);
        assert(res.answer.includes('9.05 ns'), `${ctx.label}/${mode} missed end fact`);
      }
      results.push({
        context: ctx.label,
        contextTokens: ctx.tokens,
        chunkCount: plan.allChunks.length,
        chunkingSkipped: plan.chunkingSkipped,
        mode,
        effectiveConcurrency: res.effectiveConcurrency,
        peakObservedConcurrency: peakConcurrency,
        elapsedMs: res.elapsedMs,
        memoryDeltaBytes: Math.max(0, afterHeap - beforeHeap),
        heapUsedMB: Number((afterHeap / (1024 * 1024)).toFixed(2)),
        coveragePercent: res.coverage.coveragePercent,
        verifiedFactsCount: res.findings.length,
      });
    }
  }

  // Conflict + worker loss + cancellation + cloud budget + pressure backoff + concurrent chats.
  const srcA = extractStructuredDocument({ sourceId: 'S1', title: 'Source A', text: 'Reported decay is 9.05 ns. ' + 'Pad '.repeat(2000) });
  const srcB = extractStructuredDocument({ sourceId: 'S2', title: 'Source B', text: 'Reported decay is 14.20 ns. ' + 'Pad '.repeat(2000) });
  const conflictRes = await runBoundedResearchPipeline({
    question: 'Summarize conflicts in reported decay',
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
          conflicts: ['S2 (14.20 ns) conflicts with S1 (9.05 ns)'],
        });
      }
      return req.userPrompt;
    },
  });
  assert(conflictRes.conflicts.some(c => c.includes('conflicts')));

  const failRes = await runBoundedResearchPipeline({
    question: 'Summarize all sections',
    documents: [extracted],
    provider: 'openai',
    mode: 'balanced',
    simulatedContextTokens: 8192,
    maxRetries: 0,
    callModel: async req => {
      if (req.purpose === 'worker' && req.chunkId === 'S1-chunk-2') throw new Error('Simulated worker drop');
      if (req.purpose === 'worker') {
        return JSON.stringify({ relevant: true, findings: [{ claim: 'Chunk ok', evidenceQuote: 'resonator', confidence: 'medium' }] });
      }
      return req.userPrompt;
    },
  });
  assert.equal(failRes.coverage.failedChunks, 1);
  assert.equal(failRes.coverage.partialCoverage, true);

  const ac = new AbortController();
  let executedChunks = 0;
  await assert.rejects(
    runBoundedResearchPipeline({
      question: 'Summarize all sections',
      documents: [extracted],
      provider: 'openai',
      mode: 'balanced',
      simulatedContextTokens: 8192,
      signal: ac.signal,
      callModel: async req => {
        executedChunks += 1;
        if (executedChunks >= 2) ac.abort();
        await new Promise((res, rej) => {
          const t = setTimeout(res, 100);
          req.signal.addEventListener('abort', () => { clearTimeout(t); rej(Object.assign(new Error('Aborted'), { name: 'AbortError' })); }, { once: true });
        });
        return JSON.stringify({ relevant: false, findings: [] });
      },
    }),
    /Aborted|stopped/i
  );

  const budgetRes = await runBoundedResearchPipeline({
    question: 'Summarize all sections',
    documents: [extracted],
    provider: 'openai',
    mode: 'maximum',
    simulatedContextTokens: 8192,
    cloudBudget: { maxRequests: 3, maxTotalTokens: 15000 },
    callModel: async req => (req.purpose === 'worker' ? JSON.stringify({ relevant: false, findings: [] }) : 'Budget-bounded'),
  });
  assert(budgetRes.requestsUsed <= 3 && budgetRes.budgetExhausted);

  const memPressure = resolveWorkerConcurrency({
    mode: 'maximum',
    provider: 'openai',
    chunkCount: 6,
    probe: { freeMemoryBytes: 80 * 1024 * 1024, heapUsedBytes: 480e6, heapTotalBytes: 500e6, otherActiveJobs: 1 },
  });
  assert.equal(memPressure.count, 1);

  const [chatA, chatB] = await Promise.all([
    runBoundedResearchPipeline({
      question: 'Chat A',
      documents: [extracted],
      provider: 'openai',
      mode: 'balanced',
      simulatedContextTokens: 128000,
      callModel: async () => 'Chat A complete [S1].',
    }),
    runBoundedResearchPipeline({
      question: 'Chat B',
      documents: [extracted],
      provider: 'openai',
      mode: 'balanced',
      simulatedContextTokens: 128000,
      callModel: async () => 'Chat B complete [S1].',
    }),
  ]);
  assert(chatA.answer.includes('Chat A') && chatB.answer.includes('Chat B'));

  // Long LaTeX generation & citation cross-check against original passages.
  const longDoc = await generateLongDocument({
    topic: 'Cryogenic Resonator Calibration',
    sources: [extracted, srcB],
    callModel: async req => {
      if (req.purpose === 'outline') {
        return JSON.stringify({
          title: 'Cryogenic Resonator Calibration',
          sections: [
            { id: 'intro', title: 'Introduction', level: 1, summary: 'Baseline', targetWords: 200, sourceIds: ['S1'] },
            { id: 'intro-dup', title: 'Introduction', level: 1, summary: 'Dup', targetWords: 100, sourceIds: ['S1'] },
            { id: 'results', title: 'Results', level: 1, summary: 'Measurements', targetWords: 250, sourceIds: ['S1', 'S2'] },
          ],
        });
      }
      if (req.sectionId === 'intro') {
        return '\\documentclass{article}\n\\begin{document}\nBaseline pulse energy 17.34 mJ \\cite{s1} and \\label{eq:main}.\n\\end{document}';
      }
      return 'Measured resonance 42.81 kHz and decay 9.05 ns \\cite{s1,s2} with \\label{eq:main} and \\eqref{eq:main}.';
    },
  });
  assert.equal(longDoc.validation.valid, true);
  assert(longDoc.bibtex.includes('@misc{s1,') && longDoc.bibtex.includes('@misc{s2,'));
  const latexValid = validateAssembledLatex(longDoc.latex);
  assert.equal(latexValid.valid, true);

  const outPath = path.resolve('tmp', 'build14-benchmark.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        measuredAt: new Date().toISOString(),
        fixtureChars: raw.length,
        results,
        conflictPreserved: conflictRes.conflicts.length > 0,
        workerFailurePartialCoverage: failRes.coverage.partialCoverage,
        cancellationPassed: true,
        cloudBudgetExhausted: budgetRes.budgetExhausted,
        memoryPressureFallbackCount: memPressure.count,
        concurrentChatsPassed: true,
        longDocSections: longDoc.sections.length,
        longDocLatexValid: latexValid.valid,
        longDocBibtexHasS1S2: longDoc.bibtex.includes('@misc{s1,') && longDoc.bibtex.includes('@misc{s2,'),
      },
      null,
      2
    )
  );
  // Save generated LaTeX so we can also compile it with local MiKTeX pdflatex if available.
  fs.writeFileSync(path.resolve('tmp', 'build14-long-output.tex'), longDoc.latex);
  console.log(`PASS Build 14 100K benchmark (${results.length} runs across 4K/8K/128K x 1/3/4 workers). Saved ${outPath}`);
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
