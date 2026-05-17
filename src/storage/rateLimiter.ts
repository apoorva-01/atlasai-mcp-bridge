import { kvs } from '@forge/kvs';

export const LIMITS: Record<string, number> = {
  free: 100,
  standard: 1000,
  pro: Infinity,
  enterprise: Infinity
};

export async function checkRateLimit(userId: string, plan: string): Promise<boolean> {
  const limit = LIMITS[plan] ?? LIMITS.free;
  if (limit === Infinity) return true;

  const hourBucket = Math.floor(Date.now() / 3_600_000);
  const key = `rate_limit:${userId}:${hourBucket}`;
  const current = (await kvs.get<number>(key)) ?? 0;

  if (current >= limit) return false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await kvs.set(key, current + 1, { ttlSeconds: 3600 } as any);
  return true;
}
