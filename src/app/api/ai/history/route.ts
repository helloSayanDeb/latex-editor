import { NextRequest, NextResponse } from 'next/server';
import { notifyServerActivity, readRequestJSON } from '@/lib/request-limits';
import { publicErrorMessage } from '@/lib/security';
import {
  clearAllSessions,
  listSessions,
  saveSession,
} from '@/lib/chat-history-store';

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const projectId = searchParams.get('projectId') || undefined;
    const provider = searchParams.get('provider') || undefined;
    const q = searchParams.get('q') || undefined;

    const result = listSessions({ projectId, provider, q });
    return NextResponse.json({
      ok: true,
      storageDir: result.storageDir,
      totalBytes: result.totalBytes,
      sessions: result.sessions,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: publicErrorMessage(err, 'Failed to load chat history.') },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await readRequestJSON(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ ok: false, error: 'Invalid request payload.' }, { status: 400 });
    }

    if (body.action === 'save') {
      const sessionInput = body.session;
      if (
        !sessionInput ||
        typeof sessionInput !== 'object' ||
        Array.isArray(sessionInput) ||
        !Array.isArray(sessionInput.messages)
      ) {
        return NextResponse.json(
          { ok: false, error: 'A session object with a messages array is required.' },
          { status: 400 }
        );
      }

      const result = saveSession(sessionInput);
      notifyServerActivity();
      return NextResponse.json({
        ok: true,
        session: result.session,
        storageDir: result.storageDir,
        totalBytes: result.totalBytes,
      });
    }

    if (body.action === 'clear-all') {
      if (body.confirm !== true) {
        return NextResponse.json({ ok: false, error: 'Confirmation required.' }, { status: 400 });
      }
      const result = clearAllSessions();
      notifyServerActivity();
      return NextResponse.json({
        ok: true,
        storageDir: result.storageDir,
        totalBytes: result.totalBytes,
        deletedCount: result.deletedCount,
      });
    }

    return NextResponse.json(
      { ok: false, error: 'Unsupported chat history action.' },
      { status: 400 }
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: publicErrorMessage(err, 'Invalid chat history request.') },
      { status: 400 }
    );
  }
}
