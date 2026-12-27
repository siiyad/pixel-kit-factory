import { GoogleGenAI } from '@google/genai';
import type { ZodType } from 'zod';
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
  provider: 'nvidia-primary' | 'tokenrouter' | 'nvidia-fallback' | 'gemini-text';
  model: string;
  attemptCount: number;
}

export interface VisionRequest {
  systemPrompt: string;
  userPrompt: string;
  images: Array<{ mimeType: 'image/png' | 'image/jpeg'; base64Data: string }>;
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
  geminiClient?: Pick<GoogleGenAI, 'models'>;
  timeoutMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

export class LlmBudgetExceededError extends Error {
  constructor(used: number, max: number) {
    super(`Global LLM call budget exceeded (${used}/${max}). Aborting further calls.`);
    this.name = 'LlmBudgetExceededError';
  }
}

export class LlmRouter {
  private readonly config: RuntimeConfig;
  private readonly fetchFn: typeof fetch;
  private readonly nvidiaLimiter: TokenBucketRateLimiter;
  private readonly geminiClientOverride?: Pick<GoogleGenAI, 'models'>;
  private readonly timeoutMs: number;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private callsUsed = 0;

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
    this.geminiClientOverride = deps.geminiClient;
    this.timeoutMs = deps.timeoutMs ?? 120_000;
    this.sleepFn = deps.sleepFn ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  public getCallsUsed(): number {
    return this.callsUsed;
  }

  public getRemainingBudget(): number {
    return Math.max(0, this.config.maxLlmCallsPerRun - this.callsUsed);
  }

  private consumeBudget(): void {
    if (this.callsUsed >= this.config.maxLlmCallsPerRun) {
      throw new LlmBudgetExceededError(this.callsUsed, this.config.maxLlmCallsPerRun);
    }
    this.callsUsed += 1;
  }

  private getGeminiClient(): Pick<GoogleGenAI, 'models'> {
    if (this.geminiClientOverride) return this.geminiClientOverride;
    if (!this.config.geminiApiKey) {
      throw new Error('GEMINI_API_KEY is not configured.');
    }
    return new GoogleGenAI({ apiKey: this.config.geminiApiKey });
  }

  private async callOpenAiCompatible(params: {
    providerLabel: 'nvidia-primary' | 'tokenrouter' | 'nvidia-fallback';
    baseUrl: string;
    apiKey: string;
    model: string;
    request: TextGenerationRequest;
    useNvidiaThinking: boolean;
    applyNvidiaLimiter: boolean;
  }): Promise<string> {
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
      max_tokens: params.request.maxTokens ?? 8192,
    };

    if (params.useNvidiaThinking) {
      body.chat_template_kwargs = { enable_thinking: true };
      body.reasoning_effort = params.request.reasoningEffort ?? 'high';
    }

