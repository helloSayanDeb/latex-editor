export interface MathSpan {
  expression: string;
  from: number;
  to: number;
  display: boolean;
  kind: 'inline' | 'display' | 'env';
  envName?: string;
}

const MATH_ENVS = new Set([
  'equation',
  'equation*',
  'align',
  'align*',
  'gather',
  'gather*',
  'multline',
  'multline*',
  'displaymath',
]);

const ALIGNED_ENVS = new Set(['align', 'align*']);
const GATHERED_ENVS = new Set(['gather', 'gather*', 'multline', 'multline*']);

const LITERAL_ENVS = new Set([
  'verbatim',
  'verbatim*',
  'Verbatim',
  'Verbatim*',
  'BVerbatim',
  'LVerbatim',
  'lstlisting',
  'minted',
  'comment',
  'filecontents',
  'filecontents*',
  'luacode',
  'luacode*',
  'pycode',
  'python',
]);

function skipLineComment(doc: string, start: number): number {
  let i = start;
  while (i < doc.length && doc[i] !== '\n' && doc[i] !== '\r') {
    i++;
  }
  return i;
}

function commandLength(doc: string, index: number): number {
  if (index + 1 >= doc.length) return 1;
  const next = doc[index + 1];
  if (/[A-Za-z@]/.test(next)) {
    let end = index + 2;
    while (end < doc.length && /[A-Za-z@]/.test(doc[end])) {
      end++;
    }
    if (end < doc.length && doc[end] === '*') {
      end++;
    }
    return end - index;
  }
  return 2;
}

function isBlankLineBreak(doc: string, index: number): boolean {
  let i = index;
  if (doc[i] === '\r' && doc[i + 1] === '\n') {
    i += 2;
  } else if (doc[i] === '\n') {
    i += 1;
  } else {
    return false;
  }
  while (i < doc.length && (doc[i] === ' ' || doc[i] === '\t')) {
    i++;
  }
  return doc[i] === '\n' || (doc[i] === '\r' && doc[i + 1] === '\n');
}

function findClosingInlineDollar(doc: string, start: number): number {
  let i = start;
  while (i < doc.length) {
    const ch = doc[i];
    if (ch === '%') {
      i = skipLineComment(doc, i);
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (isBlankLineBreak(doc, i)) return -1;
      i += ch === '\r' && doc[i + 1] === '\n' ? 2 : 1;
      continue;
    }
    if (ch === '\\') {
      i += commandLength(doc, i);
      continue;
    }
    if (ch === '$') {
      // Inline $...$ must not cross unescaped $$.
      if (doc[i + 1] === '$') return -1;
      return i;
    }
    i++;
  }
  return -1;
}

function findClosingDisplayDollar(doc: string, start: number): number {
  let i = start;
  while (i < doc.length) {
    const ch = doc[i];
    if (ch === '%') {
      i = skipLineComment(doc, i);
      continue;
    }
    if (ch === '\\') {
      i += commandLength(doc, i);
      continue;
    }
    if (ch === '$' && doc[i + 1] === '$') {
      return i;
    }
    i++;
  }
  return -1;
}

function findClosingDelimiter(doc: string, start: number, closeChar: ')' | ']'): number {
  let i = start;
  while (i < doc.length) {
    const ch = doc[i];
    if (ch === '%') {
      i = skipLineComment(doc, i);
      continue;
    }
    if (ch === '\\') {
      if (doc[i + 1] === closeChar) {
        return i;
      }
      i += commandLength(doc, i);
      continue;
    }
    i++;
  }
  return -1;
}

function matchEnvTag(doc: string, index: number): { kind: 'begin' | 'end'; name: string; end: number } | null {
  const slice = doc.slice(index, index + 80);
  const match = slice.match(/^\\(begin|end)\s*\{([A-Za-z@][A-Za-z0-9@*_-]*)\}/);
  if (!match) return null;
  return {
    kind: match[1] as 'begin' | 'end',
    name: match[2],
    end: index + match[0].length,
  };
}

function findClosingEnvironment(doc: string, start: number, envName: string, ignoreComments: boolean): { closeStart: number; closeEnd: number } | null {
  let i = start;
  let depth = 1;
  while (i < doc.length) {
    const ch = doc[i];
    if (!ignoreComments && ch === '%') {
      i = skipLineComment(doc, i);
      continue;
    }
    if (ch === '\\') {
      const tag = matchEnvTag(doc, i);
      if (tag && tag.name === envName) {
        if (tag.kind === 'begin') {
          depth++;
        } else {
          depth--;
          if (depth === 0) {
            return { closeStart: i, closeEnd: tag.end };
          }
        }
        i = tag.end;
        continue;
      }
      i += commandLength(doc, i);
      continue;
    }
    i++;
  }
  return null;
}

