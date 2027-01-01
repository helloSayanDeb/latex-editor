export type ResearchCategory =
  | 'biography_entity'
  | 'general_concept'
  | 'scientific_paper'
  | 'biomedical'
  | 'books'
  | 'breaking_news'
  | 'tech_dev'
  | 'software_docs'
  | 'explicit_url';

export type HubProviderId =
  | 'wikipedia'
  | 'wikidata'
  | 'openalex'
  | 'arxiv'
  | 'crossref'
  | 'pubmed'
  | 'europe_pmc'
  | 'open_library'
  | 'gdelt'
  | 'google_news_rss'
  | 'hacker_news'
  | 'stack_exchange'
  | 'brave'
  | 'tavily'
  | 'duckduckgo'
  | 'crawl4ai';

export const RESEARCH_CATEGORY_PROVIDERS: Record<ResearchCategory, readonly HubProviderId[]> = {
  biography_entity: ['wikipedia', 'wikidata'],
  general_concept: ['wikipedia', 'wikidata'],
  scientific_paper: ['openalex', 'arxiv', 'crossref'],
  biomedical: ['pubmed', 'europe_pmc', 'openalex'],
  books: ['open_library', 'crossref'],
  breaking_news: ['gdelt', 'google_news_rss', 'duckduckgo'],
  tech_dev: ['hacker_news', 'stack_exchange', 'duckduckgo'],
  software_docs: ['duckduckgo', 'stack_exchange', 'wikipedia'],
  explicit_url: ['crawl4ai'],
};

export const VALID_RESEARCH_CATEGORIES: readonly ResearchCategory[] = [
  'biography_entity',
  'general_concept',
  'scientific_paper',
  'biomedical',
  'books',
  'breaking_news',
  'tech_dev',
  'software_docs',
  'explicit_url',
];

/**
 * First-pass routing system prompt sent to the local LLM (no thinking, short JSON reply).
 * Decides which targeted free APIs and discovery sources to query simultaneously.
 */
export const RESEARCH_ROUTER_SYSTEM_PROMPT = `You are a fast query-routing classifier for Vezquill's Local Web Research Hub.
Classify the user's question into 1 to 3 categories from this exact list:
- biography_entity: people, founders, CEOs, companies, organizations, historical figures (uses Wikipedia + Wikidata)
- general_concept: definitions, encyclopedia background, scientific concepts, places, events (uses Wikipedia + Wikidata)
- scientific_paper: CS, math, physics, AI/ML, engineering papers, theorems, benchmarks, DOIs, preprints (uses OpenAlex + arXiv + Crossref)
- biomedical: medicine, biology, diseases, drugs, genetics, CRISPR, clinical trials, nutrition (uses PubMed + Europe PMC + OpenAlex)
- books: books, textbooks, monographs, authors' bibliographies, ISBNs (uses Open Library + Crossref)
- breaking_news: recent/latest/today/this week/2025/2026 news, announcements, current events, market/situation updates (uses GDELT + Google News RSS + web links)
- tech_dev: programming errors, developer discussions, open-source releases, engineering news (uses Hacker News + Stack Exchange + web links)
- software_docs: libraries, frameworks, APIs, CLI tools, LaTeX/TeX package usage (uses web links + Stack Exchange + Wikipedia)
- explicit_url: user specifically wants pasted URLs read (uses Crawl4AI)

Output STRICT JSON only with no markdown fences and no extra explanation:
{"categories":["..."],"searchQuery":"concise 2-6 core keywords, no filler words"}`;

