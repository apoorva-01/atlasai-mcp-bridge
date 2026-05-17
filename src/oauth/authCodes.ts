import { kvs } from '@forge/kvs';
import { randomBytes } from 'crypto';

export interface AuthCodeRecord {
  clientId: string;
  userId: string;
  installationId: string;
  scopes: string[];
  redirectUri: string;
  pkceChallenge: string;
  pkceMethod: 'S256';
  createdAt: number;
}

const CODE_TTL_SECONDS = 60;

export async function mintAuthCode(
  partial: Omit<AuthCodeRecord, 'createdAt'>,
): Promise<string> {
  const code = randomBytes(32).toString('hex');
  const record: AuthCodeRecord = { ...partial, createdAt: Date.now() };
  await kvs.set(`oauth_code:${code}`, record, {
    ttl: { value: CODE_TTL_SECONDS, unit: 'SECONDS' },
  });
  return code;
}

export async function consumeAuthCode(code: string): Promise<AuthCodeRecord | null> {
  const key = `oauth_code:${code}`;
  const record = await kvs.get<AuthCodeRecord>(key);
  if (!record) return null;
  await kvs.delete(key);
  return record;
}
