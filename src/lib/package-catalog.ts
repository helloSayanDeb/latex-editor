export const PACKAGE_FILE = /^[A-Za-z0-9][A-Za-z0-9_.+-]{0,120}\.(?:sty|cls|def|clo|bbx|cbx|lbx|bst|ldf|fd|cfg|tfm|pfb|enc|code\.tex)$/i;

const batchLimit = 8;

// Only diagnostic forms with a known resource type may start a catalog lookup.
// Keep the original log for display. TeX hard-wraps even in the middle of words.
export function missingPackageFiles(log: string, projectFiles: string[] = []): string[] {
  const supplied = new Set(projectFiles.map(name => pathBasename(name).toLowerCase()));
  const files = new Set<string>();
  function add(file: string) {
    if (files.size < batchLimit && PACKAGE_FILE.test(file) && !supplied.has(file.toLowerCase())) files.add(file);
  }

  const joined = log.replace(/\r?\n/g, '');
  for (const text of [log, joined]) {
    for (const m of text.matchAll(/File\s+[`'"\u2018\u2019]([\w.+-]{1,132})[`'"\u2018\u2019]\s+not found\b/gi)) add(m[1]);
    for (const m of text.matchAll(/I can't find file\s+[`'"\u2018\u2019]([\w.+-]{1,132})[`'"\u2018\u2019]/gi)) add(m[1]);
    for (const m of text.matchAll(/I did not find the\s+(tikz|pgf)\s+library\s+[\x60'"\u2018\u2019]([a-z0-9][\w.+-]{0,80})[\x60'"\u2018\u2019]/gi)) {
      add(m[1].toLowerCase() + 'library' + m[2] + '.code.tex');
    }
    // BibTeX reports the style separately from the user's .bib database.
    for (const m of text.matchAll(/I couldn't open style file\s+([\w.+-]{1,121}\.bst)(?=\s|$|---)/gi)) add(m[1]);

    // Font resources can fail only when shipping a page to the PDF backend.
    for (const m of text.matchAll(/\(file\s+([\w.+-]{1,121}\.(?:enc|pfb))\):\s*cannot open (?:encoding|type\s*1 font|font) file for reading/gi)) add(m[1]);
    for (const m of text.matchAll(/\bFont [^=]{1,180}=([A-Za-z0-9][\w.+-]{0,110})(?: at [\d.]+pt)? not loadable:\s*Metric \(TFM\) file not found/gi)) add(m[1] + '.tfm');
    for (const m of text.matchAll(/\bFont ([A-Za-z0-9][\w.+-]{0,110}) at \d+ not found/gi)) add(m[1] + '.pfb');
  }
  return [...files];
}

export const PACKAGE_ID = /^[a-zA-Z0-9][a-zA-Z0-9_.+-]{0,100}$/;
export function manifestFilePackages(manifest: string, files: string[]): Record<string,string[]> {
  const matches: Record<string,string[]> = Object.fromEntries(files.map(file => [file, []]));
  let id = '';
  for (const line of manifest.split(/\r?\n/)) {
    if (line.startsWith('[')) {
      const section = line.slice(1,-1);
      id = line.endsWith(']') && PACKAGE_ID.test(section) ? section : '';
    } else if (id && line.startsWith('run[]=')) {
      const file = pathBasename(line.slice(6));
      if (Object.hasOwn(matches,file) && !matches[file].includes(id) && matches[file].length < 12) matches[file].push(id);
    }
  }
  return matches;
}
function pathBasename(file: string): string {
  return file.slice(Math.max(file.lastIndexOf('/'),file.lastIndexOf('\\'))+1);
}
/** Match actual catalog file paths; filenames and package IDs are not interchangeable. */
export function miktexFilePackages(catalog: string, files: string[]): Record<string, string[]> {
  const result: Record<string, string[]> = Object.fromEntries(files.map(file => [file, []]));
  for (const row of catalog.split(/\r?\n/)) {
    const separator = row.indexOf('|'); if (separator < 1) continue;
    const id = row.slice(0, separator); if (!PACKAGE_ID.test(id)) continue;
    const entries = row.slice(separator + 1).split(';').map(file => file.replace(/\\/g, '/').split('/').pop());
    for (const file of files) if (entries.includes(file) && !result[file].includes(id) && result[file].length < 12) result[file].push(id);
  }
  return result;
}
export function texliveFilePackages(catalog: string, file: string): string[] {
  let id = ''; const found = new Set<string>();
  for (const line of catalog.split(/\r?\n/)) {
    const header = line.match(/^([A-Za-z0-9][A-Za-z0-9_.+-]{0,100}):\s*$/);
    if (header) id = header[1];
    else if (id && !/(?:^|[\\/])(?:doc|source)[\\/]/.test(line.trim()) && line.trim().replace(/\\/g, '/').split('/').pop() === file) found.add(id);
  }
  return [...found].slice(0, 12);
}
