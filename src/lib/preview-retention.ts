import fs from 'node:fs';
import path from 'node:path';

const THUMBNAIL_FILES = ['full-preview.bin', 'page1-thumb.webp', 'page1-thumb.png'] as const;

function isRegularFile(filePath: string): fs.Stats | null {
  const stat = fs.lstatSync(filePath, { throwIfNoEntry: false });
  if (!stat || stat.isSymbolicLink() || !stat.isFile()) return null;
  return stat;
}

// Only remove the generated PDF pair and page-1 thumbnails identified by Vezquill cache records.
export function purgePreviews(projects: string, days: number) {
  if (![0, 1, 7, 30].includes(days)) throw Error('Invalid preview retention.');
  const projectsStat = fs.lstatSync(projects, { throwIfNoEntry: false });
  if (!projectsStat || projectsStat.isSymbolicLink() || !projectsStat.isDirectory()) return 0;
  const cutoff = Date.now() - days * 86400000;
  let removed = 0;
  for (const item of fs.readdirSync(projects, { withFileTypes: true })) {
    if (item.isSymbolicLink() || !item.isDirectory()) continue;
    const cache = path.join(projects, item.name, '.synctex_cache');
    const cacheStat = fs.lstatSync(cache, { throwIfNoEntry: false });
    if (!cacheStat || cacheStat.isSymbolicLink() || !cacheStat.isDirectory()) continue;
    const index = path.join(cache, 'source-root.json');
    const info = fs.lstatSync(index, { throwIfNoEntry: false });
    if (!info) {
      let cleanedThumb = false;
      for (const name of THUMBNAIL_FILES) {
        const thumbPath = path.join(cache, name);
        const thumbStat = isRegularFile(thumbPath);
        if (thumbStat && thumbStat.mtimeMs <= cutoff) {
          fs.unlinkSync(thumbPath);
          cleanedThumb = true;
        }
      }
      if (cleanedThumb) removed++;
      continue;
    }
    if (info.isSymbolicLink() || !info.isFile() || info.size > 4096 || info.mtimeMs > cutoff) continue;
    let pdf: string;
    try {
      pdf = JSON.parse(fs.readFileSync(index, 'utf8')).pdf;
    } catch {
      continue;
    }
    if (typeof pdf !== 'string' || !pdf.endsWith('.pdf') || /[\\/:]/.test(pdf)) continue;
    for (const file of [
      path.join(cache, pdf),
      path.join(cache, pdf.slice(0, -4) + '.synctex.gz'),
      index,
      ...THUMBNAIL_FILES.map(name => path.join(cache, name)),
    ]) {
      if (isRegularFile(file)) fs.unlinkSync(file);
    }
    removed++;
  }
  return removed;
}
