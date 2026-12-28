"""Optional, token-protected loopback search and evidence bridge for Vezquill.

No draft or model credentials are accepted. Discovery and retrieval are restricted to
approved HTTPS origins on port 443, public DNS results pinned in Chromium/sockets,
and text-only requests.
"""
import argparse
import asyncio
import hmac
import http.client
import importlib.util
import ipaddress
import json
import os
import re
import socket
import ssl
import threading
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote_plus, unquote, urljoin, urlsplit

MAX_URLS = 20
DEFAULT_SEARCH_LIMIT = 6
MAX_SEARCH_CANDIDATES = 12


def approved_url(value):
    if not isinstance(value, str) or len(value) > 2048:
        raise ValueError('Invalid URL')
    url = urlsplit(value)
    raw_host = url.hostname or ''
    host = raw_host.rstrip('.').lower()
    if url.scheme != 'https' or not host or url.username or url.password or url.port not in (None, 443):
        raise ValueError('Only public HTTPS URLs on port 443 are supported')
    if host == 'localhost' or host.endswith(('.localhost', '.local')):
        raise ValueError('Local destinations are not allowed')
    if raw_host.endswith('.') or not re.fullmatch(r'[a-z0-9.-]+', host):
        raise ValueError('Use an ordinary public ASCII or punycode hostname')
    addresses = {item[4][0] for item in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)}
    if not addresses or any(not ipaddress.ip_address(address).is_global for address in addresses):
        raise ValueError('Private, local, or reserved addresses are not allowed')
    # Prefer IPv4 to keep Chromium host resolver and pinned TLS rules portable.
    address = next((item for item in addresses if ':' not in item), None)
    if not address:
        raise ValueError('This bridge currently requires a public IPv4 address')
    return host, address


class PinnedHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, host_sni, pinned_ip, port=443, timeout=12, context=None):
        self.host_sni = host_sni
        self.pinned_ip = pinned_ip
        super().__init__(host_sni, port=port, timeout=timeout, context=context)

    def connect(self):
        raw = socket.create_connection((self.pinned_ip, self.port or 443), self.timeout, self.source_address)
        try:
            self.sock = self._context.wrap_socket(raw, server_hostname=self.host_sni)
        except Exception:
            raw.close()
            raise


def pinned_https_get(url, max_bytes=524288, max_redirects=2, headers=None):
    current = url
    tls_context = ssl.create_default_context()
    req_headers = {
        'User-Agent': 'Vezquill-Research-Bridge/2.0 (+https://vezquill.local)',
        'Accept': 'text/html,application/xml,application/json;q=0.9,*/*;q=0.8',
    }
    if headers:
        req_headers.update(headers)
    for _ in range(max_redirects + 1):
        host, ip = approved_url(current)
        parsed = urlsplit(current)
        path = parsed.path or '/'
        if parsed.query:
            path = f'{path}?{parsed.query}'
        conn = PinnedHTTPSConnection(host, ip, port=443, timeout=12, context=tls_context)
        try:
            conn.request('GET', path, headers=req_headers)
            resp = conn.getresponse()
            if resp.status in (301, 302, 303, 307, 308):
                location = resp.getheader('Location')
                if not location:
                    raise ValueError('Redirect without Location header')
                current = urljoin(current, location)
                continue
            if resp.status >= 400:
                raise ValueError(f'Discovery endpoint returned {resp.status}')
            chunks = []
            total = 0
            while total < max_bytes:
                chunk = resp.read(min(65536, max_bytes - total + 1))
                if not chunk:
                    break
                total += len(chunk)
                if total > max_bytes:
                    chunks.append(chunk[:max_bytes - (total - len(chunk))])
                    break
                chunks.append(chunk)
            return b''.join(chunks).decode('utf-8', errors='replace')
        finally:
            conn.close()
    raise ValueError('Too many discovery redirects')


class DuckDuckGoHTMLParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag.lower() != 'a':
            return
        attr_map = dict(attrs)
        cls = attr_map.get('class', '')
        href = attr_map.get('href', '')
        if not href:
            return
        if 'result__a' in cls or 'result__url' in cls:
            self.links.append(href)


def unwrap_ddg_href(href):
    if href.startswith('//'):
        href = 'https:' + href
    parsed = urlsplit(href)
    if parsed.hostname and parsed.hostname.endswith('duckduckgo.com') and parsed.path.startswith('/l/'):
        uddg = parse_qs(parsed.query).get('uddg')
        if uddg and uddg[0]:
            return unquote(uddg[0])
    return href


def discover_duckduckgo(query, limit=6):
    url = f'https://html.duckduckgo.com/html/?q={quote_plus(query)}'
    body = pinned_https_get(url)
    parser = DuckDuckGoHTMLParser()
    parser.feed(body)
    results = []
    for raw_href in parser.links:
        candidate = unwrap_ddg_href(raw_href)
        try:
            approved_url(candidate)
            results.append(candidate)
        except Exception:
            continue
        if len(results) >= limit:
            break
    return results


def discover_arxiv(query, limit=4):
    url = f'https://export.arxiv.org/api/query?search_query=all:{quote_plus(query)}&start=0&max_results={limit}'
    body = pinned_https_get(url)
    root = ET.fromstring(body)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    results = []
    for entry in root.findall('atom:entry', ns):
        candidate = ''
        for link in entry.findall('atom:link', ns):
            if link.attrib.get('rel') == 'alternate' and link.attrib.get('href'):
                candidate = link.attrib['href']
                break
        if not candidate:
            id_node = entry.find('atom:id', ns)
            if id_node is not None and id_node.text:
                candidate = id_node.text.strip()
        if candidate.startswith('http://arxiv.org/'):
            candidate = 'https://' + candidate[len('http://'):]
        try:
            approved_url(candidate)
            results.append(candidate)
        except Exception:
            continue
        if len(results) >= limit:
            break
    return results


def discover_crossref(query, limit=4):
    url = f'https://api.crossref.org/works?query={quote_plus(query)}&rows={limit}&select=URL,resource'
    body = pinned_https_get(url, headers={'Accept': 'application/json'})
    payload = json.loads(body)
    items = payload.get('message', {}).get('items', [])
    results = []
    for item in items:
        if not isinstance(item, dict):
            continue
        candidate = (item.get('resource') or {}).get('primary', {}).get('URL') or item.get('URL') or ''
        if isinstance(candidate, str) and candidate.startswith('http://'):
            candidate = 'https://' + candidate[len('http://'):]
        try:
            approved_url(candidate)
            results.append(candidate)
        except Exception:
            continue
        if len(results) >= limit:
            break
    return results


def discover_urls(query, max_candidates=MAX_SEARCH_CANDIDATES):
    cleaned = re.sub(r'\s+', ' ', str(query or '')).strip()[:400]
    if not cleaned:
        return [], []
    candidates = []
    seen = set()
    used_sources = []
    for label, fn in (
        ('duckduckgo', lambda: discover_duckduckgo(cleaned, limit=max_candidates)),
        ('arxiv', lambda: discover_arxiv(cleaned, limit=4)),
        ('crossref', lambda: discover_crossref(cleaned, limit=4)),
    ):
        try:
            found = fn()
            if found:
                used_sources.append(label)
            for item in found:
                if item not in seen:
                    seen.add(item)
                    candidates.append(item)
                    if len(candidates) >= max_candidates:
                        return candidates, used_sources
        except Exception:
            continue
    return candidates, used_sources


