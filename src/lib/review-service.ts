import { lookup } from 'node:dns/promises';
import { isBlockedIpAddress } from './security';
import { localAIBase } from './local-ai';
import { redactAIError, serverFetch } from './ai-providers';
import { readRequestText } from './request-limits';
import {
  calculateContextBudget,
  DEFAULT_MAX_EXTRACTED_CHARS,
  extractStructuredDocument,
  type ExtractedDocument,
  type ModelContextMetadata,
  type WorkerConcurrencyMode,
} from './research-chunker';
import { runBoundedResearchPipeline } from './research-workers';
import {
  reviewURL,
  reviewPrompt,
  parseReview,
  type ReviewCoverageSummary,
  type ReviewSource,
  type ReviewEvidence,
  type ReviewProvider,
  type ResearchRetrievalMeta,
  type ReviewReport,
} from './paper-review';
import {
  buildReviewedBibtex,
  canonicalizeResearchUrl,
  classifyFetchedPage,
  dedupeAndRankEvidence,
  extractSourceTopicHint,
  planResearchQueries,
  type HttpOutcomeEntry,
  type PageRejectionCounts,
  type RelevanceCandidate,
  type ResearchPlan,
} from './research-planner';

export type ReviewConfig = {
  provider: ReviewProvider;
  model: string;
  apiKey?: string;
  baseUrl?: string;
  workerMode?: WorkerConcurrencyMode;
  simulatedContextTokens?: number;
  modelMetadata?: ModelContextMetadata;
};
export type CrawlerConfig = { endpoint?: string; token?: string };
export const MAX_CRAWLER_URLS = 50;
const MAX_SEARCH_REQUEST_BUDGET = 2;
const SEARCH_TIME_BUDGET_MS = 25000;

export class ResearchRetrievalError extends Error {
  code: 'bridge-unreachable' | 'search-failed' | 'invalid-config';
  constructor(message: string, code: 'bridge-unreachable' | 'search-failed' | 'invalid-config') {
    super(message);
    this.name = 'ResearchRetrievalError';
    this.code = code;
  }
}

export function crawlerBase(input?: string) {
  const url = new URL(input || 'http://127.0.0.1:8769');
  if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.username || url.password || url.search || url.hash || !['', '/'].includes(url.pathname)) {
    throw new ResearchRetrievalError('Use a loopback crawler address, for example http://127.0.0.1:8769.', 'invalid-config');
  }
  const selfPort = process.env.VEZQUILL_PORT || process.env.PORT || '2303';
  const effectivePort = url.port || (url.protocol === 'https:' ? '443' : '80');
  if (effectivePort === selfPort) {
    throw new ResearchRetrievalError('Crawler endpoint cannot target Vezquill itself.', 'invalid-config');
  }
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
  return url.origin;
}

class HttpStatusError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function isBridgeUnreachableError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err instanceof HttpStatusError) return false;
  const cause = (err as Error & { cause?: unknown }).cause;
  const causeCode = cause && typeof cause === 'object' && 'code' in cause ? String((cause as { code?: unknown }).code) : '';
  const causeMsg = cause instanceof Error ? cause.message : '';
  const combined = `${err.name} ${err.message} ${causeCode} ${causeMsg}`;
  return /\b(?:econnrefused|econnreset|enotfound|etimedout|ehostunreach|fetch failed|networkerror|cannot reach|connection refused)\b/i.test(combined);
}

