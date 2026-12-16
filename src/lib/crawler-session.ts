export type SessionCrawlerConfig = {
  endpoint: string;
  token: string;
};

let currentConfig: SessionCrawlerConfig = {
  endpoint: '',
  token: '',
};

const listeners = new Set<(config: SessionCrawlerConfig) => void>();

export function getSessionCrawlerConfig(): SessionCrawlerConfig {
  return currentConfig;
}

export function setSessionCrawlerConfig(patch: Partial<SessionCrawlerConfig>) {
  const next: SessionCrawlerConfig = {
    endpoint: typeof patch.endpoint === 'string' ? patch.endpoint : currentConfig.endpoint,
    token: typeof patch.token === 'string' ? patch.token : currentConfig.token,
  };
  if (next.endpoint === currentConfig.endpoint && next.token === currentConfig.token) return;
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

export async function probeCrawl4AIReady(signal?: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch('/api/crawl4ai', { cache: 'no-store', signal });
    if (!response.ok) return false;
    const data = (await response.json()) as {
      ok?: boolean;
      privateInstall?: { installed?: boolean };
      bridge?: { running?: boolean; healthy?: boolean };
      docker?: { containerExists?: boolean; healthy?: boolean };
    };
    if (!data?.ok) return false;
    return Boolean(
      data.privateInstall?.installed ||
        data.bridge?.running ||
        data.bridge?.healthy ||
        data.docker?.containerExists ||
        data.docker?.healthy
    );
  } catch {
    return false;
  }
}
