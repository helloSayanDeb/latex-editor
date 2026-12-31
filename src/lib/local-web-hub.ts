import { serverFetch } from './ai-providers';
import { reviewURL, type ReviewEvidence } from './paper-review';
import { readRequestText } from './request-limits';
import { isBlockedPrivateHost, safeExternalUrl } from './security';
import {
  extractCoreEntityQuery,
  shortenQueryFallback,
  type HubProviderId,
} from './research-router-prompt';

export const MAX_SOURCE_URLS = 50;
const HUB_USER_AGENT = 'Vezquill-Research/2.0 (https://github.com/helloSayanDeb/latex-editor)';
const CACHE_TTL_MS = 10 * 60 * 1000;
const NEGATIVE_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 128;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const fetchCache = new Map<string, CacheEntry<ReviewEvidence[]>>();

export function clearLocalWebHubCache(): void {
  fetchCache.clear();
}

function getCached(key: string): ReviewEvidence[] | null {
  const hit = fetchCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    fetchCache.delete(key);
    return null;
  }
  return hit.value.map(item => ({ ...item }));
}

function setCached(key: string, value: ReviewEvidence[], ttlMs = CACHE_TTL_MS): void {
  if (fetchCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = fetchCache.keys().next().value;
    if (oldestKey !== undefined) fetchCache.delete(oldestKey);
  }
  fetchCache.set(key, { expiresAt: Date.now() + ttlMs, value: value.map(item => ({ ...item })) });
}

/**
 * Splits newline-separated AND comma-separated URLs while keeping commas inside valid URLs intact.
 */
export function parseSourceUrlList(raw: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const parts = raw.split(/[\r\n]+|,(?=\s*(?:https?:\/\/|$))/i);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const trimmed = part.trim().replace(/^,+|,+$/g, '').trim();
    if (!trimmed) continue;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

export interface LocalWebHubAdvancedConfig {
  searxngUrl?: string;
  braveApiKey?: string;
  tavilyApiKey?: string;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeEvidence(input: {
  url: string;
  title: string;
  text: string;
  provider: HubProviderId | string;
  authors?: string[];
  year?: string;
  doi?: string;
}): ReviewEvidence | null {
  const safeUrl = safeExternalUrl(input.url);
  if (!safeUrl || !input.text.trim()) return null;
  const text = input.text.trim().slice(0, 6000);
  return {
    id: '',
    url: safeUrl,
    title: (input.title || safeUrl).trim().slice(0, 220),
    text,
    provider: String(input.provider),
    retrievedAt: new Date().toISOString(),
    passages: [text.slice(0, 320)],
    ...(input.authors?.length ? { authors: input.authors.slice(0, 8) } : {}),
    ...(input.year ? { year: input.year } : {}),
    ...(input.doi ? { doi: input.doi } : {}),
  };
}

async function safeGetJson(url: string, headers: Record<string, string>, signal: AbortSignal): Promise<unknown> {
  const res = await serverFetch(url, {
    method: 'GET',
    redirect: 'follow',
    signal,
    headers: { Accept: 'application/json', 'User-Agent': HUB_USER_AGENT, ...headers },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await readRequestText(res, 512 * 1024);
  return JSON.parse(text) as unknown;
}

async function fetchWikipedia(query: string, signal: AbortSignal): Promise<ReviewEvidence[]> {
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=3&format=json`;
  const data = (await safeGetJson(searchUrl, {}, signal)) as {
    query?: { search?: Array<{ title?: string; snippet?: string }> };
  };
  const hits = (data.query?.search || []).slice(0, 3);
  const out: ReviewEvidence[] = [];
  for (const hit of hits) {
    if (!hit.title) continue;
    try {
      const sumUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`;
      const sum = (await safeGetJson(sumUrl, {}, signal)) as {
        title?: string;
        extract?: string;
        description?: string;
        content_urls?: { desktop?: { page?: string } };
      };
      const pageUrl = sum.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`;
      const body = [sum.description, sum.extract].filter(Boolean).join(' — ');
      const ev = makeEvidence({ url: pageUrl, title: sum.title || hit.title, text: body, provider: 'wikipedia' });
      if (ev) out.push(ev);
    } catch {
      const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`;
      const snippet = decodeXmlEntities(hit.snippet || '');
      const ev = makeEvidence({ url: pageUrl, title: hit.title, text: snippet, provider: 'wikipedia' });
      if (ev) out.push(ev);
    }
  }
  return out;
}

async function fetchWikidata(query: string, signal: AbortSignal): Promise<ReviewEvidence[]> {
  const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(query)}&language=en&limit=3&format=json`;
  const data = (await safeGetJson(url, {}, signal)) as {
    search?: Array<{ id?: string; label?: string; description?: string; concepturi?: string }>;
  };
  const out: ReviewEvidence[] = [];
  for (const item of data.search || []) {
    if (!item.id || !item.label) continue;
    const text = `${item.label} (${item.id}): ${item.description || 'Structured Wikidata entity.'}`;
    const ev = makeEvidence({
      url: item.concepturi?.replace(/^http:\/\//, 'https://') || `https://www.wikidata.org/wiki/${item.id}`,
      title: `${item.label} — Wikidata (${item.id})`,
      text,
      provider: 'wikidata',
    });
    if (ev) out.push(ev);
  }
  return out;
}

