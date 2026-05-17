import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { signToken, hashToken } from '../auth/tokenManager';
import { getTokenSecret } from '../auth/getSecret';
import {
  createUserConnection,
  listPublicUserConnections,
  findUserConnectionByAtlassianId,
} from '../storage/userConnections';

const resolver = new Resolver();
const TOKEN_TTL_MS = 30 * 24 * 3_600_000;

resolver.define('listConnections', async () => {
  return await listPublicUserConnections();
});

resolver.define('searchJiraUsers', async ({ payload }) => {
  const q = String((payload as any)?.query ?? '').trim().slice(0, 100);
  if (q.length === 0) return [];
  const res = await api.asApp().requestJira(
    route`/rest/api/3/user/search?query=${encodeURIComponent(q)}&maxResults=10` as any
  );
  return await res.json();
});

resolver.define('connectUser', async ({ payload, context }) => {
  const { atlassianId, displayName, email } = payload as {
    atlassianId: string;
    displayName: string;
    email: string;
  };
  const ari = (context as any).installContext;
  if (typeof ari !== 'string' || !ari.startsWith('ari:cloud:jira::site/')) {
    throw new Error('Cannot resolve installation context — refusing to issue token');
  }
  const installationId = ari.replace('ari:cloud:jira::site/', '');
  const SECRET = getTokenSecret();

  const expiry = Date.now() + TOKEN_TTL_MS;
  const token = signToken(
    { userId: atlassianId, installationId, plan: 'free', expiry },
    SECRET
  );
  const tokenHash = hashToken(token);

  const existing = await findUserConnectionByAtlassianId(atlassianId);
  if (existing) {
    await kvs.delete(`user_token:${existing.token_hash}`);
  }

  await createUserConnection({
    atlassianId,
    displayName,
    email,
    tokenHash,
    tokenExpiry: expiry,
  });
  await kvs.set(
    `user_token:${tokenHash}`,
    { active: true },
    { ttl: { value: 30, unit: 'DAYS' } }
  );

  return { token, expiry };
});

export const handler = resolver.getDefinitions();