function stripBraceCommand(tex: string, commandNames: Set<string>): string {
  let result = '';
  let i = 0;
  while (i < tex.length) {
    if (tex[i] === '%') {
      const end = skipLineComment(tex, i);
      result += tex.slice(i, end);
      i = end;
      continue;
    }
    if (tex[i] === '\\') {
      const len = commandLength(tex, i);
      const rawCmd = tex.slice(i + 1, i + len);
      const baseName = rawCmd.endsWith('*') ? rawCmd.slice(0, -1) : rawCmd;
      if (commandNames.has(baseName)) {
        let j = i + len;
        while (j < tex.length && (tex[j] === ' ' || tex[j] === '\t')) {
          j++;
        }
        if (tex[j] === '{') {
          let depth = 1;
          j++;
          while (j < tex.length && depth > 0) {
            if (tex[j] === '\\') {
              j += 2;
              continue;
            }
            if (tex[j] === '{') depth++;
            else if (tex[j] === '}') depth--;
            j++;
          }
          if (depth === 0) {
            i = j;
            continue;
          }
        }
      }
      result += tex.slice(i, i + len);
      i += len;
      continue;
    }
    result += tex[i];
    i++;
  }
  return result;
}

function prepareMathExpression(raw: string, envName?: string): string {
  const cleaned = stripBraceCommand(raw, new Set(['label', 'tag'])).trim();
  if (!envName) return cleaned;
  if (ALIGNED_ENVS.has(envName)) {
    return cleaned ? `\\begin{aligned}\n${cleaned}\n\\end{aligned}` : '\\begin{aligned}\\end{aligned}';
  }
  if (GATHERED_ENVS.has(envName)) {
    return cleaned ? `\\begin{gathered}\n${cleaned}\n\\end{gathered}` : '\\begin{gathered}\\end{gathered}';
  }
  return cleaned;
}

export function findMathSpanAt(doc: string, pos: number): MathSpan | null {
  if (!doc || pos < 0 || pos > doc.length) return null;

  let i = 0;
  while (i < doc.length) {
    if (i > pos) return null;

    const ch = doc[i];
    if (ch === '%') {
      const commentEnd = skipLineComment(doc, i);
      if (pos <= commentEnd) return null;
      i = commentEnd;
      continue;
    }

    if (ch === '\\') {
      if (doc[i + 1] === '(') {
        const closeStart = findClosingDelimiter(doc, i + 2, ')');
        if (closeStart >= 0) {
          const to = closeStart + 2;
          if (pos >= i && pos <= to) {
            return {
              expression: prepareMathExpression(doc.slice(i + 2, closeStart)),
              from: i,
              to,
              display: false,
              kind: 'inline',
            };
          }
          i = to;
          continue;
        }
        i += 2;
        continue;
      }

      if (doc[i + 1] === '[') {
        const closeStart = findClosingDelimiter(doc, i + 2, ']');
        if (closeStart >= 0) {
          const to = closeStart + 2;
          if (pos >= i && pos <= to) {
            return {
              expression: prepareMathExpression(doc.slice(i + 2, closeStart)),
              from: i,
              to,
              display: true,
              kind: 'display',
            };
          }
          i = to;
          continue;
        }
        i += 2;
        continue;
      }

      const tag = matchEnvTag(doc, i);
      if (tag && tag.kind === 'begin') {
        if (LITERAL_ENVS.has(tag.name)) {
          const closed = findClosingEnvironment(doc, tag.end, tag.name, true);
          if (closed) {
            if (pos >= i && pos <= closed.closeEnd) return null;
            i = closed.closeEnd;
            continue;
          }
          return null;
        }
        if (MATH_ENVS.has(tag.name)) {
          const closed = findClosingEnvironment(doc, tag.end, tag.name, false);
          if (closed) {
            if (pos >= i && pos <= closed.closeEnd) {
              return {
                expression: prepareMathExpression(doc.slice(tag.end, closed.closeStart), tag.name),
                from: i,
                to: closed.closeEnd,
                display: true,
                kind: 'env',
                envName: tag.name,
              };
            }
            i = closed.closeEnd;
            continue;
          }
          i = tag.end;
          continue;
        }
      }

      i += commandLength(doc, i);
      continue;
    }

    if (ch === '$') {
      if (doc[i + 1] === '$') {
        const closeStart = findClosingDisplayDollar(doc, i + 2);
        if (closeStart >= 0) {
          const to = closeStart + 2;
          if (pos >= i && pos <= to) {
            return {
              expression: prepareMathExpression(doc.slice(i + 2, closeStart)),
              from: i,
              to,
              display: true,
              kind: 'display',
            };
          }
          i = to;
          continue;
        }
        i += 2;
        continue;
      }

      const closeStart = findClosingInlineDollar(doc, i + 1);
      if (closeStart >= 0) {
        const to = closeStart + 1;
        if (pos >= i && pos <= to) {
          return {
            expression: prepareMathExpression(doc.slice(i + 1, closeStart)),
            from: i,
            to,
            display: false,
            kind: 'inline',
          };
        }
        i = to;
        continue;
      }
      i += 1;
      continue;
    }

    i++;
  }

  return null;
}
