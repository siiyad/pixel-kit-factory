import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CooldownLedger, MAX_COOLDOWN_MS, MIN_COOLDOWN_MS } from '../bots/shared/cooldown-ledger.js';
import { LlmRouter } from '../bots/shared/llm-router.js';
import { TokenBucketRateLimiter } from '../bots/shared/rate-limiter.js';
import type { RuntimeConfig } from '../bots/shared/env.js';

const tempDirs: string[] = [];

function createTempLedgerPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-cooldown-'));
  tempDirs.push(dir);
  return path.join(dir, 'cooldowns.json');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('cooldown-ledger', () => {
  it('persists 429/503/timeout cooldowns clamped to 5–15 min and clears on success', () => {
    let now = Date.UTC(2026, 0, 1, 12, 0, 0);
    const filePath = createTempLedgerPath();
    const ledger = new CooldownLedger({ filePath, nowFn: () => now });

    expect(ledger.isCoolingDown('nvidia-primary')).toBe(false);

    const e1 = ledger.recordFailure('nvidia-primary', '503');
    expect(e1.cooldownMs).toBe(MIN_COOLDOWN_MS);
    expect(fs.existsSync(filePath)).toBe(true);
    expect(ledger.isCoolingDown('nvidia-primary')).toBe(true);

    // Reload from disk to prove persistence across runs
    const reloaded = new CooldownLedger({ filePath, nowFn: () => now });
    expect(reloaded.isCoolingDown('nvidia-primary')).toBe(true);

    const e2 = reloaded.recordFailure('nvidia-primary', '429');
    expect(e2.consecutiveFailures).toBe(2);
    expect(e2.cooldownMs).toBe(MAX_COOLDOWN_MS);

    // Advance past cooldown window
    now += MAX_COOLDOWN_MS + 1000;
    expect(reloaded.isCoolingDown('nvidia-primary')).toBe(false);

    // Recording failure then success clears cooldown entry
    reloaded.recordFailure('groq', '429');
    expect(reloaded.isCoolingDown('groq')).toBe(true);
    reloaded.recordSuccess('groq');
    expect(reloaded.isCoolingDown('groq')).toBe(false);
  });

  it('skips cooling-down providers inside LlmRouter and records cooldown on HTTP 429', async () => {
    const filePath = createTempLedgerPath();
    const ledger = new CooldownLedger({ filePath });
    const config: RuntimeConfig = {
      nvidiaApiKey: 'nvapi-test-key-1234567890',
      nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
      nvidiaPrimaryModel: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      nvidiaFallbackModel: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
      nvidiaVisionModel: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      nvidiaEnableThinking: 'auto',
      groqApiKey: 'gsk_test-key-1234567890',
      groqBaseUrl: 'https://api.groq.com/openai/v1',
      groqModel: 'openai/gpt-oss-120b',
      tokenRouterModel: 'openai/gpt-oss-120b',
      deepseekModel: 'deepseek-chat',
      geminiTextModel: 'gemini-3.5-flash-lite',
      geminiVisionModel: 'gemini-3.5-flash-lite',
      geminiVisionPrimary: 'gemini-3.5-flash-lite',
      geminiUseVertex: 'false',
      llmTimeoutMs: 5_000,
      visionTimeoutMs: 5_000,
      nvidiaRpmLimit: 12,
      maxLlmCallsPerRun: 10,
      maxRetriesPerItem: 2,
      skipVisionIfNoKey: false,
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      // Call 1: groq -> 429 (unparseable wait, enters cooldown), falls over to nvidia-primary -> 200
      .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'nvidia ok 1' } }] }), { status: 200 }),
      )
      // Call 2: groq is SKIPPED directly -> nvidia-primary -> 200
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: 'nvidia ok 2' } }] }), { status: 200 }),
      );

    const router = new LlmRouter({
      config,
      fetchFn: fetchMock,
      cooldownLedger: ledger,
      rateLimiter: new TokenBucketRateLimiter({ rpm: 120, minJitterMs: 0, maxJitterMs: 0 }),
    });

    const r1 = await router.generateText({ systemPrompt: 's', userPrompt: 'u', maxTokens: 4096 });
    expect(r1.provider).toBe('nvidia-primary');
    expect(ledger.isCoolingDown('groq')).toBe(true);

    const r2 = await router.generateText({ systemPrompt: 's', userPrompt: 'u', maxTokens: 4096 });
    expect(r2.provider).toBe('nvidia-primary');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
