export type WorkerConcurrencyMode = 'auto' | 'sequential' | 'balanced' | 'maximum';

export function normalizeWorkerConcurrencyMode(value: unknown): WorkerConcurrencyMode {
  if (value === 'sequential' || value === 'balanced' || value === 'maximum' || value === 'auto') {
    return value;
  }
  return 'auto';
}

export type ResearchProvider = 'gemini' | 'openai' | 'anthropic' | 'openrouter' | 'claude' | 'lmstudio' | 'ollama';

export interface ModelContextMetadata {
  id?: string;
  provider?: ResearchProvider;
  contextLength?: number;
  maxOutputTokens?: number;
  loaded?: boolean;
}

export interface ContextBudgetOptions {
  provider: ResearchProvider;
  model?: string;
  modelMetadata?: ModelContextMetadata;
  instructionsText?: string;
  questionText?: string;
  historyChars?: number;
  desiredOutputTokens?: number;
  safetyMarginRatio?: number;
  simulatedContextTokens?: number;
}

export interface ContextBudget {
  totalContextTokens: number;
  usableInputTokens: number;
  usableInputChars: number;
  recommendedChunkChars: number;
  reservedTokens: {
    instructions: number;
    question: number;
    history: number;
    output: number;
    safetyMargin: number;
  };
  metadataSource: 'simulated' | 'loaded-model' | 'catalog' | 'conservative-default';
  fitsWithoutChunking: (inputChars: number) => boolean;
}

export const DEFAULT_MAX_EXTRACTED_CHARS = 250_000;
const CHARS_PER_TOKEN_PROSE = 3.6;
const CHARS_PER_TOKEN_DENSE = 2.5;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  // LaTeX/math, citations, and link-dense markdown tokenize noticeably denser than plain prose.
  const denseSignal = (text.match(/[\\{}$^_=|[\]()/]/g) || []).length;
  const ratio = denseSignal > text.length * 0.04 ? CHARS_PER_TOKEN_DENSE : CHARS_PER_TOKEN_PROSE;
  return Math.ceil(text.length / ratio);
}

export function tokensToChars(tokens: number): number {
  if (!Number.isFinite(tokens) || tokens <= 0) return 0;
  return Math.floor(tokens * CHARS_PER_TOKEN_DENSE);
}

function catalogContextTokens(provider: ResearchProvider, model?: string): number | undefined {
  const id = (model || '').toLowerCase();
  if (provider === 'gemini') {
    if (/gemini-(?:1\.5|2\.0|2\.5|3)/.test(id)) return 128_000;
    return undefined;
  }
  if (provider === 'openai') {
    if (/^(?:gpt-4o|gpt-4\.1|gpt-5|o1|o3|o4)/.test(id)) return 128_000;
    if (/^gpt-4-turbo/.test(id)) return 128_000;
    if (/^gpt-4\b/.test(id)) return 8_192;
    if (/^gpt-3\.5/.test(id)) return 16_384;
    return undefined;
  }
  if (provider === 'claude') {
    if (/claude-/.test(id)) return 128_000;
    return undefined;
  }
  // Local models can carry small configured context windows; prefer loaded metadata or conservative default.
  const match = id.match(/\b(\d+)k\b/);
  if (match) {
    const k = Number(match[1]);
    if (Number.isFinite(k) && k >= 2 && k <= 256) return k * 1024;
  }
  return undefined;
}

function conservativeDefaultContextTokens(provider: ResearchProvider): number {
  if (provider === 'lmstudio' || provider === 'ollama') return 4_096;
  if (provider === 'openai') return 16_384;
  if (provider === 'openrouter') return 32_768;
  if (provider === 'gemini') return 32_768;
  if (provider === 'claude' || provider === 'anthropic') return 64_000;
  return 4_096;
}

