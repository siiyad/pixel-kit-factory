import { describe, expect, it } from 'vitest';
import { TokenBucketRateLimiter, parseRetryAfterMs } from '../bots/shared/rate-limiter.js';

describe('rate-limiter', () => {
  it('enforces jitter spacing between consecutive calls', async () => {
    let clock = 1_000;
    const sleeps: number[] = [];

    const limiter = new TokenBucketRateLimiter({
      rpm: 12,
      minJitterMs: 1500,
      maxJitterMs: 3000,
      now: () => clock,
      random: () => 0.5, // Deterministic 2250ms jitter
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
    });

    await limiter.acquire();
    await limiter.acquire();
    await limiter.acquire();

    expect(sleeps).toEqual([2250, 2250]);
  });

  it('throttles when token bucket empties below 12 RPM capacity', async () => {
    let clock = 0;
    const sleeps: number[] = [];

    const limiter = new TokenBucketRateLimiter({
      rpm: 2, // 1 token every 30s
      minJitterMs: 0,
      maxJitterMs: 0,
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
    });

    await limiter.acquire(); // tokens: 1
    await limiter.acquire(); // tokens: 0
    await limiter.acquire(); // must wait 30_000ms for refill

    expect(sleeps.length).toBe(1);
    expect(sleeps[0]).toBeGreaterThanOrEqual(29_950);
  });

  it('respects Retry-After cooldown notifications', async () => {
    let clock = 10_000;
    const sleeps: number[] = [];

    const limiter = new TokenBucketRateLimiter({
      rpm: 12,
      minJitterMs: 0,
      maxJitterMs: 0,
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
    });

    const waited = limiter.notifyRetryAfter('7');
    expect(waited).toBe(7000);
    await limiter.acquire();
    expect(sleeps).toEqual([7000]);
  });

  it('parses integer seconds and HTTP dates in Retry-After', () => {
    expect(parseRetryAfterMs('12', 1000)).toBe(12_000);
    const future = new Date(60_000).toUTCString();
    expect(parseRetryAfterMs(future, 10_000)).toBe(50_000);
    expect(parseRetryAfterMs(null)).toBeNull();
  });
});
