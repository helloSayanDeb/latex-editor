import {lookup} from 'node:dns/promises';
import {isBlockedIpAddress} from './security';
import { localAIBase } from './local-ai';
import { redactAIError, serverFetch } from './ai-providers';
import { readRequestText } from './request-limits';
import { reviewURL, reviewPrompt, parseReview, type ReviewSource, type ReviewEvidence, type ReviewProvider } from './paper-review';
export type ReviewConfig = { provider: ReviewProvider; model: string; apiKey?: string; baseUrl?: string };
export type CrawlerConfig = { endpoint?: string; token?: string };
export const MAX_CRAWLER_URLS = 20;

export function crawlerBase(input?: string) {
  const url=new URL(input || 'http://127.0.0.1:8769');
  if(!['http:','https:'].includes(url.protocol)||!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||url.username||url.password||url.search||url.hash||!['','/'].includes(url.pathname)) throw new Error('Use a loopback crawler address, for example http://127.0.0.1:8769.');
  const selfPort = process.env.VEZQUILL_PORT || process.env.PORT || '2303';
  const effectivePort = url.port || (url.protocol === 'https:' ? '443' : '80');
  if (effectivePort === selfPort) throw new Error('Crawler endpoint cannot target Vezquill itself.');
  if(url.hostname==='localhost') url.hostname='127.0.0.1';
  return url.origin;
}
class HttpStatusError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function jsonRequest(url: string, body: object | undefined, headers: Record<string,string>, signal: AbortSignal) {
  const response=await serverFetch(url,{method:body?'POST':'GET',redirect:'error',signal,headers:{'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});
  const text=await readRequestText(response,2*1024*1024);
  let data; try {data=JSON.parse(text);} catch {throw new HttpStatusError(`Server returned ${response.status} without valid JSON.`, response.status);}
  if(!response.ok) throw new HttpStatusError(String(data.error?.message||data.error||data.detail||`Server returned ${response.status}.`).slice(0,1600), response.status);
  return data;
}

export async function checkCrawler(config: CrawlerConfig, signal: AbortSignal) {
  if(!config.token?.trim()) throw new Error('A crawler access token is required. Start the bridge or Crawl4AI container and configure its token.');
  const result=await jsonRequest(crawlerBase(config.endpoint)+'/health',undefined,{Authorization:`Bearer ${config.token}`},signal);
  if(result && result.ok === true) {
    return {ok:true,ready:result.ready===true,mode:'bridge' as const};
  }
  const status = typeof result?.status === 'string' ? result.status.toLowerCase() : '';
  if(status === 'ok' || status === 'healthy' || status === 'ready') {
    return {ok:true,ready:true,mode:'official' as const};
  }
  throw new Error('Crawler health check failed. Run setup verification or check the local Crawl4AI service.');
}

function stripTexForQuery(sourceText: string): string {
  const noComments = sourceText.replace(/^\s*%.*$/gm, ' ');
  const titleMatch = noComments.match(/\\title(?:\[[^\]]*\])?\{([^}]{3,180})\}/);
  const sectionMatch = noComments.match(/\\(?:sub)*section\*?(?:\[[^\]]*\])?\{([^}]{3,120})\}/);
  const raw = [titleMatch?.[1], sectionMatch?.[1]].filter(Boolean).join(' ').trim() || noComments;
  return raw
    .replace(/\\[a-zA-Z@]+\*?(?:\[[^\]]*\])?/g, ' ')
    .replace(/[{}~^_$\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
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

async function discoverPublicUrls(query: string, limit: number, signal: AbortSignal): Promise<string[]> {
  const cleaned = query.replace(/\s+/g, ' ').trim().slice(0, 400);
  if (!cleaned) return [];
  const seen = new Set<string>();
  const collected: string[] = [];
  const pushCandidate = (raw: string) => {
    const valid = reviewURL(raw);
    if (valid && !seen.has(valid)) {
      seen.add(valid);
      collected.push(valid);
    }
  };

  try {
    const ddgRes = await serverFetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleaned)}`, {
      method: 'GET',
      redirect: 'error',
      signal,
      headers: { 'User-Agent': 'Vezquill-Research/1.0' },
    });
    if (ddgRes.ok) {
      const html = await readRequestText(ddgRes, 512 * 1024);
      const anchorRe = /<a\b([^>]{1,2048})>/gi;
      let match: RegExpExecArray | null;
      while ((match = anchorRe.exec(html)) && collected.length < limit) {
        const attrs = match[1];
        if (!/\bclass\s*=\s*"[^"]{0,512}\b(?:result__a|result__url)\b[^"]{0,512}"/i.test(attrs)) continue;
        const hrefMatch = /\bhref\s*=\s*"([^"]{1,2048})"/i.exec(attrs);
        const rawHref = (hrefMatch?.[1] || '').replaceAll('&amp;', '&');
        if (rawHref) pushCandidate(unwrapDDGHref(rawHref));
      }
    }
  } catch { /* Fallback to academic indexes. */ }

  if (collected.length < limit) {
    try {
      const arxivRes = await serverFetch(`https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(cleaned)}&start=0&max_results=4`, {
        method: 'GET',
        redirect: 'error',
        signal,
        headers: { 'User-Agent': 'Vezquill-Research/1.0' },
      });
      if (arxivRes.ok) {
        const xml = await readRequestText(arxivRes, 512 * 1024);
        const linkRe = /<link\b([^>]{1,2048})>/gi;
        let match: RegExpExecArray | null;
        while ((match = linkRe.exec(xml)) && collected.length < limit) {
          const attrs = match[1];
          if (!/\brel\s*=\s*"alternate"/i.test(attrs)) continue;
          const hrefMatch = /\bhref\s*=\s*"([^"]{1,2048})"/i.exec(attrs);
          if (hrefMatch?.[1]) {
            pushCandidate(hrefMatch[1].replace(/^http:\/\/arxiv\.org\//, 'https://arxiv.org/'));
          }
        }
      }
    } catch { /* Best-effort academic index lookup. */ }
  }

  if (collected.length < limit) {
    try {
      const crossrefRes = await serverFetch(`https://api.crossref.org/works?query=${encodeURIComponent(cleaned)}&rows=4&select=URL`, {
        method: 'GET',
        redirect: 'error',
        signal,
        headers: { Accept: 'application/json', 'User-Agent': 'Vezquill-Research/1.0' },
      });
      if (crossrefRes.ok) {
        const data = JSON.parse(await readRequestText(crossrefRes, 512 * 1024)) as { message?: { items?: Array<{ URL?: unknown }> } };
        for (const item of data.message?.items || []) {
          if (typeof item?.URL === 'string') {
            pushCandidate(item.URL.replace(/^http:\/\//, 'https://'));
          }
          if (collected.length >= limit) break;
        }
      }
    } catch { /* Best-effort academic index lookup. */ }
  }

  return collected.slice(0, limit);
}