export function calculateContextBudget(options: ContextBudgetOptions): ContextBudget {
  let totalContextTokens: number;
  let metadataSource: ContextBudget['metadataSource'];

  if (
    typeof options.simulatedContextTokens === 'number' &&
    Number.isFinite(options.simulatedContextTokens) &&
    options.simulatedContextTokens >= 1024
  ) {
    totalContextTokens = Math.round(options.simulatedContextTokens);
    metadataSource = 'simulated';
  } else if (
    typeof options.modelMetadata?.contextLength === 'number' &&
    Number.isFinite(options.modelMetadata.contextLength) &&
    options.modelMetadata.contextLength >= 1024
  ) {
    totalContextTokens = Math.round(options.modelMetadata.contextLength);
    metadataSource = 'loaded-model';
  } else {
    const catalog = catalogContextTokens(options.provider, options.model);
    if (catalog) {
      totalContextTokens = catalog;
      metadataSource = 'catalog';
    } else {
      totalContextTokens = conservativeDefaultContextTokens(options.provider);
      metadataSource = 'conservative-default';
    }
  }

  const instructions = Math.max(120, estimateTokens(options.instructionsText || ''));
  const question = Math.max(32, estimateTokens(options.questionText || ''));
  const history = Math.max(0, Math.ceil((options.historyChars || 0) / CHARS_PER_TOKEN_PROSE));

  const maxSensibleOutput = Math.max(384, Math.floor(totalContextTokens * 0.24));
  const requestedOutput = options.desiredOutputTokens ?? Math.min(2048, maxSensibleOutput);
  const modelOutputCap = options.modelMetadata?.maxOutputTokens ?? totalContextTokens;
  const output = Math.max(256, Math.min(requestedOutput, maxSensibleOutput, modelOutputCap));

  const safetyRatio = Math.min(0.25, Math.max(0.05, options.safetyMarginRatio ?? 0.1));
  const safetyMargin = Math.max(192, Math.round(totalContextTokens * safetyRatio));

  const reservedTotal = instructions + question + history + output + safetyMargin;
  const usableInputTokens = Math.max(320, totalContextTokens - reservedTotal);
  const usableInputChars = tokensToChars(usableInputTokens);

  // Worker chunks leave room for structured JSON output and source-ID framing.
  const workerUsableTokens = Math.max(280, Math.min(usableInputTokens, Math.floor(totalContextTokens * 0.52)));
  const recommendedChunkChars = Math.max(900, Math.min(18_000, tokensToChars(workerUsableTokens)));

  return {
    totalContextTokens,
    usableInputTokens,
    usableInputChars,
    recommendedChunkChars,
    reservedTokens: {
      instructions,
      question,
      history,
      output,
      safetyMargin,
    },
    metadataSource,
    fitsWithoutChunking: (inputChars: number) => inputChars <= usableInputChars,
  };
}

export interface SectionIndexEntry {
  id: string;
  title: string;
  level: number;
  startOffset: number;
  endOffset: number;
  lineStart: number;
  lineEnd: number;
  charCount: number;
  hasFormulas: boolean;
  hasTables: boolean;
}

export interface ExtractedDocument {
  sourceId: string;
  url?: string;
  title: string;
  retrievedAt?: string;
  text: string;
  originalChars: number;
  extractedChars: number;
  truncated: boolean;
  coverageRatio: number;
  partialCoverage: boolean;
  partialReason?: string;
  removedBoilerplateLines: number;
  sections: SectionIndexEntry[];
  formulaCount: number;
  tableCount: number;
}

const BOILERPLATE_EXACT_RE = /^(?:skip to (?:main )?content|toggle navigation|menu|home|about|contact|privacy policy|terms of (?:use|service)|cookie policy|accept cookies|all rights reserved|back to top|table of contents|share this|print|sign in|log in|register|subscribe|advertisement)$/i;

function isProtectedLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/^(?:#{1,6}\s+|\\(?:part|chapter|(?:sub){0,2}section)\*?(?:\[[^\]]*\])?\{)/.test(trimmed)) return true;
  if (/(?:\$\$|\\\[|\\\]|\\begin\{(?:equation|align|gather|multline|table|tabular|longtable)\*?\}|^\|[^\n]+\|$)/.test(trimmed)) {
    return true;
  }
  return false;
}

function isNavLikeLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 140) return false;
  if (isProtectedLine(trimmed)) return false;
  if (BOILERPLATE_EXACT_RE.test(trimmed)) return true;
  // Pipe or bullet-separated short nav breadcrumbs like "Home | Docs | Pricing | Login"
  if (/^(?:[\w\s.&-]{1,24}\s*(?:\||›|»|•|\/)\s*){3,}[\w\s.&-]{1,24}$/.test(trimmed)) return true;
  // Bare markdown nav links: "* [Docs](https://...)" when very short
  if (/^(?:[-*•]\s*)?\[[^\]]{1,28}\]\([^)]+\)\s*$/.test(trimmed)) return true;
  return false;
}

