import path from 'node:path';
import { getRepoRoot } from './env.js';
import { createLogger } from './logger.js';
import { readJsonFile, writeJsonAtomic } from './pipeline-helpers.js';

const logger = createLogger('cooldown-ledger');

export type CooldownReason = '429' | '503' | 'timeout' | 'rate-limit' | 'error';

export interface CooldownEntry {
  provider: string;
  reason: string;
  failedAt: string;
  cooldownUntil: string;
  cooldownMs: number;
  consecutiveFailures: number;
}

interface CooldownFilePayload {
  schemaVersion: 1;
  updatedAt: string;
  providers: Record<string, CooldownEntry>;
}

export const MIN_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes
export const DEFAULT_429_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes
export const MAX_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes

export interface CooldownLedgerOptions {
  filePath?: string;
  nowFn?: () => number;
  minCooldownMs?: number;
  maxCooldownMs?: number;
}

function clampCooldown(ms: number, minMs: number, maxMs: number): number {
  return Math.max(minMs, Math.min(maxMs, Math.round(ms)));
}

function parseRetryAfterMs(retryAfterHeader: string | null | undefined): number | null {
  if (!retryAfterHeader) return null;
  const trimmed = retryAfterHeader.trim();
  const numericSeconds = Number(trimmed);
  if (Number.isFinite(numericSeconds) && numericSeconds >= 0) {
    return numericSeconds * 1000;
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return null;
}

/**
 * Persists per-provider cooldown windows in `.tmp/cooldowns.json`.
 * One canonical key per provider slot — never supports multi-account key farming.
 */
export class CooldownLedger {
  public readonly filePath: string;
  private readonly nowFn: () => number;
  private readonly minCooldownMs: number;
  private readonly maxCooldownMs: number;

  constructor(options: CooldownLedgerOptions = {}) {
    this.filePath = options.filePath ?? path.join(getRepoRoot(), '.tmp', 'cooldowns.json');
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.minCooldownMs = options.minCooldownMs ?? MIN_COOLDOWN_MS;
    this.maxCooldownMs = options.maxCooldownMs ?? MAX_COOLDOWN_MS;
  }

  private load(): CooldownFilePayload {
    const fallback: CooldownFilePayload = {
      schemaVersion: 1,
      updatedAt: new Date(this.nowFn()).toISOString(),
      providers: {},
    };
    try {
      const parsed = readJsonFile<Partial<CooldownFilePayload>>(this.filePath, fallback);
      if (!parsed || typeof parsed !== 'object' || !parsed.providers || typeof parsed.providers !== 'object') {
        return fallback;
      }
      return {
        schemaVersion: 1,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : fallback.updatedAt,
        providers: { ...parsed.providers },
      };
    } catch {
      return fallback;
    }
  }

  private save(data: CooldownFilePayload): void {
    data.updatedAt = new Date(this.nowFn()).toISOString();
    writeJsonAtomic(this.filePath, data);
  }

  private normalizeProviderKey(providerKey: string): string {
    return providerKey.trim().toLowerCase();
  }

  public getEntry(providerKey: string): CooldownEntry | null {
    const key = this.normalizeProviderKey(providerKey);
    const data = this.load();
    return data.providers[key] ?? null;
  }

  public getRemainingMs(providerKey: string): number {
    const entry = this.getEntry(providerKey);
    if (!entry) return 0;
    const until = Date.parse(entry.cooldownUntil);
    if (!Number.isFinite(until)) return 0;
    return Math.max(0, until - this.nowFn());
  }

  public isCoolingDown(providerKey: string): boolean {
    return this.getRemainingMs(providerKey) > 0;
  }

  public recordFailure(
    providerKey: string,
    reason: CooldownReason | string,
    options?: { retryAfterHeader?: string | null; customDurationMs?: number },
  ): CooldownEntry {
    const key = this.normalizeProviderKey(providerKey);
    const data = this.load();
    const prev = data.providers[key];
    const now = this.nowFn();
    const consecutiveFailures = (prev?.consecutiveFailures ?? 0) + 1;

    let rawDuration: number;
    if (options?.customDurationMs !== undefined) {
      rawDuration = options.customDurationMs;
    } else {
      const retryAfterMs = parseRetryAfterMs(options?.retryAfterHeader);
      if (retryAfterMs !== null) {
        rawDuration = retryAfterMs;
      } else if (reason === '429' || reason === 'rate-limit') {
        rawDuration = DEFAULT_429_COOLDOWN_MS + (consecutiveFailures - 1) * 5 * 60 * 1000;
      } else {
        // 503 / timeout: 5m -> 10m -> 15m
        rawDuration = this.minCooldownMs * consecutiveFailures;
      }
    }

    const cooldownMs = clampCooldown(rawDuration, this.minCooldownMs, this.maxCooldownMs);
    const entry: CooldownEntry = {
      provider: key,
      reason: String(reason),
      failedAt: new Date(now).toISOString(),
      cooldownUntil: new Date(now + cooldownMs).toISOString(),
      cooldownMs,
      consecutiveFailures,
    };

    data.providers[key] = entry;
    this.save(data);
    logger.warn(
      `Provider "${key}" entered cooldown for ${Math.round(cooldownMs / 60000)}m (reason: ${entry.reason}, streak: ${consecutiveFailures})`,
    );
    return entry;
  }

  public recordSuccess(providerKey: string): void {
    const key = this.normalizeProviderKey(providerKey);
    const data = this.load();
    if (!data.providers[key]) return;
    delete data.providers[key];
    this.save(data);
  }

  public listActive(): Record<string, CooldownEntry> {
    const data = this.load();
    const now = this.nowFn();
    const active: Record<string, CooldownEntry> = {};
    for (const [key, entry] of Object.entries(data.providers)) {
      const until = Date.parse(entry.cooldownUntil);
      if (Number.isFinite(until) && until > now) {
        active[key] = entry;
      }
    }
    return active;
  }

  public clearAll(): void {
    this.save({
      schemaVersion: 1,
      updatedAt: new Date(this.nowFn()).toISOString(),
      providers: {},
    });
  }
}

export function isCooldownTriggerStatus(status: number | undefined): CooldownReason | null {
  if (status === 429) return '429';
  if (status === 503) return '503';
  return null;
}
