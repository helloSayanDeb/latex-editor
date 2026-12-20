import { NextRequest, NextResponse } from 'next/server';
import { notifyServerActivity, readRequestJSON } from '@/lib/request-limits';
import { publicErrorMessage } from '@/lib/security';
import {
  deleteSession,
  getSession,
  isValidSessionId,
  updateSessionMeta,
} from '@/lib/chat-history-store';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!isValidSessionId(id)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid chat session ID.' },
        { status: 400 }
      );
    }

    const session = getSession(id);
    if (!session) {
      return NextResponse.json(
        { ok: false, error: 'Chat session not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, session });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: publicErrorMessage(err, 'Failed to read chat session.') },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!isValidSessionId(id)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid chat session ID.' },
        { status: 400 }
      );
    }

    const body = await readRequestJSON(req,16384);
    if(!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({error:'Expected a JSON object.'},{status:400});
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid request payload.' },
        { status: 400 }
      );
    }

    const patch: { title?: string; pinned?: boolean } = {};
    if (body.title !== undefined) {
      if (typeof body.title !== 'string') {
        return NextResponse.json(
          { ok: false, error: 'Title must be a string.' },
          { status: 400 }
        );
      }
      const trimmed = body.title.replace(/\s+/g, ' ').trim();
      if (!trimmed || trimmed.length > 160) {
        return NextResponse.json(
          { ok: false, error: 'Title must be between 1 and 160 characters.' },
          { status: 400 }
        );
      }
      patch.title = trimmed;
    }

    if (body.pinned !== undefined) {
      if (typeof body.pinned !== 'boolean') {
        return NextResponse.json(
          { ok: false, error: 'Pinned must be a boolean.' },
          { status: 400 }
        );
      }
      patch.pinned = body.pinned;
    }

    if (patch.title === undefined && patch.pinned === undefined) {
      return NextResponse.json(
        { ok: false, error: 'Provide title or pinned to update.' },
        { status: 400 }
      );
    }

    const session = updateSessionMeta(id, patch);
    if (!session) {
      return NextResponse.json(
        { ok: false, error: 'Chat session not found.' },
        { status: 404 }
      );
    }

    notifyServerActivity();
    return NextResponse.json({ ok: true, session });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: publicErrorMessage(err, 'Failed to update chat session.') },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!isValidSessionId(id)) {
      return NextResponse.json(
        { ok: false, error: 'Invalid chat session ID.' },
        { status: 400 }
      );
    }

    const deleted = deleteSession(id);
    if (!deleted) {
      return NextResponse.json(
        { ok: false, error: 'Chat session not found.' },
        { status: 404 }
      );
    }

    notifyServerActivity();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: publicErrorMessage(err, 'Failed to delete chat session.') },
      { status: 500 }
    );
  }
}
