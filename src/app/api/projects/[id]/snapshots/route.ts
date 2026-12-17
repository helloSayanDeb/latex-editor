import { acquireJob, readRequestJSON } from '@/lib/request-limits';
import { publicErrorMessage, sanitizeProjectId } from '@/lib/security';
import { NextRequest, NextResponse } from 'next/server';
import { listSnapshots, createSnapshot, deleteSnapshot } from '@/lib/project-store';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const data = listSnapshots(id);
    return NextResponse.json({ ok: true, ...data });
  } catch (err) {
    return NextResponse.json({ ok: false, error: publicErrorMessage(err, 'Failed to list snapshots.') }, { status: 400 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let release: (() => void) | null = null;
  try {
    const { id } = await params;
    const cleanId = sanitizeProjectId(id);
    release = acquireJob('project-' + cleanId, 1);
    if (!release) {
      return NextResponse.json({ ok: false, error: 'Another project operation is in progress.' }, { status: 429 });
    }
    const body = await readRequestJSON(req);
    const snapshot = createSnapshot(cleanId, {
      name: body.name,
      type: body.type === 'manual' ? 'manual' : 'auto',
      files: body.files || {},
      activeFile: body.activeFile || 'main.tex',
    });
    return NextResponse.json({ ok: true, snapshot });
  } catch (err) {
    return NextResponse.json({ ok: false, error: publicErrorMessage(err, 'Failed to create snapshot.') }, { status: 400 });
  } finally {
    release?.();
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let release: (() => void) | null = null;
  try {
    const { id } = await params;
    const cleanId = sanitizeProjectId(id);
    const { searchParams } = new URL(req.url);
    const snapshotId = searchParams.get('snapshotId');
    if (!snapshotId) {
      return NextResponse.json({ ok: false, error: 'snapshotId parameter required' }, { status: 400 });
    }
    release = acquireJob('project-' + cleanId, 1);
    if (!release) {
      return NextResponse.json({ ok: false, error: 'Another project operation is in progress.' }, { status: 429 });
    }
    const success = deleteSnapshot(cleanId, snapshotId);
    return NextResponse.json({ ok: success });
  } catch (err) {
    return NextResponse.json({ ok: false, error: publicErrorMessage(err, 'Failed to delete snapshot.') }, { status: 400 });
  } finally {
    release?.();
  }
}
