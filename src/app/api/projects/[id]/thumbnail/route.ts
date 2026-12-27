import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { PROJECTS_DIR } from '@/lib/data-path';
import { acquireJob } from '@/lib/request-limits';
import { publicErrorMessage, sanitizeProjectId } from '@/lib/security';

const MAX_THUMBNAIL_BYTES = 262144;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function isNonSymlinkDir(dirPath: string): boolean {
  const stat = fs.lstatSync(dirPath, { throwIfNoEntry: false });
  return Boolean(stat && !stat.isSymbolicLink() && stat.isDirectory());
}

function isNonSymlinkFile(filePath: string): boolean {
  const stat = fs.lstatSync(filePath, { throwIfNoEntry: false });
  return Boolean(stat && !stat.isSymbolicLink() && stat.isFile());
}

function detectImageFormat(buf: Buffer): 'webp' | 'png' | null {
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_MAGIC)) {
    return 'png';
  }
  return null;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    let cleanId: string;
    try {
      cleanId = sanitizeProjectId(id);
    } catch (err) {
      return NextResponse.json(
        { ok: false, error: publicErrorMessage(err, 'Invalid project identifier.') },
        { status: 400 }
      );
    }

    if (!isNonSymlinkDir(PROJECTS_DIR)) {
      return NextResponse.json({ ok: false, error: 'Thumbnail not found.' }, { status: 404 });
    }

    const activeDir = path.join(/*turbopackIgnore: true*/ PROJECTS_DIR, cleanId);
    const activeStat = fs.lstatSync(activeDir, { throwIfNoEntry: false });
    if (activeStat?.isSymbolicLink()) {
      return NextResponse.json({ ok: false, error: 'Thumbnail not found.' }, { status: 404 });
    }

    let projDir: string | null = null;
    if (activeStat?.isDirectory()) {
      projDir = activeDir;
    } else {
      const recycleRoot = path.join(/*turbopackIgnore: true*/ PROJECTS_DIR, '.recycle');
      if (isNonSymlinkDir(recycleRoot)) {
        const recycledDir = path.join(recycleRoot, cleanId);
        if (isNonSymlinkDir(recycledDir)) {
          projDir = recycledDir;
        }
      }
    }

    if (!projDir) {
      return NextResponse.json({ ok: false, error: 'Thumbnail not found.' }, { status: 404 });
    }

    const cacheDir = path.join(projDir, '.synctex_cache');
    if (!isNonSymlinkDir(cacheDir)) {
      return NextResponse.json({ ok: false, error: 'Thumbnail not found.' }, { status: 404 });
    }

    if (_req.nextUrl?.searchParams.get('preview') === 'full') {
      const missing=()=>new NextResponse(null,{status:404});
      const index=path.join(cacheDir,'source-root.json');
      if(!isNonSymlinkFile(index)||fs.statSync(index).size>65536)return missing();
      const data=JSON.parse(fs.readFileSync(index,'utf8'));
      if(typeof data.pdf!=='string'||!data.pdf.endsWith('.pdf')||/[\\/:]/.test(data.pdf))return missing();
      const full=path.join(cacheDir,'full-preview.bin');
      const separate=isNonSymlinkFile(full);
      if (!separate && data.chapter === true) return missing();
      const file=separate ? full : path.join(cacheDir,data.pdf);
      if(!isNonSymlinkFile(file))return missing();
      if(fs.statSync(file).size>100*1024*1024)return new NextResponse(null,{status:413});
      return new NextResponse(new Uint8Array(fs.readFileSync(file)),{headers:{'X-Preview-Type':!separate && data.chapter===undefined?'legacy':'full','Content-Type':'application/pdf','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
    }

    const candidates: Array<{ name: string; contentType: string }> = [
      { name: 'page1-thumb.webp', contentType: 'image/webp' },
      { name: 'page1-thumb.png', contentType: 'image/png' },
    ];

    for (const candidate of candidates) {
      const filePath = path.join(cacheDir, candidate.name);
      if (!isNonSymlinkFile(filePath)) continue;
      const bytes = fs.readFileSync(filePath);
      if (bytes.length === 0 || bytes.length > MAX_THUMBNAIL_BYTES) continue;
      return new NextResponse(new Uint8Array(bytes), {
        status: 200,
        headers: {
          'Content-Type': candidate.contentType,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
        },
      });
    }

    return NextResponse.json({ ok: false, error: 'Thumbnail not found.' }, { status: 404 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: publicErrorMessage(err, 'Failed to read thumbnail.') },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let release: (() => void) | null = null;
  try {
    const { id } = await params;
    let cleanId: string;
    try {
      cleanId = sanitizeProjectId(id);
    } catch (err) {
      return NextResponse.json(
        { ok: false, error: publicErrorMessage(err, 'Invalid project identifier.') },
        { status: 400 }
      );
    }

    release = acquireJob('thumbnail-' + cleanId, 1);
    if (!release) {
      return NextResponse.json(
        { ok: false, error: 'Another thumbnail upload is already in progress.' },
        { status: 429 }
      );
    }

    const contentLength = req.headers.get('content-length');
    if (
      contentLength !== null &&
      (!/^\d+$/.test(contentLength) || Number(contentLength) > MAX_THUMBNAIL_BYTES)
    ) {
      return NextResponse.json(
        { ok: false, error: 'Thumbnail exceeds the 256 KB limit.' },
        { status: 413 }
      );
    }

    if (!isNonSymlinkDir(PROJECTS_DIR)) {
      return NextResponse.json({ ok: false, error: 'Project not found.' }, { status: 404 });
    }

    const projDir = path.join(/*turbopackIgnore: true*/ PROJECTS_DIR, cleanId);
    if (!isNonSymlinkDir(projDir) || !isNonSymlinkFile(path.join(projDir, 'project.json'))) {
      return NextResponse.json({ ok: false, error: 'Project not found.' }, { status: 404 });
    }

    const raw = await req.arrayBuffer();
    if (raw.byteLength === 0) {
      return NextResponse.json({ ok: false, error: 'Empty thumbnail payload.' }, { status: 400 });
    }
    if (raw.byteLength > MAX_THUMBNAIL_BYTES) {
      return NextResponse.json(
        { ok: false, error: 'Thumbnail exceeds the 256 KB limit.' },
        { status: 413 }
      );
    }

    const buf = Buffer.from(raw);
    const format = detectImageFormat(buf);
    if (!format) {
      return NextResponse.json(
        { ok: false, error: 'Unsupported thumbnail image format.' },
        { status: 400 }
      );
    }

    const cacheDir = path.join(projDir, '.synctex_cache');
    const cacheStat = fs.lstatSync(cacheDir, { throwIfNoEntry: false });
    if (cacheStat?.isSymbolicLink() || (cacheStat && !cacheStat.isDirectory())) {
      return NextResponse.json(
        { ok: false, error: 'Refusing symlinked SyncTeX cache directory.' },
        { status: 400 }
      );
    }
    if (!cacheStat) {
      try {
        fs.mkdirSync(cacheDir);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
      }
      if (!isNonSymlinkDir(cacheDir)) {
        return NextResponse.json(
          { ok: false, error: 'Refusing symlinked SyncTeX cache directory.' },
          { status: 400 }
        );
      }
    }

    const targetName = format === 'webp' ? 'page1-thumb.webp' : 'page1-thumb.png';
    const altName = format === 'webp' ? 'page1-thumb.png' : 'page1-thumb.webp';
    const targetPath = path.join(cacheDir, targetName);
    const altPath = path.join(cacheDir, altName);

    const targetStat = fs.lstatSync(targetPath, { throwIfNoEntry: false });
    if (targetStat?.isSymbolicLink() || (targetStat && !targetStat.isFile())) {
      return NextResponse.json(
        { ok: false, error: 'Refusing symlinked thumbnail target.' },
        { status: 400 }
      );
    }
    const altStat = fs.lstatSync(altPath, { throwIfNoEntry: false });
    if (altStat?.isSymbolicLink()) {
      return NextResponse.json(
        { ok: false, error: 'Refusing symlinked thumbnail file.' },
        { status: 400 }
      );
    }

    const tmpPath = `${targetPath}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(tmpPath, buf, { flag: 'wx', mode: 0o600, flush: true });
      fs.renameSync(tmpPath, targetPath);
    } finally {
      fs.rmSync(tmpPath, { force: true });
    }

    if (altStat?.isFile()) {
      try {
        fs.unlinkSync(altPath);
      } catch {
        // Ignore transient unlink errors if already removed.
      }
    }

    return NextResponse.json({ ok: true, format });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: publicErrorMessage(err, 'Failed to save thumbnail.') },
      { status: 500 }
    );
  } finally {
    release?.();
  }
}
