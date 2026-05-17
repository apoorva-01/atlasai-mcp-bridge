import { kvs } from '@forge/kvs';
import { verifyToken, hashToken } from './tokenManager';
import { getCachedPlan, PlanTier } from '../billing/planCache';
import { findUserConnectionByAtlassianId } from '../storage/userConnections';
import { findByAccessToken } from '../storage/oauthTokens';

export interface UserContext {
  id: string;
  installationId: string;
  plan: PlanTier;
  teamId: string | null;
  scopes: string[] | null; // null = personal token (no scope filter)
}

export async function resolveUserFromToken(
  token: string,
  secret: string,
): Promise<UserContext | null> {
  const payload = verifyToken(token, secret);
  if (!payload) return null;

  const record = await kvs.get<{ active: boolean }>(`user_token:${hashToken(token)}`);
  if (!record || !record.active) return null;

  const installationPlan = await getCachedPlan(payload.installationId);
  const conn = await findUserConnectionByAtlassianId(payload.userId);

  return {
    id: payload.userId,
    installationId: payload.installationId,
    plan: installationPlan ?? payload.plan,
    teamId: conn?.team_id ?? null,
    scopes: null,
  };
}

export async function resolveUserFromOAuth(token: string): Promise<UserContext | null> {
  const row = await findByAccessToken(token);
  if (!row) return null;

  const installationPlan = await getCachedPlan(row.installation_id);
  const conn = await findUserConnectionByAtlassianId(row.user_id);

  return {
    id: row.user_id,
    installationId: row.installation_id,
    plan: installationPlan ?? 'free',
    teamId: conn?.team_id ?? null,
    scopes: JSON.parse(row.scopes_json),
  };
}
