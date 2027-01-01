import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { PROJECTS_DIR } from './data-path';
import { sanitizeProjectId } from './security';

export const PREVIEW_CACHE_DIR = '.preview_cache';
export const PREVIEW_PDF_FILE = 'last.pdf';
export const PREVIEW_META_FILE = 'meta.json';
export const MAX_PREVIEW_PDF_BYTES = 25 * 1024 * 1024;

export interface PreviewCacheMeta {
  sourceHash: string;
  engine: 'pdflatex' | 'xelatex' | 'lualatex';
  mainFile: string;
  recipe: string;
  compiledAt: string;
  sizeBytes: number;
  compilerBanner?: string;
}

export function computeSourceHash(
  files: Record<string, string>,
  mainFile: string,
  engine: string,
  recipe = 'standard'
): string {
  const hash = createHash('sha256');
  hash.update(JSON.stringify({ mainFile, engine, recipe }));
  for (const name of Object.keys(files).sort()) {
    hash.update(JSON.stringify([name, files[name]]));
  }
  return hash.digest('hex');
}

function getSafeProjectDir(projectId: string): string | null {
  const cleanId = sanitizeProjectId(projectId);
  const projDir = path.join(/*turbopackIgnore: true*/ PROJECTS_DIR, cleanId);
  const stat = fs.lstatSync(/*turbopackIgnore: true*/ projDir, { throwIfNoEntry: false });
  if (!stat || stat.isSymbolicLink() || !stat.isDirectory()) return null;
  if (!fs.lstatSync(/*turbopackIgnore: true*/ path.join(projDir, 'project.json'), { throwIfNoEntry: false })?.isFile()) {
    return null;
  }
  return projDir;
}

function writeAtomic(targetPath: string, data: Buffer | string): void {
  if (fs.lstatSync(/*turbopackIgnore: true*/ targetPath, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Error('Refusing symlinked preview cache file.');
  }
  const tmpFile = `${targetPath}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(/*turbopackIgnore: true*/ tmpFile, data, { flag: 'wx', mode: 0o600 });
    fs.renameSync(/*turbopackIgnore: true*/ tmpFile, targetPath);
  } finally {
    fs.rmSync(/*turbopackIgnore: true*/ tmpFile, { force: true });
  }
}

export function writePreviewCache(
  projectId: string,
  pdf: Buffer,
  meta: Omit<PreviewCacheMeta, 'sizeBytes'>
): boolean {
  if (pdf.length === 0 || pdf.length > MAX_PREVIEW_PDF_BYTES) return false;
  const projDir = getSafeProjectDir(projectId);
  if (!projDir) return false;
  const cacheDir = path.join(projDir, PREVIEW_CACHE_DIR);
  const cacheStat = fs.lstatSync(/*turbopackIgnore: true*/ cacheDir, { throwIfNoEntry: false });
  if (cacheStat?.isSymbolicLink() || (cacheStat && !cacheStat.isDirectory())) {
    throw new Error('Refusing symlinked preview cache directory.');
  }
  if (!cacheStat) fs.mkdirSync(/*turbopackIgnore: true*/ cacheDir, { mode: 0o700 });
  writeAtomic(path.join(cacheDir, PREVIEW_PDF_FILE), pdf);
  writeAtomic(
    path.join(cacheDir, PREVIEW_META_FILE),
    JSON.stringify({ ...meta, sizeBytes: pdf.length })
  );
  return true;
}

export function readPreviewCacheMeta(projectId: string): PreviewCacheMeta | null {
  try {
    const projDir = getSafeProjectDir(projectId);
    if (!projDir) return null;
    const metaPath = path.join(projDir, PREVIEW_CACHE_DIR, PREVIEW_META_FILE);
    const stat = fs.lstatSync(/*turbopackIgnore: true*/ metaPath, { throwIfNoEntry: false });
    if (!stat || stat.isSymbolicLink() || !stat.isFile() || stat.size > 16384) return null;
    const parsed = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ metaPath, 'utf8')) as Partial<PreviewCacheMeta>;
    if (
      typeof parsed.sourceHash !== 'string' ||
      !/^[a-f0-9]{64}$/.test(parsed.sourceHash) ||
      typeof parsed.mainFile !== 'string' ||
      typeof parsed.compiledAt !== 'string' ||
      !['pdflatex', 'xelatex', 'lualatex'].includes(String(parsed.engine))
    ) {
      return null;
    }
    return {
      sourceHash: parsed.sourceHash,
      engine: parsed.engine as PreviewCacheMeta['engine'],
      mainFile: parsed.mainFile,
      recipe: typeof parsed.recipe === 'string' ? parsed.recipe : 'standard',
      compiledAt: parsed.compiledAt,
      sizeBytes: typeof parsed.sizeBytes === 'number' ? parsed.sizeBytes : 0,
      ...(typeof parsed.compilerBanner === 'string' ? { compilerBanner: parsed.compilerBanner } : {}),
    };
  } catch {
    return null;
  }
}

export function readPreviewCache(projectId: string): { pdf: Buffer; meta: PreviewCacheMeta } | null {
  try {
    const projDir = getSafeProjectDir(projectId);
    if (!projDir) return null;
    const meta = readPreviewCacheMeta(projectId);
    if (!meta) return null;
    const pdfPath = path.join(projDir, PREVIEW_CACHE_DIR, PREVIEW_PDF_FILE);
    const stat = fs.lstatSync(/*turbopackIgnore: true*/ pdfPath, { throwIfNoEntry: false });
    if (!stat || stat.isSymbolicLink() || !stat.isFile() || stat.size === 0 || stat.size > MAX_PREVIEW_PDF_BYTES) {
      return null;
    }
    return { pdf: fs.readFileSync(/*turbopackIgnore: true*/ pdfPath), meta };
  } catch {
    return null;
  }
}

export function clearPreviewCache(projectId: string): void {
  try {
    const projDir = getSafeProjectDir(projectId);
    if (!projDir) return;
    const cacheDir = path.join(projDir, PREVIEW_CACHE_DIR);
    const stat = fs.lstatSync(/*turbopackIgnore: true*/ cacheDir, { throwIfNoEntry: false });
    if (stat && !stat.isSymbolicLink() && stat.isDirectory()) {
      fs.rmSync(/*turbopackIgnore: true*/ cacheDir, { recursive: true, force: true });
    }
  } catch {
    // Non-fatal cleanup.
  }
}
