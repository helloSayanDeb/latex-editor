import { escapeLatexText } from './latex-text';

export interface ParsedTableGrid {
  rows: string[][];
  rowCount: number;
  colCount: number;
  sourceFormat: 'html' | 'tsv' | 'csv';
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (full, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower in NAMED_ENTITIES) {
      return NAMED_ENTITIES[lower];
    }
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    return full;
  });
}

function cleanHtmlCell(raw: string): string {
  const withBreaks = raw.replace(/<br\s*\/?>/gi, ' ');
  const stripped = withBreaks.replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(stripped).replace(/\s+/g, ' ').trim();
}

function normalizeGrid(rawRows: string[][], sourceFormat: 'html' | 'tsv' | 'csv'): ParsedTableGrid | null {
  const rows = rawRows.filter((row) => row.length > 0);
  if (rows.length < 2) return null;

  let colCount = 0;
  let rowsWithMultipleCols = 0;
  for (const row of rows) {
    if (row.length > colCount) colCount = row.length;
    if (row.length >= 2) rowsWithMultipleCols++;
  }

  if (colCount < 2 || rowsWithMultipleCols < 2) return null;

  const normalized = rows.map((row) => {
    const padded = row.slice(0, colCount);
    while (padded.length < colCount) {
      padded.push('');
    }
    return padded;
  });

  return {
    rows: normalized,
    rowCount: normalized.length,
    colCount,
    sourceFormat,
  };
}

function parseHtmlTable(html: string): ParsedTableGrid | null {
  const tableMatch = html.match(/<table\b[^>]*>([\s\S]*?)<\/table>/i);
  if (!tableMatch) return null;

  const tableHtml = tableMatch[1];
  const rows: string[][] = [];
  const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(tableHtml)) !== null) {
    const rowHtml = rowMatch[1];
    const cells: string[] = [];
    const cellRegex = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
      cells.push(cleanHtmlCell(cellMatch[1]));
    }
    if (cells.length > 0) {
      rows.push(cells);
    }
  }

  return normalizeGrid(rows, 'html');
}

function parseDelimitedText(text: string, delimiter: '\t' | ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;
  let i = 0;

  while (i < text.length) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }

    if (!fieldStarted && ch === '"') {
      inQuotes = true;
      fieldStarted = true;
      i++;
      continue;
    }

    if (ch === delimiter) {
      row.push(field.trim());
      field = '';
      fieldStarted = false;
      i++;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
      fieldStarted = false;
      if (ch === '\r' && text[i + 1] === '\n') {
        i += 2;
      } else {
        i++;
      }
      continue;
    }

    field += ch;
    fieldStarted = true;
    i++;
  }

  if (fieldStarted || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  while (rows.length > 0 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') {
    rows.pop();
  }

  return rows;
}

export function parseTableClipboard(opts: { text?: string; html?: string }): ParsedTableGrid | null {
  if (!opts) return null;

  if (typeof opts.html === 'string' && opts.html.trim()) {
    const htmlGrid = parseHtmlTable(opts.html);
    if (htmlGrid) return htmlGrid;
  }

  const text = typeof opts.text === 'string' ? opts.text : '';
  if (!text.trim()) return null;

  if (text.includes('\t')) {
    const tsvGrid = normalizeGrid(parseDelimitedText(text, '\t'), 'tsv');
    if (tsvGrid) return tsvGrid;
  }

  if (text.includes(',')) {
    const csvGrid = normalizeGrid(parseDelimitedText(text, ','), 'csv');
    if (csvGrid) return csvGrid;
  }

  return null;
}

export function gridToLatexTabular(
  grid: ParsedTableGrid,
  options?: { booktabs?: boolean; headerRow?: boolean },
): string {
  if (!grid || grid.rows.length === 0 || grid.colCount <= 0) return '';

  const booktabs = options?.booktabs ?? true;
  const headerRow = options?.headerRow ?? true;
  const cols = 'l'.repeat(grid.colCount);

  const formatRow = (cells: string[]): string => {
    const normalized: string[] = [];
    for (let c = 0; c < grid.colCount; c++) {
      normalized.push(escapeLatexText(cells[c] ?? ''));
    }
    return `${normalized.join(' & ')} \\\\`;
  };

  const lines: string[] = [`\\begin{tabular}{${cols}}`];

  if (booktabs) {
    lines.push('\\toprule');
    if (headerRow && grid.rows.length > 1) {
      lines.push(formatRow(grid.rows[0]));
      lines.push('\\midrule');
      for (let r = 1; r < grid.rows.length; r++) {
        lines.push(formatRow(grid.rows[r]));
      }
    } else {
      for (const row of grid.rows) {
        lines.push(formatRow(row));
      }
    }
    lines.push('\\bottomrule');
  } else {
    lines.push('\\hline');
    if (headerRow && grid.rows.length > 1) {
      lines.push(`${formatRow(grid.rows[0])} \\hline`);
      for (let r = 1; r < grid.rows.length; r++) {
        lines.push(formatRow(grid.rows[r]));
      }
    } else {
      for (const row of grid.rows) {
        lines.push(formatRow(row));
      }
    }
    lines.push('\\hline');
  }

  lines.push('\\end{tabular}');
  return lines.join('\n');
}
