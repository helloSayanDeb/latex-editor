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
from urllib.parse import parse_qsl, parse_qs, quote_plus, unquote, urlencode, urljoin, urlsplit, urlunsplit

MAX_URLS = 50
DEFAULT_SEARCH_LIMIT = 6
MAX_SEARCH_CANDIDATES = 12
MAX_SOURCE_CHARS = 250_000

_SOFT_404_TITLE_RE = re.compile(
    r'\b(?:404\b|page\s+not\s+found|not\s+found\s*[-|:]|error\s*404|file\s+not\s+found|missing\s+page)\b',
    re.I,
)
_SOFT_404_BODY_RE = re.compile(
    r'(?:page\s+(?:could|can)\s*not\s+be\s+found|page\s+you\s+(?:are\s+)?looking\s+for\s+(?:does\s+not|doesn\'t|could\s+not|was\s+not)\s+(?:exist|be\s+found)|we\s+couldn\'?t\s+find\s+(?:that|the)\s+page|error\s+404\b|404\s+not\s+found)',
    re.I,
)
_LOGIN_WALL_TITLE_RE = re.compile(
    r'^\s*(?:client\s+challenge|just\s+a\s+moment\.{0,3}|attention\s+required|access\s+denied|sign\s+in|log\s+in|login|verify\s+you\s+are\s+human|robot\s+or\s+human)\b',
    re.I,
)
_LOGIN_WALL_BODY_RE = re.compile(
    r'(?:sign\s+in\s+to\s+continue|log\s+in\s+to\s+(?:view|continue)|please\s+(?:sign|log)\s+in\s+to|enable\s+javascript\s+and\s+cookies\s+to\s+continue|verify\s+you\s+are\s+(?:a\s+)?human|checking\s+your\s+browser\s+before\s+accessing)',
    re.I,
)
_DDG_CHALLENGE_RE = re.compile(
    r'(?:anomaly-modal|challenge-form|cc=botnet|bots\s+use\s+duckduckgo|unfortunately,\s+bots|select\s+all\s+squares\s+containing)',
    re.I,
)


def classify_fetched_page(status_code, title, text):
    if isinstance(status_code, int) and status_code >= 400:
        return False, 'http-error'
    title_str = str(title or '').strip()
    lead_text = str(text or '').strip()[:2500]
    if _LOGIN_WALL_TITLE_RE.search(title_str):
        return False, 'login-wall'
    if len(lead_text) < 1800 and _LOGIN_WALL_BODY_RE.search(lead_text):
        return False, 'login-wall'
    if _SOFT_404_TITLE_RE.search(title_str):
        return False, 'soft-404'
    if len(lead_text) < 2500 and _SOFT_404_BODY_RE.search(lead_text):
        return False, 'soft-404'
    return True, 'ok'

_BOILERPLATE_EXACT_RE = re.compile(
    r'^(?:skip to (?:main )?content|toggle navigation|menu|home|about|contact|privacy policy|terms of (?:use|service)|cookie policy|accept cookies|all rights reserved|back to top|table of contents|share this|print|sign in|log in|register|subscribe|advertisement)$',
    re.I,
)
_PROTECTED_LINE_RE = re.compile(
    r'^(?:#{1,6}\s+|\\(?:part|chapter|(?:sub){0,2}section)\*?(?:\[[^\]]*\])?\{)|(?:\$\$|\\\[|\\\]|\\begin\{(?:equation|align|gather|multline|table|tabular|longtable)\*?\}|^\|[^\n]+\|$)'
)
_NAV_LINK_RE = re.compile(r'^(?:[-*•]\s*)?\[[^\]]{1,28}\]\([^)]+\)\s*$')
_HEADING_RE = re.compile(r'^(#{1,6})\s+(.+?)\s*#*$')


