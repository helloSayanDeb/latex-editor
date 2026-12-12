import { NextResponse, type NextRequest } from 'next/server';
import { presenceMarker, presencePath } from './lib/workspace-presence';
import { checkLocalBoundary, validSession, SESSION_COOKIE, MAX_REQUEST_BYTES } from './lib/local-access';
export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === presencePath) {
    const origin = 'https://vezquill.vercel.app';
    if (request.headers.get('host') !== 'localhost:2303' || request.headers.get('origin') !== origin ||
        !process.env.VEZQUILL_SESSION_TOKEN || !['GET', 'OPTIONS'].includes(request.method)) {
      return new NextResponse(null, { status: 403 });
    }
    const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET',
      'Access-Control-Allow-Private-Network': 'true', 'Cache-Control': 'no-store', Vary: 'Origin' };
    return request.method === 'OPTIONS' ? new NextResponse(null, { status: 204, headers })
      : NextResponse.json({ service: presenceMarker }, { headers });
  }
  // Allow landing page showcase and its assets when deployed publicly (e.g. Vercel)
  if (request.nextUrl.pathname === '/') {
    const isVercelOrRemote = process.env.VERCEL || !['localhost', '127.0.0.1', '[::1]'].includes((request.headers.get('host') || '').split(':')[0]);
    if (isVercelOrRemote) {
      const response = NextResponse.next();
      const csp = ["default-src 'self'", `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "connect-src 'self' http://localhost:* http://127.0.0.1:* https://generativelanguage.googleapis.com https://api.openai.com", "img-src 'self' data: blob:", "worker-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"].join('; ');
      response.headers.set('Content-Security-Policy', csp);
      response.headers.set('X-Content-Type-Options', 'nosniff');
      response.headers.set('X-Frame-Options', 'DENY');
      response.headers.set('Referrer-Policy', 'no-referrer');
      response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
      return response;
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
  const response = NextResponse.next();
  if (request.nextUrl.pathname === '/' && process.env.VEZQUILL_INSTALL_ID) {
    response.headers.set('X-Vezquill-Installation', process.env.VEZQUILL_INSTALL_ID);
  }
  if (!request.nextUrl.pathname.startsWith('/api/') && request.method === 'GET' && !validSession(request.cookies.get(SESSION_COOKIE)?.value, token)) response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'strict', path: '/api', secure: request.nextUrl.protocol === 'https:', maxAge: 86400 });
  const csp = ["default-src 'self'", `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "connect-src 'self' http://localhost:* http://127.0.0.1:* https://generativelanguage.googleapis.com https://api.openai.com", "img-src 'self' data: blob:", "worker-src 'self' blob:", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"].join('; ');
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (request.nextUrl.pathname.startsWith('/api/')) response.headers.set('Cache-Control', 'no-store');
  return response;
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|favicon.svg|vendor|fonts/).*)'] };