export function removeRepeatedNavigationBoilerplate(rawText: string): { text: string; removedLines: number } {
  const normalized = rawText.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const freq = new Map<string, number>();
  for (const line of lines) {
    const key = line.trim().toLowerCase();
    if (key && key.length <= 120 && !isProtectedLine(line)) {
      freq.set(key, (freq.get(key) || 0) + 1);
    }
  }

  let inFence = false;
  let inMathOrTable = false;
  const kept: string[] = [];
  let removedLines = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^```/.test(trimmed)) {
      inFence = !inFence;
      kept.push(line);
      continue;
    }
    if (!inFence) {
      if (/^\\begin\{(?:equation|align|gather|multline|table|tabular|longtable)\*?\}/.test(trimmed) || trimmed === '$$' || trimmed === '\\[') {
        inMathOrTable = true;
      }
      if (inMathOrTable) {
        kept.push(line);
        if (/\\end\{(?:equation|align|gather|multline|table|tabular|longtable)\*?\}/.test(trimmed) || (trimmed === '$$' && kept.length > 1) || trimmed === '\\]') {
          inMathOrTable = false;
        }
        continue;
      }
    } else {
      kept.push(line);
      continue;
    }

    const key = trimmed.toLowerCase();
    const count = key ? freq.get(key) || 0 : 0;
    const isBoilerplate =
      BOILERPLATE_EXACT_RE.test(trimmed) ||
      (isNavLikeLine(line) && (count >= 2 || (i < 12 || i > lines.length - 12))) ||
      (count >= 3 && trimmed.length <= 80 && !/[.!?]$/.test(trimmed));

    if (isBoilerplate) {
      removedLines += 1;
      continue;
    }
    kept.push(line);
  }

  const collapsed = kept.join('\n').replace(/\n{4,}/g, '\n\n\n').trim();
  return { text: collapsed, removedLines };
}

function countPatternMatches(text: string): { formulaCount: number; tableCount: number } {
  const formulas = text.match(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\begin\{(?:equation|align|gather|multline)\*?\}[\s\S]*?\\end\{(?:equation|align|gather|multline)\*?\}|\$[^$\n]{1,300}\$/g) || [];
  const texTables = text.match(/\\begin\{(?:table|tabular|longtable)\*?\}[\s\S]*?\\end\{(?:table|tabular|longtable)\*?\}/g) || [];
  const mdTables = text.match(/(?:^\|[^\n]+\|\s*\n){2,}/gm) || [];
  return {
    formulaCount: formulas.length,
    tableCount: texTables.length + mdTables.length,
  };
}

function parseHeadingLine(line: string): { title: string; level: number } | null {
  const md = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
  if (md) return { title: md[2].trim().slice(0, 160), level: md[1].length };
  const tex = line.match(/^\\(part|chapter|section|subsection|subsubsection)\*?(?:\[[^\]]*\])?\{([^}]{1,160})\}/);
  if (tex) {
    const levelMap: Record<string, number> = { part: 1, chapter: 1, section: 2, subsection: 3, subsubsection: 4 };
    return { title: tex[2].trim(), level: levelMap[tex[1]] || 2 };
  }
  return null;
}

export function indexSections(text: string, sourceId: string): SectionIndexEntry[] {
  if (!text) return [];
  const lines = text.split('\n');
  const rawHeadings: Array<{ title: string; level: number; startOffset: number; lineStart: number }> = [];
  let offset = 0;
  let inFence = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
    } else if (!inFence) {
      const heading = parseHeadingLine(line.trim());
      if (heading) {
        rawHeadings.push({ ...heading, startOffset: offset, lineStart: i + 1 });
      }
    }
    offset += line.length + 1;
  }

  if (!rawHeadings.length) {
    const counts = countPatternMatches(text);
    return [{
      id: `${sourceId}-sec-1`,
      title: 'Document body',
      level: 1,
      startOffset: 0,
      endOffset: text.length,
      lineStart: 1,
      lineEnd: lines.length,
      charCount: text.length,
      hasFormulas: counts.formulaCount > 0,
      hasTables: counts.tableCount > 0,
    }];
  }

  const sections: SectionIndexEntry[] = [];
  if (rawHeadings[0].startOffset > 0) {
    const preambleSlice = text.slice(0, rawHeadings[0].startOffset);
    if (preambleSlice.trim()) {
      const counts = countPatternMatches(preambleSlice);
      sections.push({
        id: `${sourceId}-sec-0`,
        title: 'Introduction / Preamble',
        level: 1,
        startOffset: 0,
        endOffset: rawHeadings[0].startOffset,
        lineStart: 1,
        lineEnd: Math.max(1, rawHeadings[0].lineStart - 1),
        charCount: preambleSlice.length,
        hasFormulas: counts.formulaCount > 0,
        hasTables: counts.tableCount > 0,
      });
    }
  }

  for (let i = 0; i < rawHeadings.length; i += 1) {
    const cur = rawHeadings[i];
    const next = rawHeadings[i + 1];
    const endOffset = next ? next.startOffset : text.length;
    const lineEnd = next ? Math.max(cur.lineStart, next.lineStart - 1) : lines.length;
    const slice = text.slice(cur.startOffset, endOffset);
    const counts = countPatternMatches(slice);
    sections.push({
      id: `${sourceId}-sec-${sections.length + 1}`,
      title: cur.title,
      level: cur.level,
      startOffset: cur.startOffset,
      endOffset,
      lineStart: cur.lineStart,
      lineEnd,
      charCount: slice.length,
      hasFormulas: counts.formulaCount > 0,
      hasTables: counts.tableCount > 0,
    });
  }

  return sections;
}

export function extractStructuredDocument(
  input: {
    sourceId: string;
    text: string;
    url?: string;
    title?: string;
    retrievedAt?: string;
    originalLength?: number;
    truncated?: boolean;
  },
  options?: { maxExtractedChars?: number; stripBoilerplate?: boolean }
): ExtractedDocument {
  const maxChars = Math.max(1000, options?.maxExtractedChars ?? DEFAULT_MAX_EXTRACTED_CHARS);
  const raw = (input.text || '').replace(/\r\n?/g, '\n');
  const originalChars = Math.max(raw.length, input.originalLength ?? raw.length);

  const cleaned = options?.stripBoilerplate === false
    ? { text: raw.trim(), removedLines: 0 }
    : removeRepeatedNavigationBoilerplate(raw);

  const truncatedHere = cleaned.text.length > maxChars;
  const boundedText = truncatedHere ? cleaned.text.slice(0, maxChars) : cleaned.text;
  const truncated = Boolean(input.truncated || truncatedHere);
  const extractedChars = boundedText.length;
  const denominator = Math.max(1, originalChars);
  const coverageRatio = Number(Math.min(1, extractedChars / denominator).toFixed(4));
  const counts = countPatternMatches(boundedText);
  const sections = indexSections(boundedText, input.sourceId);

  return {
    sourceId: input.sourceId,
    url: input.url,
    title: input.title || input.url || input.sourceId,
    retrievedAt: input.retrievedAt,
    text: boundedText,
    originalChars,
    extractedChars,
    truncated,
    coverageRatio,
    partialCoverage: truncated,
    ...(truncated
      ? {
          partialReason: `Bounded extraction retained ${extractedChars.toLocaleString('en-US')} of ${originalChars.toLocaleString('en-US')} source characters (${Math.round(coverageRatio * 100)}%).`,
        }
      : {}),
    removedBoilerplateLines: cleaned.removedLines,
    sections,
    formulaCount: counts.formulaCount,
    tableCount: counts.tableCount,
  };
}

export type QueryIntentKind = 'full-summary' | 'targeted';

export function classifyResearchQueryIntent(question: string): QueryIntentKind {
  const q = (question || '').toLowerCase();
  if (
    /\b(summari[sz]e|summary|overview|full\s+review|review\s+(?:the\s+)?(?:whole|entire|full)|all\s+sections|comprehensive|outline|key\s+(?:points|findings|takeaways)\s+(?:from|across)|entire\s+(?:document|paper|page))\b/.test(
      q
    )
  ) {
    return 'full-summary';
  }
  return 'targeted';
}

export interface ResearchChunk {
  chunkId: string;
  sourceId: string;
  url?: string;
  sourceTitle: string;
  sectionId: string;
  sectionTitle: string;
  chunkIndex: number;
  startOffset: number;
  endOffset: number;
  lineStart: number;
  lineEnd: number;
  overlapBeforeChars: number;
  text: string;
  charCount: number;
  estimatedTokens: number;
  hasFormulas: boolean;
  hasTables: boolean;
  relevanceScore: number;
}

interface AtomicSegment {
  text: string;
  startOffset: number;
  endOffset: number;
  atomic: boolean;
}

function segmentIntoSemanticUnits(sectionText: string, baseOffset: number): AtomicSegment[] {
  const units: AtomicSegment[] = [];
  const atomicRe =
    /(?:```[\s\S]*?```|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\begin\{(?:equation|align|gather|multline|table|tabular|longtable)\*?\}[\s\S]*?\\end\{(?:equation|align|gather|multline|table|tabular|longtable)\*?\}|(?:^\|[^\n]+\|\s*(?:\n|$)){2,})/gm;

  let cursor = 0;
  let match: RegExpExecArray | null;

  const pushProseBlocks = (prose: string, proseStart: number) => {
    const paraRe = /[^\n]+(?:\n(?!\s*\n)[^\n]+)*/g;
    let pMatch: RegExpExecArray | null;
    while ((pMatch = paraRe.exec(prose)) !== null) {
      const pText = pMatch[0];
      const pStart = proseStart + pMatch.index;
      const pEnd = pStart + pText.length;
      units.push({ text: pText, startOffset: pStart, endOffset: pEnd, atomic: false });
    }
  };

  while ((match = atomicRe.exec(sectionText)) !== null) {
    if (match.index > cursor) {
      pushProseBlocks(sectionText.slice(cursor, match.index), baseOffset + cursor);
    }
    const start = baseOffset + match.index;
    const end = start + match[0].length;
    units.push({ text: match[0], startOffset: start, endOffset: end, atomic: true });
    cursor = match.index + match[0].length;
  }

  if (cursor < sectionText.length) {
    pushProseBlocks(sectionText.slice(cursor), baseOffset + cursor);
  }
  return units;
}

function splitOversizedProseUnit(unit: AtomicSegment, maxChars: number): AtomicSegment[] {
  if (unit.text.length <= maxChars) return [unit];
  const out: AtomicSegment[] = [];
  const sentences = unit.text.match(/[^.!?\n]+(?:[.!?]+(?:\s+|$)|\n+|$)/g) || [unit.text];
  let curStart = unit.startOffset;
  let buf = '';

  for (const sentence of sentences) {
    if (buf && buf.length + sentence.length > maxChars) {
      out.push({ text: buf.trimEnd(), startOffset: curStart, endOffset: curStart + buf.length, atomic: false });
      curStart += buf.length;
      buf = '';
    }
    if (sentence.length > maxChars) {
      if (buf) {
        out.push({ text: buf.trimEnd(), startOffset: curStart, endOffset: curStart + buf.length, atomic: false });
        curStart += buf.length;
        buf = '';
      }
      for (let i = 0; i < sentence.length; i += maxChars) {
        const piece = sentence.slice(i, i + maxChars);
        out.push({
          text: piece,
          startOffset: curStart + i,
          endOffset: curStart + i + piece.length,
          atomic: false,
        });
      }
      curStart += sentence.length;
    } else {
      buf += sentence;
    }
  }
  if (buf) {
    out.push({ text: buf.trimEnd(), startOffset: curStart, endOffset: curStart + buf.length, atomic: false });
  }
  return out;
}

function lineNumberAtOffset(text: string, offset: number): number {
  if (offset <= 0) return 1;
  return text.slice(0, Math.min(offset, text.length)).split('\n').length;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'when', 'where', 'which',
  'about', 'into', 'over', 'under', 'does', 'have', 'been', 'were', 'they', 'their',
  'there', 'these', 'those', 'will', 'would', 'could', 'should', 'using', 'based',
]);

function queryKeywords(question: string): string[] {
  const words = (question || '').toLowerCase().match(/[a-z0-9_.-]{3,}/g) || [];
  return [...new Set(words.filter(w => !STOPWORDS.has(w)))];
}

export function scoreChunkRelevance(chunk: Omit<ResearchChunk, 'relevanceScore'>, question: string): number {
  const keywords = queryKeywords(question);
  if (!keywords.length) return 1;
  const hayText = chunk.text.toLowerCase();
  const hayTitle = `${chunk.sourceTitle} ${chunk.sectionTitle}`.toLowerCase();

  let score = 0;
  for (const kw of keywords) {
    if (hayTitle.includes(kw)) score += 4;
    let idx = hayText.indexOf(kw);
    let hits = 0;
    while (idx >= 0 && hits < 8) {
      hits += 1;
      idx = hayText.indexOf(kw, idx + kw.length);
    }
    score += hits * 1.5;
  }
  if (chunk.hasFormulas && /\b(formula|equation|theorem|proof|bound|derive|integral|matrix|rate)\b/i.test(question)) {
    score += 2;
  }
  if (chunk.hasTables && /\b(table|metric|benchmark|compare|comparison|parameter|result|score)\b/i.test(question)) {
    score += 2;
  }
  return Number(score.toFixed(2));
}

export interface ChunkingPlan {
  intent: QueryIntentKind;
  chunkingSkipped: boolean;
  totalChars: number;
  allChunks: ResearchChunk[];
  selectedChunks: ResearchChunk[];
  skippedChunks: Array<{ chunkId: string; sourceId: string; sectionTitle: string; reason: string }>;
}

const NON_CONTENT_SECTION_RE = /^(?:contents|table of contents|references|external links|see also|further reading|notes|sources|bibliography|citations|footnotes|navigation|gallery|related (?:articles|topics|links)|works cited)$/i;
const WANTS_REFERENCES_RE = /\b(?:reference|references|citation|citations|bibliograph|external links?|further reading|footnotes?|sources?|see also)\b/i;

export function splitIntoSemanticChunks(
  documents: ExtractedDocument[],
  budget: ContextBudget,
  question: string,
  options?: {
    overlapChars?: number;
    maxChunkChars?: number;
    maxSelectedChunks?: number;
    forceChunking?: boolean;
  }
): ChunkingPlan {
  const totalChars = documents.reduce((sum, doc) => sum + doc.text.length, 0);
  const intent = classifyResearchQueryIntent(question);

  if (!options?.forceChunking && documents.length > 0 && budget.fitsWithoutChunking(totalChars)) {
    const wholeChunks: ResearchChunk[] = documents.map((doc, idx) => {
      const base: Omit<ResearchChunk, 'relevanceScore'> = {
        chunkId: `${doc.sourceId}-chunk-1`,
        sourceId: doc.sourceId,
        url: doc.url,
        sourceTitle: doc.title,
        sectionId: doc.sections[0]?.id || `${doc.sourceId}-sec-1`,
        sectionTitle: doc.sections.length === 1 ? doc.sections[0].title : 'Complete extracted source',
        chunkIndex: idx,
        startOffset: 0,
        endOffset: doc.text.length,
        lineStart: 1,
        lineEnd: Math.max(1, doc.text.split('\n').length),
        overlapBeforeChars: 0,
        text: doc.text,
        charCount: doc.text.length,
        estimatedTokens: estimateTokens(doc.text),
        hasFormulas: doc.formulaCount > 0,
        hasTables: doc.tableCount > 0,
      };
      return { ...base, relevanceScore: scoreChunkRelevance(base, question) };
    });
    return {
      intent,
      chunkingSkipped: true,
      totalChars,
      allChunks: wholeChunks,
      selectedChunks: wholeChunks,
      skippedChunks: [],
    };
  }

  const maxChunkChars = Math.max(800, options?.maxChunkChars ?? budget.recommendedChunkChars);
  const overlapChars = Math.min(Math.floor(maxChunkChars * 0.15), Math.max(0, options?.overlapChars ?? Math.min(320, Math.floor(maxChunkChars * 0.1))));
  const allChunks: ResearchChunk[] = [];
  const skippedChunks: ChunkingPlan['skippedChunks'] = [];

  for (const doc of documents) {
    let docChunkCounter = 0;
    const rawSections = doc.sections.length
      ? doc.sections
      : [{
          id: `${doc.sourceId}-sec-1`,
          title: 'Document body',
          level: 1,
          startOffset: 0,
          endOffset: doc.text.length,
          lineStart: 1,
          lineEnd: Math.max(1, doc.text.split('\n').length),
          charCount: doc.text.length,
          hasFormulas: doc.formulaCount > 0,
          hasTables: doc.tableCount > 0,
        }];
    const allowMetaSections = WANTS_REFERENCES_RE.test(question);
    const filteredSections = !allowMetaSections && rawSections.length > 1
      ? rawSections.filter(sec => !NON_CONTENT_SECTION_RE.test(sec.title.trim()))
      : rawSections;
    const sections = filteredSections.length ? filteredSections : rawSections;
    if (sections.length < rawSections.length) {
      for (const sec of rawSections) {
        if (NON_CONTENT_SECTION_RE.test(sec.title.trim())) {
          skippedChunks.push({
            chunkId: `${doc.sourceId}-${sec.id}`,
            sourceId: doc.sourceId,
            sectionTitle: sec.title,
            reason: 'Skipped non-content navigation/reference section.',
          });
        }
      }
    }
    const seenSectionSigs = new Set<string>();

    let previousTail = '';
    for (const sec of sections) {
      const secText = doc.text.slice(sec.startOffset, sec.endOffset);
      if (!secText.trim()) continue;
      const sig = `${sec.title.trim().toLowerCase()}::${secText.trim().slice(0, 240)}`;
      if (seenSectionSigs.has(sig)) {
        skippedChunks.push({
          chunkId: `${doc.sourceId}-${sec.id}`,
          sourceId: doc.sourceId,
          sectionTitle: sec.title,
          reason: 'Skipped duplicate section heading/content.',
        });
        continue;
      }
      seenSectionSigs.add(sig);
      const rawUnits = segmentIntoSemanticUnits(secText, sec.startOffset);
      const units = rawUnits.flatMap(u =>
        u.atomic && u.text.length > maxChunkChars * 1.4
          ? splitOversizedProseUnit(u, maxChunkChars)
          : u.atomic
          ? [u]
          : splitOversizedProseUnit(u, maxChunkChars)
      );

      let currentUnits: AtomicSegment[] = [];
      let currentLen = 0;

      const flush = () => {
        if (!currentUnits.length) return;
        const startOffset = currentUnits[0].startOffset;
        const endOffset = currentUnits[currentUnits.length - 1].endOffset;
        const coreText = doc.text.slice(startOffset, endOffset).trim();
        if (!coreText) {
          currentUnits = [];
          currentLen = 0;
          return;
        }
        const overlapPrefix = previousTail && overlapChars > 0 ? previousTail : '';
        const text = overlapPrefix ? `${overlapPrefix}\n\n${coreText}` : coreText;
        docChunkCounter += 1;
        const counts = countPatternMatches(coreText);
        const base: Omit<ResearchChunk, 'relevanceScore'> = {
          chunkId: `${doc.sourceId}-chunk-${docChunkCounter}`,
          sourceId: doc.sourceId,
          url: doc.url,
          sourceTitle: doc.title,
          sectionId: sec.id,
          sectionTitle: sec.title,
          chunkIndex: allChunks.length,
          startOffset,
          endOffset,
          lineStart: lineNumberAtOffset(doc.text, startOffset),
          lineEnd: lineNumberAtOffset(doc.text, Math.max(startOffset, endOffset - 1)),
          overlapBeforeChars: overlapPrefix.length,
          text,
          charCount: text.length,
          estimatedTokens: estimateTokens(text),
          hasFormulas: counts.formulaCount > 0,
          hasTables: counts.tableCount > 0,
        };
        allChunks.push({ ...base, relevanceScore: scoreChunkRelevance(base, question) });
        previousTail = overlapChars > 0 ? coreText.slice(-overlapChars).replace(/^\S*\s+/, '') : '';
        currentUnits = [];
        currentLen = 0;
      };

      for (const unit of units) {
        const nextLen = currentLen + (currentUnits.length ? 2 : 0) + unit.text.length;
        if (currentUnits.length && nextLen > maxChunkChars - overlapChars) {
          flush();
        }
        currentUnits.push(unit);
        currentLen += (currentUnits.length > 1 ? 2 : 0) + unit.text.length;
      }
      flush();
    }
  }

  let selectedChunks = [...allChunks];

  if (intent === 'targeted') {
    const ranked = [...allChunks].sort((a, b) =>
      b.relevanceScore !== a.relevanceScore ? b.relevanceScore - a.relevanceScore : a.chunkIndex - b.chunkIndex
    );
    const maxSelected = options?.maxSelectedChunks ?? ranked.length;
    selectedChunks = ranked.slice(0, maxSelected);
    for (const skipped of ranked.slice(maxSelected)) {
      skippedChunks.push({
        chunkId: skipped.chunkId,
        sourceId: skipped.sourceId,
        sectionTitle: skipped.sectionTitle,
        reason: 'Lower relevance under targeted-query chunk budget.',
      });
    }
  } else if (typeof options?.maxSelectedChunks === 'number' && options.maxSelectedChunks < allChunks.length) {
    selectedChunks = allChunks.slice(0, options.maxSelectedChunks);
    for (const skipped of allChunks.slice(options.maxSelectedChunks)) {
      skippedChunks.push({
        chunkId: skipped.chunkId,
        sourceId: skipped.sourceId,
        sectionTitle: skipped.sectionTitle,
        reason: 'Excluded by request or cloud budget ceiling.',
      });
    }
  }

  return {
    intent,
    chunkingSkipped: false,
    totalChars,
    allChunks,
    selectedChunks,
    skippedChunks,
  };
}

export interface CoverageReport {
  totalSources: number;
  truncatedSources: number;
  totalChunks: number;
  selectedChunks: number;
  processedChunks: number;
  skippedChunks: number;
  filteredNonContentCount?: number;
  failedChunks: number;
  coveragePercent: number;
  partialCoverage: boolean;
  partialReasons: string[];
  sectionsCovered: string[];
  sectionsSkippedOrFailed: Array<{ chunkId: string; sourceId: string; sectionTitle: string; status: 'skipped' | 'failed'; reason: string }>;
}

export function buildCoverageReport(params: {
  documents: ExtractedDocument[];
  plan: ChunkingPlan;
  completedChunkIds: Set<string>;
  failedChunks: Array<{ chunkId: string; sourceId: string; sectionTitle: string; reason: string }>;
  additionalSkipped?: Array<{ chunkId: string; sourceId: string; sectionTitle: string; reason: string }>;
}): CoverageReport {
  const { documents, plan, completedChunkIds, failedChunks, additionalSkipped = [] } = params;
  const allSkipped = [...plan.skippedChunks, ...additionalSkipped];
  const truncatedDocs = documents.filter(d => d.truncated);

  const isFilteredMetaSkip = (item: { reason: string }) =>
    /non-content navigation\/reference section|duplicate section heading\/content/i.test(item.reason);
  const filteredNonContent = allSkipped.filter(isFilteredMetaSkip);
  const substantiveSkipped = allSkipped.filter(item => !isFilteredMetaSkip(item));

  const rawTotalChars = Math.max(1, documents.reduce((s, d) => s + Math.max(d.originalChars, d.text.length), 0));
  const contentChars = plan.allChunks.reduce((sum, c) => sum + Math.max(0, c.endOffset - c.startOffset), 0);
  const processedChunkSet = new Set(completedChunkIds);
  const coveredChars = plan.allChunks
    .filter(c => processedChunkSet.has(c.chunkId))
    .reduce((sum, c) => sum + Math.max(0, c.endOffset - c.startOffset), 0);

  const denominator = !truncatedDocs.length && filteredNonContent.length > 0 && contentChars > 0
    ? contentChars
    : rawTotalChars;

  const coveragePercent = plan.chunkingSkipped && !truncatedDocs.length && failedChunks.length === 0
    ? 100
    : Math.min(100, Math.max(0, Math.round((coveredChars / Math.max(1, denominator)) * 100)));

  const partialReasons: string[] = [];
  for (const doc of truncatedDocs) {
    if (doc.partialReason) partialReasons.push(`${doc.sourceId}: ${doc.partialReason}`);
  }
  if (substantiveSkipped.length > 0) {
    partialReasons.push(`${substantiveSkipped.length} chunk${substantiveSkipped.length === 1 ? '' : 's'} skipped.`);
  }
  if (failedChunks.length > 0) {
    partialReasons.push(`${failedChunks.length} chunk${failedChunks.length === 1 ? '' : 's'} failed.`);
  }

  const sectionsCovered = [...new Set(
    plan.allChunks.filter(c => processedChunkSet.has(c.chunkId)).map(c => `${c.sourceId}: ${c.sectionTitle}`)
  )];

  const sectionsSkippedOrFailed: CoverageReport['sectionsSkippedOrFailed'] = [
    ...allSkipped.map(item => ({ ...item, status: 'skipped' as const })),
    ...failedChunks.map(item => ({ ...item, status: 'failed' as const })),
  ];

  return {
    totalSources: documents.length,
    truncatedSources: truncatedDocs.length,
    totalChunks: plan.allChunks.length,
    selectedChunks: plan.selectedChunks.length,
    processedChunks: processedChunkSet.size,
    skippedChunks: substantiveSkipped.length,
    filteredNonContentCount: filteredNonContent.length,
    failedChunks: failedChunks.length,
    coveragePercent,
    partialCoverage: truncatedDocs.length > 0 || substantiveSkipped.length > 0 || failedChunks.length > 0,
    partialReasons,
    sectionsCovered,
    sectionsSkippedOrFailed,
  };
}