export function categoriesToProviders(
  categories: readonly ResearchCategory[],
  options?: {
    hasExplicitUrls?: boolean;
    hasBrave?: boolean;
    hasTavily?: boolean;
  }
): HubProviderId[] {
  const out: HubProviderId[] = [];
  const add = (id: HubProviderId) => {
    if (!out.includes(id)) out.push(id);
  };
  if (options?.hasExplicitUrls) add('crawl4ai');
  for (const cat of categories) {
    for (const p of RESEARCH_CATEGORY_PROVIDERS[cat] || []) {
      add(p);
    }
  }
  if (!categories.length) {
    add('wikipedia');
    add('wikidata');
    add('gdelt');
  }
  if (options?.hasBrave) add('brave');
  if (options?.hasTavily) add('tavily');
  return out;
}

const BIOMEDICAL_RE = /\b(?:medicine|medical|clinical|patient|disease|cancer|tumor|carcinoma|drug|therapy|vaccine|gene|genetics|genomics|crispr|protein|mrna|cell|immune|antibiotic|virus|bacteria|pathology|biomedical|pharmacology|neurology|cardiology|diabetes|symptom|diagnosis|treatment|trial|pubmed|europe\s*pmc)\b/i;
const SCIENTIFIC_RE = /\b(?:paper|papers|study|studies|preprint|arxiv|doi|citation|cite|bibtex|theorem|lemma|proof|algorithm|attention|transformer|flashattention|speculative\s+decoding|large\s+language\s+models?|llm|diffusion\s+models?|reinforcement\s+learning|neural\s+networks?|fine[-\s]?tuning|benchmark|ablation|dataset|quantum|eigenvalue|hamiltonian|lagrangian|differential\s+equation|spectroscopy|thermodynamics|stochastic|bayesian|regression|hypothesis|research|journal|conference|neurips|icml|iclr|cvpr|ieee|acm)\b/i;
const BOOK_RE = /\b(?:book|books|textbook|monograph|isbn|novel|handbook|edition|publisher|chapter|open\s*library|author\s+of)\b/i;
const NEWS_RE = /\b(?:latest|recent|recently|today|yesterday|this\s+week|this\s+month|current|currently|breaking|news|announcement|announced|situation|update|updates|happened|happening|2025|2026|now|new\s+release|stock|earnings|deal|lawsuit|outage|launch|launched)\b/i;
const TECH_DEV_RE = /\b(?:error|exception|bug|stack\s*overflow|hacker\s*news|github|npm|pypi|rust|python|typescript|javascript|react|next\.js|linux|macos|windows|api|sdk|cli|compiler|docker|kubernetes|pdflatex|xelatex|lualatex|tikz|biblatex|package\s+error|undefined\s+control\s+sequence)\b/i;
const LATEX_OUTPUT_PHRASE_RE = /\b(?:in\s+latex|as\s+(?:a\s+)?latex|latex\s+(?:article|report|paper|section|document|essay|summary|format|draft|snippet|table|equation))\b/gi;
const BIO_ENTITY_RE = /\b(?:who\s+is|who\s+was|biography|born|founder|co[-\s]?founder|ceo|president|chairman|executive|company|history\s+of|headquarters|career|education|profile|nvidia|jensen|einstein|tesla|openai|google|anthropic|microsoft|apple|nasa|jwst)\b/i;

const QUERY_NOISE_RE = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'biography', 'by', 'can', 'citations', 'classic', 'could', 'do', 'does',
  'for', 'from', 'get', 'give', 'good', 'great', 'help', 'how', 'i', 'in', 'info', 'information',
  'is', 'it', 'its', 'me', 'more', 'my', 'new', 'of', 'on', 'or', 'our', 'please', 'pls', 'plz',
  'some', 'tell', 'than', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'this', 'to',
  'up', 'vs', 'versus', 'want', 'was', 'well', 'were', 'what', 'when', 'where', 'which', 'who',
  'why', 'will', 'with', 'would', 'about', 'above', 'also', 'article', 'artcal', 'artical', 'articl',
  'brief', 'chapter', 'check', 'compare', 'comparison', 'comprehensive', 'current', 'currently',
  'detailed', 'draft', 'explain', 'find', 'guide', 'happened', 'happening', 'include', 'isbn',
  'latest', 'latex', 'list', 'make', 'need', 'news', 'overview', 'paper', 'papers', 'profile',
  'recent', 'recently', 'report', 'research', 'researched', 'reserched', 'reasearch', 'reasearched',
  'review', 'search', 'section', 'short', 'show', 'situation', 'sources', 'source', 'study',
  'summarize', 'summary', 'tex', 'textbook', 'book', 'books', 'today', 'topic', 'update', 'updates',
  'using', 'write', 'writing', 'yesterday', 'breaking', 'best', 'top',
]);

