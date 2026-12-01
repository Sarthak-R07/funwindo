export interface RateLimitInput {
  key: string;
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  retryAfterSeconds: number;
}

type GlobalRateLimitStore = typeof globalThis & {
  __funwindoRateLimitBuckets?: Map<string, number[]>;
};

const globalStore = globalThis as GlobalRateLimitStore;

function getBuckets(): Map<string, number[]> {
  if (!globalStore.__funwindoRateLimitBuckets) {
    globalStore.__funwindoRateLimitBuckets = new Map<string, number[]>();
  }
  return globalStore.__funwindoRateLimitBuckets;
}

function pruneStaleBuckets(
  buckets: Map<string, number[]>,
  now: number,
  windowMs: number,
): void {
  if (buckets.size <= 2000) {
    return;
  }
  const cutoff = now - windowMs;
  for (const [bucketKey, timestamps] of buckets.entries()) {
    const latest = timestamps[timestamps.length - 1];
    if (!latest || latest <= cutoff) {
      buckets.delete(bucketKey);
    }
  }
}

/**
 * Sliding-window in-memory rate limiter for API routes.
 */
export function checkRateLimit(input: RateLimitInput): RateLimitResult {
  const { key, limit, windowMs } = input;
  const safeLimit = Math.max(1, Math.floor(limit));
  const safeWindowMs = Math.max(1000, Math.floor(windowMs));
  const now = Date.now();
  const windowStart = now - safeWindowMs;

  const buckets = getBuckets();
  pruneStaleBuckets(buckets, now, safeWindowMs);

  const existing = buckets.get(key) ?? [];
  const active = existing.filter((ts) => ts > windowStart);

  if (active.length >= safeLimit) {
    const oldest = active[0] ?? now;
    const resetAt = oldest + safeWindowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
    buckets.set(key, active);
    return {
      allowed: false,
      remaining: 0,
      resetAt,
      retryAfterSeconds,
    };
  }

  active.push(now);
  buckets.set(key, active);
  const oldest = active[0] ?? now;
  const resetAt = oldest + safeWindowMs;

  return {
    allowed: true,
    remaining: Math.max(0, safeLimit - active.length),
    resetAt,
    retryAfterSeconds: 0,
  };
}

/**
 * Clears all rate-limiter buckets (primarily for test isolation).
 */
export function resetRateLimiter(): void {
  getBuckets().clear();
}

/**
 * Extracts the best-effort client IP address from standard proxy headers.
 */
export function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor
      .split(",")
      .map((part) => part.trim())
      .find(Boolean);
    if (firstIp) {
      return firstIp;
    }
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) {
    return cfIp;
  }

  return "127.0.0.1";
}
