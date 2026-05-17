import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { signToken, hashToken } from '../auth/tokenManager';
import { getTokenSecret } from '../auth/getSecret';
import {
  createUserConnection,
  listPublicUserConnections,
  findUserConnectionByAtlassianId,
  deactivateUserConnection,
  ensureTables,
} from '../storage/userConnections';
import { getAuditStats } from '../storage/auditLog';
import { resolvePlanFromLicense, ForgeLicense } from '../billing/license';
import { setCachedPlan, getCachedPlan } from '../billing/planCache';

const resolver = new Resolver();
const TOKEN_TTL_MS = 30 * 24 * 3_600_000;

let tablesEnsured: Promise<void> | null = null;

async function requireAdmin(): Promise<void> {
  const res = await api.asUser().requestJira(
    route`/rest/api/3/mypermissions?permissions=ADMINISTER`
  );
  if (!res.ok) {
    throw new Error(`Admin permission check failed (HTTP ${res.status})`);
  }
  const data: any = await res.json();
  const have = data?.permissions?.ADMINISTER?.havePermission;
  if (have !== true) {
    throw new Error('Admin permission required');
  }
}

resolver.define('listConnections', async () => {
  if (!tablesEnsured) tablesEnsured = ensureTables();
  await tablesEnsured;
  await requireAdmin();
  return await listPublicUserConnections();
});

resolver.define('searchJiraUsers', async ({ payload }) => {
  await requireAdmin();
  const q = String((payload as any)?.query ?? '').trim().slice(0, 100);
  if (q.length === 0) return [];
  const res = await api.asApp().requestJira(
    route`/rest/api/3/user/search?query=${q}&maxResults=10` as any
  );
  return await res.json();
});

resolver.define('connectUser', async ({ payload, context }) => {
  await requireAdmin();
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

resolver.define('getDashboardStats', async () => {
  if (!tablesEnsured) tablesEnsured = ensureTables();
  await tablesEnsured;
  await requireAdmin();
  const [connections, stats] = await Promise.all([
    listPublicUserConnections(),
    getAuditStats(),
  ]);
  return {
    totalUsers: connections.length,
    ...stats,
  };
});

resolver.define('disconnectUser', async ({ payload }) => {
  if (!tablesEnsured) tablesEnsured = ensureTables();
  await tablesEnsured;
  await requireAdmin();
  const { atlassianId } = payload as { atlassianId: string };
  const existing = await findUserConnectionByAtlassianId(atlassianId);
  if (existing) {
    await kvs.delete(`user_token:${existing.token_hash}`);
  }
  await deactivateUserConnection(atlassianId);
  return { ok: true };
});

resolver.define('getLicenseStatus', async ({ context }) => {
  await requireAdmin();
  const license = (context as any).license as ForgeLicense | undefined;
  const plan = resolvePlanFromLicense(license);
  const ari = (context as any).installContext;
  const installationId = typeof ari === 'string'
    ? ari.replace('ari:cloud:jira::site/', '')
    : null;

  if (installationId) {
    await setCachedPlan(installationId, plan);
  }

  return {
    plan,
    active: !!license?.active,
    type: license?.type ?? null,
    edition: license?.edition ?? null,
    trialEndDate: license?.trialEndDate ?? null,
    cachedPlan: installationId ? await getCachedPlan(installationId) : null,
  };
});

export const handler = resolver.getDefinitions();
