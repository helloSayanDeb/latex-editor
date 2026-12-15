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