async function collectOfficialRestEvidence(
  base: string,
  urls: string[],
  query: string,
  token: string,
  limit: number,
  signal: AbortSignal
): Promise<ReviewEvidence[]> {
  const candidates = urls.length ? urls : await discoverPublicUrls(query, Math.min(limit, MAX_CRAWLER_URLS), signal);
  const safeUrls = candidates.map(u => reviewURL(u)).filter((u): u is string => Boolean(u)).slice(0, MAX_CRAWLER_URLS);
  const evidence: ReviewEvidence[] = [];

  for (const targetUrl of safeUrls) {
    try {
      const addresses=await lookup(new URL(targetUrl).hostname,{all:true,verbatim:true});
      if(!addresses.length||addresses.some(({address})=>isBlockedIpAddress(address)))continue;
      const mdRes = await jsonRequest(`${base}/md`, { url: targetUrl, f: 'fit' }, { Authorization: `Bearer ${token}` }, signal);
      const rawText =
        typeof mdRes?.markdown === 'string'
          ? mdRes.markdown
          : typeof mdRes?.fit_markdown === 'string'
          ? mdRes.fit_markdown
          : typeof mdRes?.markdown?.fit_markdown === 'string'
          ? mdRes.markdown.fit_markdown
          : typeof mdRes?.markdown?.raw_markdown === 'string'
          ? mdRes.markdown.raw_markdown
          : '';
      const trimmed = rawText.trim();
      if (!trimmed) continue;
      evidence.push({
        id: `S${evidence.length + 1}`,
        url: targetUrl,
        title: typeof mdRes?.metadata?.title === 'string' ? mdRes.metadata.title.slice(0, 200) : targetUrl,
        text: trimmed.slice(0, 10000),
        retrievedAt: new Date().toISOString(),
      });
    } catch {
      if (urls.length > 0 && evidence.length === 0) throw new Error('Official Crawl4AI REST request failed for source URL.');
    }
  }
  return evidence;
}

