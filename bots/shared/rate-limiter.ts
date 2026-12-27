export interface RateLimiterOptions {
  /** Maximum requests allowed per 60-second rolling window (default 12 RPM). */
  rpm: number;
  /** Minimum random jitter delay in ms between acquired tokens (default 1500ms). */
  minJitterMs?: number;
  /** Maximum random jitter delay in ms between acquired tokens (default 3000ms). */
  maxJitterMs?: number;
  /** Injectable clock for deterministic testing. */
  now?: () => number;
  /** Injectable sleep for deterministic testing. */
  sleep?: (ms: number) => Promise<void>;
  /** Injectable RNG in [0, 1) for deterministic testing. */
  random?: () => number;
}

export function parseRetryAfterMs(headerValue: string | null | undefined, nowMs = Date.now()): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!trimmed) return null;

  const numericSeconds = Number(trimmed);
  if (Number.isFinite(numericSeconds) && numericSeconds >= 0) {
    return Math.ceil(numericSeconds * 1000);
  }

  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    return Math.max(0, parsedDate - nowMs);
  }

  return null;
}

export class TokenBucketRateLimiter {
  private readonly capacity: number;
  private readonly refillPerMs: number;
  private readonly minJitterMs: number;
  private readonly maxJitterMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;

  private tokens: number;
  private lastRefillMs: number;
  private cooldownUntilMs = 0;
  private lastAcquireMs = 0;
  private queue: Promise<void> = Promise.resolve();

  constructor(options: RateLimiterOptions) {
    if (!Number.isFinite(options.rpm) || options.rpm <= 0) {
      throw new Error(`Invalid rpm limit: ${options.rpm}`);
    }
    this.capacity = options.rpm;
    this.refillPerMs = options.rpm / 60_000;
    this.minJitterMs = Math.max(0, options.minJitterMs ?? 1500);
    this.maxJitterMs = Math.max(this.minJitterMs, options.maxJitterMs ?? 3000);
    this.now = options.now ?? (() => Date.now());
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.random = options.random ?? Math.random;

    this.tokens = this.capacity;
    this.lastRefillMs = this.now();
  }

  public notifyRetryAfter(headerValue: string | null | undefined, fallbackMs = 5_000): number {
    const nowMs = this.now();
    const waitMs = parseRetryAfterMs(headerValue, nowMs) ?? fallbackMs;
    const until = nowMs + waitMs;
    if (until > this.cooldownUntilMs) {
      this.cooldownUntilMs = until;
    }
    return waitMs;
  }

  public getAvailableTokens(): number {
    this.refill();
    return this.tokens;
  }

  public async acquire(): Promise<void> {
    let release!: () => void;
    const previous = this.queue;
    this.queue = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous;
    try {
      await this.acquireSerial();
    } finally {
      release();
    }
  }

  private refill(): void {
    const current = this.now();
    const elapsed = Math.max(0, current - this.lastRefillMs);
    if (elapsed > 0) {
      this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerMs);
      this.lastRefillMs = current;
    }
  }

  private computeJitterMs(): number {
    if (this.maxJitterMs <= 0) return 0;
    return Math.round(this.minJitterMs + this.random() * (this.maxJitterMs - this.minJitterMs));
  }

  private async acquireSerial(): Promise<void> {
    while (true) {
      const current = this.now();
      if (this.cooldownUntilMs > current) {
        await this.sleep(this.cooldownUntilMs - current);
        continue;
      }

      if (this.lastAcquireMs > 0) {
        const minSpacing = this.computeJitterMs();
        const sinceLast = current - this.lastAcquireMs;
        if (sinceLast < minSpacing) {
          await this.sleep(minSpacing - sinceLast);
          continue;
        }
      }

      this.refill();
      if (this.tokens >= 1) {
        this.tokens -= 1;
        this.lastAcquireMs = this.now();
        return;
      }

      const missing = 1 - this.tokens;
      const waitMs = Math.max(50, Math.ceil(missing / this.refillPerMs));
      await this.sleep(waitMs);
    }
  }
}