async def collect(urls, best_effort=False):
    from crawl4ai import AsyncWebCrawler, BrowserConfig, CrawlerRunConfig, CacheMode
    pinned = {}
    valid_urls = []
    for url in urls:
        try:
            host, address = approved_url(url)
            pinned[host] = address
            valid_urls.append(url)
        except Exception:
            if not best_effort:
                raise
    if not valid_urls:
        return []
    rules = ','.join('MAP ' + host + ' ' + address for host, address in pinned.items())
    browser = BrowserConfig(headless=True, java_script_enabled=False, ignore_https_errors=False, verbose=False,
                            text_mode=True, extra_args=['--host-resolver-rules=' + rules, '--no-proxy-server', '--disable-background-networking', '--disable-quic'])
    async with AsyncWebCrawler(config=browser) as crawler:
        async def restrict(page, context, **_):
            session = await context.new_cdp_session(page)
            await session.send('Network.enable')
            received = 0
            def count_bytes(event):
                nonlocal received
                received += max(event.get('dataLength', 0), event.get('encodedDataLength', 0))
                if received > 2_000_000 and not page.is_closed():
                    asyncio.create_task(page.close()).add_done_callback(lambda task: None if task.cancelled() else task.exception())
            session.on('Network.dataReceived', count_bytes)
            async def route_request(route):
                parsed = urlsplit(route.request.url)
                host = (parsed.hostname or '').rstrip('.').lower()
                if parsed.scheme == 'https' and host in pinned and parsed.port in (None, 443) and not parsed.username and not parsed.password and route.request.resource_type == 'document' and route.request.frame.parent_frame is None:
                    await route.continue_()
                else:
                    await route.abort()
            await context.route('**/*', route_request)
            return page
        crawler.crawler_strategy.set_hook('on_page_context_created', restrict)
        sources = []
        for url in valid_urls:
            try:
                result = await asyncio.wait_for(crawler.arun(url=url, config=CrawlerRunConfig(page_timeout=20000, cache_mode=CacheMode.BYPASS, check_robots_txt=False, verbose=False)), timeout=25)
                if not result.success:
                    raise ValueError('A source could not be retrieved. Check access and approved redirect origins.')
                markdown = result.markdown
                text = markdown.raw_markdown if hasattr(markdown, 'raw_markdown') else str(markdown)
                if len(text) > 2_000_000:
                    raise ValueError('Source text exceeds the bridge limit')
                final_url = getattr(result, 'redirected_url', None) or result.url or url
                final_host = (urlsplit(final_url).hostname or '').rstrip('.').lower()
                if final_host not in pinned or urlsplit(final_url).scheme != 'https':
                    raise ValueError('A source redirected outside the approved origins')
                if not text.strip():
                    raise ValueError('Source contained no extractable text')
                title = str((result.metadata or {}).get('title', final_url))[:200]
                if best_effort and re.match(r'^\s*(client challenge|just a moment\.{0,3}|attention required|access denied)\s*$', title, re.I):
                    continue
                sources.append({'url': final_url, 'title': title,
                                'text': text[:10000], 'retrievedAt': datetime.now(timezone.utc).isoformat()})
            except Exception:
                if not best_effort:
                    raise
        return sources


