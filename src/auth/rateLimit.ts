export type RateLimitResult =
  | { ok: true; remaining: number }
  | { ok: false; retryAfterSec: number };

type Bucket = {
  failures: number[];
  lockedUntil: number;
};

/**
 * In-memory PIN attempt limiter keyed by client IP.
 * Clubhouse-grade: failed attempts only; successes clear the window.
 */
export class PinRateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly maxFailures: number,
    private readonly windowMs: number,
    private readonly lockoutMs: number,
  ) {}

  check(key: string, now = Date.now()): RateLimitResult {
    this.prune(key, now);
    const bucket = this.buckets.get(key);
    if (bucket && bucket.lockedUntil > now) {
      return {
        ok: false,
        retryAfterSec: Math.max(1, Math.ceil((bucket.lockedUntil - now) / 1000)),
      };
    }
    const failures = bucket?.failures.length ?? 0;
    return {
      ok: true,
      remaining: Math.max(0, this.maxFailures - failures),
    };
  }

  recordFailure(key: string, now = Date.now()): RateLimitResult {
    this.prune(key, now);
    const bucket = this.buckets.get(key) ?? { failures: [], lockedUntil: 0 };
    bucket.failures.push(now);
    if (bucket.failures.length >= this.maxFailures) {
      bucket.lockedUntil = now + this.lockoutMs;
      bucket.failures = [];
    }
    this.buckets.set(key, bucket);
    if (bucket.lockedUntil > now) {
      return {
        ok: false,
        retryAfterSec: Math.max(1, Math.ceil((bucket.lockedUntil - now) / 1000)),
      };
    }
    return {
      ok: true,
      remaining: Math.max(0, this.maxFailures - bucket.failures.length),
    };
  }

  recordSuccess(key: string): void {
    this.buckets.delete(key);
  }

  private prune(key: string, now: number): void {
    const bucket = this.buckets.get(key);
    if (!bucket) return;
    bucket.failures = bucket.failures.filter((t) => now - t < this.windowMs);
    if (bucket.lockedUntil <= now && bucket.failures.length === 0) {
      this.buckets.delete(key);
    } else {
      this.buckets.set(key, bucket);
    }
  }
}
