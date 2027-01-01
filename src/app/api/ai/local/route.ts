import { NextRequest, NextResponse } from 'next/server';
import {
  classifyAIError,
  directProviderCall,
  normalizeAITimeout,
  normalizeReasoningEffort,
  redactAIError,
  sendAIPrompt,
  streamAIPrompt,
  type AIConfig,
  type AIStreamEvent,
  type AIWebSource,
} from '@/lib/ai-providers';
import {
  normalizeAssistantMode,
  validateWriteOptions,
  type AIContext,
} from '@/lib/ai-conversation';
import { localAIBase, localModelDetails } from '@/lib/local-ai';
import { validateAIImages } from '@/lib/ai-images';
import { readRequestJSON, acquireJob } from '@/lib/request-limits';
import { normalizeWorkerConcurrencyMode } from '@/lib/research-chunker';
import { collectCrawlerEvidenceDetailed, MAX_CRAWLER_URLS, ResearchRetrievalError } from '@/lib/review-service';
import { fetchLocalWebHubEvidence, parseSourceUrlList } from '@/lib/local-web-hub';
import { getManagedBridgeToken } from '@/lib/crawl4ai-manager';
import { routeQueryHybrid } from '@/lib/research-router-prompt';
import { extractSourceTopicHint } from '@/lib/research-planner';
import { reviewURL, type ResearchRetrievalMeta } from '@/lib/paper-review';
import { publicErrorMessage } from '@/lib/security';

export async function GET(request: NextRequest) {
  const provider = request.nextUrl.searchParams.get('provider');
  if (provider !== 'ollama' && provider !== 'lmstudio') return NextResponse.json({ error: 'Choose a local provider.' }, { status: 400 });
  const release = acquireJob('local-model-discovery', 2);
  if (!release) return NextResponse.json({ error: 'Model discovery is already busy. Please try again shortly.' }, { status: 429 });
  try {
    const modelDetails = await localModelDetails(provider, request.nextUrl.searchParams.get('baseUrl') || undefined, request.signal);
    return NextResponse.json({ models: modelDetails.map(model => model.id), modelDetails });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, {status:499});
    return NextResponse.json({ error: publicErrorMessage(error, 'Could not query local models.') }, { status: 502 });
  } finally { release(); }
}