function reconstructOpenAlexAbstract(index?: Record<string, number[]>): string {
  if (!index || typeof index !== 'object') return '';
  const words: string[] = [];
  for (const [word, positions] of Object.entries(index)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (Number.isInteger(pos) && pos >= 0 && pos < 600) words[pos] = word;
    }
  }
  return words.filter(Boolean).join(' ').slice(0, 1200);
}

async function fetchOpenAlex(query: string, signal: AbortSignal): Promise<ReviewEvidence[]> {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per_page=3&mailto=vezquill@users.noreply.github.com`;
  const data = (await safeGetJson(url, {}, signal)) as {
    results?: Array<{
      id?: string;
      doi?: string;
      title?: string;
      publication_year?: number;
      cited_by_count?: number;
      authorships?: Array<{ author?: { display_name?: string } }>;
      abstract_inverted_index?: Record<string, number[]>;
      primary_location?: { landing_page_url?: string };
    }>;
  };
  const out: ReviewEvidence[] = [];
  for (const item of data.results || []) {
    if (!item.title) continue;
    const authors = (item.authorships || []).map(a => a.author?.display_name || '').filter(Boolean).slice(0, 6);
    const abstract = reconstructOpenAlexAbstract(item.abstract_inverted_index);
    const text = [
      `Authors: ${authors.join(', ') || 'Unknown'}${item.publication_year ? ` (${item.publication_year})` : ''}`,
      typeof item.cited_by_count === 'number' ? `Citations: ${item.cited_by_count}` : '',
      item.doi ? `DOI: ${item.doi}` : '',
      abstract || 'Scholarly work indexed in OpenAlex.',
    ].filter(Boolean).join('. ');
    const targetUrl = item.primary_location?.landing_page_url || item.doi || item.id || '';
    const ev = makeEvidence({
      url: targetUrl,
      title: item.title,
      text,
      provider: 'openalex',
      authors,
      year: item.publication_year ? String(item.publication_year) : undefined,
      doi: item.doi?.replace(/^https?:\/\/doi\.org\//i, ''),
    });
    if (ev) out.push(ev);
  }
  return out;
}

async function fetchPubMed(query: string, signal: AbortSignal): Promise<ReviewEvidence[]> {
  const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(query)}&retmax=3&retmode=json`;
  const searchData = (await safeGetJson(searchUrl, {}, signal)) as { esearchresult?: { idlist?: string[] } };
  const ids = (searchData.esearchresult?.idlist || []).slice(0, 3);
  if (!ids.length) return [];
  const sumUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(',')}&retmode=json`;
  const sumData = (await safeGetJson(sumUrl, {}, signal)) as {
    result?: Record<string, { uid?: string; title?: string; pubdate?: string; fulljournalname?: string; authors?: Array<{ name?: string }>; articleids?: Array<{ idtype?: string; value?: string }> }>;
  };
  const out: ReviewEvidence[] = [];
  for (const id of ids) {
    const rec = sumData.result?.[id];
    if (!rec?.title) continue;
    const authors = (rec.authors || []).map(a => a.name || '').filter(Boolean).slice(0, 6);
    const doi = rec.articleids?.find(a => a.idtype === 'doi')?.value;
    const text = [
      rec.fulljournalname ? `Journal: ${rec.fulljournalname}` : '',
      rec.pubdate ? `Published: ${rec.pubdate}` : '',
      authors.length ? `Authors: ${authors.join(', ')}` : '',
      doi ? `DOI: ${doi}` : '',
    ].filter(Boolean).join('. ');
    const ev = makeEvidence({
      url: `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(id)}/`,
      title: rec.title,
      text: text || rec.title,
      provider: 'pubmed',
      authors,
      year: rec.pubdate?.slice(0, 4),
      doi,
    });
    if (ev) out.push(ev);
  }
  return out;
}

async function fetchEuropePMC(query: string, signal: AbortSignal): Promise<ReviewEvidence[]> {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&pageSize=3&format=json`;
  const data = (await safeGetJson(url, {}, signal)) as {
    resultList?: { result?: Array<{ id?: string; source?: string; title?: string; authorString?: string; pubYear?: string; doi?: string; abstractText?: string; journalTitle?: string }> };
  };
  const out: ReviewEvidence[] = [];
  for (const item of data.resultList?.result || []) {
    if (!item.title) continue;
    const abstract = decodeXmlEntities(item.abstractText || '').slice(0, 1100);
    const text = [
      item.authorString ? `Authors: ${item.authorString}` : '',
      item.journalTitle ? `Journal: ${item.journalTitle}` : '',
      item.pubYear ? `Year: ${item.pubYear}` : '',
      item.doi ? `DOI: ${item.doi}` : '',
      abstract,
    ].filter(Boolean).join('. ');
    const pageUrl = item.doi
      ? `https://doi.org/${encodeURIComponent(item.doi)}`
      : `https://europepmc.org/article/${encodeURIComponent(item.source || 'MED')}/${encodeURIComponent(item.id || '')}`;
    const ev = makeEvidence({
      url: pageUrl,
      title: decodeXmlEntities(item.title),
      text: text || item.title,
      provider: 'europe_pmc',
      year: item.pubYear,
      doi: item.doi,
    });
    if (ev) out.push(ev);
  }
  return out;
}