def clean_and_index_markdown(raw_text, max_chars=MAX_SOURCE_CHARS):
    normalized = str(raw_text or '').replace('\r\n', '\n').replace('\r', '\n')
    original_length = len(normalized)
    lines = normalized.split('\n')

    freq = {}
    for line in lines:
        trimmed = line.strip()
        key = trimmed.lower()
        if key and len(key) <= 120 and not _PROTECTED_LINE_RE.search(trimmed):
            freq[key] = freq.get(key, 0) + 1

    kept = []
    in_fence = False
    in_math_or_table = False
    removed_boilerplate = 0
    total_lines = len(lines)
    for idx, line in enumerate(lines):
        trimmed = line.strip()
        if trimmed.startswith('```'):
            in_fence = not in_fence
            kept.append(line)
            continue
        if in_fence:
            kept.append(line)
            continue
        if re.match(r'^\\begin\{(?:equation|align|gather|multline|table|tabular|longtable)\*?\}', trimmed) or trimmed in ('$$', '\\['):
            in_math_or_table = True
        if in_math_or_table:
            kept.append(line)
            if re.search(r'\\end\{(?:equation|align|gather|multline|table|tabular|longtable)\*?\}', trimmed) or (trimmed == '$$' and len(kept) > 1) or trimmed == '\\]':
                in_math_or_table = False
            continue

        key = trimmed.lower()
        count = freq.get(key, 0) if key else 0
        is_nav = (
            bool(trimmed)
            and len(trimmed) <= 140
            and not _PROTECTED_LINE_RE.search(trimmed)
            and (
                bool(_BOILERPLATE_EXACT_RE.match(trimmed))
                or (bool(_NAV_LINK_RE.match(trimmed)) and (count >= 2 or idx < 12 or idx > total_lines - 12))
                or (count >= 3 and len(trimmed) <= 80 and not trimmed.endswith(('.', '!', '?')))
            )
        )
        if is_nav:
            removed_boilerplate += 1
            continue
        kept.append(line)

    cleaned = re.sub(r'\n{4,}', '\n\n\n', '\n'.join(kept)).strip()
    truncated = len(cleaned) > max_chars
    bounded = cleaned[:max_chars] if truncated else cleaned

    sections = []
    offset = 0
    in_sec_fence = False
    for line_no, line in enumerate(bounded.split('\n'), start=1):
        stripped = line.strip()
        if stripped.startswith('```'):
            in_sec_fence = not in_sec_fence
        elif not in_sec_fence:
            m = _HEADING_RE.match(stripped)
            if m:
                sections.append({
                    'title': m.group(2).strip()[:160],
                    'level': len(m.group(1)),
                    'startOffset': offset,
                    'lineStart': line_no,
                })
        offset += len(line) + 1

    extracted_length = len(bounded)
    coverage_ratio = round(min(1.0, extracted_length / max(1, original_length)), 4)
    return {
        'text': bounded,
        'originalLength': original_length,
        'extractedLength': extracted_length,
        'truncated': truncated,
        'coverageRatio': coverage_ratio,
        'removedBoilerplateLines': removed_boilerplate,
        'sections': sections,
    }
MAX_QUERIES = 4

TRACKING_PARAMS = {
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'utm_id', 'fbclid', 'gclid', 'msclkid', 'mc_cid', 'mc_eid', 'ref_src', 'spm',
}

ACADEMIC_DISCOVERY_RE = re.compile(
    r'\b(?:theorem|lemma|proof|arxiv|doi|preprint|clinical|experiment|neural|attention|'
    r'transformer|oscillator|lagrangian|euler-lagrange|hamiltonian|quantum|crispr|genomics|'
    r'dataset|benchmark|algorithm|citation|scholarly|journal|conference)\b',
    re.I,
)

IRRELEVANT_DOMAIN_PATTERNS = (
    ('medical', re.compile(r'\b(?:clinical\s+case|patient|diagnosis|carcinoma|tumor|chemotherapy|surgery|syndrome|randomized\s+trial|hospital|pediatric|pathology|serum|dosage)\b', re.I)),
    ('ceramics', re.compile(r'\b(?:ceramic|ceramics|porcelain|pottery|kiln|glaze|clay|sintering|earthenware|stoneware|kaolin)\b', re.I)),
    ('writing-guide', re.compile(r'\b(?:how\s+to\s+write\s+an?\s+(?:article|essay|paper)|writing\s+tips|grammar\s+guide|style\s+manual|citation\s+style\s+guide|thesis\s+statement\s+tips)\b', re.I)),
)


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


def canonicalize_url(value):
    if not isinstance(value, str) or len(value) > 2048:
        return None
    parsed = urlsplit(value.strip())
    host = (parsed.hostname or '').rstrip('.').lower()
    if parsed.scheme != 'https' or not host or parsed.username or parsed.password or parsed.port not in (None, 443):
        return None
    kept = []
    for k, v in parse_qsl(parsed.query, keep_blank_values=True):
        kl = k.lower()
        if kl in TRACKING_PARAMS or kl.startswith('utm_'):
            continue
        kept.append((k, v))
    kept.sort(key=lambda item: (item[0], item[1]))
    path = parsed.path or '/'
    if len(path) > 1 and path.endswith('/'):
        path = path.rstrip('/')
    query = urlencode(kept, doseq=True)
    return urlunsplit(('https', host, path, query, ''))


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
    if _DDG_CHALLENGE_RE.search(body):
        raise ValueError('DuckDuckGo returned an anti-bot challenge page; primary web discovery is blocked.')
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