export async function collectCrawlerEvidence(
  options: { urls: string[]; query?: string; crawler: CrawlerConfig; limit?: number; useSearchEndpoint?: boolean },
  signal: AbortSignal
): Promise<ReviewEvidence[]> {
  const { urls, query, crawler, limit = 8, useSearchEndpoint = false } = options;
  const token = crawler.token?.trim() || '';
  if (!token) throw new Error('Configure the local Crawl4AI bridge or container and its access token.');
  if (urls.length > MAX_CRAWLER_URLS) throw new Error(`Use up to ${MAX_CRAWLER_URLS} public HTTPS source URLs.`);
  const safeUrls = urls.map(u => reviewURL(u)).filter((u): u is string => Boolean(u));
  if (urls.length > 0 && safeUrls.length !== urls.length) {
    throw new Error(`Use up to ${MAX_CRAWLER_URLS} public HTTPS source URLs.`);
  }

  const base = crawlerBase(crawler.endpoint);
  const trimmedQuery = typeof query === 'string' ? query.trim().slice(0, 400) : '';
  const hitSearch = useSearchEndpoint || safeUrls.length === 0 || Boolean(trimmedQuery);
  const pathSuffix = hitSearch ? '/search' : '/evidence';
  const payload = hitSearch
    ? { ...(trimmedQuery ? { query: trimmedQuery } : {}), ...(safeUrls.length ? { urls: safeUrls } : {}), limit: Math.max(1, Math.min(MAX_CRAWLER_URLS, limit)) }
    : { urls: safeUrls };

  let result: { sources?: unknown };
  try {
    result = await jsonRequest(base + pathSuffix, payload, { Authorization: `Bearer ${token}` }, signal);
  } catch (err) {
    if (err instanceof HttpStatusError && [404, 405, 422].includes(err.status)) {
      try {
        return await collectOfficialRestEvidence(base, safeUrls, trimmedQuery, token, limit, signal);
      } catch (restErr) {
        throw new Error(redactAIError((restErr as Error).message || 'Crawl4AI REST retrieval failed.', [token]));
      }
    }
    throw new Error(redactAIError((err as Error).message || 'Crawler request failed.', [token]));
  }
  if (!Array.isArray(result.sources) || result.sources.length > MAX_CRAWLER_URLS) throw new Error('Invalid crawler result.');

  return result.sources.flatMap((entry: { url?: unknown; title?: unknown; text?: unknown; retrievedAt?: unknown }, index: number) => {
    const url = typeof entry?.url === 'string' ? reviewURL(entry.url) : null;
    if (!url || typeof entry?.text !== 'string' || !entry.text.trim()) return [];
    return [{
      id: `S${index + 1}`,
      url,
      title: typeof entry.title === 'string' ? entry.title.slice(0, 200) : url,
      text: entry.text.slice(0, 10000),
      retrievedAt: typeof entry.retrievedAt === 'string' ? entry.retrievedAt.slice(0, 80) : undefined,
    }];
  });
}