async function fetchOpenLibrary(query: string, signal: AbortSignal): Promise<ReviewEvidence[]> {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=3`;
  const data = (await safeGetJson(url, {}, signal)) as {
    docs?: Array<{ key?: string; title?: string; author_name?: string[]; first_publish_year?: number; isbn?: string[]; publisher?: string[] }>;
  };
  const out: ReviewEvidence[] = [];
  for (const doc of data.docs || []) {
    if (!doc.title || !doc.key) continue;
    const text = [
      doc.author_name?.length ? `Authors: ${doc.author_name.slice(0, 5).join(', ')}` : '',
      doc.first_publish_year ? `First published: ${doc.first_publish_year}` : '',
      doc.publisher?.length ? `Publisher: ${doc.publisher[0]}` : '',
      doc.isbn?.length ? `ISBN: ${doc.isbn[0]}` : '',
    ].filter(Boolean).join('. ');
    const ev = makeEvidence({
      url: `https://openlibrary.org${doc.key}`,
      title: doc.title,
      text: text || doc.title,
      provider: 'open_library',
      authors: doc.author_name?.slice(0, 5),
      year: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
    });
    if (ev) out.push(ev);
  }
  return out;
}

async function fetchGDELT(query: string, signal: AbortSignal): Promise<ReviewEvidence[]> {
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(query)}&mode=ArtList&maxrecords=4&format=json&sort=HybridRel`;
  const data = (await safeGetJson(url, {}, signal)) as {
    articles?: Array<{ url?: string; title?: string; seendate?: string; domain?: string; sourcecountry?: string }>;
  };
  const out: ReviewEvidence[] = [];
  for (const art of data.articles || []) {
    if (!art.url || !art.title) continue;
    const dateStr = art.seendate ? `${art.seendate.slice(0, 4)}-${art.seendate.slice(4, 6)}-${art.seendate.slice(6, 8)}` : '';
    const text = `${art.title}${art.domain ? ` (${art.domain})` : ''}${dateStr ? ` — ${dateStr}` : ''}`;
    const ev = makeEvidence({ url: art.url, title: art.title, text, provider: 'gdelt', year: dateStr.slice(0, 4) || undefined });
    if (ev) out.push(ev);
  }
  return out;
}

async function fetchGoogleNewsRSS(query: string, signal: AbortSignal): Promise<ReviewEvidence[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const res = await serverFetch(url, {
    method: 'GET',
    redirect: 'follow',
    signal,
    headers: { Accept: 'application/rss+xml, application/xml, text/xml', 'User-Agent': HUB_USER_AGENT },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await readRequestText(res, 512 * 1024);
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  const out: ReviewEvidence[] = [];
  let match: RegExpExecArray | null;
  while ((match = itemRe.exec(xml)) && out.length < 4) {
    const block = match[1];
    const title = decodeXmlEntities((/<title>([\s\S]*?)<\/title>/i.exec(block)?.[1] || ''));
    const link = decodeXmlEntities((/<link>([\s\S]*?)<\/link>/i.exec(block)?.[1] || ''));
    const pubDate = decodeXmlEntities((/<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block)?.[1] || ''));
    const source = decodeXmlEntities((/<source[^>]*>([\s\S]*?)<\/source>/i.exec(block)?.[1] || ''));
    if (!title || !link) continue;
    const text = [title, source ? `Source: ${source}` : '', pubDate ? `Published: ${pubDate}` : ''].filter(Boolean).join('. ');
    const ev = makeEvidence({ url: link, title, text, provider: 'google_news_rss' });
    if (ev) out.push(ev);
  }
  return out;
}

async function fetchHackerNews(query: string, signal: AbortSignal): Promise<ReviewEvidence[]> {
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=3`;
  const data = (await safeGetJson(url, {}, signal)) as {
    hits?: Array<{ objectID?: string; title?: string; url?: string; author?: string; created_at?: string; points?: number; num_comments?: number }>;
  };
  const out: ReviewEvidence[] = [];
  for (const hit of data.hits || []) {
    if (!hit.title) continue;
    const link = hit.url || (hit.objectID ? `https://news.ycombinator.com/item?id=${hit.objectID}` : '');
    const text = [
      hit.title,
      hit.created_at ? `Date: ${hit.created_at.slice(0, 10)}` : '',
      typeof hit.points === 'number' ? `Points: ${hit.points}` : '',
      typeof hit.num_comments === 'number' ? `Comments: ${hit.num_comments}` : '',
    ].filter(Boolean).join('. ');
    const ev = makeEvidence({ url: link, title: hit.title, text, provider: 'hacker_news', year: hit.created_at?.slice(0, 4) });
    if (ev) out.push(ev);
  }
  return out;
}

