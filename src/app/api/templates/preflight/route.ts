import { NextRequest, NextResponse } from 'next/server';
import { readRequestJSON, acquireJob } from '@/lib/request-limits';
import { submissionPreflight } from '@/lib/submission-preflight';
import { publicErrorMessage } from '@/lib/security';
export async function POST(request: NextRequest) {
  const release = acquireJob('preflight',1);
  if (!release) return NextResponse.json({error:'Another preflight is running.'},{status:429});
  try { const body = await readRequestJSON(request); return NextResponse.json({ok:true,items:await submissionPreflight(body.files,body.mainFile,body.required || [])}); }
  catch(error) { return NextResponse.json({error:publicErrorMessage(error, 'Preflight check failed.')},{status:400}); }
  finally { release(); }
}