def _normalize_queries(query, queries=None):
    raw_list = []
    if isinstance(queries, list):
        for item in queries:
            if isinstance(item, str):
                cleaned = re.sub(r'\s+', ' ', item).strip()[:180]
                if cleaned:
                    raw_list.append(cleaned)
    if isinstance(query, str) and query.strip():
        cleaned = re.sub(r'\s+', ' ', query).strip()[:180]
        if cleaned and cleaned.lower() not in {q.lower() for q in raw_list}:
            raw_list.insert(0, cleaned)
    seen = set()
    out = []
    for item in raw_list:
        key = item.lower()
        if key not in seen:
            seen.add(key)
            out.append(item)
        if len(out) >= MAX_QUERIES:
            break
    return out


def discover_urls(query, max_candidates=MAX_SEARCH_CANDIDATES, queries=None, discovery_scope='mixed'):
    query_list = _normalize_queries(query, queries)
    if not query_list:
        return [], [], [], []
    candidates = []
    seen_canonical = set()
    used_sources = []
    discovery_errors = []

    def add_found(items, provider):
        for raw_url in items:
            canon = canonicalize_url(raw_url) or raw_url
            if canon in seen_canonical:
                continue
            seen_canonical.add(canon)
            candidates.append({'url': raw_url, 'canonical': canon, 'provider': provider})
            if len(candidates) >= max_candidates:
                return True
        return False

    ddg_failed = False
    for q in query_list:
        try:
            found = discover_duckduckgo(q, limit=max_candidates)
            if found:
                if 'duckduckgo' not in used_sources:
                    used_sources.append('duckduckgo')
                if add_found(found, 'duckduckgo'):
                    break
        except Exception as err:
            ddg_failed = True
            discovery_errors.append({'provider': 'duckduckgo', 'error': str(err)[:180]})

    # Use academic indexes for academic queries, or mixed queries with explicit academic terms (even if DDG returned a challenge).
    allow_academic = (
        discovery_scope == 'academic'
        or (discovery_scope == 'mixed' and any(ACADEMIC_DISCOVERY_RE.search(q) for q in query_list))
    )

    if allow_academic and len(candidates) < max_candidates:
        primary_q = query_list[0]
        for label, fn in (
            ('arxiv', lambda: discover_arxiv(primary_q, limit=4)),
            ('crossref', lambda: discover_crossref(primary_q, limit=4)),
        ):
            try:
                found = fn()
                if found:
                    if label not in used_sources:
                        used_sources.append(label)
                    if add_found(found, label):
                        break
            except Exception as err:
                discovery_errors.append({'provider': label, 'error': str(err)[:180]})

    return candidates, used_sources, discovery_errors, query_list


def extract_supporting_passages(text, entities=None, topic='', max_passages=3):
    clean = re.sub(r'\r\n?', '\n', str(text or ''))
    clean = re.sub(r'\n{3,}', '\n\n', clean).strip()
    if not clean:
        return []
    blocks = [
        re.sub(r'\s+', ' ', b).strip()
        for b in re.split(r'\n{2,}|(?<=[.!?])\s+(?=[A-Z0-9])', clean)
        if len(b.strip()) >= 24
    ]
    if not blocks:
        return [clean[:280]]
    needles = [e.lower() for e in (entities or []) if isinstance(e, str) and len(e) >= 2]
    needles += [t.lower() for t in re.split(r'[^a-z0-9.-]+', topic or '') if len(t) >= 4][:8]
    scored = []
    for idx, block in enumerate(blocks):
        lower = block.lower()
        hits = sum((3 if ' ' in n else 1) for n in needles if n in lower)
        scored.append((hits, -idx, block[:320]))
    scored.sort(reverse=True)
    top = [item[2] for item in scored if item[0] > 0][:max_passages]
    return top if top else [blocks[0][:320]]