async function fetchStackExchange(query: string, signal: AbortSignal): Promise<ReviewEvidence[]> {
  const url = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&pagesize=3&q=${encodeURIComponent(query)}&site=stackoverflow`;
  const data = (await safeGetJson(url, {}, signal)) as {
    items?: Array<{ title?: string; link?: string; score?: number; answer_count?: number; is_answered?: boolean; tags?: string[] }>;
  };
  const out: ReviewEvidence[] = [];
  for (const item of data.items || []) {
    if (!item.title || !item.link) continue;
    const text = [
      decodeXmlEntities(item.title),
      item.tags?.length ? `Tags: ${item.tags.slice(0, 5).join(', ')}` : '',
      `Score: ${item.score ?? 0}, Answers: ${item.answer_count ?? 0}${item.is_answered ? ' (answered)' : ''}`,
    ].filter(Boolean).join('. ');
    const ev = makeEvidence({ url: item.link, title: decodeXmlEntities(item.title), text, provider: 'stack_exchange' });
    if (ev) out.push(ev);
  }
  return out;
}

async function fetchCustomSearXNG(baseUrl: string, query: string, signal: AbortSignal): Promise<ReviewEvidence[]> {
  let parsed: URL;
  try { parsed = new URL(baseUrl.trim()); } catch { return []; }
  const isLoopback = ['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname.toLowerCase());
  if (!['http:', 'https:'].includes(parsed.protocol)) return [];
  if (!isLoopback && (parsed.protocol !== 'https:' || isBlockedPrivateHost(parsed.hostname.toLowerCase()))) return [];
  parsed.pathname = '/search';
  parsed.search = `q=${encodeURIComponent(query)}&format=json`;
  const data = (await safeGetJson(parsed.toString(), {}, signal)) as {
    results?: Array<{ url?: string; title?: string; content?: string }>;
  };
  const out: ReviewEvidence[] = [];
  for (const item of (data.results || []).slice(0, 5)) {
    if (!item.url || !item.title) continue;
    const ev = makeEvidence({ url: item.url, title: item.title, text: item.content || item.title, provider: 'searxng' });
    if (ev) out.push(ev);
  }
  return out;
}

async function fetchBraveSearch(apiKey: string, query: string, signal: AbortSignal): Promise<ReviewEvidence[]> {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5`;
  const data = (await safeGetJson(url, { 'X-Subscription-Token': apiKey.trim() }, signal)) as {
    web?: { results?: Array<{ url?: string; title?: string; description?: string }> };
  };
  const out: ReviewEvidence[] = [];
  for (const item of data.web?.results || []) {
    if (!item.url || !item.title) continue;
    const ev = makeEvidence({ url: item.url, title: item.title, text: decodeXmlEntities(item.description || item.title), provider: 'brave' });
    if (ev) out.push(ev);
  }
  return out;
}