export async function runReview(config: ReviewConfig, sources: ReviewSource[], web: boolean, urls: string[], crawler: CrawlerConfig, signal: AbortSignal, searchQuery?: string) {
  const local=config.provider==='lmstudio'||config.provider==='ollama';
  let evidence: ReviewEvidence[]=[], used=false;
  if(local&&web){
    const derivedQuery = searchQuery?.trim() || (!urls.length ? stripTexForQuery(sources.map(s => s.text).join('\n').slice(0, 6000)) : '');
    if(!urls.length && !derivedQuery) throw new Error('Provide source URLs or a non-empty LaTeX draft for query-driven retrieval.');
    evidence = await collectCrawlerEvidence({ urls, query: derivedQuery || undefined, crawler, limit: 8 }, signal);
    if(!evidence.length) throw new Error('The crawler returned no usable evidence. Check your query, URLs, and bridge setup.');
    used=true;
  }
  const prompt=reviewPrompt(sources,evidence,web), key=config.apiKey?.trim()||'';
  let text='';
  const addSource=(url:unknown,title:unknown)=>{
    if(typeof url!=='string') return;
    const valid=reviewURL(url);if(!valid||evidence.some(entry=>entry.url===valid)||evidence.length>=30)return;
    evidence.push({id:`S${evidence.length+1}`,url:valid,title:typeof title==='string'?title.slice(0,200):valid});
  };
  try {
    if(config.provider==='gemini'){
      const result=await jsonRequest(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`,{contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:6000},...(web?{tools:[{google_search:{}}]}:{})},{'x-goog-api-key':key},signal);
      const candidate=result.candidates?.[0];text=candidate?.content?.parts?.map((part:{text?:string})=>part.text||'').join('')||'';
      if(web){for(const chunk of candidate?.groundingMetadata?.groundingChunks||[])addSource(chunk.web?.uri,chunk.web?.title);used=Boolean(candidate?.groundingMetadata?.webSearchQueries?.length||evidence.length);}
    } else if(config.provider==='openai'){
      const result=await jsonRequest('https://api.openai.com/v1/responses',{model:config.model,input:prompt,store:false,max_output_tokens:6000,...(web?{tools:[{type:'web_search'}],max_tool_calls:3}:{})},{Authorization:`Bearer ${key}`},signal);
      for(const item of result.output||[]){
        if(web&&item.type==='web_search_call'&&item.status==='completed')used=true;
        for(const part of item.content||[])if(part.type==='output_text'){text+=part.text||'';if(web)for(const annotation of part.annotations||[])if(annotation.type==='url_citation')addSource(annotation.url,annotation.title);}
      }
    } else if(config.provider==='claude'){
      const result=await jsonRequest('https://api.anthropic.com/v1/messages',{model:config.model,max_tokens:6000,messages:[{role:'user',content:prompt}],...(web?{tools:[{type:'web_search_20250305',name:'web_search',max_uses:3}]}:{})},{'x-api-key':key,'anthropic-version':'2023-06-01'},signal);
      for(const part of result.content||[]){
        if(part.type==='text'){text+=part.text||'';if(web)for(const citation of part.citations||[])addSource(citation.url,citation.title);}
        if(web&&part.type==='web_search_tool_result'&&Array.isArray(part.content))for(const source of part.content)if(source.type==='web_search_result'){used=true;addSource(source.url,source.title);}
      }
    } else if(local){
      const provider=config.provider as 'lmstudio'|'ollama',base=localAIBase(provider,config.baseUrl);
      const result=await jsonRequest(base+(provider==='ollama'?'/api/chat':'/chat/completions'),{model:config.model,messages:[{role:'user',content:prompt}],...(provider==='ollama'?{stream:false,options:{temperature:.2}}:{temperature:.2,max_tokens:6000})},{},signal);
      text=provider==='ollama'?result.message?.content||'':result.choices?.[0]?.message?.content||'';
    } else throw new Error('Unsupported review provider.');
  } catch (err) {
    throw new Error(redactAIError((err as Error).message || 'Review request failed.', [key, config.apiKey || '', crawler.token || '']));
  }
  return parseReview(text,sources,evidence,config.provider,used);
}