export function cleanResearchQuery(prompt: string, maxTerms = 5): string {
  const withoutUrls = (prompt || '').replace(/https?:\/\/\S+/gi, ' ');
  const rawTokens = withoutUrls
    .replace(/[^\p{L}\p{N}.+-]+/gu, ' ')
    .split(/\s+/)
    .map(t => t.replace(/^[.+-]+|[.+-]+$/g, ''))
    .filter(Boolean);
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const tok of rawTokens) {
    const low = tok.toLowerCase();
    if (QUERY_NOISE_RE.has(low)) continue;
    if (low.length === 1 && !/\d/.test(low)) continue;
    if (seen.has(low)) continue;
    seen.add(low);
    kept.push(tok);
    if (kept.length >= maxTerms) break;
  }
  return (kept.join(' ') || withoutUrls.replace(/\s+/g, ' ').trim()).slice(0, 140);
}

export function extractCoreEntityQuery(query: string): string {
  const tokens = (query || '').split(/\s+/).filter(Boolean);
  if (tokens.length <= 2) {
    const filtered = tokens.filter(t => !/^(?:ceo|cto|cfo|news|update|stock|price|founder|president)$/i.test(t));
    return (filtered.join(' ') || query).trim();
  }
  const caps = tokens.filter(t => /^[A-Z][A-Za-z0-9.-]*$/.test(t) && !/^(?:CEO|CTO|CFO|AI|USA|UK|EU|ISBN)$/.test(t));
  if (caps.length) return caps.slice(0, 2).join(' ');
  return tokens.slice(0, 2).join(' ');
}

export function shortenQueryFallback(query: string): string | null {
  const tokens = (query || '').split(/\s+/).filter(t => t && !/^\d{1,2}$/.test(t));
  if (tokens.length <= 2) return null;
  const shortened = tokens.slice(0, 2).join(' ');
  return shortened.toLowerCase() === query.trim().toLowerCase() ? null : shortened;
}

export function classifyQueryDeterministic(
  prompt: string,
  hasExplicitUrls = false
): { categories: ResearchCategory[]; searchQuery: string } {
  const text = (prompt || '').trim();
  const categories: ResearchCategory[] = [];
  const push = (cat: ResearchCategory) => {
    if (!categories.includes(cat) && categories.length < 3) categories.push(cat);
  };

  if (hasExplicitUrls) push('explicit_url');
  if (BIOMEDICAL_RE.test(text)) push('biomedical');
  if (SCIENTIFIC_RE.test(text)) push('scientific_paper');
  if (BOOK_RE.test(text)) push('books');
  if (NEWS_RE.test(text)) push('breaking_news');
  const techCheckText = text.replace(LATEX_OUTPUT_PHRASE_RE, ' ');
  if (TECH_DEV_RE.test(techCheckText)) push(categories.includes('breaking_news') ? 'tech_dev' : 'software_docs');
  if (BIO_ENTITY_RE.test(text)) push('biography_entity');
  if (!categories.length) push('general_concept');
  if (categories.length === 1 && categories[0] === 'breaking_news') push('biography_entity');

  return {
    categories,
    searchQuery: cleanResearchQuery(text),
  };
}

export interface HybridRouteResult {
  categories: ResearchCategory[];
  providers: HubProviderId[];
  searchQuery: string;
  usedModelRouter: boolean;
}

