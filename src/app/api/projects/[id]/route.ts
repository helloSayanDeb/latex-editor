import { acquireJob, notifyServerActivity, readRequestJSON } from '@/lib/request-limits';
import { publicErrorMessage, sanitizeProjectId } from '@/lib/security';
import { NextRequest, NextResponse } from 'next/server';
import { getProject, saveProject, deleteProject } from '@/lib/project-store';

import { createHash } from 'node:crypto';

function fingerprint(project: NonNullable<ReturnType<typeof getProject>>) {
  const hash=createHash('sha256').update(JSON.stringify(project.metadata));
  for(const name of Object.keys(project.files).sort()) hash.update(JSON.stringify([name,project.files[name]]));
  return hash.digest('hex');
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const project = getProject(id);
    if (!project) {
      return NextResponse.json({ ok: false, error: 'Project not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, project, fingerprint:fingerprint(project) });
  } catch (err) {
    return NextResponse.json({ ok: false, error: publicErrorMessage(err, 'Failed to load project.') }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let release: (() => void) | null = null;
  try {
    const { id } = await params;
    const cleanId = sanitizeProjectId(id);
    release = acquireJob('project-' + cleanId, 1);
    if (!release) {
      return NextResponse.json({ ok: false, error: 'Another save operation is already in progress.' }, { status: 429 });
    }
    const body = await readRequestJSON(req);
    // A delayed autosave must never recreate a project that was deleted.
    const existing = getProject(cleanId);
    if (!existing) {
      return NextResponse.json({ ok: false, error: 'Project not found' }, { status: 404 });
    }
    const expected = req.headers.get('if-match');
    if (expected === null) {
      return NextResponse.json({ ok: false, error: 'Copy any unsaved edits, then reload the paper before saving.' }, { status: 428 });
    }
    if (expected !== '"' + (existing.metadata.revision ?? 0) + '"') {
      return NextResponse.json({ ok: false, error: 'This paper changed in another tab. Save your edits as a copy to keep both versions.' }, { status: 412 });
    }
    const baseline=req.headers.get('x-vezquill-baseline');
    if(baseline && baseline!==fingerprint(existing)){
      return NextResponse.json({ok:false,error:'Files changed on disk. Save your edits as a copy before reopening the paper.'},{status:412});
    }
    const metadata = saveProject(cleanId, {
      name: body.name,
      engine: body.engine,
      mainFile: body.mainFile,
      buildRecipe: body.buildRecipe,
      autoCompile: body.autoCompile,
      wordGoal: body.wordGoal,
      files: body.files || {},
    });
    notifyServerActivity();
    return NextResponse.json({ ok: true, metadata, fingerprint:fingerprint(getProject(cleanId)!) });
  } catch (err) {
    return NextResponse.json({ ok: false, error: publicErrorMessage(err, 'Failed to save project.') }, { status: 500 });
  } finally {
    release?.();
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let release: (() => void) | null = null;
  try {
    const { id } = await params;
    const cleanId = sanitizeProjectId(id);
    release = acquireJob('project-' + cleanId, 1);
    if (!release) {
      return NextResponse.json({ ok: false, error: 'Another project operation is already in progress.' }, { status: 429 });
    }
    const deleted = deleteProject(cleanId);
    if (!deleted) {
      return NextResponse.json({ ok: false, error: 'Cannot delete default project or project not found' }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ ok: false, error: publicErrorMessage(err, 'Failed to delete project.') }, { status: 500 });
  } finally {
    release?.();
  }
}