async function jsonRequest(url: string, body: object | undefined, headers: Record<string, string>, signal: AbortSignal) {
  const response = await serverFetch(url, {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    signal,
    headers: { 'Content-Type': 'application/json', ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await readRequestText(response, 6 * 1024 * 1024);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new HttpStatusError(`Server returned ${response.status} without valid JSON.`, response.status);
  }
  if (!response.ok) {
    throw new HttpStatusError(String(data.error?.message || data.error || data.detail || `Server returned ${response.status}.`).slice(0, 1600), response.status);
  }
  return data;
}

export async function checkCrawler(config: CrawlerConfig, signal: AbortSignal) {
  if (!config.token?.trim()) throw new Error('A crawler access token is required. Start the bridge or Crawl4AI container and configure its token.');
  let result;
  try {
    result = await jsonRequest(crawlerBase(config.endpoint) + '/health', undefined, { Authorization: `Bearer ${config.token}` }, signal);
  } catch (err) {
    if (isBridgeUnreachableError(err)) {
      throw new ResearchRetrievalError(
        redactAIError(`Crawl4AI bridge is unreachable at ${crawlerBase(config.endpoint)}. Start the bridge or check the endpoint.`, [config.token]),
        'bridge-unreachable'
      );
    }
    throw new Error(redactAIError((err as Error).message || 'Crawler health check failed.', [config.token]));
  }
  if (result && result.ok === true) {
    return { ok: true, ready: result.ready === true, mode: 'bridge' as const };
  }
  const status = typeof result?.status === 'string' ? result.status.toLowerCase() : '';
  if (status === 'ok' || status === 'healthy' || status === 'ready') {
    return { ok: true, ready: true, mode: 'official' as const };
  }
  throw new Error('Crawler health check failed. Run setup verification or check the local Crawl4AI service.');
}

function unwrapDDGHref(href: string): string {
  const normalized = href.startsWith('//') ? `https:${href}` : href;
  try {
    const parsed = new URL(normalized);
    if (parsed.hostname.endsWith('duckduckgo.com') && parsed.pathname.startsWith('/l/')) {
      const uddg = parsed.searchParams.get('uddg');
      if (uddg) return uddg;
    }
  } catch { /* Ignore invalid hrefs. */ }
  return normalized;
}

async function discoverPublicUrls(
  plan: ResearchPlan,
  limit: number,
  signal: AbortSignal
): Promise<{
  candidates: Array<{ url: string; provider: string }>;
  providersUsed: string[];
  discoveryErrors: Array<{ provider: string; error: string }>;
}> {
  const queries = plan.queries.length ? plan.queries : [plan.topic].filter(Boolean);
  if (!queries.length) return { candidates: [], providersUsed: [], discoveryErrors: [] };

  const seenCanonical = new Set<string>();
  const collected: Array<{ url: string; provider: string }> = [];
  const providersUsed: string[] = [];
  const discoveryErrors: Array<{ provider: string; error: string }> = [];

  const pushCandidate = (raw: string, provider: string) => {
    const valid = reviewURL(raw);
    const canon = valid ? canonicalizeResearchUrl(valid) || valid : null;
    if (valid && canon && !seenCanonical.has(canon)) {
      seenCanonical.add(canon);
      collected.push({ url: valid, provider });
    }
  };

  let ddgFailed = false;
  for (const q of queries.slice(0, 3)) {
    if (signal.aborted || collected.length >= limit) break;
    try {
      const ddgRes = await serverFetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
        method: 'GET',
        redirect: 'error',
        signal,
        headers: { 'User-Agent': 'Vezquill-Research/1.0' },
      });
      if (!ddgRes.ok) {
        ddgFailed = true;
        discoveryErrors.push({ provider: 'duckduckgo', error: `HTTP ${ddgRes.status}` });
        continue;
      }
      const html = await readRequestText(ddgRes, 512 * 1024);
      if (/(?:anomaly-modal|challenge-form|cc=botnet|bots\s+use\s+duckduckgo|unfortunately,\s+bots|select\s+all\s+squares\s+containing)/i.test(html)) {
        ddgFailed = true;
        discoveryErrors.push({ provider: 'duckduckgo', error: 'DuckDuckGo returned an anti-bot challenge page (HTTP 200).' });
        continue;
      }
      const anchorRe = /<a\b([^>]{1,2048})>/gi;
      let match: RegExpExecArray | null;
      let added = 0;
      while ((match = anchorRe.exec(html)) && collected.length < limit) {
        const attrs = match[1];
        if (!/\bclass\s*=\s*"[^"]{0,512}\b(?:result__a|result__url)\b[^"]{0,512}"/i.test(attrs)) continue;
        const hrefMatch = /\bhref\s*=\s*"([^"]{1,2048})"/i.exec(attrs);
        const rawHref = (hrefMatch?.[1] || '').replaceAll('&amp;', '&');
        if (rawHref) {
          const prevLen = collected.length;
          pushCandidate(unwrapDDGHref(rawHref), 'duckduckgo');
          if (collected.length > prevLen) added += 1;
        }
      }
      if (added > 0 && !providersUsed.includes('duckduckgo')) providersUsed.push('duckduckgo');
    } catch (err) {
      ddgFailed = true;
      discoveryErrors.push({ provider: 'duckduckgo', error: (err as Error).message || 'DuckDuckGo lookup failed' });
    }
  }

  // Only consult academic discovery when the topic is academic (never silently substitute on web-primary failure).
  const allowAcademic = plan.discoveryScope === 'academic';
  const primaryQuery = queries[0];

  if (allowAcademic && collected.length < limit && !signal.aborted) {
    try {
      const arxivRes = await serverFetch(
        `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(primaryQuery)}&start=0&max_results=4`,
        {
          method: 'GET',
          redirect: 'error',
          signal,
          headers: { 'User-Agent': 'Vezquill-Research/1.0' },
        }
      );
      if (arxivRes.ok) {
        const xml = await readRequestText(arxivRes, 512 * 1024);
        const linkRe = /<link\b([^>]{1,2048})>/gi;
        let match: RegExpExecArray | null;
        let added = 0;
        while ((match = linkRe.exec(xml)) && collected.length < limit) {
          const attrs = match[1];
          if (!/\brel\s*=\s*"alternate"/i.test(attrs)) continue;
          const hrefMatch = /\bhref\s*=\s*"([^"]{1,2048})"/i.exec(attrs);
          if (hrefMatch?.[1]) {
            const prevLen = collected.length;
            pushCandidate(hrefMatch[1].replace(/^http:\/\/arxiv\.org\//, 'https://arxiv.org/'), 'arxiv');
            if (collected.length > prevLen) added += 1;
          }
        }
        if (added > 0 && !providersUsed.includes('arxiv')) providersUsed.push('arxiv');
      } else {
        discoveryErrors.push({ provider: 'arxiv', error: `HTTP ${arxivRes.status}` });
      }
    } catch (err) {
      discoveryErrors.push({ provider: 'arxiv', error: (err as Error).message || 'arXiv lookup failed' });
    }
  }

  if (allowAcademic && collected.length < limit && !signal.aborted) {
    try {
      const crossrefRes = await serverFetch(
        `https://api.crossref.org/works?query=${encodeURIComponent(primaryQuery)}&rows=4&select=URL`,
        {
          method: 'GET',
          redirect: 'error',
          signal,
          headers: { Accept: 'application/json', 'User-Agent': 'Vezquill-Research/1.0' },
        }
      );
      if (crossrefRes.ok) {
        const data = JSON.parse(await readRequestText(crossrefRes, 512 * 1024)) as {
          message?: { items?: Array<{ URL?: unknown }> };
        };
        let added = 0;
        for (const item of data.message?.items || []) {
          if (typeof item?.URL === 'string') {
            const prevLen = collected.length;
            pushCandidate(item.URL.replace(/^http:\/\//, 'https://'), 'crossref');
            if (collected.length > prevLen) added += 1;
          }
          if (collected.length >= limit) break;
        }
        if (added > 0 && !providersUsed.includes('crossref')) providersUsed.push('crossref');
      } else {
        discoveryErrors.push({ provider: 'crossref', error: `HTTP ${crossrefRes.status}` });
      }
    } catch (err) {
      discoveryErrors.push({ provider: 'crossref', error: (err as Error).message || 'Crossref lookup failed' });
    }
  }

  if (ddgFailed && !allowAcademic && collected.length === 0 && discoveryErrors.length === 0) {
    discoveryErrors.push({ provider: 'duckduckgo', error: 'Primary web discovery failed' });
  }

  return { candidates: collected.slice(0, limit), providersUsed, discoveryErrors };
}

async function collectOfficialRestEvidence(
  base: string,
  explicitUrls: string[],
  plan: ResearchPlan,
  token: string,
  limit: number,
  signal: AbortSignal
): Promise<{
  evidence: ReviewEvidence[];
  meta: ResearchRetrievalMeta;
}> {
  const discovered = explicitUrls.length
    ? { candidates: [], providersUsed: ['explicit-url'], discoveryErrors: [] }
    : await discoverPublicUrls(plan, Math.min(limit * 2, MAX_CRAWLER_URLS), signal);

  const candidateList: Array<{ url: string; provider: string; isExplicitUrl: boolean }> = [
    ...explicitUrls.map(url => ({ url, provider: 'explicit-url', isExplicitUrl: true })),
    ...discovered.candidates.map(c => ({ url: c.url, provider: c.provider, isExplicitUrl: false })),
  ];

  const seenCanonical = new Set<string>();
  const rawCandidates: RelevanceCandidate[] = [];
  const rejectionCounts: PageRejectionCounts = {
    httpError: 0,
    soft404: 0,
    loginWall: 0,
    irrelevant: 0,
    duplicate: 0,
    emptyText: 0,
    failed: 0,
  };
  const httpOutcomes: HttpOutcomeEntry[] = [];
  let fetchFailures = 0;

  for (const item of candidateList) {
    if (signal.aborted || rawCandidates.length >= MAX_CRAWLER_URLS) break;
    const valid = reviewURL(item.url);
    const canon = valid ? canonicalizeResearchUrl(valid) || valid : null;
    if (!valid || !canon || seenCanonical.has(canon)) continue;
    seenCanonical.add(canon);

    try {
      const addresses = await lookup(new URL(valid).hostname, { all: true, verbatim: true });
      if (!addresses.length || addresses.some(({ address }) => isBlockedIpAddress(address))) continue;
      const mdRes = await jsonRequest(`${base}/md`, { url: valid, f: 'fit' }, { Authorization: `Bearer ${token}` }, signal);
      const statusCode =
        typeof mdRes?.status_code === 'number'
          ? mdRes.status_code
          : typeof mdRes?.status === 'number'
          ? mdRes.status
          : null;
      const rawText =
        typeof mdRes?.markdown === 'string'
          ? mdRes.markdown
          : typeof mdRes?.markdown?.raw_markdown === 'string' && (!mdRes?.markdown?.fit_markdown || mdRes.markdown.raw_markdown.length > mdRes.markdown.fit_markdown.length)
          ? mdRes.markdown.raw_markdown
          : typeof mdRes?.fit_markdown === 'string'
          ? mdRes.fit_markdown
          : typeof mdRes?.markdown?.fit_markdown === 'string'
          ? mdRes.markdown.fit_markdown
          : '';
      const trimmed = rawText.trim();
      const pageTitle = typeof mdRes?.metadata?.title === 'string' ? mdRes.metadata.title.slice(0, 200) : canon;
      const pageCheck = classifyFetchedPage({ statusCode, title: pageTitle, text: trimmed });
      if (!pageCheck.ok) {
        if (pageCheck.reason === 'http-error') rejectionCounts.httpError += 1;
        else if (pageCheck.reason === 'soft-404') rejectionCounts.soft404 += 1;
        else if (pageCheck.reason === 'login-wall') rejectionCounts.loginWall += 1;
        else rejectionCounts.emptyText += 1;
        httpOutcomes.push({ url: canon, statusCode, outcome: 'rejected', reason: pageCheck.reason });
        continue;
      }
      httpOutcomes.push({ url: canon, statusCode, outcome: 'fetched', reason: 'ok' });
      rawCandidates.push({
        url: canon,
        title: pageTitle,
        text: trimmed.slice(0, DEFAULT_MAX_EXTRACTED_CHARS),
        statusCode,
        provider: item.provider,
        isExplicitUrl: item.isExplicitUrl,
        retrievedAt: new Date().toISOString(),
      });
    } catch (err) {
      fetchFailures += 1;
      rejectionCounts.failed += 1;
      httpOutcomes.push({
        url: canon,
        statusCode: err instanceof HttpStatusError ? err.status : null,
        outcome: 'rejected',
        reason: err instanceof HttpStatusError ? 'http-error' : 'fetch-failed',
      });
      if (isBridgeUnreachableError(err)) {
        throw new ResearchRetrievalError(
          redactAIError(`Crawl4AI service is unreachable at ${base}. Start the service and retry.`, [token]),
          'bridge-unreachable'
        );
      }
      if (explicitUrls.length > 0 && rawCandidates.length === 0) {
        throw new ResearchRetrievalError('Official Crawl4AI REST request failed for source URL.', 'search-failed');
      }
    }
  }

  if (discovered.discoveryErrors.length > 0 && discovered.candidates.length === 0 && explicitUrls.length === 0) {
    throw new ResearchRetrievalError(
      redactAIError('External web search failed before retrieving sources. No unrelated academic records were substituted. Try pasting direct public HTTPS URLs in Optional source URLs, or retry later.', [token]),
      'search-failed'
    );
  }

  const ranked = dedupeAndRankEvidence(rawCandidates, plan, limit);
  rejectionCounts.irrelevant = ranked.rejectedCount;
  rejectionCounts.duplicate = ranked.duplicateCount;
  const totalNonAccepted =
    rejectionCounts.httpError +
    rejectionCounts.soft404 +
    rejectionCounts.loginWall +
    rejectionCounts.irrelevant +
    rejectionCounts.emptyText +
    rejectionCounts.failed;
  const evidence: ReviewEvidence[] = ranked.accepted.map(item => {
    const extracted = extractStructuredDocument(
      {
        sourceId: item.id,
        url: item.url,
        title: item.title,
        text: item.text,
        retrievedAt: item.retrievedAt,
      },
      { maxExtractedChars: DEFAULT_MAX_EXTRACTED_CHARS }
    );
    return {
      id: item.id,
      url: item.url,
      title: item.title,
      text: extracted.text,
      retrievedAt: item.retrievedAt,
      provider: item.provider,
      passages: item.passages,
      relevanceScore: item.relevanceScore,
      originalChars: extracted.originalChars,
      extractedChars: extracted.extractedChars,
      truncated: extracted.truncated,
      coverageRatio: extracted.coverageRatio,
      partialCoverage: extracted.partialCoverage,
      ...(extracted.partialReason ? { partialReason: extracted.partialReason } : {}),
      sections: extracted.sections.map(s => ({
        id: s.id,
        title: s.title,
        level: s.level,
        startOffset: s.startOffset,
        endOffset: s.endOffset,
        lineStart: s.lineStart,
        lineEnd: s.lineEnd,
      })),
      ...(item.authors ? { authors: item.authors } : {}),
      ...(item.year ? { year: item.year } : {}),
      ...(item.venue ? { venue: item.venue } : {}),
      ...(item.doi ? { doi: item.doi } : {}),
    };
  });

  const partial =
    evidence.length > 0 &&
    (fetchFailures > 0 || ranked.rejectedCount > 0 || discovered.discoveryErrors.length > 0);
  const status: ResearchRetrievalMeta['status'] =
    evidence.length === 0
      ? ranked.rejectedCount > 0
        ? 'rejected-irrelevant'
        : 'empty-results'
      : partial
      ? 'partial-coverage'
      : 'ok';

  const message =
    status === 'rejected-irrelevant'
      ? `Rejected ${ranked.rejectedCount} irrelevant search result${ranked.rejectedCount === 1 ? '' : 's'} for "${plan.topic || 'query'}". Insufficient evidence to verify external claims.`
      : status === 'empty-results'
      ? 'External web search returned no usable sources.'
      : status === 'partial-coverage'
      ? `Partial web coverage: kept ${evidence.length} relevant source${evidence.length === 1 ? '' : 's'}${ranked.rejectedCount ? `, filtered ${ranked.rejectedCount} irrelevant` : ''}.`
      : `Retrieved ${evidence.length} verified relevant source${evidence.length === 1 ? '' : 's'} via external search.`;

  return {
    evidence,
    meta: {
      searchMode: 'local-bridge-external',
      inferenceLocality: 'local',
      searchExternal: true,
      status,
      message,
      queriesExecuted: explicitUrls.length ? [] : plan.queries,
      providersUsed: discovered.providersUsed,
      retrievedCount: rawCandidates.length,
      acceptedCount: evidence.length,
      rejectedCount: totalNonAccepted,
      duplicateCount: ranked.duplicateCount,
      partial,
      insufficientEvidence: evidence.length === 0,
      intent: plan.intent,
      entities: plan.entities,
      ...(plan.dateRange ? { dateRange: plan.dateRange } : {}),
      rejectionCounts,
      httpOutcomes,
      ...(discovered.discoveryErrors.length ? { discoveryErrors: discovered.discoveryErrors } : {}),
    },
  };
}

export async function collectCrawlerEvidenceDetailed(
  options: {
    urls: string[];
    query?: string;
    prompt?: string;
    sourceTitleOrHeading?: string;
    crawler: CrawlerConfig;
    limit?: number;
    useSearchEndpoint?: boolean;
    plan?: ResearchPlan;
  },
  signal: AbortSignal
): Promise<{ evidence: ReviewEvidence[]; meta: ResearchRetrievalMeta }> {
  const { urls, query, prompt, sourceTitleOrHeading, crawler, limit = 8, useSearchEndpoint = false } = options;
  const token = crawler.token?.trim() || '';
  if (!token) {
    throw new ResearchRetrievalError(
      'Configure the local Crawl4AI bridge or container and its access token.',
      'invalid-config'
    );
  }
  if (urls.length > MAX_CRAWLER_URLS) {
    throw new ResearchRetrievalError(`Use up to ${MAX_CRAWLER_URLS} public HTTPS source URLs.`, 'invalid-config');
  }

  const dedupedExplicit: string[] = [];
  const seenExplicitCanonical = new Set<string>();
  for (const rawUrl of urls) {
    const valid = reviewURL(rawUrl);
    if (!valid) {
      throw new ResearchRetrievalError(`Use up to ${MAX_CRAWLER_URLS} public HTTPS source URLs.`, 'invalid-config');
    }
    const canon = canonicalizeResearchUrl(valid) || valid;
    if (!seenExplicitCanonical.has(canon)) {
      seenExplicitCanonical.add(canon);
      dedupedExplicit.push(valid);
    }
  }

  const base = crawlerBase(crawler.endpoint);
  const trimmedQuery = typeof query === 'string' ? query.trim().slice(0, 400) : '';
  const shouldSearch = useSearchEndpoint || dedupedExplicit.length === 0 || Boolean(trimmedQuery);

  const plan =
    options.plan ||
    (await planResearchQueries({
      prompt: trimmedQuery ? undefined : prompt,
      explicitQuery: trimmedQuery || undefined,
      sourceTitleOrHeading,
    }));

  if (!shouldSearch && dedupedExplicit.length > 0) {
    let result: { sources?: unknown };
    try {
      result = await jsonRequest(base + '/evidence', { urls: dedupedExplicit }, { Authorization: `Bearer ${token}` }, signal);
    } catch (err) {
      if (err instanceof HttpStatusError && [404, 405, 422].includes(err.status)) {
        return await collectOfficialRestEvidence(base, dedupedExplicit, plan, token, limit, signal);
      }
      if (isBridgeUnreachableError(err)) {
        throw new ResearchRetrievalError(
          redactAIError(`Crawl4AI bridge is unreachable at ${base}. Start the bridge or check Settings.`, [token]),
          'bridge-unreachable'
        );
      }
      throw new ResearchRetrievalError(redactAIError((err as Error).message || 'Crawler request failed.', [token]), 'search-failed');
    }
    if (!Array.isArray(result.sources) || result.sources.length > MAX_CRAWLER_URLS) {
      throw new ResearchRetrievalError('Invalid crawler result.', 'search-failed');
    }
    const bridgeDiag = result as {
      rejectionCounts?: Partial<PageRejectionCounts>;
      httpOutcomes?: HttpOutcomeEntry[];
    };
    const explicitRejections: PageRejectionCounts = {
      httpError: Number(bridgeDiag.rejectionCounts?.httpError) || 0,
      soft404: Number(bridgeDiag.rejectionCounts?.soft404) || 0,
      loginWall: Number(bridgeDiag.rejectionCounts?.loginWall) || 0,
      irrelevant: 0,
      duplicate: 0,
      emptyText: Number(bridgeDiag.rejectionCounts?.emptyText) || 0,
      failed: Number(bridgeDiag.rejectionCounts?.failed) || 0,
    };
    const explicitOutcomes: HttpOutcomeEntry[] = Array.isArray(bridgeDiag.httpOutcomes)
      ? bridgeDiag.httpOutcomes.slice(0, 25)
      : [];
    const rawCandidates: RelevanceCandidate[] = [];
    for (const entry of result.sources as Array<{
      url?: unknown;
      title?: unknown;
      text?: unknown;
      statusCode?: unknown;
      retrievedAt?: unknown;
      provider?: unknown;
      passages?: unknown;
    }>) {
      const valid = typeof entry?.url === 'string' ? reviewURL(entry.url) : null;
      if (!valid || typeof entry?.text !== 'string') continue;
      const pageTitle = typeof entry.title === 'string' ? entry.title.slice(0, 200) : valid;
      const statusCode = typeof entry.statusCode === 'number' ? entry.statusCode : null;
      const pageCheck = classifyFetchedPage({ statusCode, title: pageTitle, text: entry.text });
      if (!pageCheck.ok) {
        if (pageCheck.reason === 'http-error') explicitRejections.httpError += 1;
        else if (pageCheck.reason === 'soft-404') explicitRejections.soft404 += 1;
        else if (pageCheck.reason === 'login-wall') explicitRejections.loginWall += 1;
        else explicitRejections.emptyText += 1;
        explicitOutcomes.push({ url: valid, statusCode, outcome: 'rejected', reason: pageCheck.reason });
        continue;
      }
      rawCandidates.push({
        url: valid,
        title: pageTitle,
        text: entry.text.slice(0, DEFAULT_MAX_EXTRACTED_CHARS),
        statusCode,
        provider: typeof entry.provider === 'string' ? entry.provider : 'explicit-url',
        retrievedAt: typeof entry.retrievedAt === 'string' ? entry.retrievedAt.slice(0, 80) : undefined,
        passages: Array.isArray(entry.passages) ? entry.passages.filter((p): p is string => typeof p === 'string').slice(0, 3) : undefined,
        isExplicitUrl: true,
      });
    }
    const ranked = dedupeAndRankEvidence(rawCandidates, plan, MAX_CRAWLER_URLS);
    explicitRejections.irrelevant = ranked.rejectedCount;
    explicitRejections.duplicate = ranked.duplicateCount;
    const totalExplicitRejected =
      explicitRejections.httpError +
      explicitRejections.soft404 +
      explicitRejections.loginWall +
      explicitRejections.irrelevant +
      explicitRejections.emptyText +
      explicitRejections.failed;
    const evidence: ReviewEvidence[] = ranked.accepted.map(item => ({
      id: item.id,
      url: item.url,
      title: item.title,
      text: item.text,
      retrievedAt: item.retrievedAt,
      provider: item.provider,
      passages: item.passages,
      relevanceScore: item.relevanceScore,
    }));
    const partial = evidence.length > 0 && (evidence.length < dedupedExplicit.length || totalExplicitRejected > 0);
    const status: ResearchRetrievalMeta['status'] = evidence.length === 0 ? (totalExplicitRejected > 0 ? 'rejected-irrelevant' : 'empty-results') : partial ? 'partial-coverage' : 'ok';
    return {
      evidence,
      meta: {
        searchMode: 'local-bridge-external',
        inferenceLocality: 'local',
        searchExternal: true,
        status,
        message:
          status === 'empty-results'
            ? 'Provided public URLs returned no extractable text.'
            : status === 'rejected-irrelevant'
            ? 'Provided public URLs failed HTTP, 404, or login-wall checks. No usable evidence retained.'
            : status === 'partial-coverage'
            ? `Retrieved ${evidence.length} of ${dedupedExplicit.length} explicit URLs (${totalExplicitRejected} rejected).`
            : `Retrieved ${evidence.length} explicit public URL${evidence.length === 1 ? '' : 's'}.`,
        queriesExecuted: [],
        providersUsed: ['explicit-url'],
        retrievedCount: rawCandidates.length + totalExplicitRejected,
        acceptedCount: evidence.length,
        rejectedCount: totalExplicitRejected,
        duplicateCount: ranked.duplicateCount,
        partial,
        insufficientEvidence: evidence.length === 0,
        rejectionCounts: explicitRejections,
        httpOutcomes: explicitOutcomes,
      },
    };
  }

  // Search path with bounded retries within fixed request and time budgets.
  const startedAt = Date.now();
  const collectedCandidates: RelevanceCandidate[] = [];
  const queriesExecuted: string[] = [];
  const providersUsed = new Set<string>();
  const discoveryErrors: Array<{ provider: string; error: string }> = [];
  const searchRejectionCounts: PageRejectionCounts = {
    httpError: 0,
    soft404: 0,
    loginWall: 0,
    irrelevant: 0,
    duplicate: 0,
    emptyText: 0,
    failed: 0,
  };
  const searchHttpOutcomes: HttpOutcomeEntry[] = [];
  let bridgeRejectedCount = 0;
  let bridgePartial = false;

  const queryBatches: string[][] = [];
  if (plan.queries.length > 0) {
    queryBatches.push(plan.queries);
    // Optional second retry query with broadened entity terms if initial batch returns weak/empty results
    if (plan.entities.length >= 2) {
      const broadened = `${plan.entities[0]} ${plan.entities[1]}`.trim();
      if (!plan.queries.some(q => q.toLowerCase() === broadened.toLowerCase())) {
        queryBatches.push([broadened]);
      }
    }
  } else if (trimmedQuery) {
    queryBatches.push([trimmedQuery]);
  }

  const totalRequests = Math.min(MAX_SEARCH_REQUEST_BUDGET, Math.max(1, queryBatches.length));
  for (let attempt = 0; attempt < totalRequests; attempt++) {
    if (signal.aborted || Date.now() - startedAt > SEARCH_TIME_BUDGET_MS) break;
    const batchQueries = queryBatches[attempt] || [];
    const primaryQuery = batchQueries[0] || trimmedQuery;
    const payload = {
      ...(primaryQuery ? { query: primaryQuery } : {}),
      ...(batchQueries.length ? { queries: batchQueries } : {}),
      ...(plan.entities.length ? { entities: plan.entities } : {}),
      ...(plan.topic ? { topic: plan.topic } : {}),
      intent: plan.intent,
      discoveryScope: plan.discoveryScope,
      ...(plan.preferredDomains.length ? { preferredDomains: plan.preferredDomains } : {}),
      ...(attempt === 0 && dedupedExplicit.length ? { urls: dedupedExplicit } : {}),
      limit: Math.max(1, Math.min(MAX_CRAWLER_URLS, limit)),
    };

    let result: {
      sources?: unknown;
      queries?: unknown;
      queriesExecuted?: unknown;
      discoverySources?: unknown;
      discoveryErrors?: unknown;
      rejectedIrrelevant?: unknown;
      rejectionCounts?: Partial<PageRejectionCounts>;
      httpOutcomes?: HttpOutcomeEntry[];
      partial?: unknown;
    };
    try {
      result = await jsonRequest(base + '/search', payload, { Authorization: `Bearer ${token}` }, signal);
    } catch (err) {
      if (err instanceof HttpStatusError && [404, 405, 422].includes(err.status)) {
        return await collectOfficialRestEvidence(base, dedupedExplicit, plan, token, limit, signal);
      }
      if (isBridgeUnreachableError(err)) {
        throw new ResearchRetrievalError(
          redactAIError(`Crawl4AI bridge is unreachable at ${base}. Start the bridge or check Settings.`, [token]),
          'bridge-unreachable'
        );
      }
      throw new ResearchRetrievalError(redactAIError((err as Error).message || 'Crawler search request failed.', [token]), 'search-failed');
    }

    if (!Array.isArray(result.sources) || result.sources.length > MAX_CRAWLER_URLS) {
      throw new ResearchRetrievalError('Invalid crawler result.', 'search-failed');
    }
    if (Array.isArray(result.queriesExecuted)) {
      for (const q of result.queriesExecuted) if (typeof q === 'string' && !queriesExecuted.includes(q)) queriesExecuted.push(q);
    } else if (primaryQuery && !queriesExecuted.includes(primaryQuery)) {
      queriesExecuted.push(primaryQuery);
    }
    if (Array.isArray(result.discoverySources)) {
      for (const s of result.discoverySources) if (typeof s === 'string') providersUsed.add(s);
    }
    if (Array.isArray(result.discoveryErrors)) {
      for (const e of result.discoveryErrors) {
        if (e && typeof e === 'object') {
          const obj = e as { provider?: unknown; error?: unknown };
          discoveryErrors.push({
            provider: typeof obj.provider === 'string' ? obj.provider : 'discovery',
            error: redactAIError(typeof obj.error === 'string' ? obj.error : 'Discovery error', [token]),
          });
        }
      }
    }
    if (typeof result.rejectedIrrelevant === 'number' && result.rejectedIrrelevant > 0) {
      bridgeRejectedCount += result.rejectedIrrelevant;
    }
    if (result.rejectionCounts && typeof result.rejectionCounts === 'object') {
      searchRejectionCounts.httpError += Number(result.rejectionCounts.httpError) || 0;
      searchRejectionCounts.soft404 += Number(result.rejectionCounts.soft404) || 0;
      searchRejectionCounts.loginWall += Number(result.rejectionCounts.loginWall) || 0;
      searchRejectionCounts.emptyText += Number(result.rejectionCounts.emptyText) || 0;
      searchRejectionCounts.failed += Number(result.rejectionCounts.failed) || 0;
    }
    if (Array.isArray(result.httpOutcomes)) {
      for (const o of result.httpOutcomes.slice(0, 25)) {
        if (searchHttpOutcomes.length < 40) searchHttpOutcomes.push(o);
      }
    }
    if (result.partial === true) bridgePartial = true;

    for (const entry of result.sources as Array<{
      url?: unknown;
      title?: unknown;
      text?: unknown;
      statusCode?: unknown;
      retrievedAt?: unknown;
      provider?: unknown;
      passages?: unknown;
      authors?: unknown;
      year?: unknown;
      venue?: unknown;
      doi?: unknown;
    }>) {
      const valid = typeof entry?.url === 'string' ? reviewURL(entry.url) : null;
      if (!valid || typeof entry?.text !== 'string') continue;
      const pageTitle = typeof entry.title === 'string' ? entry.title.slice(0, 200) : valid;
      const statusCode = typeof entry.statusCode === 'number' ? entry.statusCode : null;
      const pageCheck = classifyFetchedPage({ statusCode, title: pageTitle, text: entry.text });
      if (!pageCheck.ok) {
        if (pageCheck.reason === 'http-error') searchRejectionCounts.httpError += 1;
        else if (pageCheck.reason === 'soft-404') searchRejectionCounts.soft404 += 1;
        else if (pageCheck.reason === 'login-wall') searchRejectionCounts.loginWall += 1;
        else searchRejectionCounts.emptyText += 1;
        if (searchHttpOutcomes.length < 40) {
          searchHttpOutcomes.push({ url: valid, statusCode, outcome: 'rejected', reason: pageCheck.reason });
        }
        continue;
      }
      const canon = canonicalizeResearchUrl(valid) || valid;
      const isExplicit = seenExplicitCanonical.has(canon) || entry.provider === 'explicit-url';
      const prov = typeof entry.provider === 'string' ? entry.provider : isExplicit ? 'explicit-url' : 'crawl4ai';
      providersUsed.add(prov);
      collectedCandidates.push({
        url: valid,
        title: pageTitle,
        text: entry.text.slice(0, DEFAULT_MAX_EXTRACTED_CHARS),
        statusCode,
        provider: prov,
        isExplicitUrl: isExplicit,
        retrievedAt: typeof entry.retrievedAt === 'string' ? entry.retrievedAt.slice(0, 80) : undefined,
        passages: Array.isArray(entry.passages) ? entry.passages.filter((p): p is string => typeof p === 'string').slice(0, 3) : undefined,
        authors: Array.isArray(entry.authors) ? entry.authors.filter((a): a is string => typeof a === 'string') : undefined,
        year: typeof entry.year === 'string' ? entry.year : undefined,
        venue: typeof entry.venue === 'string' ? entry.venue : undefined,
        doi: typeof entry.doi === 'string' ? entry.doi : undefined,
      });
    }

    const preliminary = dedupeAndRankEvidence(collectedCandidates, plan, limit);
    if (preliminary.accepted.length >= Math.min(limit, 2) || discoveryErrors.length > 0) {
      break;
    }
  }

  if (discoveryErrors.length > 0 && collectedCandidates.length === 0 && dedupedExplicit.length === 0) {
    throw new ResearchRetrievalError(
      redactAIError(
        `External web search failed (${discoveryErrors.map(e => e.provider).join(', ')}). No unrelated academic records were substituted. Try pasting direct public HTTPS URLs in Optional source URLs, or retry later.`,
        [token]
      ),
      'search-failed'
    );
  }

  const ranked = dedupeAndRankEvidence(collectedCandidates, plan, dedupedExplicit.length ? MAX_CRAWLER_URLS : limit);
  const totalRejected =
    ranked.rejectedCount +
    bridgeRejectedCount +
    searchRejectionCounts.httpError +
    searchRejectionCounts.soft404 +
    searchRejectionCounts.loginWall +
    searchRejectionCounts.emptyText +
    searchRejectionCounts.failed;
  searchRejectionCounts.irrelevant = ranked.rejectedCount + bridgeRejectedCount;
  searchRejectionCounts.duplicate = ranked.duplicateCount;
  const evidence: ReviewEvidence[] = ranked.accepted.map(item => {
    const extracted = extractStructuredDocument(
      {
        sourceId: item.id,
        url: item.url,
        title: item.title,
        text: item.text,
        retrievedAt: item.retrievedAt,
      },
      { maxExtractedChars: DEFAULT_MAX_EXTRACTED_CHARS }
    );
    return {
      id: item.id,
      url: item.url,
      title: item.title,
      text: extracted.text,
      retrievedAt: item.retrievedAt,
      provider: item.provider,
      passages: item.passages,
      relevanceScore: item.relevanceScore,
      originalChars: extracted.originalChars,
      extractedChars: extracted.extractedChars,
      truncated: extracted.truncated,
      coverageRatio: extracted.coverageRatio,
      partialCoverage: extracted.partialCoverage,
      ...(extracted.partialReason ? { partialReason: extracted.partialReason } : {}),
      sections: extracted.sections.map(s => ({
        id: s.id,
        title: s.title,
        level: s.level,
        startOffset: s.startOffset,
        endOffset: s.endOffset,
        lineStart: s.lineStart,
        lineEnd: s.lineEnd,
      })),
      ...(item.authors ? { authors: item.authors } : {}),
      ...(item.year ? { year: item.year } : {}),
      ...(item.venue ? { venue: item.venue } : {}),
      ...(item.doi ? { doi: item.doi } : {}),
    };
  });

  const partial =
    evidence.length > 0 &&
    (bridgePartial || discoveryErrors.length > 0 || totalRejected > 0);

  const status: ResearchRetrievalMeta['status'] =
    evidence.length === 0
      ? totalRejected > 0
        ? 'rejected-irrelevant'
        : 'empty-results'
      : partial
      ? 'partial-coverage'
      : 'ok';

  const message =
    status === 'rejected-irrelevant'
      ? `Rejected ${totalRejected} irrelevant search result${totalRejected === 1 ? '' : 's'} for "${plan.topic || 'query'}". Insufficient evidence to verify external claims.`
      : status === 'empty-results'
      ? 'External web search returned no usable sources.'
      : status === 'partial-coverage'
      ? `Partial web coverage: kept ${evidence.length} relevant source${evidence.length === 1 ? '' : 's'}${totalRejected ? `, filtered ${totalRejected} irrelevant` : ''}.`
      : `Retrieved ${evidence.length} relevant source${evidence.length === 1 ? '' : 's'} via external search.`;

  return {
    evidence,
    meta: {
      searchMode: 'local-bridge-external',
      inferenceLocality: 'local',
      searchExternal: true,
      status,
      message,
      queriesExecuted: queriesExecuted.length ? queriesExecuted : plan.queries,
      providersUsed: Array.from(providersUsed),
      retrievedCount: collectedCandidates.length + totalRejected,
      acceptedCount: evidence.length,
      rejectedCount: totalRejected,
      duplicateCount: ranked.duplicateCount,
      partial,
      insufficientEvidence: evidence.length === 0,
      intent: plan.intent,
      entities: plan.entities,
      ...(plan.dateRange ? { dateRange: plan.dateRange } : {}),
      rejectionCounts: searchRejectionCounts,
      httpOutcomes: searchHttpOutcomes,
      ...(discoveryErrors.length ? { discoveryErrors } : {}),
    },
  };
}

export async function collectCrawlerEvidence(
  options: { urls: string[]; query?: string; crawler: CrawlerConfig; limit?: number; useSearchEndpoint?: boolean },
  signal: AbortSignal
): Promise<ReviewEvidence[]> {
  const { evidence } = await collectCrawlerEvidenceDetailed(options, signal);
  return evidence;
}

async function callReviewModel(
  config: ReviewConfig,
  systemPrompt: string,
  userPrompt: string,
  signal: AbortSignal
): Promise<string> {
  const key = config.apiKey?.trim() || '';
  const combinedPrompt = systemPrompt ? `${systemPrompt}\n\n${userPrompt}` : userPrompt;
  if (config.provider === 'gemini') {
    const result = await jsonRequest(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,
      { contents: [{ role: 'user', parts: [{ text: combinedPrompt }] }], generationConfig: { maxOutputTokens: 6000 } },
      { 'x-goog-api-key': key },
      signal
    );
    return result.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || '';
  }
  if (config.provider === 'openai') {
    const result = await jsonRequest(
      'https://api.openai.com/v1/responses',
      { model: config.model, input: combinedPrompt, store: false, max_output_tokens: 6000 },
      { Authorization: `Bearer ${key}` },
      signal
    );
    let out = '';
    for (const item of result.output || []) {
      for (const part of item.content || []) {
        if (part.type === 'output_text') out += part.text || '';
      }
    }
    return out;
  }
  if (config.provider === 'claude' || config.provider === 'anthropic') {
    const result = await jsonRequest(
      'https://api.anthropic.com/v1/messages',
      { model: config.model, max_tokens: 6000, messages: [{ role: 'user', content: combinedPrompt }] },
      { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      signal
    );
    return (result.content || []).filter((p: { type?: string }) => p.type === 'text').map((p: { text?: string }) => p.text || '').join('');
  }
  if (config.provider === 'openrouter') {
    const result = await jsonRequest(
      'https://openrouter.ai/api/v1/chat/completions',
      { model: config.model, messages: systemPrompt ? [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }] : [{ role: 'user', content: userPrompt }], max_tokens: 6000 },
      { Authorization: `Bearer ${key}`, 'X-Title': 'Vezquill' },
      signal
    );
    return result.choices?.[0]?.message?.content || '';
  }
  const provider = config.provider as 'lmstudio' | 'ollama';
  const base = localAIBase(provider, config.baseUrl);
  const result = await jsonRequest(
    base + (provider === 'ollama' ? '/api/chat' : '/chat/completions'),
    {
      model: config.model,
      messages: systemPrompt ? [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }] : [{ role: 'user', content: userPrompt }],
      ...(provider === 'ollama' ? { stream: false, options: { temperature: 0.2 } } : { temperature: 0.2, max_tokens: 6000 }),
    },
    {},
    signal
  );
  return provider === 'ollama' ? result.message?.content || '' : result.choices?.[0]?.message?.content || '';
}