export function parseRouterJson(raw: string): { categories: ResearchCategory[]; searchQuery?: string } | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as { categories?: unknown; searchQuery?: unknown };
    if (!Array.isArray(parsed.categories)) return null;
    const valid = parsed.categories.filter(
      (c): c is ResearchCategory => typeof c === 'string' && (VALID_RESEARCH_CATEGORIES as readonly string[]).includes(c)
    );
    const deduped = [...new Set(valid)].slice(0, 3);
    if (!deduped.length) return null;
    const searchQuery = typeof parsed.searchQuery === 'string' && parsed.searchQuery.trim()
      ? parsed.searchQuery.trim().slice(0, 180)
      : undefined;
    return { categories: deduped, searchQuery };
  } catch {
    return null;
  }
}

/**
 * Hybrid query router:
 * 1) Optionally invokes the local LLM with RESEARCH_ROUTER_SYSTEM_PROMPT (fast no-thinking JSON call).
 * 2) Instantly falls back to classifyQueryDeterministic() on timeout, error, or invalid JSON.
 */
export async function routeQueryHybrid(input: {
  prompt: string;
  explicitQuery?: string;
  hasExplicitUrls?: boolean;
  hasBrave?: boolean;
  hasTavily?: boolean;
  modelCaller?: (systemPrompt: string, userPrompt: string, signal: AbortSignal) => Promise<string>;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<HybridRouteResult> {
  const baseQuery = (input.explicitQuery || input.prompt || '').trim();
  const fallback = classifyQueryDeterministic(baseQuery, Boolean(input.hasExplicitUrls));

  let categories = fallback.categories;
  let searchQuery = input.explicitQuery?.trim() || fallback.searchQuery;
  let usedModelRouter = false;

  if (input.modelCaller && baseQuery && !input.hasExplicitUrls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(8000, Math.max(1500, input.timeoutMs ?? 4500)));
    const onParentAbort = () => controller.abort();
    if (input.signal?.aborted) controller.abort();
    else input.signal?.addEventListener('abort', onParentAbort, { once: true });
    try {
      const reply = await input.modelCaller(
        RESEARCH_ROUTER_SYSTEM_PROMPT,
        baseQuery.slice(0, 600),
        controller.signal
      );
      const parsed = parseRouterJson(reply);
      if (parsed) {
        // Strip software_docs/tech_dev when the prompt only mentioned LaTeX as output format without actual dev keywords.
        const nonFormatText = baseQuery.replace(LATEX_OUTPUT_PHRASE_RE, ' ');
        const hasRealTechTopic = TECH_DEV_RE.test(nonFormatText);
        let mergedCats = hasRealTechTopic
          ? [...parsed.categories]
          : parsed.categories.filter(c => c !== 'software_docs' && c !== 'tech_dev');
        if (!mergedCats.length) mergedCats = [...fallback.categories];
        // Union recency/news category deterministically so prompts mentioning years/recent/latest never drop Google News RSS.
        if (NEWS_RE.test(baseQuery) && !mergedCats.includes('breaking_news')) {
          mergedCats.push('breaking_news');
        }
        categories = mergedCats.slice(0, 4);
        if (!input.explicitQuery?.trim() && parsed.searchQuery) {
          const cleanedModelQuery = cleanResearchQuery(parsed.searchQuery, 6);
          if (cleanedModelQuery) searchQuery = cleanedModelQuery;
        }
        usedModelRouter = true;
      }
    } catch {
      // Seamless deterministic fallback on timeout or malformed response.
    } finally {
      clearTimeout(timer);
      input.signal?.removeEventListener('abort', onParentAbort);
    }
  }

  return {
    categories,
    providers: categoriesToProviders(categories, {
      hasExplicitUrls: input.hasExplicitUrls,
      hasBrave: input.hasBrave,
      hasTavily: input.hasTavily,
    }),
    searchQuery,
    usedModelRouter,
  };
}
