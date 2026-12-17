import { NextRequest, NextResponse } from 'next/server';
import {
  getCrawl4AIStatus,
  installDockerDesktopAndStart,
  installLocalCrawl4AI,
  startDockerCrawl4AI,
  startPrivateBridge,
  stopPrivateBridge,
  uninstallPrivateCrawl4AI,
  type Crawl4AIProgressEvent,
} from '@/lib/crawl4ai-manager';
import { checkLocalBoundary, SESSION_COOKIE, validSession } from '@/lib/local-access';
import { acquireJob, readRequestJSON } from '@/lib/request-limits';
import { redactAIError } from '@/lib/ai-providers';
import { publicErrorMessage } from '@/lib/security';

function checkBoundary(request: NextRequest): NextResponse | null {
  const sessionToken = process.env.VEZQUILL_SESSION_TOKEN;
  if (!sessionToken || !/^[a-f0-9]{64}$/.test(sessionToken)) {
    return NextResponse.json({ ok: false, error: 'Start Vezquill using npm run dev or npm start.' }, { status: 503 });
  }
  const port = process.env.VEZQUILL_PORT || process.env.PORT || '2303';
  const boundaryError = checkLocalBoundary(request.headers, port, {
    method: request.method,
    pathname: request.nextUrl.pathname,
  });
  if (boundaryError) {
    return NextResponse.json({ ok: false, error: boundaryError }, { status: 403 });
  }
  if (
    !validSession(
      request.headers.get('x-vezquill-token') || request.cookies.get(SESSION_COOKIE)?.value,
      sessionToken
    )
  ) {
    return NextResponse.json({ ok: false, error: 'Local session expired. Reload the workstation page.' }, { status: 401 });
  }
  if (request.method === 'POST') {
    const host = request.headers.get('host');
    if (!host || request.headers.get('origin') !== `http://${host}` || request.headers.get('sec-fetch-site') !== 'same-origin') {
      return NextResponse.json({ ok: false, error: 'Cross-origin requests are not allowed.' }, { status: 403 });
    }
  }
  return null;
}

export async function GET(request: NextRequest) {
  const denied = checkBoundary(request);
  if (denied) return denied;
  try {
    const status = await getCrawl4AIStatus();
    return NextResponse.json({ ok: true, ...status });
  } catch (err) {
    return NextResponse.json({ ok: false, error: redactAIError(publicErrorMessage(err, 'Could not inspect Crawl4AI environment.')) }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = checkBoundary(request);
  if (denied) return denied;

  let body: { action?: unknown; token?: unknown; confirm?: unknown };
  try {
    body = await readRequestJSON(request, 16384);
  } catch (err) {
    return NextResponse.json({ ok: false, error: publicErrorMessage(err, 'Invalid JSON body.') }, { status: 400 });
  }

  const action = typeof body?.action === 'string' ? body.action : '';
  const explicitToken = typeof body?.token === 'string' ? body.token.slice(0, 1000) : undefined;
  const safeError = (err: unknown, fallback = 'Crawl4AI operation failed.') =>
    redactAIError(publicErrorMessage(err, fallback), [explicitToken || '', explicitToken?.trim() || '']);

  if (action === 'start-bridge' || action === 'stop-bridge' || action === 'uninstall-local') {
    if (action === 'uninstall-local' && body.confirm !== true) {
      return NextResponse.json({ ok: false, error: 'Confirmation is required to uninstall private Crawl4AI.' }, { status: 400 });
    }
    const release = acquireJob('crawl4ai-setup', 1);
    if (!release) {
      return NextResponse.json({ ok: false, error: 'Another Crawl4AI installation or container task is already running.' }, { status: 429 });
    }
    try {
      if (action === 'start-bridge') {
        const started = await startPrivateBridge(explicitToken);
        return NextResponse.json({ ok: true, ...started });
      }
      if (action === 'stop-bridge') {
        await stopPrivateBridge();
        return NextResponse.json({ ok: true });
      }
      await uninstallPrivateCrawl4AI();
      return NextResponse.json({ ok: true });
    } catch (err) {
      return NextResponse.json({ ok: false, error: safeError(err) }, { status: 500 });
    } finally {
      release();
    }
  }

  if (!['install-local', 'start-docker', 'install-docker'].includes(action)) {
    return NextResponse.json({ ok: false, error: 'Unsupported Crawl4AI setup action.' }, { status: 400 });
  }

  const release = acquireJob('crawl4ai-setup', 1);
  if (!release) {
    return NextResponse.json({ ok: false, error: 'Another Crawl4AI installation or container task is already running.' }, { status: 429 });
  }

  const encoder = new TextEncoder();
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (request.signal.aborted) controller.abort();
  else request.signal.addEventListener('abort', onAbort, { once: true });

  const stream = new ReadableStream<Uint8Array>({
    async start(streamCtrl) {
      const emit = (ev: Crawl4AIProgressEvent) => {
        if (controller.signal.aborted) return;
        try {
          streamCtrl.enqueue(encoder.encode(`data: ${JSON.stringify(ev)}\n\n`));
        } catch { /* Stream closed by client. */ }
      };
      try {
        if (action === 'install-local') {
          await installLocalCrawl4AI(controller.signal, emit);
        } else if (action === 'start-docker') {
          await startDockerCrawl4AI(controller.signal, emit, explicitToken);
        } else {
          await installDockerDesktopAndStart(controller.signal, emit);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          emit({
            type: 'error',
            code: 'FAILED',
            message: safeError(err, 'Crawl4AI setup failed.'),
          });
        }
      } finally {
        request.signal.removeEventListener('abort', onAbort);
        release();
        try { streamCtrl.close(); } catch { /* Already closed. */ }
      }
    },
    cancel() {
      controller.abort();
      request.signal.removeEventListener('abort', onAbort);
      release();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
