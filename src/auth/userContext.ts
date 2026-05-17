import { kvs } from '@forge/kvs';
import { verifyToken, hashToken } from './tokenManager';

export interface UserContext {
  id: string;
  installationId: string;
  plan: 'free' | 'standard' | 'pro' | 'enterprise';
}

export async function resolveUserFromToken(
  token: string,
  secret: string
): Promise<UserContext | null> {
  const payload = verifyToken(token, secret);
  if (!payload) return null;

  const record = await kvs.get<{ active: boolean }>(`user_token:${hashToken(token)}`);
  if (!record || !record.active) return null;

  return {
    id: payload.userId,
    installationId: payload.installationId,
    plan: payload.plan
  };
}
