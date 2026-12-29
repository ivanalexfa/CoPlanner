const WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const MAX_ATTEMPTS = 10;
const MAX_ENTRIES = 10_000;

interface RateLimitBucket {
  attempts: number[];
}

const buckets = new Map<string, RateLimitBucket>();

function pruneBucket(key: string, now: number): number[] {
  const bucket = buckets.get(key);
  if (!bucket) return [];
  const cutoff = now - WINDOW_MS;
  const fresh = bucket.attempts.filter((ts) => ts > cutoff);
  if (fresh.length === 0) {
    buckets.delete(key);
    return [];
  }
  bucket.attempts = fresh;
  return fresh;
}

function pruneOverflow(now: number): void {
  if (buckets.size < MAX_ENTRIES) return;
  for (const key of buckets.keys()) {
    pruneBucket(key, now);
  }
  if (buckets.size >= MAX_ENTRIES) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey !== undefined) {
      buckets.delete(oldestKey);
    }
  }
}

export function checkLoginRateLimit(
  ip: string,
  email: string,
  now = Date.now()
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  const keys = [`ip:${ip}`, `email:${email}`];
  let maxRetryMs = 0;

  for (const key of keys) {
    const attempts = pruneBucket(key, now);
    if (attempts.length >= MAX_ATTEMPTS) {
      const oldest = attempts[0];
      const retryMs = Math.max(1000, oldest + WINDOW_MS - now);
      if (retryMs > maxRetryMs) {
        maxRetryMs = retryMs;
      }
    }
  }

  if (maxRetryMs > 0) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(maxRetryMs / 1000),
    };
  }
  return { allowed: true };
}

export function recordLoginFailure(
  ip: string,
  email: string,
  now = Date.now()
): void {
  pruneOverflow(now);
  for (const key of [`ip:${ip}`, `email:${email}`]) {
    const attempts = pruneBucket(key, now);
    attempts.push(now);
    buckets.set(key, { attempts });
  }
}

export function clearLoginFailures(ip: string, email: string): void {
  buckets.delete(`ip:${ip}`);
  buckets.delete(`email:${email}`);
}

export function resetLoginRateLimiter(): void {
  buckets.clear();
}
