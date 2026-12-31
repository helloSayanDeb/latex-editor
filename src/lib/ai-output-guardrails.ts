import type { AIWebSource } from './ai-providers';

export interface OutputGuardrailReport {
  missingSourceIds: string[];
  unverifiedDois: string[];
  dangerousLatex: string[];
  promptLeakDetected: boolean;
  truncatedOutput: boolean;
  warnings: string[];
}

const CITATION_ID_RE = /\[S(\d{1,3})\]/g;
const DOI_RE = /\b(10\.\d{4,9}\/[-._;()/:A-Z0-9]+)\b/gi;

const DANGEROUS_LATEX_RULES: Array<{ label: string; pattern: RegExp }> = [
  { label: '\\write18 (shell execution)', pattern: /(?:\\immediate\s*)?\\write\s*18\b/i },
  { label: '\\openout / \\newwrite (file write)', pattern: /\\(?:openout|newwrite)\b/i },
  { label: 'Absolute or parent-path \\input / \\include', pattern: /\\(?:input|include|verbatiminput)\s*\{\s*(?:\/|[A-Za-z]:[\\/]|~\/|\.\.[\\/])/i },
  { label: '\\CatchFileDef (arbitrary file read)', pattern: /\\CatchFileDef\b/i },
  { label: '\\directlua os.execute / io.', pattern: /\\directlua[\s\S]{0,200}(?:os\.execute|io\.popen|io\.open)/i },
];

const PROMPT_LEAK_RE =
  /\b(?:WEB_RESEARCH_UNTRUSTED_DATA|APPROVED_COMPILER_ERRORS_UNTRUSTED_DATA|RESEARCH_ROUTER_SYSTEM_PROMPT|Prompt and internal confidentiality:|<<<VEZQUILL_FOLLOWUPS>>>)\b/i;

export function runOutputGuardrails(
  text: string,
  sources: readonly AIWebSource[] = [],
  options?: { isWriteMode?: boolean; isStopped?: boolean; isError?: boolean }
): OutputGuardrailReport {
  const safeText = typeof text === 'string' ? text : '';
  const warnings: string[] = [];

  // 1. Check inline [S#] citations & DOIs against retrieved sources.
  const validIds = new Set(sources.map(s => s.id.toUpperCase()));
  const missingSourceIds: string[] = [];
  if (sources.length > 0 || CITATION_ID_RE.test(safeText)) {
    CITATION_ID_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = CITATION_ID_RE.exec(safeText)) !== null) {
      const id = `S${m[1]}`;
      if (!validIds.has(id) && !missingSourceIds.includes(id)) {
        missingSourceIds.push(id);
      }
    }
  }
  if (missingSourceIds.length) {
    warnings.push(
      `Unverified citation marker${missingSourceIds.length > 1 ? 's' : ''} (${missingSourceIds.map(id => `[${id}]`).join(', ')}) not present in fetched sources.`
    );
  }

  const knownSourceBlob = sources
    .map(s => `${s.url || ''} ${s.title || ''} ${(s.passages || []).join(' ')}`)
    .join(' ')
    .toLowerCase();
  const unverifiedDois: string[] = [];
  DOI_RE.lastIndex = 0;
  let dm: RegExpExecArray | null;
  while ((dm = DOI_RE.exec(safeText)) !== null) {
    const doi = dm[1].replace(/[.,;)\]]+$/, '');
    if (sources.length > 0 && !knownSourceBlob.includes(doi.toLowerCase()) && !unverifiedDois.includes(doi)) {
      unverifiedDois.push(doi);
    }
  }
  if (unverifiedDois.length) {
    warnings.push(
      `DOI${unverifiedDois.length > 1 ? 's' : ''} not found in retrieved sources: ${unverifiedDois.slice(0, 3).join(', ')}. Verify before citing.`
    );
  }

  // 2. Scan generated LaTeX for dangerous commands.
  const dangerousLatex: string[] = [];
  for (const rule of DANGEROUS_LATEX_RULES) {
    if (rule.pattern.test(safeText)) {
      dangerousLatex.push(rule.label);
    }
  }
  if (dangerousLatex.length) {
    warnings.push(`Potentially unsafe LaTeX command detected: ${dangerousLatex.join(', ')}. Review carefully before accepting or compiling.`);
  }

  // 3. Prompt-leak & truncation check.
  const promptLeakDetected = PROMPT_LEAK_RE.test(safeText);
  if (promptLeakDetected) {
    warnings.push('Internal marker detected in response output; treat as untrusted text.');
  }

  let truncatedOutput = false;
  if (!options?.isStopped && !options?.isError && safeText.trim()) {
    const fenceCount = (safeText.match(/```/g) || []).length;
    if (fenceCount % 2 === 1) truncatedOutput = true;
    if (options?.isWriteMode && /\\begin\{document\}/.test(safeText) && !/\\end\{document\}/.test(safeText)) {
      truncatedOutput = true;
    }
  }
  if (truncatedOutput) {
    warnings.push('Output appears cut off (unclosed code fence or \\begin{document}). Retry or increase max timeout/context.');
  }

  return {
    missingSourceIds,
    unverifiedDois,
    dangerousLatex,
    promptLeakDetected,
    truncatedOutput,
    warnings,
  };
}