def serve(port, token, bind='127.0.0.1'):
    gate = threading.BoundedSemaphore(1)
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass  # Do not put source URLs or access tokens in request logs.

        def reply(self, status, data):
            payload = json.dumps(data).encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def authorized(self):
            if self.headers.get('Host') not in (f'127.0.0.1:{port}', f'localhost:{port}'):
                self.reply(403, {'error': 'Invalid local host'}); return False
            if self.headers.get('Origin'):
                self.reply(403, {'error': 'Browser origin not permitted'}); return False
            auth_header = self.headers.get('Authorization', '')
            if not auth_header:
                self.reply(401, {'error': 'Crawler token required'}); return False
            if not hmac.compare_digest(auth_header, 'Bearer ' + token):
                self.reply(401, {'error': 'Crawler token does not match the running bridge'}); return False
            return True

        def do_GET(self):
            if not self.authorized(): return
            if self.path != '/health': self.reply(404, {'error': 'Not found'}); return
            self.reply(200, {'ok': True, 'ready': importlib.util.find_spec('crawl4ai') is not None})

        def do_POST(self):
            if not self.authorized(): return
            if self.path not in ('/evidence', '/search'): self.reply(404, {'error': 'Not found'}); return
            if not gate.acquire(blocking=False): self.reply(429, {'error': 'Crawler is busy'}); return
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if length < 1 or length > 65536: raise ValueError('Invalid body size')
                self.connection.settimeout(10)
                body = json.loads(self.rfile.read(length))
                if not isinstance(body, dict):
                    raise ValueError('Invalid JSON payload')
                if importlib.util.find_spec('crawl4ai') is None:
                    raise ValueError('Install Crawl4AI and run crawl4ai-setup first')

                if self.path == '/evidence':
                    urls = body.get('urls')
                    if not isinstance(urls, list) or not 1 <= len(urls) <= MAX_URLS:
                        raise ValueError(f'Approve one to {MAX_URLS} URLs')
                    for url in urls:
                        approved_url(url)
                    sources = asyncio.run(asyncio.wait_for(collect(urls, best_effort=False), timeout=150))
                    self.reply(200, {'sources': sources})
                    return

                query = body.get('query') if isinstance(body.get('query'), str) else ''
                urls = body.get('urls') if isinstance(body.get('urls'), list) else []
                if len(urls) > MAX_URLS:
                    raise ValueError(f'Use up to {MAX_URLS} URLs')
                limit = body.get('limit') if type(body.get('limit')) is int else DEFAULT_SEARCH_LIMIT
                limit = max(1, min(MAX_URLS, limit))
                explicit_urls = []
                for url in urls:
                    approved_url(url)
                    if url not in explicit_urls:
                        explicit_urls.append(url)
                discovered = []
                queries = []
                if query.strip():
                    discovered, queries = discover_urls(query.strip(), max_candidates=max(limit, MAX_SEARCH_CANDIDATES))
                combined = list(explicit_urls)
                for candidate in discovered:
                    if candidate not in combined:
                        combined.append(candidate)
                    if len(combined) >= max(limit, len(explicit_urls)):
                        break
                combined = combined[:MAX_URLS]
                if not combined:
                    self.reply(200, {'sources': [], 'queries': queries})
                    return
                sources = asyncio.run(asyncio.wait_for(collect(combined, best_effort=True), timeout=150))
                fallback_used = bool(queries) and 'duckduckgo' not in queries and any(src in ('arxiv', 'crossref') for src in queries)
                self.reply(200, {
                    'sources': sources[:limit if not explicit_urls else MAX_URLS],
                    'queries': queries,
                    'discoverySources': queries,
                    'fallbackUsed': fallback_used,
                })
            except ValueError as error:
                self.reply(400, {'error': str(error)[:500]})
            except Exception:
                self.reply(500, {'error': 'Internal bridge error'})
            finally:
                gate.release()
    server = ThreadingHTTPServer((bind, port), Handler)
    print(f'Vezquill crawler bridge on http://{bind}:{port}; token authentication required.', flush=True)
    server.serve_forever()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8769)
    parser.add_argument('--bind', default='127.0.0.1', choices=['127.0.0.1'])
    args = parser.parse_args()
    secret = os.environ.pop('VEZQUILL_CRAWL_TOKEN', '')
    if len(secret) < 24: parser.error('Set VEZQUILL_CRAWL_TOKEN to a random token of at least 24 characters')
    if not 1024 <= args.port <= 65535: parser.error('Choose an unprivileged port')
    # The public-page browser does not need cloud credentials or bridge authority.
    for name in list(os.environ):
        if re.search(r'(API_KEY|ACCESS_KEY|SECRET|TOKEN|PASSWORD)', name, re.I):
            os.environ.pop(name, None)
    serve(args.port, secret, bind=args.bind)
