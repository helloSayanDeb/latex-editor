import { NextResponse, type NextRequest } from 'next/server';
import { checkLocalBoundary, validSession, SESSION_COOKIE, MAX_REQUEST_BYTES } from './lib/local-access';

function buildCsp(nonce: string): string {
  const isDev = process.env.NODE_ENV === 'development';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "connect-src 'self' https://generativelanguage.googleapis.com https://api.openai.com",
    "img-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}

function buildPublicCsp(): string {
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "connect-src 'self' https://api.github.com",
    "img-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}

function nextWithPublicCsp(): NextResponse {
  const response = NextResponse.next();
  response.headers.set('Content-Security-Policy', buildPublicCsp());
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.headers.set('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');
  return response;
}

function nextWithCsp(request: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  return response;
}

export function proxy(request: NextRequest) {
  // Allow landing page showcase and its assets when deployed publicly (e.g. Vercel)
  if (['/', '/guide', '/faqs', '/support', '/changelog', '/changes', '/troubleshooting', '/license', '/privacy', '/terms'].includes(request.nextUrl.pathname)) {
    const isVercelOrRemote = Boolean(process.env.VERCEL) || process.env.VEZQUILL_PUBLIC_SHOWCASE === '1';
    if (isVercelOrRemote) {
      return nextWithPublicCsp();
    }
  }

  const port = process.env.VEZQUILL_PORT || process.env.PORT || '2303';
  const boundary = checkLocalBoundary(request.headers, port, {
    method: request.method,
    pathname: request.nextUrl.pathname,
  });
  if (boundary) return NextResponse.json({ error: boundary }, { status: 403 });
  const token = process.env.VEZQUILL_SESSION_TOKEN;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return NextResponse.json({ error: 'Start Vezquill using npm run dev or npm start.' }, { status: 503 });
  if (request.nextUrl.pathname.startsWith('/api/')) {
    if (!validSession(request.headers.get('x-vezquill-token') || request.cookies.get(SESSION_COOKIE)?.value, token)) return NextResponse.json({ error: 'Local session expired. Reload the workstation page.' }, { status: 401 });
    const size = request.headers.get('content-length');
    if (size && (!/^\d+$/.test(size) || Number(size) > MAX_REQUEST_BYTES)) return NextResponse.json({ error: 'Request exceeds the 24 MB workstation limit.' }, { status: 413 });
  }
  const response = nextWithCsp(request);
  if (request.nextUrl.pathname === '/' && process.env.VEZQUILL_INSTALL_ID) {
    if(process.env.VEZQUILL_RUN_ID)response.headers.set('X-Vezquill-Run',process.env.VEZQUILL_RUN_ID);
    response.headers.set('X-Vezquill-Installation', process.env.VEZQUILL_INSTALL_ID);
  }
  if (!request.nextUrl.pathname.startsWith('/api/') && request.method === 'GET' && !validSession(request.cookies.get(SESSION_COOKIE)?.value, token)) response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'strict', path: '/api', secure: request.nextUrl.protocol === 'https:', maxAge: 86400 });
  if (request.nextUrl.pathname.startsWith('/api/')) response.headers.set('Cache-Control', 'no-store');
  return response;
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|favicon.svg|vendor|fonts/).*)'] };
