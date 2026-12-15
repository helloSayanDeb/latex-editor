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
  if(url.hostname==='localhost') url.hostname='127.0.0.1';
  return url.origin;
}
async function jsonRequest(url: string, body: object | undefined, headers: Record<string,string>, signal: AbortSignal) {
  const response=await serverFetch(url,{method:body?'POST':'GET',redirect:'error',signal,headers:{'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});
  const text=await readRequestText(response,2*1024*1024);
  let data; try {data=JSON.parse(text);} catch {throw new Error(`Server returned ${response.status} without valid JSON.`);}
  if(!response.ok) throw new Error(String(data.error?.message||data.error||`Server returned ${response.status}.`).slice(0,1600));
  return data;
}
export async function checkCrawler(config: CrawlerConfig, signal: AbortSignal) {
  if(!config.token?.trim()) throw new Error('A crawler access token is required. Start the bundled bridge and configure its token.');
  const result=await jsonRequest(crawlerBase(config.endpoint)+'/health',undefined,{Authorization:`Bearer ${config.token}`},signal);
  if(!result.ok) throw new Error('Crawler health check failed. Run its setup/doctor commands.');
  return {ok:true,ready:result.ready===true};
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

export async function collectCrawlerEvidence(
  options: { urls: string[]; query?: string; crawler: CrawlerConfig; limit?: number; useSearchEndpoint?: boolean },
  signal: AbortSignal
): Promise<ReviewEvidence[]> {
  const { urls, query, crawler, limit = 8, useSearchEndpoint = false } = options;
  const token = crawler.token?.trim() || '';
  if (!token) throw new Error('Configure the local Crawl4AI bridge and its access token.');
  if (urls.length > MAX_CRAWLER_URLS) throw new Error(`Use up to ${MAX_CRAWLER_URLS} public HTTPS source URLs.`);

  const trimmedQuery = typeof query === 'string' ? query.trim().slice(0, 400) : '';
  const hitSearch = useSearchEndpoint || urls.length === 0 || Boolean(trimmedQuery);
  const pathSuffix = hitSearch ? '/search' : '/evidence';
  const payload = hitSearch
    ? { ...(trimmedQuery ? { query: trimmedQuery } : {}), ...(urls.length ? { urls } : {}), limit: Math.max(1, Math.min(MAX_CRAWLER_URLS, limit)) }
    : { urls };

  let result: { sources?: unknown };
  try {
    result = await jsonRequest(crawlerBase(crawler.endpoint) + pathSuffix, payload, { Authorization: `Bearer ${token}` }, signal);
  } catch (err) {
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
  return parseReview(text,sources,evidence,config.provider,used);
}
