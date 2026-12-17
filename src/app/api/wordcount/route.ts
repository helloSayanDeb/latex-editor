import { readRequestJSON, readRequestText } from '@/lib/request-limits';
import { publicErrorMessage } from '@/lib/security';
import { NextRequest, NextResponse } from 'next/server';
import { countLatex } from '@/lib/latex-text';
export async function POST(req: NextRequest) {
  try {
    const limit = 2 * 1024 * 1024;
    const source = req.headers.get('content-type')?.includes('application/json') ? (await readRequestJSON(req, limit)).text : await readRequestText(req, limit);
    if (typeof source !== 'string' || source.length > 2_000_000) return NextResponse.json({ error: 'Text must be a string of at most 2,000,000 characters.' }, { status: 400 });
    return NextResponse.json(countLatex(source));
  } catch (err) { return NextResponse.json({ error: publicErrorMessage(err, 'Could not count document words.') }, { status: 400 }); }
}
