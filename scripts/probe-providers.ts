import { GoogleGenAI } from '@google/genai';
import { loadRuntimeConfig } from '../bots/shared/env.js';
import { redactSecrets } from '../bots/shared/logger.js';

const HARD_TIMEOUT_MS = 15_000;
// Valid 1x1 PNG (transparent pixel) for live Vision endpoint verification
const ONE_PX_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

interface ProbeRow {
  provider: string;
  mode: string;
  status: string;
  modelId: string;
  latencyMs: string;
  notes?: string;
}

async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`Timed out after ${ms}ms`));
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function safeMsg(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return redactSecrets(raw).replace(/\s+/g, ' ').slice(0, 140);
}

async function fetchModelIds(baseUrl: string, apiKey: string): Promise<string[]> {
  return withTimeout(HARD_TIMEOUT_MS, async (signal) => {
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal,
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`HTTP ${res.status}: ${redactSecrets(txt).slice(0, 140)}`);
    }
    const json = (await res.json()) as { data?: Array<{ id?: string }> };
    return (json.data ?? []).map((m) => m.id ?? '').filter(Boolean);
  });
}

const PREFERRED_NVIDIA_CODERS = [
  'qwen/qwen4-35b-a3b',
  'moonshotai/kimi-k3.1-pro',
  'z-ai/glm-5.3-flash',
];

function scoreCoderModel(id: string): number {
  const lower = id.toLowerCase();
  if (/embed|rerank|guard|safety|whisper|audio|tts|ocr|parse|reward|translate|shield|neva|deplot|kosmos|paligemma|vila|pixtral|vision|vl\b|bge|e5-/.test(lower)) {
    return -1000;
  }
  if (lower === 'qwen/qwen4-35b-a3b') return 140;
  if (lower === 'moonshotai/kimi-k3.1-pro') return 135;
  if (lower === 'z-ai/glm-5.3-flash') return 130;
  let score = 0;
  if (/qwen.*coder.*480|qwen3.*coder/.test(lower)) score += 95;
  else if (/qwen.*coder|codestral|devstral|starcoder/.test(lower)) score += 88;
  if (/nemotron.*ultra/.test(lower)) score += 100;
  else if (/nemotron.*super/.test(lower)) score += 92;
  else if (/deepseek-v3|deepseek-r1|deepseek-chat/.test(lower)) score += 94;
  else if (/llama-3\.3-70b|llama-4-maverick|llama-4-scout/.test(lower)) score += 80;
  else if (/qwen3-235b|qwen2\.5-coder|qwen3/.test(lower)) score += 86;
  else if (/nemotron/.test(lower)) score += 72;
  else if (/gpt-oss-120b/.test(lower)) score += 82;
  else if (/kimi-k2|glm-4|minimax|mistral-large/.test(lower)) score += 78;
  if (/instruct|chat|coder|ultra|super|r1|v3/.test(lower)) score += 5;
  if (/nano|tiny|mini|1b|3b|4b|7b|8b|base\b/.test(lower)) score -= 25;
  return score;
}

function scoreVisionModel(id: string): number {
  const lower = id.toLowerCase();
  if (/embed|rerank|guard|safety|parse|ocr-only|reward|deplot|kosmos|pdf|riva/.test(lower)) {
    return -1000;
  }
  const isVlm = /vision|vl\b|-vl-|vlm|vila|multimodal|pixtral|gemma-3.*it|llama-4-maverick|llama-4-scout|nemotron.*nano.*vl|llama-3\.2.*vision|qwen2\.5-vl|qwen3-vl|phi-4-multimodal|kimi-vl|internvl/.test(lower);
  if (!isVlm) return -1000;

  let score = 50;
  if (/llama-3\.2-90b-vision/.test(lower)) score += 45;
  else if (/llama-4-maverick|qwen.*vl.*72b|qwen3.*vl/.test(lower)) score += 42;
  else if (/llama-3\.2-11b-vision/.test(lower)) score += 35;
  else if (/nemotron.*vl|phi-4-multimodal|gemma-3-27b/.test(lower)) score += 32;
  else if (/llama-4-scout|pixtral|vila/.test(lower)) score += 28;
  if (/instruct/.test(lower)) score += 5;
  return score;
}