def score_source_relevance(title, url, text, entities=None, topic='', intent='general', preferred_domains=None, is_explicit=False):
    entities = [e for e in (entities or []) if isinstance(e, str) and len(e.strip()) >= 2]
    topic_tokens = [t.lower() for t in re.split(r'[^a-z0-9.-]+', topic or '') if len(t) >= 4]
    title_str = str(title or '').strip()
    text_str = str(text or '').strip()
    title_url_lower = f'{title_str} {url}'.lower()
    combined_lower = f'{title_str} {url} {text_str[:5000]}'.lower()
    host = (urlsplit(url).hostname or '').lower()
    preferred = [d.lower() for d in (preferred_domains or []) if isinstance(d, str)]
    is_official = (
        any(host == d or host.endswith('.' + d) for d in preferred)
        or host.endswith('.edu')
        or host.endswith('.gov')
        or host.startswith(('docs.', 'news.', 'nvidianews.', 'developer.', 'about.'))
    )
    passages = extract_supporting_passages(text_str, entities, topic, 3)

    if is_explicit:
        return True, (100 if is_official else 80), passages, is_official, 'explicit-url'

    entity_matches = 0
    strong_title_hits = 0
    partial_trap = False
    for entity in entities:
        el = entity.lower()
        if el in combined_lower:
            entity_matches += 1
            if el in title_url_lower:
                strong_title_hits += 1
        elif ' ' in el:
            parts = [p for p in el.split() if len(p) >= 3]
            matched = [p for p in parts if re.search(r'\b' + re.escape(p) + r'\b', combined_lower)]
            if len(matched) == 1 and len(parts) >= 2:
                partial_trap = True

    topic_matches = sum(1 for tok in topic_tokens if tok in combined_lower)
    plan_lower = f'{topic} {" ".join(entities)}'.lower()
    unrelated = [lbl for lbl, pat in IRRELEVANT_DOMAIN_PATTERNS if not pat.search(plan_lower) and pat.search(combined_lower)]

    if entities:
        if entity_matches == 0:
            reason = f'partial-entity-mismatch ({unrelated[0]})' if (partial_trap and unrelated) else 'missing-core-entities'
            return False, 0, passages, is_official, reason
        if unrelated and strong_title_hits == 0 and entity_matches < 2:
            return False, 0, passages, is_official, 'unrelated-domain:' + ','.join(unrelated)
    else:
        required = min(2, max(1, len(topic_tokens)))
        if topic_matches < required or (unrelated and topic_matches < 2):
            return False, 0, passages, is_official, 'insufficient-topic-overlap'

    score = entity_matches * 25 + strong_title_hits * 20 + topic_matches * 5 + (30 if is_official else 0)
    if intent in ('biography', 'company', 'software') and score < 20:
        return False, score, passages, is_official, 'low-relevance-score'
    return score >= 15, score, passages, is_official, 'relevant'


