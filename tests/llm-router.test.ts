import { describe, expect, it, vi } from 'vitest';
import { LlmBudgetExceededError, LlmRouter } from '../bots/shared/llm-router.js';
import { TokenBucketRateLimiter } from '../bots/shared/rate-limiter.js';
import { redactSecrets } from '../bots/shared/logger.js';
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
    geminiTextModel: 'gemini-3.8-flash',
    geminiVisionModel: 'gemini-3.8-flash',
    geminiVisionPrimary: 'gemini-3.8-flash',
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
  it('sends thinking kwargs to NVIDIA NIM primary and succeeds on Tier A', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: 'Tier A output' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const router = new LlmRouter({
      config: makeConfig(),
      fetchFn: fetchMock,
      ...routerBase(),
    });

    const result = await router.generateText({
      systemPrompt: 'sys',
      userPrompt: 'usr',
      reasoningEffort: 'high',
    });

    expect(result.provider).toBe('nvidia-primary');
    expect(result.text).toBe('Tier A output');
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
    expect(body.chat_template_kwargs).toEqual({ enable_thinking: true });
    expect(body.reasoning_effort).toBe('high');
  });

  it('falls back cleanly from Provider A (429) -> TokenRouter (503) -> NIM Fallback -> Gemini Text', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. NVIDIA Primary -> 429
      .mockResolvedValueOnce(
        new Response('rate limited', { status: 429, headers: { 'Retry-After': '0' } }),
      )
      // 2. TokenRouter -> 503
      .mockResolvedValueOnce(new Response('service unavailable', { status: 503 }))
      // 3. NVIDIA Fallback -> 500
      .mockResolvedValueOnce(new Response('internal error', { status: 500 }));

    const geminiMock = {
      models: {
        generateContent: vi.fn().mockResolvedValueOnce({ text: 'Gemini fallback output' }),
      },
    };

    const router = new LlmRouter({
      config: makeConfig(),
      fetchFn: fetchMock,
      ...routerBase(),
      geminiClient: geminiMock as never,
    });

    const res = await router.generateText({ systemPrompt: 'sys', userPrompt: 'usr' });
    expect(res.provider).toBe('gemini-text');
    expect(res.text).toBe('Gemini fallback output');
    expect(res.attemptCount).toBe(4);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(geminiMock.models.generateContent).toHaveBeenCalledTimes(1);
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
      config: makeConfig({ tokenRouterBaseUrl: undefined, tokenRouterApiKey: undefined }),
      fetchFn: fetchMock,
      ...routerBase(),
    });

    const res = await router.generateText({ systemPrompt: 'sys', userPrompt: 'usr' });
    expect(res.provider).toBe('nvidia-fallback');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('integrate.api.nvidia.com');
  });

  it('enforces global MAX_LLM_CALLS_PER_RUN cap', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 }),
    );
    const router = new LlmRouter({
      config: makeConfig({ maxLlmCallsPerRun: 1 }),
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
      config: makeConfig(),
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

  it('circuit-breaks Tier B1 (tokenrouter) after HTTP 401 so subsequent calls skip it', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      // Call 1: NVIDIA primary 500 -> TokenRouter 401 -> NIM fallback 200
      .mockResolvedValueOnce(new Response('err', { status: 500 }))
      .mockResolvedValueOnce(new Response('Invalid API Key', { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'nim ok 1' } }] }), { status: 200 }),
      )
      // Call 2: NVIDIA primary 500 -> TokenRouter SKIPPED -> NIM fallback 200
      .mockResolvedValueOnce(new Response('err', { status: 500 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'nim ok 2' } }] }), { status: 200 }),
      );

    const router = new LlmRouter({
      config: makeConfig(),
      fetchFn: fetchMock,
      ...routerBase(),
    });

    const r1 = await router.generateText({ systemPrompt: 's', userPrompt: 'u' });
    expect(r1.provider).toBe('nvidia-fallback');
    expect(router.isTokenRouterDisabled()).toBe(true);

    const r2 = await router.generateText({ systemPrompt: 's', userPrompt: 'u' });
    expect(r2.provider).toBe('nvidia-fallback');
    expect(fetchMock).toHaveBeenCalledTimes(5);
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
      config: makeConfig({ tokenRouterBaseUrl: undefined, tokenRouterApiKey: undefined }),
      fetchFn: fetchMock,
      ...routerBase(),
      timeoutMs: 80,
    });

    const res = await router.generateText({ systemPrompt: 's', userPrompt: 'u' });
    expect(res.provider).toBe('nvidia-fallback');
    expect(res.text).toBe('fallback after timeout');
  });
});
