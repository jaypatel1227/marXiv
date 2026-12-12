import { APICallError, type LanguageModel } from 'ai';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { getSetting } from '../storage';
import type { PaperAgentErrorCode } from './types';

export type ApiKeyResolver = () => string | undefined | Promise<string | undefined>;

export interface PaperLanguageModelOptions {
  modelId: string;
  resolveApiKey?: ApiKeyResolver;
  fetchImpl?: typeof fetch;
  zdr?: boolean;
}

const errorMessages: Record<PaperAgentErrorCode, string> = {
  missing_api_key: 'Add an OpenRouter API key in settings before starting a turn.',
  unauthorized: 'OpenRouter did not accept the API key.',
  insufficient_credits: 'The OpenRouter account has insufficient credits.',
  rate_limited: 'The model provider is rate limiting requests.',
  model_unavailable: 'The requested model is unavailable.',
  aborted: 'The paper agent turn was cancelled.',
  network_error: 'The browser could not reach the model provider.',
  provider_error: 'The model provider could not complete the request.',
  browser_required: 'Paper agents can only run in the browser.',
  turn_in_progress: 'A turn is already in progress.',
  invalid_prompt: 'Enter a prompt within the session character limit.',
  grant_required: 'Grant access to the loaded stream before requesting a stream review.',
};

export class PaperAgentError extends Error {
  constructor(readonly code: PaperAgentErrorCode, readonly status?: number) {
    super(errorMessages[code]);
    this.name = 'PaperAgentError';
  }
}

function errorField(error: unknown, field: string): unknown {
  return typeof error === 'object' && error !== null && field in error
    ? (error as Record<string, unknown>)[field]
    : undefined;
}

export function classifyAgentError(error: unknown): PaperAgentError {
  if (error instanceof PaperAgentError) return error;
  if (errorField(error, 'name') === 'AbortError') return new PaperAgentError('aborted');

  const data = errorField(error, 'data');
  const providerCode = errorField(errorField(data, 'error'), 'code');
  const rawStatus = errorField(error, 'statusCode') ?? errorField(error, 'status') ?? providerCode;
  const status = typeof rawStatus === 'number' ? rawStatus : undefined;
  if (status === 401 || status === 403) return new PaperAgentError('unauthorized', status);
  if (status === 402) return new PaperAgentError('insufficient_credits', status);
  if (status === 429) return new PaperAgentError('rate_limited', status);
  if (status === 404 || status === 503 || providerCode === 'model_not_found' ||
      errorField(error, 'name') === 'AI_NoSuchModelError') return new PaperAgentError('model_unavailable', status);
  if (error instanceof TypeError || (APICallError.isInstance(error) && status === undefined && error.cause)) {
    return new PaperAgentError('network_error');
  }
  return new PaperAgentError('provider_error', status);
}

const resolveStoredApiKey: ApiKeyResolver = async () => {
  if (typeof window === 'undefined') return undefined;
  const credentials = await getSetting('apiCredentials');
  return Array.isArray(credentials)
    ? credentials.find(entry => entry?.provider === 'openrouter' && typeof entry.key === 'string')?.key
    : undefined;
};

export async function hasOpenRouterApiKey(resolveApiKey: ApiKeyResolver = resolveStoredApiKey): Promise<boolean> {
  try {
    return Boolean((await resolveApiKey())?.trim());
  } catch (error) {
    throw classifyAgentError(error);
  }
}

/** Resolve once per invocation; callers should not retain a key-bound model between turns. */
export async function createPaperLanguageModel({
  modelId, resolveApiKey = resolveStoredApiKey, fetchImpl, zdr,
}: PaperLanguageModelOptions): Promise<LanguageModel> {
  if (!fetchImpl && typeof window === 'undefined') throw new PaperAgentError('browser_required');
  try {
    if (!modelId.trim()) throw new PaperAgentError('model_unavailable');
    const apiKey = (await resolveApiKey())?.trim();
    if (!apiKey) throw new PaperAgentError('missing_api_key');
    const model = createOpenRouter({
      apiKey,
      baseURL: 'https://openrouter.ai/api/v1',
      compatibility: 'strict',
      fetch: async (input, init) => {
        try {
          init?.signal?.throwIfAborted();
          return await (fetchImpl ?? fetch)(input, {
            ...init, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
          });
        } catch (error) {
          throw classifyAgentError(error);
        }
      },
    }).chat(modelId, zdr === undefined ? undefined : { provider: { zdr } });

    const safeModel: Extract<LanguageModel, { specificationVersion: 'v4' }> = {
      specificationVersion: model.specificationVersion,
      provider: model.provider,
      modelId: model.modelId,
      supportedUrls: model.supportedUrls,
      async doGenerate(options) {
        try {
          return await model.doGenerate(options);
        } catch (error) {
          throw classifyAgentError(error);
        }
      },
      async doStream(options) {
        try {
          const result = await model.doStream(options);
          return {
            ...result,
            stream: result.stream.pipeThrough(new TransformStream({
              transform(part, controller) {
                controller.enqueue(part.type === 'error'
                  ? { ...part, error: classifyAgentError(part.error) } : part);
              },
            })),
          };
        } catch (error) {
          throw classifyAgentError(error);
        }
      },
    };
    return safeModel;
  } catch (error) {
    throw classifyAgentError(error);
  }
}
