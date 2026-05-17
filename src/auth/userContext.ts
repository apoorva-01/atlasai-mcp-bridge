import { kvs } from '@forge/kvs';
import { verifyToken, hashToken } from './tokenManager';
import { getCachedPlan, PlanTier } from '../billing/planCache';
import { findUserConnectionByAtlassianId } from '../storage/userConnections';

export interface UserContext {
  id: string;
  installationId: string;
  plan: PlanTier;
  teamId: string | null;
}

export async function resolveUserFromToken(
  token: string,
  secret: string
): Promise<UserContext | null> {
  const payload = verifyToken(token, secret);
  if (!payload) return null;

  const record = await kvs.get<{ active: boolean }>(`user_token:${hashToken(token)}`);
  if (!record || !record.active) return null;

  // Prefer the installation's current plan over the token's frozen plan.
  // Why: token has a 30-day TTL; upgrades/downgrades must take effect immediately.
  const installationPlan = await getCachedPlan(payload.installationId);

  const conn = await findUserConnectionByAtlassianId(payload.userId);
  const teamId = conn?.team_id ?? null;

  return {
    id: payload.userId,
    installationId: payload.installationId,
    plan: installationPlan ?? payload.plan,
    teamId,
  };
}
