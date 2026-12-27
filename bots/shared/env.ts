import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerSecret } from './logger.js';

let envLoaded = false;

export function getRepoRoot(): string {
  const currentFile = fileURLToPath(import.meta.url);
  return path.resolve(path.dirname(currentFile), '..', '..');
}

export function loadDotEnv(repoRoot: string = getRepoRoot()): void {
  if (envLoaded) return;
  envLoaded = true;

  const envFile = path.join(repoRoot, '.env');
  if (!fs.existsSync(envFile)) return;

  const raw = fs.readFileSync(envFile, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export type GeminiVertexMode = 'auto' | 'true' | 'false';
export type ThinkingKwargsMode = 'auto' | 'true' | 'false';

export interface RuntimeConfig {
  nvidiaApiKey?: string;
  nvidiaBaseUrl: string;
  nvidiaPrimaryModel: string;
  nvidiaFallbackModel: string;
  nvidiaVisionModel: string;
  nvidiaEnableThinking: ThinkingKwargsMode;
  groqApiKey?: string;
  groqBaseUrl: string;
  groqModel: string;
  tokenRouterBaseUrl?: string;
  tokenRouterApiKey?: string;
  tokenRouterModel: string;
  deepseekApiKey?: string;
  deepseekBaseUrl?: string;
  deepseekModel: string;
  geminiApiKey?: string;
  geminiTextPrimary?: string;
  geminiTextModel: string;
  geminiVisionModel: string;
  geminiVisionPrimary: string;
  geminiVisionFallback?: string;
  geminiUseVertex: GeminiVertexMode;
  llmTimeoutMs: number;
  visionTimeoutMs: number;
  nvidiaRpmLimit: number;
  maxLlmCallsPerRun: number;
  maxRetriesPerItem: number;
  cooldownFilePath?: string;
  githubToken?: string;
  githubRepository?: string;
  liveRegistryUrl?: string;
  skipVisionIfNoKey: boolean;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseTriMode(raw: string | undefined, fallback: 'auto' | 'true' | 'false'): 'auto' | 'true' | 'false' {
  const norm = raw?.trim().toLowerCase();
  if (norm === 'true' || norm === 'false' || norm === 'auto') return norm;
  return fallback;
}

export function loadRuntimeConfig(overrides: Partial<NodeJS.ProcessEnv> = {}): RuntimeConfig {
  loadDotEnv();
  const env: NodeJS.ProcessEnv = { ...process.env, ...overrides };

  const nvidiaApiKey = env.NVIDIA_API_KEY?.trim() || undefined;
  const groqApiKey = env.GROQ_API_KEY?.trim() || undefined;
  const tokenRouterApiKey = env.TOKENROUTER_API_KEY?.trim() || undefined;
  const deepseekApiKey = env.DEEPSEEK_API_KEY?.trim() || undefined;
  const geminiApiKey = env.GEMINI_API_KEY?.trim() || undefined;
  const githubToken = env.GITHUB_TOKEN?.trim() || env.GITHUB_PAT?.trim() || undefined;

  registerSecret(nvidiaApiKey);
  registerSecret(groqApiKey);
  registerSecret(tokenRouterApiKey);
  registerSecret(deepseekApiKey);
  registerSecret(geminiApiKey);
  registerSecret(githubToken);

  return {
    nvidiaApiKey,
    nvidiaBaseUrl: (env.NVIDIA_BASE_URL?.trim() || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, ''),
    nvidiaPrimaryModel: env.NVIDIA_PRIMARY_MODEL?.trim() || 'nvidia/nemotron-3.5-lightning-30b-a3b',
    nvidiaFallbackModel: env.NVIDIA_FALLBACK_MODEL?.trim() || 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    nvidiaVisionModel: env.NVIDIA_VISION_MODEL?.trim() || 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    nvidiaEnableThinking: parseTriMode(env.NVIDIA_ENABLE_THINKING, 'auto'),
    groqApiKey,
    groqBaseUrl: (env.GROQ_BASE_URL?.trim() || 'https://api.groq.com/openai/v1').replace(/\/+$/, ''),
    groqModel: env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b',
    tokenRouterBaseUrl: env.TOKENROUTER_BASE_URL?.trim().replace(/\/+$/, '') || undefined,
    tokenRouterApiKey,
    tokenRouterModel: env.TOKENROUTER_MODEL?.trim() || 'openai/gpt-oss-120b',
    deepseekApiKey,
    deepseekBaseUrl: env.DEEPSEEK_BASE_URL?.trim().replace(/\/+$/, '') || (deepseekApiKey ? 'https://api.deepseek.com/v1' : undefined),
    deepseekModel: env.DEEPSEEK_MODEL?.trim() || 'deepseek-chat',
    geminiApiKey,
    geminiTextPrimary: env.GEMINI_TEXT_PRIMARY?.trim() || 'gemini-3-flash-preview',
    geminiTextModel: env.GEMINI_TEXT_MODEL?.trim() || 'gemini-3.5-flash-lite',
    geminiVisionModel: env.GEMINI_VISION_MODEL?.trim() || 'gemini-3.5-flash-lite',
    geminiVisionPrimary:
      env.GEMINI_VISION_PRIMARY?.trim() ||
      env.GEMINI_VISION_MODEL?.trim() ||
      'gemini-3.5-flash-lite',
    geminiVisionFallback: env.GEMINI_VISION_FALLBACK?.trim() || undefined,
    geminiUseVertex: parseTriMode(env.GEMINI_USE_VERTEX, 'false'),
    llmTimeoutMs: parsePositiveInt(env.LLM_TIMEOUT_MS, 45_000),
    visionTimeoutMs: parsePositiveInt(env.VISION_TIMEOUT_MS, 45_000),
    nvidiaRpmLimit: Math.min(parsePositiveInt(env.NVIDIA_RPM_LIMIT, 12), 12),
    maxLlmCallsPerRun: parsePositiveInt(env.MAX_LLM_CALLS_PER_RUN, 25),
    maxRetriesPerItem: Math.min(parsePositiveInt(env.MAX_RETRIES_PER_ITEM, 2), 2),
    cooldownFilePath: env.COOLDOWN_LEDGER_PATH?.trim() || undefined,
    githubToken,
    githubRepository: env.GITHUB_REPOSITORY?.trim() || undefined,
    liveRegistryUrl: env.LIVE_REGISTRY_URL?.trim() || undefined,
    skipVisionIfNoKey: env.SKIP_VISION_IF_NO_KEY === 'true' || env.SKIP_VISION_IF_NO_KEY === '1',
  };
}
