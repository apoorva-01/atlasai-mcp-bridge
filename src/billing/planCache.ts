import { kvs } from '@forge/kvs';

export type PlanTier = 'free' | 'standard' | 'pro' | 'enterprise';
const VALID: PlanTier[] = ['free', 'standard', 'pro', 'enterprise'];

export const PLAN_CACHE_TTL_SECONDS = 6 * 3600;

export async function getCachedPlan(installationId: string): Promise<PlanTier | null> {
  const v = await kvs.get<{ plan: string }>(`plan:${installationId}`);
  if (!v || typeof v.plan !== 'string') return null;
  return (VALID as string[]).includes(v.plan) ? (v.plan as PlanTier) : null;
}

export async function setCachedPlan(installationId: string, plan: PlanTier): Promise<void> {
  await kvs.set(`plan:${installationId}`, { plan }, {
    ttl: { value: PLAN_CACHE_TTL_SECONDS, unit: 'SECONDS' },
  });
}
