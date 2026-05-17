import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { signToken, hashToken } from '../auth/tokenManager';
import {
  createUserConnection,
  listUserConnections,
} from '../storage/userConnections';

const resolver = new Resolver();
const TOKEN_TTL_MS = 30 * 24 * 3_600_000;

resolver.define('listConnections', async () => {
  return await listUserConnections();
});

resolver.define('searchJiraUsers', async ({ payload }) => {
  const q = encodeURIComponent((payload as { query?: string }).query ?? '');
  const res = await api
    .asApp()
    .requestJira(route`/rest/api/3/user/search?query=${q}&maxResults=10`);
  return await res.json();
});

resolver.define('connectUser', async ({ payload, context }) => {
  const { atlassianId, displayName, email } = payload as {
    atlassianId: string;
    displayName: string;
    email: string;
  };
  const installationId =
    (context as { installContext?: string }).installContext?.replace(
      'ari:cloud:jira::site/',
      ''
    ) ?? 'unknown';
  const SECRET = process.env.MCP_TOKEN_SECRET ?? 'unset-secret-fail-closed';

  const expiry = Date.now() + TOKEN_TTL_MS;
  const token = signToken(
    { userId: atlassianId, installationId, plan: 'free', expiry },
    SECRET
  );
  const tokenHash = hashToken(token);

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
