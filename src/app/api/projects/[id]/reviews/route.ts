import { NextRequest, NextResponse } from 'next/server';
import {sanitizeProjectId} from '@/lib/security';
import { acquireJob,notifyServerActivity,readRequestJSON } from '@/lib/request-limits';
import { readReviews, mutateReviews } from '@/lib/review-store';
import { publicErrorMessage } from '@/lib/security';
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try { return NextResponse.json({ ok: true, ...readReviews((await context.params).id) }); }
  catch (error) { return NextResponse.json({ error: publicErrorMessage(error, 'Failed to read reviews.') }, { status: 400 }); }
}
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  let release;
  try {
    const id=sanitizeProjectId((await context.params).id);
    release=acquireJob('project-'+id,1);
    if(!release)return NextResponse.json({error:'Project busy.'},{status:409});
    notifyServerActivity();
    const input = await readRequestJSON(request, 900000); return NextResponse.json({ ok: true, ...mutateReviews(id, input) }); }
  catch (error) { return NextResponse.json({ error: publicErrorMessage(error, 'Failed to update reviews.') }, { status: 400 }); }
  finally {release?.();}
}
