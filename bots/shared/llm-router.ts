import { GoogleGenAI } from '@google/genai';
import type { ZodType } from 'zod';
import { CooldownLedger, isCooldownTriggerStatus } from './cooldown-ledger.js';
import { loadRuntimeConfig, type RuntimeConfig } from './env.js';
import { parseAndValidateJson, JsonSchemaValidationError } from './json-repair.js';
import { createLogger } from './logger.js';
import { TokenBucketRateLimiter } from './rate-limiter.js';

const logger = createLogger('llm-router');

export type ReasoningEffort = 'high' | 'medium';

export interface TextGenerationRequest {
  systemPrompt: string;
  userPrompt: string;
  reasoningEffort?: ReasoningEffort;
  temperature?: number;
  maxTokens?: number;
  expectJson?: boolean;
}

export interface TextGenerationResult {
  text: string;
  provider:
    | 'gemini-text-primary'
    | 'gemini-text-fallback'
    | 'groq'
    | 'tokenrouter'
    | 'deepseek'
    | 'nvidia-primary'
    | 'nvidia-fallback';
  model: string;
  attemptCount: number;
}

export interface VisionRequest {
  systemPrompt: string;
  userPrompt: string;
  images: Array<{ mimeType: 'image/png' | 'image/jpeg' | 'image/webp'; base64Data: string }>;
  responseMimeType?: 'application/json' | 'text/plain';
}

export interface VisionResult {
  text: string;
  provider: 'gemini-vision-primary' | 'gemini-vision-fallback' | 'nvidia-vision';
  model: string;
}

interface ProviderAttemptError {
  provider: string;
  status?: number;
  message: string;
  retryable: boolean;
}

