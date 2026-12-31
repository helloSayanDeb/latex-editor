import { ingestCrawl4AIStatus } from './live-status';

export type SessionCrawlerConfig = {
  endpoint: string;
  token: string;
  searxngUrl?: string;
  braveApiKey?: string;
  tavilyApiKey?: string;
};

let currentConfig: SessionCrawlerConfig = {
  endpoint: '',
  token: '',
  searxngUrl: '',
  braveApiKey: '',
  tavilyApiKey: '',
};

const listeners = new Set<(config: SessionCrawlerConfig) => void>();

export function getSessionCrawlerConfig(): SessionCrawlerConfig {
  return currentConfig;
}

export function setSessionCrawlerConfig(patch: Partial<SessionCrawlerConfig>) {
  const next: SessionCrawlerConfig = {
    endpoint: typeof patch.endpoint === 'string' ? patch.endpoint : currentConfig.endpoint,
    token: typeof patch.token === 'string' ? patch.token : currentConfig.token,
    searxngUrl: typeof patch.searxngUrl === 'string' ? patch.searxngUrl : currentConfig.searxngUrl,
    braveApiKey: typeof patch.braveApiKey === 'string' ? patch.braveApiKey : currentConfig.braveApiKey,
    tavilyApiKey: typeof patch.tavilyApiKey === 'string' ? patch.tavilyApiKey : currentConfig.tavilyApiKey,
  };
  if (
    next.endpoint === currentConfig.endpoint &&
    next.token === currentConfig.token &&
    next.searxngUrl === currentConfig.searxngUrl &&
    next.braveApiKey === currentConfig.braveApiKey &&
    next.tavilyApiKey === currentConfig.tavilyApiKey
  ) return;
  currentConfig = next;
  for (const listener of listeners) {
    listener(currentConfig);
  }
}

export function subscribeSessionCrawlerConfig(listener: (config: SessionCrawlerConfig) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function generateCrawlerToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

export function isManagedPrivateEndpoint(endpoint: string): boolean {
  const trimmed = endpoint.trim();
  if (!trimmed) return true;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    const port = url.port || (url.protocol === 'https:' ? '443' : '80');
    return url.protocol === 'http:' && (host === '127.0.0.1' || host === 'localhost') && port === '8769';
  } catch {
    return false;
  }
}

export async function probeCrawl4AIState(signal?: AbortSignal): Promise<{ ready: boolean; privateInstalled: boolean }> {
  try {
    const response = await fetch('/api/crawl4ai', { cache: 'no-store', signal });
    if (!response.ok) return { ready: false, privateInstalled: false };
    const data = (await response.json()) as {
      ok?: boolean;
      privateInstall?: { installed?: boolean };
      bridge?: { running?: boolean; healthy?: boolean };
      docker?: { containerExists?: boolean; healthy?: boolean };
    };
    if (!data?.ok) return { ready: false, privateInstalled: false };
    const status = ingestCrawl4AIStatus(data);
    return { ready: status.ready, privateInstalled: status.privateInstalled };
  } catch {
    return { ready: false, privateInstalled: false };
  }
}

export async function probeCrawl4AIReady(signal?: AbortSignal): Promise<boolean> {
  return (await probeCrawl4AIState(signal)).ready;
}