async function pingChatModel(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  withThinkingKwargs: boolean;
  withImage?: boolean;
}): Promise<{ ok: boolean; status: number; latencyMs: number; error?: string }> {
  const start = Date.now();
  try {
    const content = params.withImage
      ? [
          { type: 'text', text: 'Reply with OK' },
          { type: 'image_url', image_url: { url: `data:image/png;base64,${ONE_PX_PNG_BASE64}` } },
        ]
      : 'Reply with OK';

    const body: Record<string, unknown> = {
      model: params.model,
      messages: [{ role: 'user', content }],
      max_tokens: 16,
      temperature: 0,
    };
    if (params.withThinkingKwargs) {
      body.chat_template_kwargs = { enable_thinking: true };
    }

    const res = await withTimeout(HARD_TIMEOUT_MS, async (signal) => {
      const r = await fetch(`${params.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify(body),
        signal,
      });
      return { ok: r.ok, status: r.status, text: await r.text() };
    });

    return {
      ok: res.ok,
      status: res.status,
      latencyMs: Date.now() - start,
      error: res.ok ? undefined : redactSecrets(res.text).replace(/\s+/g, ' ').slice(0, 120),
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      latencyMs: Date.now() - start,
      error: safeMsg(err),
    };
  }
}

async function probeNvidia(
  baseUrl: string,
  apiKey: string | undefined,
): Promise<{
  rows: ProbeRow[];
  verified: { primary?: string; fallback?: string; vision?: string; thinkingPrimary?: boolean };
}> {
  if (!apiKey) {
    return {
      rows: [{ provider: 'NVIDIA NIM', mode: 'API', status: 'SKIPPED', modelId: '-', latencyMs: '-', notes: 'NVIDIA_API_KEY empty' }],
      verified: {},
    };
  }

  let catalog: string[];
  try {
    catalog = await fetchModelIds(baseUrl, apiKey);
    console.log(`[bot:doctor] NVIDIA catalog returned ${catalog.length} models: ${catalog.join(', ')}`);
  } catch (err) {
    return {
      rows: [{ provider: 'NVIDIA NIM', mode: 'GET /models', status: 'FAIL', modelId: '-', latencyMs: '-', notes: safeMsg(err) }],
      verified: {},
    };
  }

  const prioritized = PREFERRED_NVIDIA_CODERS.filter((id) => catalog.includes(id));
  const rankedCoders = [...catalog]
    .map((id) => ({ id, score: scoreCoderModel(id) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.id);
  const coderCandidates = [...new Set([...prioritized, ...rankedCoders])].slice(0, 8);

  const visionCandidates = [...new Set([
    ...catalog
      .map((id) => ({ id, score: scoreVisionModel(id) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.id),
    ...catalog.filter((id) => /omni|vl\b|vision|multimodal/i.test(id)),
  ])].slice(0, 8);

  console.log(`[bot:doctor] Top NVIDIA coder candidates: ${coderCandidates.join(', ')}`);
  console.log(`[bot:doctor] Top NVIDIA vision candidates: ${visionCandidates.join(', ')}`);

  const rows: ProbeRow[] = [];
  const verified: { primary?: string; fallback?: string; vision?: string; thinkingPrimary?: boolean } = {};

  for (const model of coderCandidates) {
    if (verified.primary && verified.fallback) break;
    const ping = await pingChatModel({ baseUrl, apiKey, model, withThinkingKwargs: false });
    if (ping.ok) {
      if (!verified.primary) {
        // Test thinking kwargs support on primary
        const thinkPing = await pingChatModel({ baseUrl, apiKey, model, withThinkingKwargs: true });
        verified.primary = model;
        verified.thinkingPrimary = thinkPing.ok;
        rows.push({
          provider: 'NVIDIA NIM',
          mode: 'Primary Coder',
          status: 'HTTP 200 OK',
          modelId: model,
          latencyMs: `${ping.latencyMs}ms`,
          notes: thinkPing.ok ? 'thinking kwargs: YES' : `thinking kwargs: NO (${thinkPing.status})`,
        });
      } else if (!verified.fallback && model !== verified.primary) {
        verified.fallback = model;
        rows.push({
          provider: 'NVIDIA NIM',
          mode: 'Fallback Coder',
          status: 'HTTP 200 OK',
          modelId: model,
          latencyMs: `${ping.latencyMs}ms`,
        });
      }
    } else {
      console.log(`[bot:doctor] NVIDIA coder skip ${model} -> ${ping.status || 'ERR'} (${ping.error ?? 'failed'})`);
    }
  }

  for (const model of visionCandidates) {
    const ping = await pingChatModel({ baseUrl, apiKey, model, withThinkingKwargs: false, withImage: true });
    if (ping.ok) {
      verified.vision = model;
      rows.push({
        provider: 'NVIDIA NIM',
        mode: 'Vision Judge',
        status: 'HTTP 200 OK',
        modelId: model,
        latencyMs: `${ping.latencyMs}ms`,
        notes: '1x1 PNG verified',
      });
      break;
    } else {
      console.log(`[bot:doctor] NVIDIA vision skip ${model} -> ${ping.status || 'ERR'} (${ping.error ?? 'failed'})`);
    }
  }

  if (!verified.primary) {
    rows.push({ provider: 'NVIDIA NIM', mode: 'Primary Coder', status: 'FAIL', modelId: '-', latencyMs: '-', notes: 'No responsive coder model' });
  }
  if (!verified.vision) {
    rows.push({ provider: 'NVIDIA NIM', mode: 'Vision Judge', status: 'FAIL', modelId: '-', latencyMs: '-', notes: 'No responsive VLM model' });
  }

  return { rows, verified };
}

async function pingGeminiModel(params: {
  apiKey: string;
  vertexai: boolean;
  model: string;
  withImage?: boolean;
}): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const start = Date.now();
  try {
    const client = new GoogleGenAI(
      params.vertexai
        ? { vertexai: true, apiKey: params.apiKey }
        : { apiKey: params.apiKey, httpOptions: { apiVersion: 'v1beta' } },
    );
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      { text: 'Reply with OK' },
    ];
    if (params.withImage) {
      parts.push({ inlineData: { mimeType: 'image/png', data: ONE_PX_PNG_BASE64 } });
    }
    const text = await withTimeout(HARD_TIMEOUT_MS, async (signal) => {
      const resp = await client.models.generateContent({
        model: params.model,
        contents: [{ role: 'user', parts }],
        config: { maxOutputTokens: 16, temperature: 0, abortSignal: signal },
      });
      return resp.text?.trim() ?? '';
    });
    return { ok: text.length > 0, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: safeMsg(err) };
  }
}

async function probeGemini(apiKey: string | undefined): Promise<{
  rows: ProbeRow[];
  verified: { mode?: 'standard' | 'vertex'; textModel?: string; visionModel?: string };
}> {
  if (!apiKey) {
    return {
      rows: [{ provider: 'Gemini', mode: 'API', status: 'SKIPPED', modelId: '-', latencyMs: '-', notes: 'GEMINI_API_KEY empty' }],
      verified: {},
    };
  }

  const preferredCandidates = [
    'gemini-3-flash-preview',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.1-flash-lite-preview',
    'gemini-flash-latest',
    'gemini-2.5-pro',
  ];
  const candidateModels = [...preferredCandidates];

  // Try listing models on standard AI Studio endpoint if not AQ. key (still fast 15s cap)
  const modes: Array<{ name: 'standard' | 'vertex'; vertexai: boolean }> = apiKey.startsWith('AQ.')
    ? [
        { name: 'standard', vertexai: false },
        { name: 'vertex', vertexai: true },
      ]
    : [{ name: 'standard', vertexai: false }];

  const rows: ProbeRow[] = [];
  const verified: { mode?: 'standard' | 'vertex'; textModel?: string; visionModel?: string } = {};

  for (const mode of modes) {
    if (mode.name === 'standard') {
      try {
        const discovered = await withTimeout(HARD_TIMEOUT_MS, async (signal) => {
          const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
          const res = await fetch(url, { signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}: ${redactSecrets(await res.text()).slice(0, 120)}`);
          const data = (await res.json()) as {
            models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
          };
          return (data.models ?? [])
            .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
            .map((m) => (m.name ?? '').replace(/^models\//, ''))
            .filter((name) => /gemini/i.test(name) && !/embedding|imagen|veo|tts|audio|live|aqa/i.test(name));
        });
        console.log(`[bot:doctor] Gemini standard catalog (sample): ${discovered.slice(0, 12).join(', ')}`);
        for (const m of discovered) {
          if (/flash/i.test(m) && !candidateModels.includes(m)) candidateModels.push(m);
        }
      } catch (err) {
        console.log(`[bot:doctor] Gemini standard /models failed: ${safeMsg(err)}`);
      }
    }

    const ordered = [...new Set(candidateModels)].slice(0, 12);
    for (const model of ordered) {
      if (verified.textModel && verified.visionModel) break;
      const textPing = await pingGeminiModel({ apiKey, vertexai: mode.vertexai, model, withImage: false });
      if (textPing.ok) {
        if (!verified.textModel) {
          verified.mode = mode.name;
          verified.textModel = model;
          rows.push({
            provider: 'Gemini',
            mode: mode.name === 'vertex' ? 'Vertex Express (Text)' : 'AI Studio (Text)',
            status: 'HTTP 200 OK',
            modelId: model,
            latencyMs: `${textPing.latencyMs}ms`,
          });
        }
        const visionPing = await pingGeminiModel({ apiKey, vertexai: mode.vertexai, model, withImage: true });
        if (visionPing.ok && !verified.visionModel) {
          verified.visionModel = model;
          rows.push({
            provider: 'Gemini',
            mode: mode.name === 'vertex' ? 'Vertex Express (Vision)' : 'AI Studio (Vision)',
            status: 'HTTP 200 OK',
            modelId: model,
            latencyMs: `${visionPing.latencyMs}ms`,
            notes: '1x1 PNG verified',
          });
          break;
        }
      } else {
        console.log(`[bot:doctor] Gemini ${mode.name} skip ${model} -> ${textPing.error ?? 'failed'}`);
        // If auth/key error, don't burn through all 8 models in the same mode
        if (/API_KEY_INVALID|invalid|UNAUTHENTICATED|PERMISSION_DENIED|401|403/i.test(textPing.error ?? '')) {
          rows.push({
            provider: 'Gemini',
            mode: mode.name === 'vertex' ? 'Vertex Express' : 'AI Studio',
            status: 'AUTH FAIL',
            modelId: model,
            latencyMs: `${textPing.latencyMs}ms`,
            notes: textPing.error,
          });
          break;
        }
      }
    }
    if (verified.textModel) break;
  }

  if (!verified.textModel && !rows.some((r) => r.status === 'AUTH FAIL')) {
    rows.push({ provider: 'Gemini', mode: 'All Modes', status: 'FAIL', modelId: '-', latencyMs: '-', notes: 'No working Gemini model returned HTTP 200' });
  }

  return { rows, verified };
}