export async function runReview(
  config: ReviewConfig,
  sources: ReviewSource[],
  web: boolean,
  urls: string[],
  crawler: CrawlerConfig,
  signal: AbortSignal,
  searchQuery?: string
): Promise<ReviewReport> {
  const local = config.provider === 'lmstudio' || config.provider === 'ollama';
  let evidence: ReviewEvidence[] = [];
  let used = false;
  let researchMeta: ResearchRetrievalMeta | undefined;

  if (local && web) {
    const headingHint = !urls.length && !searchQuery?.trim() ? extractSourceTopicHint(sources.map(s => s.text).join('\n')) : '';
    if (!urls.length && !searchQuery?.trim() && !headingHint) {
      throw new Error('Provide source URLs or a non-empty LaTeX draft for query-driven retrieval.');
    }
    const detailed = await collectCrawlerEvidenceDetailed(
      {
        urls,
        query: searchQuery?.trim() || undefined,
        sourceTitleOrHeading: headingHint || undefined,
        crawler,
        limit: 8,
      },
      signal
    );
    evidence = detailed.evidence;
    researchMeta = detailed.meta;
    used = true;
  } else if (!web) {
    researchMeta = {
      searchMode: 'none',
      inferenceLocality: local ? 'local' : 'cloud',
      searchExternal: false,
      status: 'disabled',
      message: 'Web research disabled; source-only review.',
      queriesExecuted: [],
      providersUsed: [],
      retrievedCount: 0,
      acceptedCount: 0,
      rejectedCount: 0,
      duplicateCount: 0,
      partial: false,
      insufficientEvidence: false,
    };
  }

  let coverageSummary: ReviewCoverageSummary | undefined;
  let promptEvidence = evidence;

  if (evidence.length > 0) {
    const sourcesChars = sources.reduce((sum, s) => sum + s.text.length, 0);
    const evidenceChars = evidence.reduce((sum, e) => sum + (e.text?.length || 0), 0);
    const budget = calculateContextBudget({
      provider: config.provider,
      model: config.model,
      modelMetadata: config.modelMetadata,
      questionText: searchQuery || extractSourceTopicHint(sources.map(s => s.text).join('\n')),
      historyChars: sourcesChars,
      simulatedContextTokens: config.simulatedContextTokens,
    });
    const hasTruncatedSource = evidence.some(e => e.partialCoverage);
    if (!budget.fitsWithoutChunking(evidenceChars)) {
      const docs: ExtractedDocument[] = evidence.map(e =>
        extractStructuredDocument({
          sourceId: e.id,
          url: e.url,
          title: e.title,
          text: e.text || '',
          retrievedAt: e.retrievedAt,
          originalLength: e.originalChars,
          truncated: e.truncated,
        })
      );
      const reviewQuestion = searchQuery?.trim() || `Verify claims and citations for: ${extractSourceTopicHint(sources.map(s => s.text).join('\n'))}`;
      const res = await runBoundedResearchPipeline({
        question: reviewQuestion,
        documents: docs,
        provider: config.provider,
        model: config.model,
        modelMetadata: config.modelMetadata,
        mode: config.workerMode ?? 'auto',
        simulatedContextTokens: config.simulatedContextTokens,
        historyChars: sourcesChars,
        signal,
        callModel: req => callReviewModel(config, req.systemPrompt, req.userPrompt, req.signal),
      });
      coverageSummary = {
        coveragePercent: res.coverage.coveragePercent,
        partialCoverage: res.coverage.partialCoverage,
        partialReasons: res.coverage.partialReasons,
        processedChunks: res.coverage.processedChunks,
        totalChunks: res.coverage.totalChunks,
        failedChunks: res.coverage.failedChunks,
        skippedChunks: res.coverage.skippedChunks,
      };
      const bySource = new Map<string, string[]>();
      for (const f of res.findings) {
        const list = bySource.get(f.sourceId) || [];
        list.push(`${f.claim}${f.evidenceQuote ? ` ("${f.evidenceQuote}")` : ''}`);
        bySource.set(f.sourceId, list);
      }
      promptEvidence = evidence.map(item => ({
        ...item,
        text: bySource.get(item.id)?.join('\n') || res.answer.slice(0, 2000),
      }));
    } else if (hasTruncatedSource) {
      const partialReasons = evidence.filter(e => e.partialReason).map(e => `${e.id}: ${e.partialReason}`);
      coverageSummary = {
        coveragePercent: Math.round((evidence.reduce((s, e) => s + (e.coverageRatio ?? 1), 0) / evidence.length) * 100),
        partialCoverage: true,
        partialReasons,
        processedChunks: evidence.length,
        totalChunks: evidence.length,
        failedChunks: 0,
        skippedChunks: 0,
      };
    }
  }

  const prompt = reviewPrompt(sources, promptEvidence, web);
  const key = config.apiKey?.trim() || '';
  let text = '';
  const nativeQueries: string[] = [];

  const addSource = (url: unknown, title: unknown, srcProvider: string) => {
    if (typeof url !== 'string') return;
    const valid = reviewURL(url);
    const canon = valid ? canonicalizeResearchUrl(valid) || valid : null;
    if (!valid || !canon || evidence.some(entry => (canonicalizeResearchUrl(entry.url) || entry.url) === canon) || evidence.length >= 30) {
      return;
    }
    evidence.push({
      id: `S${evidence.length + 1}`,
      url: valid,
      title: typeof title === 'string' && title.trim() ? title.slice(0, 200) : valid,
      provider: srcProvider,
      retrievedAt: new Date().toISOString(),
    });
  };

  try {
    if (config.provider === 'gemini') {
      const result = await jsonRequest(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,
        {
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: 6000 },
          ...(web ? { tools: [{ google_search: {} }] } : {}),
        },
        { 'x-goog-api-key': key },
        signal
      );
      const candidate = result.candidates?.[0];
      text = candidate?.content?.parts?.map((part: { text?: string }) => part.text || '').join('') || '';
      if (web) {
        for (const chunk of candidate?.groundingMetadata?.groundingChunks || []) {
          addSource(chunk.web?.uri, chunk.web?.title, 'gemini-search');
        }
        if (Array.isArray(candidate?.groundingMetadata?.webSearchQueries)) {
          for (const q of candidate.groundingMetadata.webSearchQueries) {
            if (typeof q === 'string' && q.trim()) nativeQueries.push(q.trim());
          }
        }
        used = Boolean(nativeQueries.length || evidence.length);
      }
    } else if (config.provider === 'openai') {
      const result = await jsonRequest(
        'https://api.openai.com/v1/responses',
        {
          model: config.model,
          input: prompt,
          store: false,
          max_output_tokens: 6000,
          ...(web ? { tools: [{ type: 'web_search' }], max_tool_calls: 3 } : {}),
        },
        { Authorization: `Bearer ${key}` },
        signal
      );
      for (const item of result.output || []) {
        if (web && item.type === 'web_search_call' && item.status === 'completed') used = true;
        for (const part of item.content || []) {
          if (part.type === 'output_text') {
            text += part.text || '';
            if (web) {
              for (const annotation of part.annotations || []) {
                if (annotation.type === 'url_citation') addSource(annotation.url, annotation.title, 'openai-search');
              }
            }
          }
        }
      }
    } else if (config.provider === 'claude' || config.provider === 'anthropic') {
      const result = await jsonRequest(
        'https://api.anthropic.com/v1/messages',
        {
          model: config.model,
          max_tokens: 6000,
          messages: [{ role: 'user', content: prompt }],
          ...(web ? { tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }] } : {}),
        },
        { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        signal
      );
      for (const part of result.content || []) {
        if (part.type === 'text') {
          text += part.text || '';
          if (web) {
            for (const citation of part.citations || []) addSource(citation.url, citation.title, 'claude-search');
          }
        }
        if (web && part.type === 'web_search_tool_result' && Array.isArray(part.content)) {
          for (const source of part.content) {
            if (source.type === 'web_search_result') {
              used = true;
              addSource(source.url, source.title, 'claude-search');
            }
          }
        }
      }
    } else if (config.provider === 'openrouter') {
      const result = await jsonRequest(
        'https://openrouter.ai/api/v1/chat/completions',
        {
          model: config.model,
          messages: [{ role: 'user', content: prompt }],
          ...(web ? { plugins: [{ id: 'web', max_results: 5 }] } : {}),
          max_tokens: 6000,
        },
        { Authorization: `Bearer ${key}`, 'X-Title': 'Vezquill' },
        signal
      );
      const message = result.choices?.[0]?.message;
      text = message?.content || '';
      if (web && Array.isArray(message?.annotations)) {
        for (const ann of message.annotations) {
          if (ann?.type === 'url_citation' && ann.url_citation?.url) {
            used = true;
            addSource(ann.url_citation.url, ann.url_citation.title, 'openrouter-web');
          }
        }
      }
    } else if (local) {
      const provider = config.provider as 'lmstudio' | 'ollama';
      const base = localAIBase(provider, config.baseUrl);
      const result = await jsonRequest(
        base + (provider === 'ollama' ? '/api/chat' : '/chat/completions'),
        {
          model: config.model,
          messages: [{ role: 'user', content: prompt }],
          ...(provider === 'ollama' ? { stream: false, options: { temperature: 0.2 } } : { temperature: 0.2, max_tokens: 6000 }),
        },
        {},
        signal
      );
      text = provider === 'ollama' ? result.message?.content || '' : result.choices?.[0]?.message?.content || '';
    } else {
      throw new Error('Unsupported review provider.');
    }
  } catch (err) {
    throw new Error(redactAIError((err as Error).message || 'Review request failed.', [key, config.apiKey || '', crawler.token || '']));
  }

  if (!local && web) {
    researchMeta = {
      searchMode: 'cloud-native',
      inferenceLocality: 'cloud',
      searchExternal: true,
      status: evidence.length ? 'ok' : 'empty-results',
      message: evidence.length
        ? `Cloud native search retrieved ${evidence.length} source${evidence.length === 1 ? '' : 's'}.`
        : 'Cloud native search returned no recorded citation URLs.',
      queriesExecuted: nativeQueries,
      providersUsed: [`${config.provider}-search`],
      retrievedCount: evidence.length,
      acceptedCount: evidence.length,
      rejectedCount: 0,
      duplicateCount: 0,
      partial: false,
      insufficientEvidence: evidence.length === 0,
    };
  }

  const report = parseReview(text, sources, evidence, config.provider, used, coverageSummary);
  const bibtex = report.evidence.length ? buildReviewedBibtex(report.evidence) : undefined;
  return {
    ...report,
    ...(researchMeta ? { researchMeta } : {}),
    ...(bibtex ? { bibtex: { text: bibtex.text, valid: bibtex.valid, issues: bibtex.issues } } : {}),
  };
}