export async function POST(request: NextRequest) {
  const release = acquireJob('local-ai', 2);
  if (!release) return NextResponse.json({ error: 'Two local AI requests are already running. Please try again shortly.' }, { status: 429 });
  let streamingStarted = false;
  let crawlerSecret = '';
  try {
    const body = await readRequestJSON(request, 6 * 1024 * 1024);
    if(!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({error:'Expected a JSON object.'},{status:400});
    const provider = body.config?.provider;
    if (provider !== 'ollama' && provider !== 'lmstudio') {
      return NextResponse.json({ error: 'Only local AI providers are supported here.' }, { status: 400 });
    }
    let baseUrl: string;
    try { baseUrl = localAIBase(provider, body.config.baseUrl); }
    catch (error) { return NextResponse.json({ error: publicErrorMessage(error,'Invalid request.') }, { status: 400 }); }
    if (typeof body.prompt !== 'string' || body.prompt.length > 20000 || ['selectedText', 'fullDocument', 'compilerErrors'].some(field => body.context?.[field] !== undefined && (typeof body.context[field] !== 'string' || body.context[field].length > 250000))) {
      return NextResponse.json({ error: 'Invalid or oversized AI request.' }, { status: 400 });
    }
    if (body.history !== undefined && (!Array.isArray(body.history) || body.history.length > 40 || body.history.some((turn: {role?: unknown; content?: unknown}) => !turn || !['user', 'assistant'].includes(String(turn.role)) || typeof turn.content !== 'string') || JSON.stringify(body.history).length > 200000)) return NextResponse.json({ error: 'Invalid conversation history.' }, { status: 400 });
    const rawTimeout = body.config?.timeoutSeconds;
    if (rawTimeout !== undefined && (typeof rawTimeout !== 'number' || !Number.isFinite(rawTimeout) || rawTimeout < 0 || rawTimeout > 3600)) {
      return NextResponse.json({ error: 'Invalid AI timeout setting.' }, { status: 400 });
    }
    const timeoutSeconds = normalizeAITimeout(rawTimeout);
    const reasoningEffort = body.config?.reasoningEffort !== undefined
      ? normalizeReasoningEffort(body.config.reasoningEffort)
      : undefined;
    const workerMode = normalizeWorkerConcurrencyMode(body.config?.workerMode);
    const longDocument = body.config?.longDocument === true;
    const rawSimCtx = body.config?.simulatedContextTokens;
    const simulatedContextTokens =
      typeof rawSimCtx === 'number' && Number.isFinite(rawSimCtx) && rawSimCtx >= 1024 && rawSimCtx <= 1_000_000
        ? Math.round(rawSimCtx)
        : undefined;
    const config: AIConfig = {
      provider,
      baseUrl,
      model: typeof body.config.model === 'string' ? body.config.model.slice(0, 200) : undefined,
      timeoutSeconds,
      ...(reasoningEffort ? { reasoningEffort } : {}),
      workerMode,
      ...(longDocument ? { longDocument: true } : {}),
      ...(simulatedContextTokens ? { simulatedContextTokens } : {}),
    };
    let images;
    try { images = validateAIImages(body.images); }
    catch (error) { return NextResponse.json({ error: publicErrorMessage(error,'Invalid request.') }, { status: 400 }); }
    let detectedModels: Awaited<ReturnType<typeof localModelDetails>> | undefined;
    if (images.length) {
      detectedModels = await localModelDetails(provider, baseUrl, request.signal);
      const model = detectedModels.find(item => item.id === config.model);
      if (model?.vision !== 'vision') return NextResponse.json({ error: 'Select a model with verified vision support before attaching an image.' }, { status: 400 });
    }

    if (body.context !== undefined && (typeof body.context !== 'object' || body.context === null || Array.isArray(body.context))) {
      return NextResponse.json({ error: 'Invalid assistant context.' }, { status: 400 });
    }
    if (body.context?.mode !== undefined && !['ask', 'write', 'edit'].includes(body.context.mode)) {
      return NextResponse.json({ error: 'Invalid assistant mode.' }, { status: 400 });
    }
    const writeOptionsCheck = validateWriteOptions(body.context?.writeOptions);
    if (!writeOptionsCheck.ok) {
      return NextResponse.json({ error: writeOptionsCheck.error }, { status: 400 });
    }
    if (body.context?.suggestFollowUps !== undefined && typeof body.context.suggestFollowUps !== 'boolean') {
      return NextResponse.json({ error: 'Invalid follow-up suggestion flag.' }, { status: 400 });
    }

    let effectiveContext: AIContext | undefined = body.context
      ? {
          ...(typeof body.context.selectedText === 'string' ? { selectedText: body.context.selectedText } : {}),
          ...(typeof body.context.fullDocument === 'string' ? { fullDocument: body.context.fullDocument } : {}),
          ...(typeof body.context.activeFile === 'string' ? { activeFile: body.context.activeFile.slice(0, 240) } : {}),
          ...(body.context.mode !== undefined ? { mode: normalizeAssistantMode(body.context.mode) } : {}),
          ...(body.context.writeOptions !== undefined ? { writeOptions: writeOptionsCheck.value } : {}),
          ...(typeof body.context.suggestFollowUps === 'boolean' ? { suggestFollowUps: body.context.suggestFollowUps } : {}),
          ...(typeof body.context.compilerErrors === 'string' ? { compilerErrors: body.context.compilerErrors } : {}),
        }
      : undefined;

    let retrievedSources: AIWebSource[] = [];
    let researchMeta: ResearchRetrievalMeta | undefined;
    if (body.webResearch?.enabled === true) {
      const rawUrls: unknown[] = Array.isArray(body.webResearch.urls)
        ? body.webResearch.urls
        : typeof body.webResearch.urls === 'string'
        ? parseSourceUrlList(body.webResearch.urls)
        : [];
      if (rawUrls.length > MAX_CRAWLER_URLS || rawUrls.some(url => typeof url !== 'string' || url.length > 2048 || !reviewURL(url))) {
        return NextResponse.json({ error: `Use up to ${MAX_CRAWLER_URLS} public HTTPS source URLs.` }, { status: 400 });
      }
      const urls = rawUrls as string[];
      const crawlerEndpoint = typeof body.webResearch?.crawler?.endpoint === 'string' ? body.webResearch.crawler.endpoint.slice(0, 300) : undefined;
      crawlerSecret = typeof body.webResearch?.crawler?.token === 'string' ? body.webResearch.crawler.token.slice(0, 1000) : '';
      if (!crawlerSecret.trim() && (!crawlerEndpoint || /^http:\/\/(?:127\.0\.0\.1|localhost):8769\/?$/i.test(crawlerEndpoint.trim()))) {
        crawlerSecret = getManagedBridgeToken();
      }
      const adv = body.webResearch?.advanced && typeof body.webResearch.advanced === 'object' ? body.webResearch.advanced : undefined;
      const braveApiKey = typeof adv?.braveApiKey === 'string' ? adv.braveApiKey.trim().slice(0, 300) : undefined;
      const tavilyApiKey = typeof adv?.tavilyApiKey === 'string' ? adv.tavilyApiKey.trim().slice(0, 300) : undefined;
      const explicitQuery = typeof body.webResearch?.searchQuery === 'string'
        ? body.webResearch.searchQuery.trim().slice(0, 400)
        : '';
      // Extract only brief title/section metadata (never full document or private history) for query planning.
      const sourceHeading = !urls.length && !explicitQuery && !body.prompt.trim()
        ? extractSourceTopicHint(body.context?.selectedText || body.context?.fullDocument || '')
        : '';

      const routerPrompt = explicitQuery || body.prompt.trim().slice(0, 1000) || sourceHeading;
      const route = await routeQueryHybrid({
        prompt: routerPrompt,
        explicitQuery: explicitQuery || undefined,
        hasExplicitUrls: urls.length > 0,
        hasBrave: Boolean(braveApiKey),
        hasTavily: Boolean(tavilyApiKey),
        signal: request.signal,
        modelCaller: config.model && !urls.length
          ? async (sys, usr, sig) =>
              directProviderCall({ ...config, timeoutSeconds: 5 }, sys, usr, sig, {
                maxTokens: 256,
                disableThinking: true,
              })
          : undefined,
      });

      const [hubSettled, crawlSettled] = await Promise.allSettled([
        route.searchQuery
          ? fetchLocalWebHubEvidence(
              route.searchQuery,
              route.providers,
              { braveApiKey, tavilyApiKey },
              request.signal
            )
          : Promise.resolve({ evidence: [], providersUsed: [], errors: [], cacheHits: 0, discoveredUrls: [] }),
        collectCrawlerEvidenceDetailed(
          {
            urls,
            query: explicitQuery || route.searchQuery || undefined,
            prompt: !urls.length ? body.prompt.trim().slice(0, 2000) : undefined,
            sourceTitleOrHeading: sourceHeading || undefined,
            crawler: { endpoint: crawlerEndpoint, token: crawlerSecret },
            limit: 6,
            useSearchEndpoint: Boolean(explicitQuery) || !urls.length,
          },
          request.signal
        ),
      ]);

      const mergedEvidence: NonNullable<AIContext['webEvidence']> = [];
      const seenMergedUrls = new Set<string>();
      const pushMerged = (item: { id?: string; url: string; title: string; text?: string; provider?: string; passages?: string[]; retrievedAt?: string; originalChars?: number; extractedChars?: number; truncated?: boolean; coverageRatio?: number; partialCoverage?: boolean; partialReason?: string; sections?: NonNullable<AIContext['webEvidence']>[number]['sections'] }) => {
        if (!item?.url || seenMergedUrls.has(item.url)) return;
        seenMergedUrls.add(item.url);
        mergedEvidence.push({
          ...item,
          id: `S${mergedEvidence.length + 1}`,
        });
      };

      const usedProviders: string[] = [];
      let crawlError: unknown = null;
      if (crawlSettled.status === 'fulfilled') {
        researchMeta = crawlSettled.value.meta;
        for (const p of crawlSettled.value.meta.providersUsed || []) {
          if (!usedProviders.includes(p)) usedProviders.push(p);
        }
        for (const item of crawlSettled.value.evidence) pushMerged(item);
      } else {
        crawlError = crawlSettled.reason;
      }

      let cacheHits = 0;
      if (hubSettled.status === 'fulfilled') {
        cacheHits = hubSettled.value.cacheHits;
        for (const p of hubSettled.value.providersUsed) {
          if (!usedProviders.includes(p)) usedProviders.push(p);
        }
        for (const item of hubSettled.value.evidence) pushMerged(item);
      }

      if (mergedEvidence.length) {
        effectiveContext = { ...(effectiveContext || {}), webEvidence: mergedEvidence };
        retrievedSources = mergedEvidence.map(item => ({
          id: item.id,
          url: item.url,
          title: item.title,
          ...(item.provider ? { provider: item.provider } : {}),
          ...(item.passages?.length ? { passages: item.passages.slice(0, 3) } : {}),
          ...(item.retrievedAt ? { retrievedAt: item.retrievedAt } : {}),
        }));
        const summaryMsg = `Retrieved ${mergedEvidence.length} source${mergedEvidence.length === 1 ? '' : 's'} via ${usedProviders.join(', ') || 'local web hub'}${cacheHits ? ` (${cacheHits} cached)` : ''}.`;
        researchMeta = {
          ...(researchMeta || {
            searchMode: 'local-bridge-external',
            inferenceLocality: 'local',
            searchExternal: true,
            queriesExecuted: route.searchQuery ? [route.searchQuery] : [],
            retrievedCount: mergedEvidence.length,
            rejectedCount: 0,
            duplicateCount: 0,
            partial: false,
            insufficientEvidence: false,
          }),
          status: 'ok',
          message: summaryMsg,
          providersUsed: usedProviders,
          acceptedCount: mergedEvidence.length,
        };
      } else if (crawlError) {
        const err = crawlError;
        const code = err instanceof ResearchRetrievalError ? err.code : 'search-failed';
        const safeMsg = redactAIError(publicErrorMessage(err, 'Web research retrieval failed.'), [crawlerSecret, crawlerSecret.trim(), braveApiKey || '', tavilyApiKey || '']);
        if (body.stream === true) {
          const encoder = new TextEncoder();
          return new Response(
            encoder.encode(
              `data: ${JSON.stringify({ type: 'research_status', status: code, message: safeMsg, searchExternal: true, acceptedCount: 0, rejectedCount: 0, duplicateCount: 0, partial: false })}\n\n` +
              `data: ${JSON.stringify({ type: 'error', message: safeMsg })}\n\n`
            ),
            {
              status: 200,
              headers: {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                'X-Accel-Buffering': 'no',
              },
            }
          );
        }
        return NextResponse.json({ error: safeMsg, code }, { status: code === 'bridge-unreachable' ? 503 : 400 });
      } else if (researchMeta) {
        effectiveContext = { ...(effectiveContext || {}), webResearchNotice: researchMeta.message };
      }
    }

    const sourceChars = (effectiveContext?.selectedText?.length || 0) + (effectiveContext?.fullDocument?.length || 0);
    if (!simulatedContextTokens && config.model && (retrievedSources.length > 0 || longDocument || sourceChars > 12000)) {
      try {
        const details = detectedModels ?? await localModelDetails(provider, baseUrl, request.signal);
        const match = details.find(m => m.id === config.model);
        if (match?.contextLength || match?.maxOutputTokens) {
          config.modelMetadata = {
            id: match.id,
            provider,
            contextLength: match.contextLength,
            maxOutputTokens: match.maxOutputTokens,
            loaded: match.loaded,
          };
        }
      } catch {
        // Keep conservative context budget defaults if metadata probe fails.
      }
    }

    if (body.stream === true) {
      streamingStarted = true;
      let released = false;
      const finish = () => {
        if (!released) {
          released = true;
          release();
        }
      };
      const upstreamController = new AbortController();
      const onClientAbort = () => upstreamController.abort();
      if (request.signal.aborted) upstreamController.abort();
      else request.signal.addEventListener('abort', onClientAbort, { once: true });
      const encoder = new TextEncoder();
      const sendFrame = (controller: ReadableStreamDefaultController<Uint8Array>, event: AIStreamEvent) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const startedAt = Date.now();
          let firstAnswerMs: number | undefined;
          let reasoningChars = 0;
          try {
            sendFrame(controller, { type: 'status', stage: 'connecting' });
            if (researchMeta) {
              sendFrame(controller, {
                type: 'research_status',
                status: researchMeta.status,
                message: researchMeta.message,
                searchExternal: researchMeta.searchExternal,
                acceptedCount: researchMeta.acceptedCount,
                rejectedCount: researchMeta.rejectedCount,
                duplicateCount: researchMeta.duplicateCount,
                partial: researchMeta.partial,
              });
            }
            if (retrievedSources.length) {
              sendFrame(controller, { type: 'sources', sources: retrievedSources });
            }
            const text = await streamAIPrompt(
              config,
              body.prompt,
              effectiveContext,
              body.history,
              images,
              event => {
                if (upstreamController.signal.aborted) return;
                if (event.type === 'status' && event.stage === 'connecting') return;
                if (event.type === 'done') return;
                if (event.type === 'reasoning') reasoningChars += event.text.length;
                if (event.type === 'delta' && event.text && firstAnswerMs === undefined) {
                  firstAnswerMs = Date.now() - startedAt;
                }
                sendFrame(controller, event);
              },
              upstreamController.signal
            );
            if (!upstreamController.signal.aborted) {
              const completionMs = Date.now() - startedAt;
              sendFrame(controller, {
                type: 'done',
                text,
                ...(firstAnswerMs !== undefined ? { firstAnswerMs } : {}),
                completionMs,
                reasoningChars,
              } as AIStreamEvent);
              controller.close();
            }
          } catch (error) {
            if (!upstreamController.signal.aborted) {
              const classified = classifyAIError(error, timeoutSeconds, true, false, provider === 'lmstudio' ? 'LM Studio' : 'Ollama');
              const fullMsg = redactAIError(publicErrorMessage(classified.hint ? `${classified.message} ${classified.hint}` : classified.message, 'Local AI request failed.'), [crawlerSecret, crawlerSecret.trim()]);
              try {
                sendFrame(controller, { type: 'error', message: fullMsg });
                controller.close();
              } catch { /* Stream closed by client */ }
            }
          } finally {
            request.signal.removeEventListener('abort', onClientAbort);
            finish();
          }
        },
        cancel() {
          upstreamController.abort();
          request.signal.removeEventListener('abort', onClientAbort);
          finish();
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

    const text = await sendAIPrompt(config, body.prompt, effectiveContext, body.history, images, request.signal);
    return NextResponse.json({
      text,
      ...(retrievedSources.length ? { sources: retrievedSources } : {}),
      ...(researchMeta ? { researchMeta } : {}),
    });
  } catch (error) {
    return NextResponse.json({ error: redactAIError(publicErrorMessage(error, 'Local AI request failed.'), [crawlerSecret, crawlerSecret.trim()]) }, { status: 502 });
  } finally {
    if (!streamingStarted) release();
  }
}
