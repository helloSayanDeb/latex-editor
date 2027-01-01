import type { AIModel, AIReasoningEffort, VisionSupport } from './ai-images';
export type LocalProvider = 'lmstudio' | 'ollama';
export function localAIBase(provider: LocalProvider, input?: string): string {
  const url = new URL(input?.trim() || (provider === 'lmstudio' ? 'http://127.0.0.1:1234/v1' : 'http://127.0.0.1:11434'));
  if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.username || url.password || url.search || url.hash) {
    throw new Error('Use a local server address such as http://127.0.0.1:1234.');
  }
  const selfPort = process.env.VEZQUILL_PORT || process.env.PORT || '2303';
  const effectivePort = url.port || (url.protocol === 'https:' ? '443' : '80');
  if (effectivePort === selfPort) {
    throw new Error('Local AI server address cannot target Vezquill itself.');
  }
  // Many local servers bind IPv4 only; localhost can resolve to IPv6 in Node.
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
  let pathname = url.pathname.replace(/\/+$/, '');
  if (provider === 'lmstudio' && !pathname) pathname = '/v1';
  if (provider === 'ollama' && pathname === '/api') pathname = '';
  url.pathname = pathname;
  return url.toString().replace(/\/$/, '');
}
async function modelJSON(url: string, signal: AbortSignal, body?: object) {
  signal.throwIfAborted();
  const response = await fetch(url, { signal, redirect: 'error', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  if (!response.ok) throw new Error(`Server returned ${response.status}.`);
  return response.json();
}

function positiveContextInt(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 512 && value <= 2_000_000) {
    return Math.round(value);
  }
  return undefined;
}

function parseLMStudioReasoning(raw: unknown): {
  reasoningOptions?: AIReasoningEffort[];
  defaultReasoning?: 'on' | 'off';
  serverReasoningLabels?: string[];
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const rec = raw as { allowed_options?: unknown; default?: unknown };
  const allowed = Array.isArray(rec.allowed_options)
    ? rec.allowed_options.filter((v): v is string => typeof v === 'string').map(v => v.toLowerCase())
    : [];
  const defaultReasoning = rec.default === 'off' ? 'off' : rec.default === 'on' ? 'on' : undefined;
  if (!allowed.length) return defaultReasoning ? { defaultReasoning } : {};
  const mapped: AIReasoningEffort[] = ['auto'];
  const hasOn = allowed.includes('on');
  const hasOff = allowed.includes('off');
  const explicitLevels: AIReasoningEffort[] = [];
  for (const level of ['none', 'low', 'medium', 'high', 'xhigh'] as const) {
    if (allowed.includes(level) || (level === 'none' && hasOff)) {
      if (!explicitLevels.includes(level)) explicitLevels.push(level);
    }
  }
  if (hasOn) {
    if (hasOff && !mapped.includes('none')) mapped.push('none');
    for (const lvl of ['low', 'medium', 'high', 'xhigh'] as const) {
      if (!mapped.includes(lvl)) mapped.push(lvl);
    }
  } else {
    for (const lvl of explicitLevels) {
      if (!mapped.includes(lvl)) mapped.push(lvl);
    }
  }
  return {
    reasoningOptions: mapped,
    ...(defaultReasoning ? { defaultReasoning } : {}),
    serverReasoningLabels: allowed,
  };
}

function parseOllamaContextLength(data: Record<string, unknown>): number | undefined {
  if (typeof data.parameters === 'string') {
    const match = data.parameters.match(/\bnum_ctx\s+(\d+)/i);
    if (match) {
      const parsed = positiveContextInt(Number(match[1]));
      if (parsed) return parsed;
    }
  }
  const info = data.model_info;
  if (info && typeof info === 'object' && !Array.isArray(info)) {
    for (const [key, val] of Object.entries(info as Record<string, unknown>)) {
      if (key.endsWith('.context_length') || key === 'context_length') {
        const parsed = positiveContextInt(val);
        if (parsed) return parsed;
      }
    }
  }
  return undefined;
}

export async function localModelDetails(provider: LocalProvider, input?: string, client?: AbortSignal): Promise<AIModel[]> {
  const base = localAIBase(provider, input);
  const deadline = AbortSignal.timeout(8000);
  const signal = client ? AbortSignal.any([client, deadline]) : deadline;
  try {
    if (provider === 'lmstudio') {
      // Native API reports downloaded models, loaded instance IDs and authoritative vision/context flags.
      const root = new URL(base);
      if (root.pathname === '/v1') {
        for (const endpoint of ['/api/v1/models', '/api/v0/models']) {
          try {
            const data = await modelJSON(root.origin + endpoint, signal);
            const items = endpoint.includes('/v0/') ? data.data : data.models;
            if (!Array.isArray(items) || (items.length && !items.some(item => typeof item.type === 'string'))) continue;
            return items.filter(item => ['llm', 'vlm'].includes(item.type)).flatMap(item => {
              const vision: VisionSupport = typeof item.capabilities?.vision === 'boolean' ? item.capabilities.vision ? 'vision' : 'text' : item.type === 'vlm' ? 'vision' : 'unknown';
              const loadedInstances = Array.isArray(item.loaded_instances)
                ? item.loaded_instances.filter((instance: { id?: unknown }) => typeof instance.id === 'string')
                : [];
              const modelContextLength =
                positiveContextInt(item.max_context_length) ||
                positiveContextInt(item.context_length) ||
                positiveContextInt(item.loaded_context_length);
              const reasoningMeta = parseLMStudioReasoning(item.capabilities?.reasoning);
              if (loadedInstances.length) {
                return loadedInstances.map((instance: { id: string; config?: { context_length?: unknown } }) => ({
                  id: instance.id,
                  key: item.key,
                  label: item.display_name || instance.id,
                  vision,
                  loaded: true,
                  ...(positiveContextInt(instance.config?.context_length) || modelContextLength
                    ? { contextLength: positiveContextInt(instance.config?.context_length) || modelContextLength }
                    : {}),
                  ...reasoningMeta,
                }));
              }
              const fallbackId = item.key || item.id;
              return typeof fallbackId === 'string'
                ? [{
                    id: fallbackId,
                    key: item.key,
                    label: item.display_name || fallbackId,
                    vision,
                    loaded: item.state === 'loaded',
                    ...(modelContextLength ? { contextLength: modelContextLength } : {}),
                    ...reasoningMeta,
                  }]
                : [];
            }).slice(0, 64);
          } catch (error) {
            signal.throwIfAborted();
            if (error instanceof TypeError) throw error;
          }
        }
      }
    }
    const body = await modelJSON(`${base}${provider === 'lmstudio' ? '/models' : '/api/tags'}`, signal);
    const items = provider === 'lmstudio' ? body.data : body.models;
    if (!Array.isArray(items)) throw new Error('Server returned an invalid model list.');
    const ids = [...new Set<string>(items.map(item => provider === 'lmstudio' ? item.id : item.name || item.model).filter((id): id is string => typeof id === 'string' && !/embed/i.test(id)))].slice(0, 64);
    if (provider === 'lmstudio') return ids.map(id => ({ id, label: id, vision: 'unknown' }));
    const result: AIModel[] = [];
    const metadata = AbortSignal.any([signal, AbortSignal.timeout(3000)]);
    const running = modelJSON(base + '/api/ps', metadata).then(data => {
      const map = new Map<string, number | undefined>();
      if (Array.isArray(data.models)) {
        for (const m of data.models as Array<{ name?: string; model?: string; context_length?: unknown }>) {
          const name = m.name || m.model;
          if (typeof name === 'string') map.set(name, positiveContextInt(m.context_length));
        }
      }
      return map;
    }).catch(() => undefined);
    // Bound concurrency while asking Ollama for each downloaded model's actual capabilities.
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(4, ids.length) }, async () => {
      while (cursor < ids.length) {
        const index = cursor++;
        const id = ids[index];
        let vision: VisionSupport = 'unknown';
        let contextLength: number | undefined;
        let reasoningOptions: AIReasoningEffort[] | undefined;
        let serverReasoningLabels: string[] | undefined;
        try {
          const data = await modelJSON(`${base}/api/show`, metadata, { model: id });
          if (Array.isArray(data.capabilities)) {
            vision = data.capabilities.includes('vision') ? 'vision' : 'text';
            if (data.capabilities.includes('thinking')) {
              reasoningOptions = ['auto', 'none', 'low', 'medium', 'high', 'xhigh'];
              serverReasoningLabels = ['thinking'];
            }
          }
          contextLength = parseOllamaContextLength(data as Record<string, unknown>);
        } catch { /* Keep text chat available when older servers omit metadata. */ }
        result[index] = {
          id,
          label: id,
          vision,
          ...(contextLength ? { contextLength } : {}),
          ...(reasoningOptions ? { reasoningOptions, serverReasoningLabels } : {}),
        };
      }
    }));
    const active = await running;
    client?.throwIfAborted();
    return result.map(item => {
      const runningCtx = active?.get(item.id);
      const contextLength = runningCtx || item.contextLength;
      return {
        ...item,
        loaded: active ? active.has(item.id) : undefined,
        ...(contextLength ? { contextLength } : {}),
      };
    });
  } catch (error) {
    client?.throwIfAborted();
    const name = provider === 'lmstudio' ? 'LM Studio' : 'Ollama';
    if (signal.aborted) throw new Error(name + ' did not return its model list within 8 seconds. Check the server and select Refresh.');
    if (error instanceof TypeError) throw new Error('Cannot reach ' + name + ' at ' + base + '. ' +
      (provider==='lmstudio' ? 'Start the local server in LM Studio and check the port.' : 'Start Ollama and check the port.'));
    throw new Error(`Cannot read ${provider === 'lmstudio' ? 'LM Studio' : 'Ollama'} models at ${base}. Check the server address and that it is running. ${(error as Error).message}`);
  }
}

export async function localModels(provider: LocalProvider, input?: string): Promise<string[]> {
  return (await localModelDetails(provider, input)).map(model => model.id);
}
