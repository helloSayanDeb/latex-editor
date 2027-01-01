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
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  m._compile(compiled.outputText, filename);
  return m.exports;
}

(async () => {
  const { classifyQueryDeterministic, categoriesToProviders, routeQueryHybrid, parseRouterJson } = load('src/lib/research-router-prompt.ts');
  const { parseSourceUrlList, MAX_SOURCE_URLS } = load('src/lib/local-web-hub.ts');
  const { runOutputGuardrails } = load('src/lib/ai-output-guardrails.ts');

  // 1. Router category eval matrix
  const cases = [
    { q: 'Who is Jensen Huang and what is his background?', expect: 'biography_entity', prov: 'wikipedia' },
    { q: 'CRISPR clinical trial gene therapy outcomes', expect: 'biomedical', prov: 'pubmed' },
    { q: 'Compare FlashAttention-2 and speculative decoding papers on arXiv', expect: 'scientific_paper', prov: 'openalex' },
    { q: 'What is the latest breaking news about NVIDIA today in 2026?', expect: 'breaking_news', prov: 'gdelt' },
    { q: 'Recommend an introductory textbook ISBN on algebraic topology', expect: 'books', prov: 'open_library' },
    { q: 'Next.js TypeScript hydration error fix', expect: 'software_docs', prov: 'stack_exchange' },
  ];
  for (const c of cases) {
    const det = classifyQueryDeterministic(c.q);
    assert(det.categories.includes(c.expect), `Expected ${c.expect} for "${c.q}", got ${det.categories.join(',')}`);
    const providers = categoriesToProviders(det.categories);
    assert(providers.includes(c.prov), `Expected provider ${c.prov} for "${c.q}", got ${providers.join(',')}`);
  }

  // Hybrid router uses valid LLM JSON and falls back cleanly on malformed output
  const okRoute = await routeQueryHybrid({
    prompt: 'mRNA vaccine trial',
    modelCaller: async () => '{"categories":["biomedical","scientific_paper"],"searchQuery":"mRNA vaccine clinical trial"}',
  });
  assert.equal(okRoute.usedModelRouter, true);
  assert(okRoute.providers.includes('pubmed') && okRoute.providers.includes('europe_pmc'));
  const fbRoute = await routeQueryHybrid({
    prompt: 'CRISPR therapy',
    modelCaller: async () => 'NOT JSON',
  });
  assert.equal(fbRoute.usedModelRouter, false);
  assert(fbRoute.categories.includes('biomedical'));
  assert.equal(parseRouterJson('```json\n{"categories":["books"]}\n```').categories[0], 'books');

  // Hybrid router unions breaking_news on recency prompts and cleans verbose LLM searchQuery to <=6 core terms
  const mergedRoute = await routeQueryHybrid({
    prompt: 'CRISPR prime editing clinical trials 2025 2026 sickle cell efficacy',
    modelCaller: async () => '{"categories":["biomedical"],"searchQuery":"CRISPR prime editing clinical trials 2025 2026 sickle cell efficacy safety outcomes"}',
  });
  assert.equal(mergedRoute.usedModelRouter, true);
  assert(mergedRoute.categories.includes('biomedical') && mergedRoute.categories.includes('breaking_news'), 'Expected breaking_news union on 2025/2026 prompt');
  assert(mergedRoute.providers.includes('google_news_rss') && mergedRoute.providers.includes('pubmed'));
  assert(mergedRoute.searchQuery.split(/\s+/).length <= 6, `Expected cleaned LLM query <=6 terms, got: ${mergedRoute.searchQuery}`);

  const cleanNvidia = await routeQueryHybrid({
    prompt: 'Recent NVIDIA CEO news and a well reserched artcal on it',
    modelCaller: async () => '{"categories":["biography_entity","breaking_news"],"searchQuery":"NVIDIA CEO Jensen Huang recent news and biography"}',
  });
  assert.equal(cleanNvidia.searchQuery, 'NVIDIA CEO Jensen Huang', `Unexpected cleaned query: ${cleanNvidia.searchQuery}`);

  // Prompt requesting "LaTeX article" output format must NOT route to Stack Exchange / software_docs
  const latexArticleRoute = await routeQueryHybrid({
    prompt: 'Write a well-researched LaTeX article about recent NVIDIA CEO Jensen Huang news with proper sections.',
    modelCaller: async () => '{"categories":["biography_entity","breaking_news","software_docs"],"searchQuery":"NVIDIA CEO Jensen Huang news"}',
  });
  assert(!latexArticleRoute.categories.includes('software_docs'), 'LaTeX output-format phrase must not trigger software_docs');
  assert(!latexArticleRoute.providers.includes('stack_exchange'), 'LaTeX output-format phrase must not query stack_exchange');

  // 1b. Smart query cleaner handles messy/typo-filled prompts & entity extraction
  const { cleanResearchQuery, extractCoreEntityQuery, shortenQueryFallback } = load('src/lib/research-router-prompt.ts');
  assert.equal(cleanResearchQuery('Recent NVIDIA CEO news and a well reserched artcal on it'), 'NVIDIA CEO');
  assert.equal(cleanResearchQuery('Pls find good textbook on convex optimization with ISBN'), 'convex optimization');
  assert.equal(extractCoreEntityQuery('NVIDIA CEO'), 'NVIDIA');
  assert.equal(shortenQueryFallback('Next.js 16 Turbopack migration'), 'Next.js Turbopack');

  // 2. Comma + newline URL parser (preserving commas inside URL paths)
  assert.equal(MAX_SOURCE_URLS, 50);
  const urls = parseSourceUrlList(
    'https://example.com/a, https://example.com/b\nhttps://example.com/path,with,comma\nhttps://example.com/a'
  );
  assert.deepEqual(urls, [
    'https://example.com/a',
    'https://example.com/b',
    'https://example.com/path,with,comma',
  ]);

  // 3. Output guardrails checks
  const sources = [{ id: 'S1', url: 'https://arxiv.org/abs/2407.08608', title: 'FlashAttention-3' }];
  const badCite = runOutputGuardrails('Claim [S1] and fake [S9] plus DOI 10.9999/fake.doi', sources);
  assert.deepEqual(badCite.missingSourceIds, ['S9']);
  assert.deepEqual(badCite.unverifiedDois, ['10.9999/fake.doi']);

  const badTex = runOutputGuardrails('```latex\n\\immediate\\write18{rm -rf /}\n\\input{/etc/passwd}\n```', []);
  assert(badTex.dangerousLatex.length >= 2);

  const leak = runOutputGuardrails('WEB_RESEARCH_UNTRUSTED_DATA=secret', []);
  assert.equal(leak.promptLeakDetected, true);

  const trunc = runOutputGuardrails('```latex\n\\begin{document}\nHello', [], { isWriteMode: true });
  assert.equal(trunc.truncatedOutput, true);

  const clean = runOutputGuardrails('Verified claim [S1].', sources);
  assert.equal(clean.warnings.length, 0);

  console.log('PASS offline AI evals (router categories, hybrid fallback, 50-URL comma parser, output guardrails)');
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