async function fetchTavilySearch(apiKey: string, query: string, signal: AbortSignal): Promise<ReviewEvidence[]> {
  const res = await serverFetch('https://api.tavily.com/search', {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: { 'Content-Type': 'application/json', 'User-Agent': HUB_USER_AGENT },
    body: JSON.stringify({ api_key: apiKey.trim(), query, max_results: 5, include_answer: false }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = JSON.parse(await readRequestText(res, 512 * 1024)) as {
    results?: Array<{ url?: string; title?: string; content?: string }>;
  };
  const out: ReviewEvidence[] = [];
  for (const item of data.results || []) {
    if (!item.url || !item.title) continue;
    const ev = makeEvidence({ url: item.url, title: item.title, text: item.content || item.title, provider: 'tavily' });
    if (ev) out.push(ev);
  }
  return out;
}

export interface HubFetchResult {
  evidence: ReviewEvidence[];
  providersUsed: string[];
  errors: Array<{ provider: string; error: string }>;
  cacheHits: number;
  discoveredUrls: string[];
}

/**
 * Hits every requested free keyless API (and optional Advanced SearXNG/Brave/Tavily) simultaneously,
 * with a bounded 10-minute in-memory TTL cache for instant follow-up questions.
 */
export async function fetchLocalWebHubEvidence(
  query: string,
  providers: readonly HubProviderId[],
  advanced: LocalWebHubAdvancedConfig | undefined,
  signal: AbortSignal
): Promise<HubFetchResult> {
  const cleanQuery = query.trim().slice(0, 220);
  if (!cleanQuery) return { evidence: [], providersUsed: [], errors: [], cacheHits: 0, discoveredUrls: [] };

  const active = providers.filter(p => !['crawl4ai', 'duckduckgo', 'arxiv', 'crossref'].includes(p));
  const providersUsed: string[] = [];
  const errors: Array<{ provider: string; error: string }> = [];
  let cacheHits = 0;

  const runProviderOnce = async (provider: HubProviderId, q: string, callSignal: AbortSignal): Promise<ReviewEvidence[]> => {
    if (provider === 'wikipedia') return fetchWikipedia(q, callSignal);
    if (provider === 'wikidata') return fetchWikidata(extractCoreEntityQuery(q), callSignal);
    if (provider === 'openalex') return fetchOpenAlex(q, callSignal);
    if (provider === 'pubmed') return fetchPubMed(q, callSignal);
    if (provider === 'europe_pmc') return fetchEuropePMC(q, callSignal);
    if (provider === 'open_library') return fetchOpenLibrary(q, callSignal);
    if (provider === 'gdelt') return fetchGDELT(q, callSignal);
    if (provider === 'google_news_rss') return fetchGoogleNewsRSS(q, callSignal);
    if (provider === 'hacker_news') return fetchHackerNews(q, callSignal);
    if (provider === 'stack_exchange') return fetchStackExchange(q, callSignal);
    if (provider === 'searxng' && advanced?.searxngUrl?.trim()) return fetchCustomSearXNG(advanced.searxngUrl, q, callSignal);
    if (provider === 'brave' && advanced?.braveApiKey?.trim()) return fetchBraveSearch(advanced.braveApiKey, q, callSignal);
    if (provider === 'tavily' && advanced?.tavilyApiKey?.trim()) return fetchTavilySearch(advanced.tavilyApiKey, q, callSignal);
    return [];
  };

  const fallbackQuery = shortenQueryFallback(cleanQuery);

  const tasks = active.map(async (provider): Promise<{ provider: string; items: ReviewEvidence[]; fromCache: boolean }> => {
    const cacheKey = `${provider}:${cleanQuery.toLowerCase()}`;
    const cached = getCached(cacheKey);
    if (cached !== null) return { provider, items: cached, fromCache: true };

    const perCallController = new AbortController();
    const timeoutMs = provider === 'gdelt' ? 3500 : 9000;
    const timer = setTimeout(() => perCallController.abort(), timeoutMs);
    const onParentAbort = () => perCallController.abort();
    if (signal.aborted) perCallController.abort();
    else signal.addEventListener('abort', onParentAbort, { once: true });
    try {
      let items = await runProviderOnce(provider, cleanQuery, perCallController.signal);
      if (!items.length && fallbackQuery && provider !== 'wikidata' && !perCallController.signal.aborted) {
        items = await runProviderOnce(provider, fallbackQuery, perCallController.signal);
      }
      setCached(cacheKey, items, items.length ? CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS);
      return { provider, items, fromCache: false };
    } catch (err) {
      if (provider === 'gdelt' || /abort|timed?\s*out/i.test((err as Error)?.message || '')) {
        setCached(cacheKey, [], NEGATIVE_CACHE_TTL_MS);
      }
      throw err;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onParentAbort);
    }
  });

  const settled = await Promise.allSettled(tasks);
  const seenUrls = new Set<string>();
  const evidence: ReviewEvidence[] = [];
  const discoveredUrls: string[] = [];

  for (let i = 0; i < settled.length; i += 1) {
    const res = settled[i];
    const provider = active[i];
    if (res.status === 'fulfilled') {
      if (res.value.fromCache) cacheHits += 1;
      if (res.value.items.length) {
        if (!providersUsed.includes(provider)) providersUsed.push(provider);
        for (const item of res.value.items) {
          if (seenUrls.has(item.url)) continue;
          seenUrls.add(item.url);
          evidence.push(item);
          if (reviewURL(item.url) && discoveredUrls.length < 10) {
            discoveredUrls.push(item.url);
          }
        }
      }
    } else {
      errors.push({ provider, error: (res.reason as Error)?.message || 'Lookup failed' });
    }
  }

  return { evidence, providersUsed, errors, cacheHits, discoveredUrls };
}
