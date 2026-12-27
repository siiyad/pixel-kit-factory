import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  LlmBudgetExceededError,
  LlmRouter,
  PREVIEW_MODEL_MAX_TIMEOUT_MS,
  parseGroqRetryWaitSeconds,
} from '../bots/shared/llm-router.js';
import { loadRuntimeConfig } from '../bots/shared/env.js';
import { TokenBucketRateLimiter } from '../bots/shared/rate-limiter.js';
import { redactSecrets } from '../bots/shared/logger.js';
import { ComponentPass1PayloadSchema } from '../bots/shared/schemas.js';
import type { RuntimeConfig } from '../bots/shared/env.js';

function makeConfig(overrides: Partial<RuntimeConfig> = {}): RuntimeConfig {
  return {
    nvidiaApiKey: 'nvapi-test-key-1234567890',
    nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
    nvidiaPrimaryModel: 'nvidia/nemotron-3-ultra-550b-a55b',
    nvidiaFallbackModel: 'qwen/qwen3-coder-480b-a35b-instruct',
    nvidiaVisionModel: 'meta/llama-3.2-90b-vision-instruct',
    nvidiaEnableThinking: 'auto',
    groqBaseUrl: 'https://api.groq.com/openai/v1',
    groqModel: 'openai/gpt-oss-120b',
    tokenRouterBaseUrl: 'https://tokenrouter.example/v1',
    tokenRouterApiKey: 'sk-tokenrouter-test-1234567890',
    tokenRouterModel: 'deepseek-chat',
    deepseekModel: 'deepseek-chat',
    geminiApiKey: 'AIzaSyTestKey12345678901234567890',
    geminiTextPrimary: 'gemini-3-flash-preview',
    geminiTextModel: 'gemini-3.5-flash-lite',
    geminiVisionModel: 'gemini-3.5-flash-lite',
    geminiVisionPrimary: 'gemini-3.5-flash-lite',
    geminiVisionFallback: undefined,
    geminiUseVertex: 'false',
    llmTimeoutMs: 5_000,
    visionTimeoutMs: 5_000,
    nvidiaRpmLimit: 12,
    maxLlmCallsPerRun: 10,
    maxRetriesPerItem: 2,
    skipVisionIfNoKey: false,
    ...overrides,
  };
}

const routerBase = () => ({ rateLimiter: fastLimiter(), cooldownLedger: null as null });

function fastLimiter(): TokenBucketRateLimiter {
  return new TokenBucketRateLimiter({ rpm: 120, minJitterMs: 0, maxJitterMs: 0 });
}

