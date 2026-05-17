import { kvs } from '@forge/kvs';

export const LIMITS: Record<string, number> = {
  free: 100,
  standard: 1000,
  pro: Infinity,
  enterprise: Infinity
};

export interface RateLimitResult {
  allowed: boolean;
  retryAfter?: number; // seconds until the current hour bucket rolls over
}

export async function checkRateLimit(userId: string, plan: string): Promise<RateLimitResult> {
  const limit = LIMITS[plan] ?? LIMITS.free;
  if (limit === Infinity) return { allowed: true };

  const now = Date.now();
  const hourBucket = Math.floor(now / 3_600_000);
  const key = `rate_limit:${userId}:${hourBucket}`;
  const current = (await kvs.get<number>(key)) ?? 0;

  if (current >= limit) {
    const retryAfter = Math.ceil((((hourBucket + 1) * 3_600_000) - now) / 1000);
    return { allowed: false, retryAfter };
  }

  // Non-atomic get-then-set; under burst load two concurrent reads may both write N+1.
  // Acceptable drift: under-counts, never over-counts — favors the user, not us.
  await kvs.set(key, current + 1, { ttl: { value: 3600, unit: 'SECONDS' } });
  return { allowed: true };
}