async function probeTokenRouter(
  baseUrl: string | undefined,
  apiKey: string | undefined,
): Promise<{ rows: ProbeRow[]; verifiedModel?: string }> {
  if (!apiKey || !baseUrl) {
    return {
      rows: [{ provider: 'TokenRouter/Groq', mode: 'Optional B1', status: 'SKIPPED (optional)', modelId: '-', latencyMs: '-' }],
    };
  }

  const start = Date.now();
  try {
    const models = await fetchModelIds(baseUrl, apiKey);
    const ranked = models
      .map((id) => ({ id, score: scoreCoderModel(id) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);
    const chosen = ranked[0]?.id ?? models[0];
    const ping = chosen
      ? await pingChatModel({ baseUrl, apiKey, model: chosen, withThinkingKwargs: false })
      : { ok: false, status: 0, latencyMs: 0, error: 'No models returned' };
    return {
      rows: [
        {
          provider: 'TokenRouter/Groq',
          mode: 'POST /chat',
          status: ping.ok ? 'HTTP 200 OK' : `HTTP ${ping.status || 'ERR'} FAIL`,
          modelId: chosen ?? '-',
          latencyMs: `${ping.latencyMs}ms`,
          notes: ping.ok ? `${models.length} models live` : (ping.error ?? 'chat failed'),
        },
      ],
      verifiedModel: ping.ok ? chosen : undefined,
    };
  } catch (err) {
    return {
      rows: [
        {
          provider: 'TokenRouter/Groq',
          mode: 'GET /models',
          status: 'FAIL',
          modelId: '-',
          latencyMs: `${Date.now() - start}ms`,
          notes: safeMsg(err),
        },
      ],
    };
  }
}

function printTable(rows: ProbeRow[]): void {
  const cols = ['Provider', 'Mode', 'Live Status', 'Verified Working Model ID', 'Latency ms', 'Notes'];
  const values = rows.map((r) => [r.provider, r.mode, r.status, r.modelId, r.latencyMs, r.notes ?? '']);
  const widths = cols.map((c, i) => Math.max(c.length, ...values.map((v) => (v[i] ?? '').length)));

  const fmt = (arr: string[]) => arr.map((v, i) => v.padEnd(widths[i] ?? 0)).join(' | ');
  const sep = widths.map((w) => '-'.repeat(w)).join('-+-');

  console.log('\n' + fmt(cols));
  console.log(sep);
  for (const row of values) {
    console.log(fmt(row));
  }
  console.log('');
}

async function main(): Promise<void> {
  const config = loadRuntimeConfig();
  console.log('[bot:doctor] Probing configured live providers (15s hard timeout per call)...');

  const nvidia = await probeNvidia(config.nvidiaBaseUrl, config.nvidiaApiKey);
  const gemini = await probeGemini(config.geminiApiKey);
  const tokenRouter = await probeTokenRouter(config.tokenRouterBaseUrl, config.tokenRouterApiKey);

  const allRows = [...nvidia.rows, ...gemini.rows, ...tokenRouter.rows];
  printTable(allRows);

  console.log('--- DOCTOR SUMMARY JSON ---');
  console.log(
    JSON.stringify(
      {
        nvidia: nvidia.verified,
        gemini: gemini.verified,
        tokenRouter: { verifiedModel: tokenRouter.verifiedModel ?? null },
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error('[bot:doctor] Fatal error:', safeMsg(err));
  process.exit(1);
});