export interface LlmRouterDependencies {
  config?: RuntimeConfig;
  fetchFn?: typeof fetch;
  rateLimiter?: TokenBucketRateLimiter;
  cooldownLedger?: CooldownLedger | null;
  geminiClient?: Pick<GoogleGenAI, 'models'>;
  timeoutMs?: number;
  visionTimeoutMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

export class LlmBudgetExceededError extends Error {
  constructor(used: number, max: number) {
    super(`Global LLM call budget exceeded (${used}/${max}). Aborting further calls.`);
    this.name = 'LlmBudgetExceededError';
  }
}

export class LlmTimeoutError extends Error {
  constructor(label: string, timeoutMs: number) {
    super(`${label} timed out after ${timeoutMs}ms.`);
    this.name = 'LlmTimeoutError';
  }
}

async function withHardTimeout<T>(
  label: string,
  timeoutMs: number,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new LlmTimeoutError(label, timeoutMs));
    }, timeoutMs);
  });

  try {
    return await Promise.race([run(controller.signal), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const NVIDIA_MAX_TIMEOUT_MS = 45_000;
export const PREVIEW_MODEL_MAX_TIMEOUT_MS = 25_000;
export const GROQ_MAX_RETRY_WAIT_SECONDS = 30;
export const GROQ_MAX_429_RETRIES = 2;
export const GROQ_RETRY_PADDING_SECONDS = 1.5;

export function parseGroqRetryWaitSeconds(
  bodyText: string,
  retryAfterHeader?: string | null,
): number | null {
  const bodyMatch = bodyText.match(/try again in\s+([0-9]+(?:\.[0-9]+)?)\s*(ms|s)\b/i);
  if (bodyMatch?.[1]) {
    const value = Number.parseFloat(bodyMatch[1]);
    if (Number.isFinite(value) && value >= 0) {
      return bodyMatch[2]?.toLowerCase() === 'ms' ? value / 1000 : value;
    }
  }

  if (retryAfterHeader) {
    const trimmed = retryAfterHeader.trim();
    const numeric = Number.parseFloat(trimmed);
    if (Number.isFinite(numeric) && numeric >= 0 && /^\d+(?:\.\d+)?$/.test(trimmed)) {
      return numeric;
    }
    const dateMs = Date.parse(trimmed);
    if (Number.isFinite(dateMs)) {
      return Math.max(0, (dateMs - Date.now()) / 1000);
    }
  }

  return null;
}

function isThinkingKwargsError(status: number, errorText: string): boolean {
  if (status !== 400 && status !== 422) return false;
  return /chat_template_kwargs|enable_thinking|reasoning_effort|extra[_\s]*inputs|unexpected|unknown\s+param|unsupported|not\s+permitted/i.test(
    errorText,
  );
}

function isJsonModeError(status: number, errorText: string): boolean {
  if (status !== 400 && status !== 422) return false;
  return /response_format|json_object|json mode|json_validate_failed|structured\s+output/i.test(errorText);
}

export class LlmRouter {
  private readonly config: RuntimeConfig;
  private readonly fetchFn: typeof fetch;
  private readonly nvidiaLimiter: TokenBucketRateLimiter;
  private readonly cooldownLedger: CooldownLedger | null;
  private readonly geminiClientOverride?: Pick<GoogleGenAI, 'models'>;
  private readonly timeoutMs: number;
  private readonly visionTimeoutMs: number;
  private readonly sleepFn: (ms: number) => Promise<void>;

  private callsUsed = 0;
  private tokenRouterDisabled = false;
  private readonly disabledModels = new Set<string>();
  private readonly timeoutCounts = new Map<string, number>();
  private readonly modelsWithoutThinkingKwargs = new Set<string>();
  private readonly modelsWithoutJsonMode = new Set<string>();
  private preferredGeminiVertex: boolean | null = null;

  constructor(deps: LlmRouterDependencies = {}) {
    this.config = deps.config ?? loadRuntimeConfig();
    this.fetchFn = deps.fetchFn ?? fetch;
    this.nvidiaLimiter =
      deps.rateLimiter ??
      new TokenBucketRateLimiter({
        rpm: this.config.nvidiaRpmLimit,
        minJitterMs: 1500,
        maxJitterMs: 3000,
      });
    this.cooldownLedger =
      deps.cooldownLedger === undefined
        ? new CooldownLedger({ filePath: this.config.cooldownFilePath })
        : deps.cooldownLedger;
    this.geminiClientOverride = deps.geminiClient;
    this.timeoutMs = deps.timeoutMs ?? this.config.llmTimeoutMs;
    this.visionTimeoutMs = deps.visionTimeoutMs ?? this.config.visionTimeoutMs;
    this.sleepFn = deps.sleepFn ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  public getCallsUsed(): number {
    return this.callsUsed;
  }

  public getRemainingBudget(): number {
    return Math.max(0, this.config.maxLlmCallsPerRun - this.callsUsed);
  }

  public isTokenRouterDisabled(): boolean {
    return this.tokenRouterDisabled;
  }

  private consumeBudget(): void {
    if (this.callsUsed >= this.config.maxLlmCallsPerRun) {
      throw new LlmBudgetExceededError(this.callsUsed, this.config.maxLlmCallsPerRun);
    }
    this.callsUsed += 1;
  }

  private getGeminiClientCandidates(): Array<{
    mode: 'standard' | 'vertex';
    client: Pick<GoogleGenAI, 'models'>;
  }> {
    if (this.geminiClientOverride) {
      return [{ mode: 'standard', client: this.geminiClientOverride }];
    }
    if (!this.config.geminiApiKey) {
      throw new Error('GEMINI_API_KEY is not configured.');
    }

    const apiKey = this.config.geminiApiKey;
    const makeStandard = () => ({
      mode: 'standard' as const,
      client: new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1beta' } }),
    });
    const makeVertex = () => ({
      mode: 'vertex' as const,
      client: new GoogleGenAI({ vertexai: true, apiKey }),
    });

    if (this.config.geminiUseVertex === 'true') return [makeVertex()];
    if (this.config.geminiUseVertex === 'false') return [makeStandard()];

    // Auto mode: remember whichever worked previously
    if (this.preferredGeminiVertex === true) return [makeVertex()];
    if (this.preferredGeminiVertex === false) return [makeStandard()];

    // For AQ. keys try Vertex AI Express first, then standard Gemini API
    if (apiKey.startsWith('AQ.')) {
      return [makeVertex(), makeStandard()];
    }
    return [makeStandard(), makeVertex()];
  }

  private resolveThinkingMode(
    model: string,
    requested: boolean,
    expectJson: boolean,
  ): 'enabled' | 'disabled' | 'omit' {
    if (!requested) return 'omit';
    if (this.config.nvidiaEnableThinking === 'false') return 'omit';
    if (this.modelsWithoutThinkingKwargs.has(model)) return 'omit';
    // For structured JSON codegen, explicitly disable thinking so reasoning models populate message.content
    if (expectJson) return 'disabled';
    if (this.config.nvidiaEnableThinking === 'true') return 'enabled';
    return /nemotron|r1|thinking|reason/i.test(model) ? 'enabled' : 'omit';
  }

  private async callOpenAiCompatible(params: {
    providerLabel: 'nvidia-primary' | 'groq' | 'tokenrouter' | 'nvidia-fallback' | 'deepseek';
    baseUrl: string;
    apiKey: string;
    model: string;
    request: TextGenerationRequest;
    useNvidiaThinking: boolean;
    applyNvidiaLimiter: boolean;
  }): Promise<string> {
    const endpoint = `${params.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const isGroqTier =
      params.providerLabel === 'groq' ||
      (params.providerLabel === 'tokenrouter' && /groq|gpt-oss-120b/i.test(`${params.baseUrl} ${params.model}`));
    const isNvidiaTier =
      params.providerLabel === 'nvidia-primary' || params.providerLabel === 'nvidia-fallback';
    const maxTokens = isGroqTier
      ? Math.min(params.request.maxTokens ?? 4096, 4096)
      : params.providerLabel === 'tokenrouter'
        ? Math.min(params.request.maxTokens ?? 4096, 4096)
        : (params.request.maxTokens ?? 4096);
    const effectiveTimeoutMs = isNvidiaTier
      ? Math.min(this.timeoutMs, NVIDIA_MAX_TIMEOUT_MS)
      : this.timeoutMs;

    const sendOnce = async (
      thinkingMode: 'enabled' | 'disabled' | 'omit',
      includeJsonMode: boolean,
    ): Promise<{ ok: boolean; status: number; bodyText: string; retryAfter: string | null }> => {
      if (params.applyNvidiaLimiter) {
        await this.nvidiaLimiter.acquire();
      }

      const body: Record<string, unknown> = {
        model: params.model,
        messages: [
          { role: 'system', content: params.request.systemPrompt },
          { role: 'user', content: params.request.userPrompt },
        ],
        temperature: params.request.temperature ?? 0.3,
        max_tokens: maxTokens,
      };

      if (includeJsonMode) {
        body.response_format = { type: 'json_object' };
      }
      if (thinkingMode === 'enabled') {
        body.chat_template_kwargs = { enable_thinking: true };
        body.reasoning_effort = params.request.reasoningEffort ?? 'high';
      } else if (thinkingMode === 'disabled') {
        body.chat_template_kwargs = { enable_thinking: false };
      }

      return withHardTimeout(
        `${params.providerLabel} (${params.model})`,
        effectiveTimeoutMs,
        async (signal) => {
          const response = await this.fetchFn(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${params.apiKey}`,
            },
            body: JSON.stringify(body),
            signal,
          });
          const retryAfter = response.headers.get('retry-after');
          if (!response.ok) {
            if (params.applyNvidiaLimiter && response.status === 429) {
              const waitMs = this.nvidiaLimiter.notifyRetryAfter(retryAfter);
              logger.warn(`NVIDIA 429 received; backing off limiter for ${waitMs}ms`);
            }
          }
          const bodyText = await response.text();
          return { ok: response.ok, status: response.status, bodyText, retryAfter };
        },
      );
    };

    let thinkingMode = this.resolveThinkingMode(
      params.model,
      params.useNvidiaThinking,
      Boolean(params.request.expectJson),
    );
    const useJsonMode =
      Boolean(params.request.expectJson) && !this.modelsWithoutJsonMode.has(params.model);
    let response = await sendOnce(thinkingMode, useJsonMode);

    // Smart Groq 429 wait-and-retry (up to 2 retries when requested wait <= 30s)
    if (isGroqTier) {
      let groqRetries = 0;
      while (!response.ok && response.status === 429 && groqRetries < GROQ_MAX_429_RETRIES) {
        const waitSeconds = parseGroqRetryWaitSeconds(response.bodyText, response.retryAfter);
        if (waitSeconds === null || waitSeconds > GROQ_MAX_RETRY_WAIT_SECONDS) {
          break;
        }
        groqRetries += 1;
        const sleepMs = Math.ceil((waitSeconds + GROQ_RETRY_PADDING_SECONDS) * 1000);
        logger.warn(
          `${params.providerLabel} (${params.model}) returned HTTP 429 (retry ${groqRetries}/${GROQ_MAX_429_RETRIES}); sleeping ${(sleepMs / 1000).toFixed(1)}s before retrying same provider.`,
        );
        await this.sleepFn(sleepMs);
        response = await sendOnce(thinkingMode, useJsonMode);
      }
    }

    // Adaptive retry once without chat_template_kwargs if endpoint rejects unknown params (400/422)
    if (
      !response.ok &&
      thinkingMode !== 'omit' &&
      isThinkingKwargsError(response.status, response.bodyText)
    ) {
      logger.warn(
        `${params.providerLabel} (${params.model}) rejected thinking kwargs (HTTP ${response.status}); retrying once without chat_template_kwargs and disabling for this model.`,
      );
      this.modelsWithoutThinkingKwargs.add(params.model);
      thinkingMode = 'omit';
      response = await sendOnce('omit', useJsonMode);
    }

    // Adaptive retry once without response_format if endpoint rejects json_object mode
    if (!response.ok && useJsonMode && isJsonModeError(response.status, response.bodyText)) {
      logger.warn(
        `${params.providerLabel} (${params.model}) rejected response_format json_object (HTTP ${response.status}); retrying once without it.`,
      );
      this.modelsWithoutJsonMode.add(params.model);
      response = await sendOnce(thinkingMode, false);
    }

    if (!response.ok) {
      if (params.providerLabel === 'tokenrouter' && response.status === 401) {
        this.tokenRouterDisabled = true;
        logger.warn(
          'Tier B1 (tokenrouter) returned HTTP 401 Unauthorized; disabling Tier B1 for the remainder of this run.',
        );
      }
      if (response.status === 404 || response.status === 410) {
        this.disabledModels.add(`${params.providerLabel}:${params.model}`);
        logger.warn(
          `Disabling ${params.providerLabel} (${params.model}) for remainder of run due to HTTP ${response.status}.`,
        );
      }

      const retryable = response.status === 429 || response.status >= 500 || response.status === 408;
      const err = new Error(
        `${params.providerLabel} (${params.model}) failed with HTTP ${response.status}: ${response.bodyText.slice(0, 400)}`,
      ) as Error & { status?: number; retryable?: boolean; retryAfter?: string | null };
      err.status = response.status;
      err.retryable = retryable;
      err.retryAfter = response.retryAfter;
      throw err;
    }

    const payload = JSON.parse(response.bodyText) as {
      choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content === 'string' && content.trim().length > 0) {
      return content;
    }
    if (Array.isArray(content)) {
      const combined = content
        .filter((part) => typeof part.text === 'string')
        .map((part) => part.text)
        .join('\n')
        .trim();
      if (combined) return combined;
    }
    throw new Error(`${params.providerLabel} returned an empty message payload.`);
  }

  private async callGeminiWithBackoff(params: {
    model: string;
    labelPrefix: string;
    timeoutMs: number;
    parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
    temperature: number;
    maxOutputTokens: number;
    responseMimeType?: 'application/json' | 'text/plain';
  }): Promise<string> {
    const backoffDelaysMs = [5_000, 15_000, 30_000];
    const clients = this.getGeminiClientCandidates();
    let lastError: unknown;

    for (const candidate of clients) {
      for (let attempt = 0; attempt <= backoffDelaysMs.length; attempt++) {
        try {
          const text = await withHardTimeout(
            `${params.labelPrefix} (${params.model}/${candidate.mode})`,
            params.timeoutMs,
            async (signal) => {
              const response = await candidate.client.models.generateContent({
                model: params.model,
                contents: [{ role: 'user', parts: params.parts }],
                config: {
                  temperature: params.temperature,
                  maxOutputTokens: params.maxOutputTokens,
                  abortSignal: signal,
                  ...(params.responseMimeType ? { responseMimeType: params.responseMimeType } : {}),
                },
              });
              return response.text?.trim() ?? '';
            },
          );
          if (!text) {
            throw new Error(
              `${params.labelPrefix} model "${params.model}" (${candidate.mode}) returned an empty response.`,
            );
          }
          this.preferredGeminiVertex = candidate.mode === 'vertex';
          return text;
        } catch (err) {
          lastError = err;
          if (attempt < backoffDelaysMs.length && this.isOverloadOrRateLimitError(err)) {
            const waitMs = backoffDelaysMs[attempt]!;
            logger.warn(
              `${params.labelPrefix} "${params.model}" returned 429/503 (attempt ${attempt + 1}/${backoffDelaysMs.length + 1}); backing off ${waitMs / 1000}s`,
            );
            await this.sleepFn(waitMs);
            continue;
          }
          if (clients.length > 1) {
            const msg = err instanceof Error ? err.message : String(err);
            logger.warn(
              `Gemini ${candidate.mode} mode failed (${msg.slice(0, 160)}); trying alternate SDK mode.`,
            );
          }
          break;
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error(`${params.labelPrefix} model "${params.model}" failed.`);
  }

  private async callGeminiText(model: string, request: TextGenerationRequest): Promise<string> {
    const effectiveTimeoutMs = /preview/i.test(model)
      ? Math.min(this.timeoutMs, PREVIEW_MODEL_MAX_TIMEOUT_MS)
      : this.timeoutMs;
    return this.callGeminiWithBackoff({
      model,
      labelPrefix: 'gemini-text',
      timeoutMs: effectiveTimeoutMs,
      parts: [{ text: `${request.systemPrompt}\n\n${request.userPrompt}` }],
      temperature: request.temperature ?? 0.3,
      maxOutputTokens: Math.max(request.maxTokens ?? 8192, 16384),
      responseMimeType: request.expectJson ? 'application/json' : undefined,
    });
  }

  public async generateText(
    request: TextGenerationRequest,
    skipProviders: Set<TextGenerationResult['provider']> = new Set(),
    options?: { onlyProvider?: TextGenerationResult['provider'] },
  ): Promise<TextGenerationResult> {
    const chain: Array<{
      provider: TextGenerationResult['provider'];
      model: string;
      execute: () => Promise<string>;
    }> = [];

    const isAvailable = (providerKey: TextGenerationResult['provider']): boolean => {
      if (options?.onlyProvider && options.onlyProvider !== providerKey) return false;
      if (skipProviders.has(providerKey)) return false;
      if (this.cooldownLedger?.isCoolingDown(providerKey)) {
        const remMin = Math.ceil(this.cooldownLedger.getRemainingMs(providerKey) / 60000);
        logger.warn(`Skipping ${providerKey} (in persisted cooldown for ~${remMin}m).`);
        return false;
      }
      return true;
    };

    const geminiPrimary = this.config.geminiTextPrimary?.trim() || 'gemini-3.5-flash-lite';
    const geminiFallback = this.config.geminiTextModel?.trim() || 'gemini-3.5-flash-lite';

    // Tier 1: Gemini Primary Text -> Fallback Text (fast, high-quality, GEMINI_USE_VERTEX=false)
    if (
      isAvailable('gemini-text-primary') &&
      (this.config.geminiApiKey || this.geminiClientOverride) &&
      !this.disabledModels.has(`gemini-text-primary:${geminiPrimary}`)
    ) {
      chain.push({
        provider: 'gemini-text-primary',
        model: geminiPrimary,
        execute: () => this.callGeminiText(geminiPrimary, request),
      });
    }

    if (
      isAvailable('gemini-text-fallback') &&
      (this.config.geminiApiKey || this.geminiClientOverride) &&
      geminiFallback !== geminiPrimary &&
      !this.disabledModels.has(`gemini-text-fallback:${geminiFallback}`)
    ) {
      chain.push({
        provider: 'gemini-text-fallback',
        model: geminiFallback,
        execute: () => this.callGeminiText(geminiFallback, request),
      });
    }

    // Tier 2: Groq / TokenRouter (fast openai/gpt-oss-120b, max_tokens: 4096)
    if (
      isAvailable('groq') &&
      this.config.groqApiKey &&
      !this.disabledModels.has(`groq:${this.config.groqModel}`)
    ) {
      chain.push({
        provider: 'groq',
        model: this.config.groqModel,
        execute: () =>
          this.callOpenAiCompatible({
            providerLabel: 'groq',
            baseUrl: this.config.groqBaseUrl,
            apiKey: this.config.groqApiKey!,
            model: this.config.groqModel,
            request,
            useNvidiaThinking: false,
            applyNvidiaLimiter: false,
          }),
      });
    }

    if (
      isAvailable('tokenrouter') &&
      this.config.tokenRouterBaseUrl &&
      this.config.tokenRouterApiKey &&
      !this.tokenRouterDisabled &&
      !this.disabledModels.has(`tokenrouter:${this.config.tokenRouterModel}`)
    ) {
      chain.push({
        provider: 'tokenrouter',
        model: this.config.tokenRouterModel,
        execute: () =>
          this.callOpenAiCompatible({
            providerLabel: 'tokenrouter',
            baseUrl: this.config.tokenRouterBaseUrl!,
            apiKey: this.config.tokenRouterApiKey!,
            model: this.config.tokenRouterModel,
            request,
            useNvidiaThinking: false,
            applyNvidiaLimiter: false,
          }),
      });
    }

    // Tier 2b: Optional DeepSeek key (local home-IP worker)
    if (
      isAvailable('deepseek') &&
      this.config.deepseekApiKey &&
      this.config.deepseekBaseUrl &&
      !this.disabledModels.has(`deepseek:${this.config.deepseekModel}`)
    ) {
      chain.push({
        provider: 'deepseek',
        model: this.config.deepseekModel,
        execute: () =>
          this.callOpenAiCompatible({
            providerLabel: 'deepseek',
            baseUrl: this.config.deepseekBaseUrl!,
            apiKey: this.config.deepseekApiKey!,
            model: this.config.deepseekModel,
            request,
            useNvidiaThinking: false,
            applyNvidiaLimiter: false,
          }),
      });
    }

    // Tier 3: NVIDIA NIM (45s cap, enable_thinking: false for structured JSON)
    if (
      isAvailable('nvidia-primary') &&
      this.config.nvidiaApiKey &&
      !this.disabledModels.has(`nvidia-primary:${this.config.nvidiaPrimaryModel}`)
    ) {
      chain.push({
        provider: 'nvidia-primary',
        model: this.config.nvidiaPrimaryModel,
        execute: () =>
          this.callOpenAiCompatible({
            providerLabel: 'nvidia-primary',
            baseUrl: this.config.nvidiaBaseUrl,
            apiKey: this.config.nvidiaApiKey!,
            model: this.config.nvidiaPrimaryModel,
            request,
            useNvidiaThinking: true,
            applyNvidiaLimiter: true,
          }),
      });
    }

    if (
      isAvailable('nvidia-fallback') &&
      this.config.nvidiaApiKey &&
      this.config.nvidiaFallbackModel &&
      !this.disabledModels.has(`nvidia-fallback:${this.config.nvidiaFallbackModel}`)
    ) {
      chain.push({
        provider: 'nvidia-fallback',
        model: this.config.nvidiaFallbackModel,
        execute: () =>
          this.callOpenAiCompatible({
            providerLabel: 'nvidia-fallback',
            baseUrl: this.config.nvidiaBaseUrl,
            apiKey: this.config.nvidiaApiKey!,
            model: this.config.nvidiaFallbackModel,
            request,
            useNvidiaThinking: true,
            applyNvidiaLimiter: true,
          }),
      });
    }

    if (chain.length === 0) {
      throw new Error(
        'No active LLM providers available (missing keys or all providers in cooldown). Run `npm run bot:doctor` to diagnose keys and model IDs.',
      );
    }

    const failures: ProviderAttemptError[] = [];
    for (let i = 0; i < chain.length; i++) {
      const candidate = chain[i]!;
      this.consumeBudget();
      try {
        logger.info(
          `Calling ${candidate.provider} (${candidate.model}) [budget ${this.callsUsed}/${this.config.maxLlmCallsPerRun}]`,
        );
        const text = await candidate.execute();
        this.cooldownLedger?.recordSuccess(candidate.provider);
        return {
          text,
          provider: candidate.provider,
          model: candidate.model,
          attemptCount: i + 1,
        };
      } catch (err) {
        if (err instanceof LlmBudgetExceededError) throw err;
        const message = err instanceof Error ? err.message : String(err);
        const status = (err as { status?: number }).status;
        const retryAfter = (err as { retryAfter?: string | null }).retryAfter;

        if (err instanceof LlmTimeoutError) {
          this.cooldownLedger?.recordFailure(candidate.provider, 'timeout');
          const key = `${candidate.provider}:${candidate.model}`;
          const count = (this.timeoutCounts.get(key) ?? 0) + 1;
          this.timeoutCounts.set(key, count);
          if (count >= 2) {
            this.disabledModels.add(key);
            logger.warn(
              `Disabling ${key} for remainder of run after ${count} consecutive timeouts.`,
            );
          }
        } else {
          const trigger = isCooldownTriggerStatus(status);
          if (trigger) {
            this.cooldownLedger?.recordFailure(candidate.provider, trigger, {
              retryAfterHeader: retryAfter,
            });
          }
        }

        const retryable = (err as { retryable?: boolean }).retryable ?? true;
        failures.push({ provider: candidate.provider, status, message, retryable });
        logger.warn(`Provider ${candidate.provider} failed; falling back if available.`, {
          status,
          message: message.slice(0, 220),
        });
      }
    }

    const summary = failures.map((f) => `${f.provider}: ${f.message}`).join(' | ');
    throw new Error(`All configured LLM providers failed: ${summary}`);
  }

  public async generateJson<T>(request: TextGenerationRequest, schema: ZodType<T>): Promise<{
    data: T;
    provider: TextGenerationResult['provider'];
    model: string;
  }> {
    const skipped = new Set<TextGenerationResult['provider']>();
    const schemaRepaired = new Set<TextGenerationResult['provider']>();
    let lastError: unknown;

    for (let attempt = 0; attempt < 7; attempt++) {
      const result = await this.generateText(
        {
          ...request,
          expectJson: true,
        },
        skipped,
      );
      try {
        const data = parseAndValidateJson(result.text, schema);
        return { data, provider: result.provider, model: result.model };
      } catch (err) {
        lastError = err;

        // Same-provider targeted schema repair retry (1 attempt) for valid JSON that failed Zod
        if (err instanceof JsonSchemaValidationError && !schemaRepaired.has(result.provider)) {
          schemaRepaired.add(result.provider);
          logger.warn(
            `Schema mismatch from ${result.provider} (${result.model}); sending 1 targeted repair retry to the same provider.`,
            { issue: err.issueSummary.slice(0, 220) },
          );
          try {
            const repairRes = await this.generateText(
              {
                ...request,
                expectJson: true,
                userPrompt: `${request.userPrompt}\n\nPREVIOUS JSON FAILED SCHEMA VALIDATION:\n${err.issueSummary}\n\nPREVIOUS OUTPUT:\n${result.text.slice(0, 12_000)}\n\nReturn the COMPLETE corrected JSON object fixing every schema error above. Output strict JSON only.`,
              },
              skipped,
              { onlyProvider: result.provider },
            );
            const repairedData = parseAndValidateJson(repairRes.text, schema);
            return { data: repairedData, provider: repairRes.provider, model: repairRes.model };
          } catch (repairErr) {
            if (repairErr instanceof LlmBudgetExceededError) throw repairErr;
            lastError = repairErr;
            logger.warn(
              `Same-provider schema repair failed on ${result.provider}; failing over to next provider.`,
              { message: repairErr instanceof Error ? repairErr.message.slice(0, 180) : String(repairErr) },
            );
          }
        } else {
          logger.warn(
            `Invalid/malformed JSON from ${result.provider} (${result.model}); failing over to next provider.`,
            { message: err instanceof Error ? err.message.slice(0, 180) : String(err) },
          );
        }

        skipped.add(result.provider);
      }
    }

    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  private isOverloadOrRateLimitError(err: unknown): boolean {
    const status = (err as { status?: number })?.status;
    if (status === 429 || status === 503) return true;
    const message = err instanceof Error ? err.message : String(err);
    return /\b(?:429|503)\b|RESOURCE_EXHAUSTED|UNAVAILABLE|overloaded|rate[\s-]*limit/i.test(message);
  }

  private async callGeminiVisionWithBackoff(
    model: string,
    request: VisionRequest,
  ): Promise<string> {
    return this.callGeminiWithBackoff({
      model,
      labelPrefix: 'gemini-vision',
      timeoutMs: this.visionTimeoutMs,
      parts: [
        { text: `${request.systemPrompt}\n\n${request.userPrompt}` },
        ...request.images.map((img) => ({
          inlineData: {
            mimeType: img.mimeType,
            data: img.base64Data,
          },
        })),
      ],
      temperature: 0.15,
      maxOutputTokens: 2048,
      responseMimeType: request.responseMimeType,
    });
  }

  private async callNvidiaVision(request: VisionRequest): Promise<string> {
    if (!this.config.nvidiaApiKey) {
      throw new Error('NVIDIA_API_KEY is not configured for vision fallback.');
    }
    await this.nvidiaLimiter.acquire();

    const contentParts: Array<
      | { type: 'text'; text: string }
      | { type: 'image_url'; image_url: { url: string } }
    > = [
      { type: 'text', text: `${request.systemPrompt}\n\n${request.userPrompt}` },
      ...request.images.map((img) => ({
        type: 'image_url' as const,
        image_url: { url: `data:${img.mimeType};base64,${img.base64Data}` },
      })),
    ];

    const endpoint = `${this.config.nvidiaBaseUrl.replace(/\/+$/, '')}/chat/completions`;
    const response = await withHardTimeout(
      `nvidia-vision (${this.config.nvidiaVisionModel})`,
      this.visionTimeoutMs,
      async (signal) => {
        const res = await this.fetchFn(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.config.nvidiaApiKey}`,
          },
          body: JSON.stringify({
            model: this.config.nvidiaVisionModel,
            messages: [{ role: 'user', content: contentParts }],
            temperature: 0.15,
            max_tokens: 2048,
          }),
          signal,
        });
        return { ok: res.ok, status: res.status, bodyText: await res.text() };
      },
    );

    if (!response.ok) {
      const err = new Error(
        `nvidia-vision (${this.config.nvidiaVisionModel}) failed with HTTP ${response.status}: ${response.bodyText.slice(0, 400)}`,
      ) as Error & { status?: number };
      err.status = response.status;
      throw err;
    }

    const payload = JSON.parse(response.bodyText) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = payload.choices?.[0]?.message?.content?.trim() ?? '';
    if (!text) {
      throw new Error('nvidia-vision returned an empty message payload.');
    }
    return text;
  }

  public async judgeWithVision(request: VisionRequest): Promise<VisionResult> {
    const chain: Array<{
      provider: VisionResult['provider'];
      model: string;
      execute: () => Promise<string>;
    }> = [];

    const isVisionAvailable = (providerKey: VisionResult['provider']): boolean => {
      if (this.cooldownLedger?.isCoolingDown(providerKey)) {
        const remMin = Math.ceil(this.cooldownLedger.getRemainingMs(providerKey) / 60000);
        logger.warn(`Skipping vision provider ${providerKey} (in persisted cooldown for ~${remMin}m).`);
        return false;
      }
      return true;
    };

    if (this.config.geminiApiKey || this.geminiClientOverride) {
      if (isVisionAvailable('gemini-vision-primary')) {
        chain.push({
          provider: 'gemini-vision-primary',
          model: this.config.geminiVisionPrimary,
          execute: () => this.callGeminiVisionWithBackoff(this.config.geminiVisionPrimary, request),
        });
      }

      if (
        this.config.geminiVisionFallback &&
        this.config.geminiVisionFallback !== this.config.geminiVisionPrimary &&
        isVisionAvailable('gemini-vision-fallback')
      ) {
        chain.push({
          provider: 'gemini-vision-fallback',
          model: this.config.geminiVisionFallback,
          execute: () => this.callGeminiVisionWithBackoff(this.config.geminiVisionFallback!, request),
        });
      }
    }

    if (this.config.nvidiaApiKey && isVisionAvailable('nvidia-vision')) {
      chain.push({
        provider: 'nvidia-vision',
        model: this.config.nvidiaVisionModel,
        execute: () => this.callNvidiaVision(request),
      });
    }

    if (chain.length === 0) {
      throw new Error('No Vision providers available (missing keys or all cooling down). Set GEMINI_API_KEY and/or NVIDIA_API_KEY.');
    }

    const failures: string[] = [];
    for (const candidate of chain) {
      this.consumeBudget();
      try {
        logger.info(
          `Calling ${candidate.provider} (${candidate.model}) with ${request.images.length} image(s) [budget ${this.callsUsed}/${this.config.maxLlmCallsPerRun}]`,
        );
        const text = await candidate.execute();
        this.cooldownLedger?.recordSuccess(candidate.provider);
        return {
          text,
          provider: candidate.provider,
          model: candidate.model,
        };
      } catch (err) {
        if (err instanceof LlmBudgetExceededError) throw err;
        const message = err instanceof Error ? err.message : String(err);
        const status = (err as { status?: number }).status;
        if (err instanceof LlmTimeoutError) {
          this.cooldownLedger?.recordFailure(candidate.provider, 'timeout');
        } else {
          const trigger = isCooldownTriggerStatus(status);
          if (trigger) {
            this.cooldownLedger?.recordFailure(candidate.provider, trigger);
          } else if (/429|RESOURCE_EXHAUSTED/i.test(message)) {
            this.cooldownLedger?.recordFailure(candidate.provider, '429');
          } else if (/503|UNAVAILABLE/i.test(message)) {
            this.cooldownLedger?.recordFailure(candidate.provider, '503');
          }
        }
        failures.push(`${candidate.provider}: ${message}`);
        logger.warn(`Vision provider ${candidate.provider} failed; trying next fallback.`, {
          message: message.slice(0, 220),
        });
      }
    }

    throw new Error(`All configured Vision providers failed: ${failures.join(' | ')}`);
  }
}
