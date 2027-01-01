import { NextRequest, NextResponse } from 'next/server';
import { getProject } from '@/lib/project-store';
import { clearPreviewCache, computeSourceHash, readPreviewCache } from '@/lib/preview-cache';
import { publicErrorMessage, sanitizeProjectId } from '@/lib/security';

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
    const project = getProject(cleanId);
    if (!project) return new NextResponse(null, { status: 404 });
    const cached = readPreviewCache(cleanId);
    if (!cached) return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
    const currentHash = computeSourceHash(
      project.files,
      project.metadata.mainFile,
      project.metadata.engine,
      project.metadata.buildRecipe || 'standard'
    );
    const stale = currentHash !== cached.meta.sourceHash;
    return new NextResponse(new Uint8Array(cached.pdf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Preview-Source-Hash': cached.meta.sourceHash,
        'X-Preview-Stale': stale ? 'true' : 'false',
        'X-Preview-Engine': cached.meta.engine,
        'X-Preview-Compiled-At': cached.meta.compiledAt,
        'X-Preview-Main': encodeURIComponent(cached.meta.mainFile),
        'X-Preview-Recipe': cached.meta.recipe,
        ...(cached.meta.compilerBanner ? { 'X-Preview-Compiler': cached.meta.compilerBanner } : {}),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: publicErrorMessage(err, 'Failed to read cached preview.') },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const cleanId = sanitizeProjectId(id);
    clearPreviewCache(cleanId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: publicErrorMessage(err, 'Failed to clear cached preview.') },
      { status: 500 }
    );
  }
}
