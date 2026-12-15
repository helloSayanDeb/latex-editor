export interface ProjectOutlineItem {
  file: string;
  line: number;
  level: number;
  kind: 'part' | 'chapter' | 'section' | 'subsection' | 'subsubsection';
  title: string;
}

const SECTION_LEVELS: Record<ProjectOutlineItem['kind'], number> = {
  part: 0,
  chapter: 1,
  section: 2,
  subsection: 3,
  subsubsection: 4,
};

const SECTION_CMD_REGEX = /\\(part|chapter|section|subsection|subsubsection)\*?(?:\s*\[[^\]]*\])?\s*\{/g;

function stripLatexLineComment(line: string): string {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') {
      i++;
      continue;
    }
    if (line[i] === '%') {
      return line.slice(0, i);
    }
  }
  return line;
}

function extractBraceArgument(line: string, openBraceIndex: number): { value: string; end: number } | null {
  if (line[openBraceIndex] !== '{') return null;
  let depth = 1;
  let i = openBraceIndex + 1;
  while (i < line.length && depth > 0) {
    if (line[i] === '\\') {
      i += 2;
      continue;
    }
    if (line[i] === '{') depth++;
    else if (line[i] === '}') depth--;
    i++;
  }
  if (depth !== 0) return null;
  return {
    value: line.slice(openBraceIndex + 1, i - 1),
    end: i,
  };
}

export function buildProjectOutline(
  files: Record<string, string>,
  mainFile = 'main.tex',
): ProjectOutlineItem[] {
  const items: ProjectOutlineItem[] = [];
  const texFiles = Object.keys(files)
    .filter((file) => {
      if (!file.toLowerCase().endsWith('.tex')) return false;
      const content = files[file];
      return typeof content === 'string' && !content.startsWith('data:');
    })
    .sort((a, b) => {
      if (a === mainFile) return -1;
      if (b === mainFile) return 1;
      return a.localeCompare(b);
    });

  for (const file of texFiles) {
    const lines = files[file].split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx++) {
      const cleaned = stripLatexLineComment(lines[idx]);
      if (!cleaned.includes('\\')) continue;

      SECTION_CMD_REGEX.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = SECTION_CMD_REGEX.exec(cleaned)) !== null) {
        const kind = match[1] as ProjectOutlineItem['kind'];
        const openBraceIndex = match.index + match[0].length - 1;
        const arg = extractBraceArgument(cleaned, openBraceIndex);
        if (!arg) continue;
        const title = arg.value.replace(/\s+/g, ' ').trim();
        if (!title) continue;
        items.push({
          file,
          line: idx + 1,
          level: SECTION_LEVELS[kind],
          kind,
          title,
        });
        SECTION_CMD_REGEX.lastIndex = arg.end;
      }
    }
  }

  return items;
}