async def collect(urls, best_effort=False, provider_map=None, return_diagnostics=False):
    from crawl4ai import AsyncWebCrawler, BrowserConfig, CrawlerRunConfig, CacheMode
    pinned = {}
    valid_urls = []
    seen_canonical = set()
    rejection_counts = {'httpError': 0, 'soft404': 0, 'loginWall': 0, 'emptyText': 0, 'failed': 0}
    http_outcomes = []
    for url in urls:
        try:
            canon = canonicalize_url(url) or url
            if canon in seen_canonical:
                continue
            host, address = approved_url(url)
            pinned[host] = address
            seen_canonical.add(canon)
            valid_urls.append(url)
        except Exception:
            rejection_counts['failed'] += 1
            http_outcomes.append({'url': str(url)[:240], 'statusCode': None, 'outcome': 'rejected', 'reason': 'invalid-url'})
            if not best_effort:
                raise
    if not valid_urls:
        diag = {'rejectionCounts': rejection_counts, 'httpOutcomes': http_outcomes}
        return ([], diag) if return_diagnostics else []
    rules = ','.join('MAP ' + host + ' ' + address for host, address in pinned.items())
    extra_cfg = {}
    custom_chromium = os.environ.get('VEZQUILL_CHROMIUM_PATH', '').strip()
    if custom_chromium and os.path.isfile(custom_chromium):
        extra_cfg['executable_path'] = custom_chromium
    browser = BrowserConfig(headless=True, java_script_enabled=False, ignore_https_errors=False, verbose=False,
                            text_mode=True, extra_args=['--host-resolver-rules=' + rules, '--no-proxy-server', '--disable-background-networking', '--disable-quic'], **extra_cfg)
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
        seen_final = set()
        for url in valid_urls:
            status_code = None
            try:
                result = await asyncio.wait_for(crawler.arun(url=url, config=CrawlerRunConfig(page_timeout=20000, cache_mode=CacheMode.BYPASS, check_robots_txt=False, verbose=False)), timeout=25)
                raw_status = getattr(result, 'status_code', None)
                status_code = raw_status if isinstance(raw_status, int) else None
                if not result.success:
                    rejection_counts['failed'] += 1
                    http_outcomes.append({'url': str(url)[:240], 'statusCode': status_code, 'outcome': 'rejected', 'reason': 'fetch-failed'})
                    if best_effort:
                        continue
                    raise ValueError('A source could not be retrieved. Check access and approved redirect origins.')
                markdown = result.markdown
                text = markdown.raw_markdown if hasattr(markdown, 'raw_markdown') else str(markdown)
                if len(text) > 2_000_000:
                    raise ValueError('Source text exceeds the bridge limit')
                final_url = getattr(result, 'redirected_url', None) or result.url or url
                final_host = (urlsplit(final_url).hostname or '').rstrip('.').lower()
                if final_host not in pinned or urlsplit(final_url).scheme != 'https':
                    rejection_counts['failed'] += 1
                    http_outcomes.append({'url': str(url)[:240], 'statusCode': status_code, 'outcome': 'rejected', 'reason': 'redirect-blocked'})
                    if best_effort:
                        continue
                    raise ValueError('A source redirected outside the approved origins')
                final_canon = canonicalize_url(final_url) or final_url
                if final_canon in seen_final:
                    continue
                seen_final.add(final_canon)
                title = str((result.metadata or {}).get('title', final_url))[:200]
                if not text.strip():
                    rejection_counts['emptyText'] += 1
                    http_outcomes.append({'url': final_canon[:240], 'statusCode': status_code, 'outcome': 'rejected', 'reason': 'empty-text'})
                    if best_effort:
                        continue
                    raise ValueError('Source contained no extractable text')
                page_ok, page_reason = classify_fetched_page(status_code, title, text)
                if not page_ok:
                    key = 'httpError' if page_reason == 'http-error' else 'soft404' if page_reason == 'soft-404' else 'loginWall'
                    rejection_counts[key] += 1
                    http_outcomes.append({'url': final_canon[:240], 'statusCode': status_code, 'outcome': 'rejected', 'reason': page_reason})
                    if best_effort:
                        continue
                    raise ValueError(f'Source rejected ({page_reason})')
                provider = (provider_map or {}).get(url) or (provider_map or {}).get(final_canon) or 'crawl4ai'
                indexed = clean_and_index_markdown(text, max_chars=MAX_SOURCE_CHARS)
                if not indexed['text'].strip():
                    rejection_counts['emptyText'] += 1
                    http_outcomes.append({'url': final_canon[:240], 'statusCode': status_code, 'outcome': 'rejected', 'reason': 'empty-text'})
                    if best_effort:
                        continue
                    raise ValueError('Source contained no extractable text')
                http_outcomes.append({'url': final_canon[:240], 'statusCode': status_code, 'outcome': 'fetched', 'reason': 'ok'})
                sources.append({
                    'url': final_canon,
                    'title': title,
                    'text': indexed['text'],
                    'statusCode': status_code,
                    'originalLength': indexed['originalLength'],
                    'extractedLength': indexed['extractedLength'],
                    'truncated': indexed['truncated'],
                    'coverageRatio': indexed['coverageRatio'],
                    'sections': indexed['sections'],
                    'provider': provider,
                    'retrievedAt': datetime.now(timezone.utc).isoformat(),
                })
            except Exception as err:
                if not best_effort:
                    raise
                if not any(item['url'] == str(url)[:240] for item in http_outcomes):
                    rejection_counts['failed'] += 1
                    http_outcomes.append({'url': str(url)[:240], 'statusCode': status_code, 'outcome': 'rejected', 'reason': str(err)[:60] or 'error'})
        diag = {'rejectionCounts': rejection_counts, 'httpOutcomes': http_outcomes}
        return (sources, diag) if return_diagnostics else sources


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
                    sources, diag = asyncio.run(asyncio.wait_for(collect(urls, best_effort=True, provider_map={u: 'explicit-url' for u in urls}, return_diagnostics=True), timeout=150))
                    self.reply(200, {
                        'sources': sources,
                        'rejectionCounts': diag['rejectionCounts'],
                        'httpOutcomes': diag['httpOutcomes'],
                    })
                    return

                query = body.get('query') if isinstance(body.get('query'), str) else ''
                queries = body.get('queries') if isinstance(body.get('queries'), list) else None
                entities = body.get('entities') if isinstance(body.get('entities'), list) else []
                topic = body.get('topic') if isinstance(body.get('topic'), str) else query
                intent = body.get('intent') if isinstance(body.get('intent'), str) else 'general'
                discovery_scope = body.get('discoveryScope') if isinstance(body.get('discoveryScope'), str) else 'mixed'
                preferred_domains = body.get('preferredDomains') if isinstance(body.get('preferredDomains'), list) else []
                urls = body.get('urls') if isinstance(body.get('urls'), list) else []
                if len(urls) > MAX_URLS:
                    raise ValueError(f'Use up to {MAX_URLS} URLs')
                limit = body.get('limit') if type(body.get('limit')) is int else DEFAULT_SEARCH_LIMIT
                limit = max(1, min(MAX_URLS, limit))
                explicit_urls = []
                seen_explicit = set()
                provider_map = {}
                for url in urls:
                    approved_url(url)
                    canon = canonicalize_url(url) or url
                    if canon not in seen_explicit:
                        seen_explicit.add(canon)
                        explicit_urls.append(url)
                        provider_map[url] = 'explicit-url'
                        provider_map[canon] = 'explicit-url'
                discovered = []
                discovery_sources = []
                discovery_errors = []
                queries_executed = []
                if query.strip() or (queries and len(queries) > 0):
                    discovered, discovery_sources, discovery_errors, queries_executed = discover_urls(
                        query.strip(),
                        max_candidates=max(limit * 2, MAX_SEARCH_CANDIDATES),
                        queries=queries,
                        discovery_scope=discovery_scope,
                    )
                combined = list(explicit_urls)
                seen_combined = set(seen_explicit)
                for item in discovered:
                    u = item['url']
                    c = item['canonical']
                    if c not in seen_combined:
                        seen_combined.add(c)
                        combined.append(u)
                        provider_map[u] = item['provider']
                        provider_map[c] = item['provider']
                    if len(combined) >= MAX_URLS:
                        break
                if not combined:
                    self.reply(200, {
                        'sources': [],
                        'queries': discovery_sources,
                        'queriesExecuted': queries_executed,
                        'discoverySources': discovery_sources,
                        'discoveryErrors': discovery_errors,
                        'rejectedIrrelevant': 0,
                        'partial': bool(discovery_errors),
                    })
                    return

                raw_sources, diag = asyncio.run(asyncio.wait_for(collect(combined, best_effort=True, provider_map=provider_map, return_diagnostics=True), timeout=150))
                accepted = []
                rejected_irrelevant = 0
                for src in raw_sources:
                    is_explicit = (canonicalize_url(src['url']) or src['url']) in seen_explicit or src.get('provider') == 'explicit-url'
                    ok, score, passages, _official, _reason = score_source_relevance(
                        src.get('title', ''),
                        src.get('url', ''),
                        src.get('text', ''),
                        entities=entities,
                        topic=topic,
                        intent=intent,
                        preferred_domains=preferred_domains,
                        is_explicit=is_explicit,
                    )
                    if not ok:
                        rejected_irrelevant += 1
                        continue
                    src['passages'] = passages
                    src['relevanceScore'] = score
                    accepted.append(src)

                accepted.sort(key=lambda item: (item.get('provider') == 'explicit-url', item.get('relevanceScore', 0)), reverse=True)
                final_sources = accepted[:limit if not explicit_urls else MAX_URLS]
                fallback_used = bool(discovery_sources) and 'duckduckgo' not in discovery_sources and any(src in ('arxiv', 'crossref') for src in discovery_sources)
                partial = bool(discovery_errors) or (len(raw_sources) < len(combined) and len(final_sources) > 0)
                rejection_counts = dict(diag['rejectionCounts'])
                rejection_counts['irrelevant'] = rejected_irrelevant
                self.reply(200, {
                    'sources': final_sources,
                    'queries': discovery_sources,
                    'queriesExecuted': queries_executed,
                    'discoverySources': discovery_sources,
                    'discoveryErrors': discovery_errors,
                    'rejectedIrrelevant': rejected_irrelevant,
                    'rejectionCounts': rejection_counts,
                    'httpOutcomes': diag['httpOutcomes'],
                    'partial': partial,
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
