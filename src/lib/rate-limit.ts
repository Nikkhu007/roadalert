interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): RateLimitResult {
  const cutoff = now - windowMs;
  const existing = buckets.get(key) ?? { timestamps: [] };
  const active = existing.timestamps.filter((t) => t > cutoff);

  if (active.length >= limit) {
    const oldest = active[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, { timestamps: active });
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  active.push(now);
  buckets.set(key, { timestamps: active });

  // Opportunistic cleanup so memory never grows unbounded
  if (buckets.size > 5000) {
    for (const [k, b] of buckets.entries()) {
      const kept = b.timestamps.filter((t) => t > cutoff);
      if (kept.length === 0) {
        buckets.delete(k);
      } else {
        buckets.set(k, { timestamps: kept });
      }
    }
  }

  return { allowed: true, remaining: Math.max(0, limit - active.length), retryAfterSec: 0 };
}

export function resetRateLimitsForTest(): void {
  buckets.clear();
}