    const endpoint = `${params.baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const response = await this.fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      const retryAfter = response.headers.get('retry-after');
      if (params.applyNvidiaLimiter && response.status === 429) {
        const waitMs = this.nvidiaLimiter.notifyRetryAfter(retryAfter);
        logger.warn(`NVIDIA 429 received; backing off limiter for ${waitMs}ms`);
      }
      const errorText = (await response.text()).slice(0, 400);
      const retryable = response.status === 429 || response.status >= 500 || response.status === 408;
      const err = new Error(
        `${params.providerLabel} (${params.model}) failed with HTTP ${response.status}: ${errorText}`,
      ) as Error & { status?: number; retryable?: boolean };
      err.status = response.status;
      err.retryable = retryable;
      throw err;
    }

    const payload = (await response.json()) as {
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
    const client = this.getGeminiClient();
    const response = await client.models.generateContent({
      model: this.config.geminiTextModel,
      contents: [
        {
          role: 'user',
          parts: [{ text: `${request.systemPrompt}\n\n${request.userPrompt}` }],
        },
      ],
      config: {
        temperature: request.temperature ?? 0.3,
        maxOutputTokens: request.maxTokens ?? 8192,
        ...(request.expectJson ? { responseMimeType: 'application/json' } : {}),
      },
    });
    const text = response.text?.trim() ?? '';
    if (!text) {
      throw new Error('gemini-text returned an empty response.');
    }
    return text;
  }

  public async generateText(request: TextGenerationRequest): Promise<TextGenerationResult> {
    const chain: Array<{
      provider: TextGenerationResult['provider'];
      model: string;
      execute: () => Promise<string>;
    }> = [];

    // Tier A: NVIDIA NIM Primary (Nemotron 3 Ultra with thinking enabled)
    if (this.config.nvidiaApiKey) {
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

    // Tier B1: TokenRouter (optional — skipped cleanly when unset)
    if (this.config.tokenRouterBaseUrl && this.config.tokenRouterApiKey) {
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

    // Tier B2: NVIDIA NIM Secondary Coder
    if (this.config.nvidiaApiKey && this.config.nvidiaFallbackModel) {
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
    if (this.config.geminiApiKey || this.geminiClientOverride) {
      chain.push({
        provider: 'gemini-text',
        model: this.config.geminiTextModel,
        execute: () => this.callGeminiText(request),
      });
    }

    if (chain.length === 0) {
      throw new Error(
        'No LLM providers are configured. Set NVIDIA_API_KEY, TOKENROUTER_API_KEY/BASE_URL, or GEMINI_API_KEY.',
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
        const retryable = (err as { retryable?: boolean }).retryable ?? true;
        failures.push({ provider: candidate.provider, status, message, retryable });
        logger.warn(`Provider ${candidate.provider} failed; falling back if available.`, {
          status,
          message: message.slice(0, 220),
        });
        if (!retryable && status !== undefined && status >= 400 && status < 500 && status !== 429 && status !== 408) {
          // Still allow fallback to a different provider model on schema/model incompatibility
          continue;
        }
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
    const result = await this.generateText({
      ...request,
      expectJson: true,
    });
    const data = parseAndValidateJson(result.text, schema);
    return { data, provider: result.provider, model: result.model };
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
    const client = this.getGeminiClient();

    for (let attempt = 0; attempt <= backoffDelaysMs.length; attempt++) {
      try {
        const response = await client.models.generateContent({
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
            ...(request.responseMimeType ? { responseMimeType: request.responseMimeType } : {}),
          },
        });
        const text = response.text?.trim() ?? '';
        if (!text) {
          throw new Error(`Gemini vision model "${model}" returned an empty response.`);
        }
        return text;
      } catch (err) {
        if (attempt < backoffDelaysMs.length && this.isOverloadOrRateLimitError(err)) {
          const waitMs = backoffDelaysMs[attempt]!;
          logger.warn(
            `Gemini vision "${model}" returned 429/503 (attempt ${attempt + 1}/${backoffDelaysMs.length + 1}); backing off ${waitMs / 1000}s`,
          );
          await this.sleepFn(waitMs);
          continue;
        }
        throw err;
      }
    }

    throw new Error(`Gemini vision model "${model}" exhausted retry backoff.`);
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
    const response = await this.fetchFn(endpoint, {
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
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      const errorText = (await response.text()).slice(0, 400);
      const err = new Error(
        `nvidia-vision (${this.config.nvidiaVisionModel}) failed with HTTP ${response.status}: ${errorText}`,
      ) as Error & { status?: number };
      err.status = response.status;
      throw err;
    }

    const payload = (await response.json()) as {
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

    if (this.config.geminiApiKey || this.geminiClientOverride) {
      chain.push({
        provider: 'gemini-vision-primary',
        model: this.config.geminiVisionPrimary,
        execute: () => this.callGeminiVisionWithBackoff(this.config.geminiVisionPrimary, request),
      });

      if (
        this.config.geminiVisionFallback &&
        this.config.geminiVisionFallback !== this.config.geminiVisionPrimary
      ) {
        chain.push({
          provider: 'gemini-vision-fallback',
          model: this.config.geminiVisionFallback,
          execute: () => this.callGeminiVisionWithBackoff(this.config.geminiVisionFallback!, request),
        });
      }
    }

    if (this.config.nvidiaApiKey) {
      chain.push({
        provider: 'nvidia-vision',
        model: this.config.nvidiaVisionModel,
        execute: () => this.callNvidiaVision(request),
      });
    }

    if (chain.length === 0) {
      throw new Error('No Vision providers configured. Set GEMINI_API_KEY and/or NVIDIA_API_KEY.');
    }

    const failures: string[] = [];
    for (const candidate of chain) {
      this.consumeBudget();
      try {
        logger.info(
          `Calling ${candidate.provider} (${candidate.model}) with ${request.images.length} image(s) [budget ${this.callsUsed}/${this.config.maxLlmCallsPerRun}]`,
        );
        const text = await candidate.execute();
        return {
          text,
          provider: candidate.provider,
          model: candidate.model,
        };
      } catch (err) {
        if (err instanceof LlmBudgetExceededError) throw err;
        const message = err instanceof Error ? err.message : String(err);
        failures.push(`${candidate.provider}: ${message}`);
        logger.warn(`Vision provider ${candidate.provider} failed; trying next fallback.`, {
          message: message.slice(0, 220),
        });
      }
    }

    throw new Error(`All configured Vision providers failed: ${failures.join(' | ')}`);
  }
}