describe('llm-router', () => {
  it('routes Tier 1 Gemini Primary -> Fallback -> Tier 2 Groq/TokenRouter -> Tier 3 NVIDIA', async () => {
    const overloadedErr = Object.assign(new Error('503 Service Unavailable'), { status: 503 });
    const geminiSleeps: number[] = [];
    const geminiMock = {
      models: {
        generateContent: vi.fn().mockRejectedValue(overloadedErr),
      },
    };
    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. TokenRouter -> 503
      .mockResolvedValueOnce(new Response('service unavailable', { status: 503 }))
      // 2. NVIDIA Primary -> 500
      .mockResolvedValueOnce(new Response('internal error', { status: 500 }))
      // 3. NVIDIA Fallback -> 200
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'Tier 3 NIM fallback' } }] }), {
          status: 200,
        }),
      );

    const router = new LlmRouter({
      config: makeConfig(),
      fetchFn: fetchMock,
      ...routerBase(),
      geminiClient: geminiMock as never,
      sleepFn: async (ms) => {
        geminiSleeps.push(ms);
      },
    });

    const res = await router.generateText({ systemPrompt: 'sys', userPrompt: 'usr' });
    expect(res.provider).toBe('nvidia-fallback');
    expect(res.text).toBe('Tier 3 NIM fallback');
    expect(res.attemptCount).toBe(5);
    // Both Gemini Primary and Gemini Fallback backed off 5s -> 15s -> 30s
    expect(geminiSleeps).toEqual([5000, 15000, 30000, 5000, 15000, 30000]);
    expect(geminiMock.models.generateContent).toHaveBeenCalledTimes(8);
    expect(geminiMock.models.generateContent.mock.calls[0]?.[0]?.model).toBe('gemini-3-flash-preview');
    expect(geminiMock.models.generateContent.mock.calls[4]?.[0]?.model).toBe('gemini-3.5-flash-lite');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('cascades from Gemini Primary (503) to Gemini Fallback cleanly', async () => {
    const sleeps: number[] = [];
    const overloadedErr = Object.assign(new Error('503 Service Unavailable'), { status: 503 });
    const geminiMock = {
      models: {
        generateContent: vi.fn().mockImplementation(async ({ model }: { model: string }) => {
          if (model === 'gemini-3-flash-preview') throw overloadedErr;
          return { text: 'Fallback Gemini output' };
        }),
      },
    };

    const router = new LlmRouter({
      config: makeConfig(),
      ...routerBase(),
      geminiClient: geminiMock as never,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    const res = await router.generateText({ systemPrompt: 'sys', userPrompt: 'usr' });
    expect(res.provider).toBe('gemini-text-fallback');
    expect(res.model).toBe('gemini-3.5-flash-lite');
    expect(res.text).toBe('Fallback Gemini output');
    expect(sleeps).toEqual([5000, 15000, 30000]);
  });

  it('sends thinking kwargs to NVIDIA NIM primary (enabled for text, disabled for JSON)', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'Tier 3 text' } }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const router = new LlmRouter({
      config: makeConfig({
        geminiApiKey: undefined,
        tokenRouterApiKey: undefined,
        tokenRouterBaseUrl: undefined,
      }),
      fetchFn: fetchMock,
      ...routerBase(),
    });

    const textResult = await router.generateText({
      systemPrompt: 'sys',
      userPrompt: 'usr',
      reasoningEffort: 'high',
    });
    expect(textResult.provider).toBe('nvidia-primary');
    const textBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(textBody.chat_template_kwargs).toEqual({ enable_thinking: true });
    expect(textBody.reasoning_effort).toBe('high');

    const jsonResult = await router.generateText({
      systemPrompt: 'sys',
      userPrompt: 'usr',
      expectJson: true,
    });
    expect(jsonResult.provider).toBe('nvidia-primary');
    const jsonBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)) as Record<string, unknown>;
    expect(jsonBody.chat_template_kwargs).toEqual({ enable_thinking: false });
  });

  it('parses Groq 429 "try again in Xs" wait time and retries the same Groq provider', async () => {
    expect(parseGroqRetryWaitSeconds('Rate limit reached. Please try again in 8.42s.')).toBeCloseTo(8.42);
    expect(parseGroqRetryWaitSeconds('Rate limit reached', '12')).toBe(12);
    expect(parseGroqRetryWaitSeconds('try again in 500ms')).toBeCloseTo(0.5);

    const sleeps: number[] = [];
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('{"error":{"message":"Rate limit reached. Please try again in 4.2s."}}', {
          status: 429,
        }),
      )
      .mockResolvedValueOnce(
        new Response('rate limited', {
          status: 429,
          headers: { 'Retry-After': '2' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'groq recovered' } }] }), {
          status: 200,
        }),
      );

    const router = new LlmRouter({
      config: makeConfig({
        geminiApiKey: undefined,
        groqApiKey: 'gsk_test_key_1234567890',
        tokenRouterApiKey: undefined,
        tokenRouterBaseUrl: undefined,
      }),
      fetchFn: fetchMock,
      ...routerBase(),
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    const res = await router.generateText({ systemPrompt: 's', userPrompt: 'u', maxTokens: 4096 });
    expect(res.provider).toBe('groq');
    expect(res.text).toBe('groq recovered');
    expect(sleeps).toEqual([5700, 3500]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const sentBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(sentBody.max_tokens).toBe(4096);
  });

  it('caps Groq max_tokens at 4096 while allowing 8192 on NVIDIA', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('Please try again in 45s.', { status: 429 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'nvidia 8k ok' } }] }), {
          status: 200,
        }),
      );

    const router = new LlmRouter({
      config: makeConfig({
        geminiApiKey: undefined,
        groqApiKey: 'gsk_test_key_1234567890',
        tokenRouterApiKey: undefined,
        tokenRouterBaseUrl: undefined,
      }),
      fetchFn: fetchMock,
      ...routerBase(),
    });

    const res = await router.generateText({ systemPrompt: 's', userPrompt: 'u', maxTokens: 8192 });
    expect(res.provider).toBe('nvidia-primary');
    const groqBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    const nvidiaBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)) as Record<string, unknown>;
    expect(groqBody.max_tokens).toBe(4096);
    expect(nvidiaBody.max_tokens).toBe(8192);
  });

  it('does not wait on Groq 429 when requested wait exceeds 30s and fails over', async () => {
    const sleeps: number[] = [];
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('Please try again in 45s.', { status: 429 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'nvidia ok' } }] }), {
          status: 200,
        }),
      );

    const router = new LlmRouter({
      config: makeConfig({
        geminiApiKey: undefined,
        groqApiKey: 'gsk_test_key_1234567890',
        tokenRouterApiKey: undefined,
        tokenRouterBaseUrl: undefined,
      }),
      fetchFn: fetchMock,
      ...routerBase(),
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    const res = await router.generateText({ systemPrompt: 's', userPrompt: 'u' });
    expect(res.provider).toBe('nvidia-primary');
    expect(sleeps).toEqual([]);
  });

  it('skips TokenRouter cleanly when env vars are unset', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('429', { status: 429, headers: { 'Retry-After': '0' } }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'NIM fallback ok' } }] }), {
          status: 200,
        }),
      );

    const router = new LlmRouter({
      config: makeConfig({
        geminiApiKey: undefined,
        tokenRouterBaseUrl: undefined,
        tokenRouterApiKey: undefined,
      }),
      fetchFn: fetchMock,
      ...routerBase(),
    });

    const res = await router.generateText({ systemPrompt: 'sys', userPrompt: 'usr' });
    expect(res.provider).toBe('nvidia-fallback');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('integrate.api.nvidia.com');
  });

  it('accepts 2 controls in ComponentPass1PayloadSchema and sends 1 same-provider repair retry on Zod failure', async () => {
    const validTwoPropPayload = {
      slug: 'drift-marquee',
      displayName: 'DriftMarquee',
      description: 'Continuous horizontal glass marquee with smooth drag response.',
      tags: ['marquee', 'motion'],
      dependencies: ['motion'],
      tsTwCode: 'x'.repeat(130),
      demoCode: 'y'.repeat(90),
      propsSchema: [
        { name: 'speed', label: 'Speed', type: 'number' as const, defaultValue: 1, min: 0.2, max: 3, step: 0.1 },
        { name: 'pauseOnHover', label: 'Pause on hover', type: 'boolean' as const, defaultValue: true },
      ],
    };
    expect(ComponentPass1PayloadSchema.safeParse(validTwoPropPayload).success).toBe(true);
    expect(
      ComponentPass1PayloadSchema.safeParse({
        ...validTwoPropPayload,
        propsSchema: [validTwoPropPayload.propsSchema[0]],
      }).success,
    ).toBe(false);

    const simpleSchema = z.object({ count: z.number(), label: z.string() });
    const geminiMock = {
      models: {
        generateContent: vi
          .fn()
          .mockResolvedValueOnce({ text: JSON.stringify({ count: 'oops', label: 'bad' }) })
          .mockResolvedValueOnce({ text: JSON.stringify({ count: 3, label: 'fixed' }) }),
      },
    };

    const router = new LlmRouter({
      config: makeConfig(),
      ...routerBase(),
      geminiClient: geminiMock as never,
    });

    const result = await router.generateJson({ systemPrompt: 'sys', userPrompt: 'usr' }, simpleSchema);
    expect(result.provider).toBe('gemini-text-primary');
    expect(result.data).toEqual({ count: 3, label: 'fixed' });
    expect(geminiMock.models.generateContent).toHaveBeenCalledTimes(2);
    const repairPrompt = String(
      geminiMock.models.generateContent.mock.calls[1]?.[0]?.contents?.[0]?.parts?.[0]?.text ?? '',
    );
    expect(repairPrompt).toContain('PREVIOUS JSON FAILED SCHEMA VALIDATION');
    expect(repairPrompt).toContain('count');
  });

  it('enforces global MAX_LLM_CALLS_PER_RUN cap', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 }),
    );
    const router = new LlmRouter({
      config: makeConfig({
        geminiApiKey: undefined,
        tokenRouterApiKey: undefined,
        tokenRouterBaseUrl: undefined,
        maxLlmCallsPerRun: 1,
      }),
      fetchFn: fetchMock,
      ...routerBase(),
    });

    await router.generateText({ systemPrompt: 's', userPrompt: 'u' });
    await expect(router.generateText({ systemPrompt: 's', userPrompt: 'u' })).rejects.toThrow(
      LlmBudgetExceededError,
    );
  });

  it('redacts sensitive tokens in logs', () => {
    const raw =
      'Authorization: Bearer nvapi-abcdef1234567890 key=AIzaSy1234567890123456789012345678 gh=ghp_1234567890abcdefghijkl';
    const cleaned = redactSecrets(raw);
    expect(cleaned).not.toContain('nvapi-abcdef');
    expect(cleaned).not.toContain('AIzaSy123456');
    expect(cleaned).not.toContain('ghp_123456');
    expect(cleaned).toContain('[REDACTED]');
  });

  it('backs off (5s -> 15s -> 30s) on Gemini Vision 503 and fails over to NVIDIA NIM Vision', async () => {
    const sleeps: number[] = [];
    const overloadedErr = Object.assign(new Error('503 Service Unavailable'), { status: 503 });
    const geminiMock = {
      models: {
        generateContent: vi.fn().mockRejectedValue(overloadedErr),
      },
    };
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"overallScore": 9, "pass": true}' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const router = new LlmRouter({
      config: makeConfig(),
      fetchFn: fetchMock,
      ...routerBase(),
      geminiClient: geminiMock as never,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    const res = await router.judgeWithVision({
      systemPrompt: 'judge',
      userPrompt: 'score',
      images: [{ mimeType: 'image/png', base64Data: 'AAAA' }],
    });

    expect(sleeps).toEqual([5000, 15000, 30000]);
    expect(res.provider).toBe('nvidia-vision');
    expect(res.model).toBe('meta/llama-3.2-90b-vision-instruct');
    expect(res.text).toContain('"overallScore": 9');

    const sentBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      messages: Array<{ content: Array<{ type: string; image_url?: { url: string } }> }>;
    };
    expect(sentBody.messages[0]?.content[1]?.image_url?.url).toBe('data:image/png;base64,AAAA');
  });

  it('retries NVIDIA primary once without chat_template_kwargs on HTTP 400 unknown param', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('{"error":"extra_inputs chat_template_kwargs not permitted"}', { status: 400 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'retried ok' } }] }), {
          status: 200,
        }),
      );

    const router = new LlmRouter({
      config: makeConfig({
        geminiApiKey: undefined,
        tokenRouterApiKey: undefined,
        tokenRouterBaseUrl: undefined,
      }),
      fetchFn: fetchMock,
      ...routerBase(),
    });

    const res = await router.generateText({ systemPrompt: 's', userPrompt: 'u', reasoningEffort: 'high' });
    expect(res.provider).toBe('nvidia-primary');
    expect(res.text).toBe('retried ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const firstBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)) as Record<string, unknown>;
    expect(firstBody.chat_template_kwargs).toEqual({ enable_thinking: true });
    expect(secondBody.chat_template_kwargs).toBeUndefined();
  });

  it('circuit-breaks Tier 2 tokenrouter after HTTP 401 so subsequent calls skip it', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      // Call 1: TokenRouter 401 -> NVIDIA primary 200
      .mockResolvedValueOnce(new Response('Invalid API Key', { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'nim ok 1' } }] }), { status: 200 }),
      )
      // Call 2: TokenRouter SKIPPED -> NVIDIA primary 200
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'nim ok 2' } }] }), { status: 200 }),
      );

    const router = new LlmRouter({
      config: makeConfig({ geminiApiKey: undefined }),
      fetchFn: fetchMock,
      ...routerBase(),
    });

    const r1 = await router.generateText({ systemPrompt: 's', userPrompt: 'u' });
    expect(r1.provider).toBe('nvidia-primary');
    expect(router.isTokenRouterDisabled()).toBe(true);

    const r2 = await router.generateText({ systemPrompt: 's', userPrompt: 'u' });
    expect(r2.provider).toBe('nvidia-primary');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('aborts hung provider calls cleanly via hard timeout and falls over', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
          }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'fallback after timeout' } }] }), {
          status: 200,
        }),
      );

    const router = new LlmRouter({
      config: makeConfig({
        geminiApiKey: undefined,
        tokenRouterBaseUrl: undefined,
        tokenRouterApiKey: undefined,
      }),
      fetchFn: fetchMock,
      ...routerBase(),
      timeoutMs: 80,
    });

    const res = await router.generateText({ systemPrompt: 's', userPrompt: 'u' });
    expect(res.provider).toBe('nvidia-fallback');
    expect(res.text).toBe('fallback after timeout');
  });

  it('defaults GEMINI_TEXT_PRIMARY to gemini-3.5-flash-lite and caps preview timeouts at 25s', async () => {
    const cfg = loadRuntimeConfig({ GEMINI_TEXT_PRIMARY: '' });
    expect(cfg.geminiTextPrimary).toBe('gemini-3.5-flash-lite');
    expect(PREVIEW_MODEL_MAX_TIMEOUT_MS).toBe(25_000);

    const geminiMock = {
      models: {
        generateContent: vi.fn().mockResolvedValue({ text: 'fast lite response' }),
      },
    };
    const router = new LlmRouter({
      config: makeConfig({ geminiTextPrimary: undefined }),
      ...routerBase(),
      geminiClient: geminiMock as never,
    });
    const res = await router.generateText({ systemPrompt: 's', userPrompt: 'u' });
    expect(res.provider).toBe('gemini-text-primary');
    expect(res.model).toBe('gemini-3.5-flash-lite');
    expect(geminiMock.models.generateContent.mock.calls[0]?.[0]?.model).toBe('gemini-3.5-flash-lite');
  });
});
