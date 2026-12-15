import { notifyServerActivity, readRequestJSON } from '@/lib/request-limits';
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
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await readRequestJSON(req);
    // A delayed autosave must never recreate a project that was deleted.
    const existing = getProject(id);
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
    const metadata = saveProject(id, {
      name: body.name,
      engine: body.engine,
      mainFile: body.mainFile,
      buildRecipe: body.buildRecipe,
      autoCompile: body.autoCompile,
      wordGoal: body.wordGoal,
      files: body.files || {},
    });
    notifyServerActivity();
    return NextResponse.json({ ok: true, metadata, fingerprint:fingerprint(getProject(id)!) });
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const deleted = deleteProject(id);
    if (!deleted) {
      return NextResponse.json({ ok: false, error: 'Cannot delete default project or project not found' }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
