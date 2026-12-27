import { GoogleGenAI } from '@google/genai';
import type { ZodType } from 'zod';
import { CooldownLedger, isCooldownTriggerStatus } from './cooldown-ledger.js';
import { loadRuntimeConfig, type RuntimeConfig } from './env.js';
import { parseAndValidateJson } from './json-repair.js';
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
  provider: 'nvidia-primary' | 'groq' | 'tokenrouter' | 'nvidia-fallback' | 'deepseek' | 'gemini-text';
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
      client: new GoogleGenAI({ apiKey }),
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

  private shouldUseThinkingKwargs(model: string, requested: boolean): boolean {
    if (!requested) return false;
    if (this.config.nvidiaEnableThinking === 'false') return false;
    if (this.modelsWithoutThinkingKwargs.has(model)) return false;
    if (this.config.nvidiaEnableThinking === 'true') return true;
    // In 'auto' mode, send thinking kwargs for Nemotron / DeepSeek-R1 / thinking models
    return /nemotron|r1|thinking|reason/i.test(model);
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
    const maxTokens = isGroqTier
      ? Math.min(params.request.maxTokens ?? 2400, 3600)
      : params.providerLabel === 'tokenrouter'
        ? Math.min(params.request.maxTokens ?? 4096, 4096)
        : (params.request.maxTokens ?? 4096);

    const sendOnce = async (
      includeThinking: boolean,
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
      if (includeThinking) {
        body.chat_template_kwargs = { enable_thinking: true };
        body.reasoning_effort = params.request.reasoningEffort ?? 'high';
      }

      return withHardTimeout(
        `${params.providerLabel} (${params.model})`,
        this.timeoutMs,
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

    let useThinking = this.shouldUseThinkingKwargs(params.model, params.useNvidiaThinking);
    const useJsonMode =
      Boolean(params.request.expectJson) && !this.modelsWithoutJsonMode.has(params.model);
    let response = await sendOnce(useThinking, useJsonMode);

    // Adaptive retry once without chat_template_kwargs if endpoint rejects unknown params (400/422)
    if (!response.ok && useThinking && isThinkingKwargsError(response.status, response.bodyText)) {
      logger.warn(
        `${params.providerLabel} (${params.model}) rejected thinking kwargs (HTTP ${response.status}); retrying once without chat_template_kwargs and disabling for this model.`,
      );
      this.modelsWithoutThinkingKwargs.add(params.model);
      useThinking = false;
      response = await sendOnce(false, useJsonMode);
    }

    // Adaptive retry once without response_format if endpoint rejects json_object mode
    if (!response.ok && useJsonMode && isJsonModeError(response.status, response.bodyText)) {
      logger.warn(
        `${params.providerLabel} (${params.model}) rejected response_format json_object (HTTP ${response.status}); retrying once without it.`,
      );
      this.modelsWithoutJsonMode.add(params.model);
      response = await sendOnce(useThinking, false);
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

  private async callGeminiText(request: TextGenerationRequest): Promise<string> {
    const candidates = this.getGeminiClientCandidates();
    let lastError: unknown;

    for (const candidate of candidates) {
      try {
        const text = await withHardTimeout(
          `gemini-text (${this.config.geminiTextModel}/${candidate.mode})`,
          this.timeoutMs,
          async (signal) => {
            const response = await candidate.client.models.generateContent({
              model: this.config.geminiTextModel,
              contents: [
                {
                  role: 'user',
                  parts: [{ text: `${request.systemPrompt}\n\n${request.userPrompt}` }],
                },
              ],
              config: {
                temperature: request.temperature ?? 0.3,
                maxOutputTokens: Math.max(request.maxTokens ?? 8192, 16384),
                abortSignal: signal,
                ...(request.expectJson ? { responseMimeType: 'application/json' } : {}),
              },
            });
            return response.text?.trim() ?? '';
          },
        );
        if (!text) {
          throw new Error(`gemini-text (${candidate.mode}) returned an empty response.`);
        }
        this.preferredGeminiVertex = candidate.mode === 'vertex';
        return text;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (candidates.length > 1) {
          logger.warn(`Gemini ${candidate.mode} mode failed (${msg.slice(0, 160)}); trying alternate SDK mode.`);
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  public async generateText(
    request: TextGenerationRequest,
    skipProviders: Set<TextGenerationResult['provider']> = new Set(),
  ): Promise<TextGenerationResult> {
    const chain: Array<{
      provider: TextGenerationResult['provider'];
      model: string;
      execute: () => Promise<string>;
    }> = [];

    const isAvailable = (providerKey: TextGenerationResult['provider']): boolean => {
      if (skipProviders.has(providerKey)) return false;
      if (this.cooldownLedger?.isCoolingDown(providerKey)) {
        const remMin = Math.ceil(this.cooldownLedger.getRemainingMs(providerKey) / 60000);
        logger.warn(`Skipping ${providerKey} (in persisted cooldown for ~${remMin}m).`);
        return false;
      }
      return true;
    };

    // Tier A: NVIDIA NIM Primary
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

    // Tier B0: Groq (single canonical key, capped under 8k TPM)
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

    // Tier B1: TokenRouter / Groq (optional — skipped when unset, cooling down, or after HTTP 401)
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

    // Tier B1b: Optional DeepSeek key (local home-IP worker)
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

    // Tier B2: NVIDIA NIM Secondary Coder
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
            useNvidiaThinking: false,
            applyNvidiaLimiter: true,
          }),
      });
    }

    // Tier B3: Gemini Text Fallback
    if (
      isAvailable('gemini-text') &&
      (this.config.geminiApiKey || this.geminiClientOverride) &&
      !this.disabledModels.has(`gemini-text:${this.config.geminiTextModel}`)
    ) {
      chain.push({
        provider: 'gemini-text',
        model: this.config.geminiTextModel,
        execute: () => this.callGeminiText(request),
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
    let lastError: unknown;

    for (let attempt = 0; attempt < 4; attempt++) {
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
        skipped.add(result.provider);
        logger.warn(
          `Invalid/malformed JSON from ${result.provider} (${result.model}); failing over to next provider.`,
          { message: err instanceof Error ? err.message.slice(0, 180) : String(err) },
        );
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
    const backoffDelaysMs = [5_000, 15_000, 30_000];
    const clients = this.getGeminiClientCandidates();
    let lastError: unknown;

    for (const candidate of clients) {
      for (let attempt = 0; attempt <= backoffDelaysMs.length; attempt++) {
        try {
          const text = await withHardTimeout(
            `gemini-vision (${model}/${candidate.mode})`,
            this.visionTimeoutMs,
            async (signal) => {
              const response = await candidate.client.models.generateContent({
                model,
                contents: [
                  {
                    role: 'user',
                    parts: [
                      { text: `${request.systemPrompt}\n\n${request.userPrompt}` },
                      ...request.images.map((img) => ({
                        inlineData: {
                          mimeType: img.mimeType,
                          data: img.base64Data,
                        },
                      })),
                    ],
                  },
                ],
                config: {
                  temperature: 0.15,
                  maxOutputTokens: 2048,
                  abortSignal: signal,
                  ...(request.responseMimeType ? { responseMimeType: request.responseMimeType } : {}),
                },
              });
              return response.text?.trim() ?? '';
            },
          );
          if (!text) {
            throw new Error(`Gemini vision model "${model}" (${candidate.mode}) returned an empty response.`);
          }
          this.preferredGeminiVertex = candidate.mode === 'vertex';
          return text;
        } catch (err) {
          lastError = err;
          if (attempt < backoffDelaysMs.length && this.isOverloadOrRateLimitError(err)) {
            const waitMs = backoffDelaysMs[attempt]!;
            logger.warn(
              `Gemini vision "${model}" returned 429/503 (attempt ${attempt + 1}/${backoffDelaysMs.length + 1}); backing off ${waitMs / 1000}s`,
            );
            await this.sleepFn(waitMs);
            continue;
          }
          break;
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error(`Gemini vision model "${model}" failed.`);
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
