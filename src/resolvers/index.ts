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
import {
  createCustomTool, listCustomTools, deleteCustomTool,
} from '../storage/customTools';
import {
  createTeamProfile, listTeamProfiles, deleteTeamProfile, setUserTeam,
} from '../storage/teamProfiles';

const resolver = new Resolver();
const TOKEN_TTL_MS = 30 * 24 * 3_600_000;

let tablesEnsured: Promise<void> | null = null;

async function ensureTablesOnce(): Promise<void> {
  if (!tablesEnsured) tablesEnsured = ensureTables();
  await tablesEnsured;
}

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

function requireInstallationId(context: any): string {
  const ari = context.installContext;
  if (typeof ari !== 'string' || !ari.startsWith('ari:cloud:jira::site/')) {
    throw new Error('Cannot resolve installation context');
  }
  return ari.replace('ari:cloud:jira::site/', '');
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
  if (q.length === 0) {
    const res = await api.asApp().requestJira(
      route`/rest/api/3/users/search?maxResults=200`
    );
    const raw = await res.json();
    return Array.isArray(raw)
      ? raw.filter((u: any) => u.accountType === 'atlassian' && u.active !== false)
      : [];
  }
  const res = await api.asApp().requestJira(
    route`/rest/api/3/user/search?query=${q}&maxResults=50`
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
  const installationId = requireInstallationId(context as any);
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
  const licensePlan = resolvePlanFromLicense(license);
  const ari = (context as any).installContext;
  const installationId = typeof ari === 'string'
    ? ari.replace('ari:cloud:jira::site/', '')
    : null;

  const cachedPlan = installationId ? await getCachedPlan(installationId) : null;
  const editionKnown = typeof license?.edition === 'string' && license.edition.length > 0;
  const plan = editionKnown ? licensePlan : (cachedPlan ?? licensePlan);

  if (installationId && editionKnown) {
    await setCachedPlan(installationId, licensePlan);
  }

  return {
    plan,
    active: !!license?.active,
    type: license?.type ?? null,
    edition: license?.edition ?? null,
    trialEndDate: license?.trialEndDate ?? null,
    cachedPlan,
  };
});

resolver.define('getMcpUrl', async ({ context }) => {
  await requireAdmin();
  const installationId = requireInstallationId(context);
  const v = await kvs.get<{ url: string }>(`mcp_url:${installationId}`);
  return { url: v?.url ?? null };
});

resolver.define('setMcpUrl', async ({ payload, context }) => {
  await requireAdmin();
  const { url } = payload as { url: string };
  if (typeof url !== 'string' || !/^https:\/\/[^\s]+$/.test(url)) {
    throw new Error('URL must start with https://');
  }
  const installationId = requireInstallationId(context);
  await kvs.set(`mcp_url:${installationId}`, { url: url.trim() });
  return { ok: true };
});

resolver.define('setPlanOverride', async ({ payload, context }) => {
  await requireAdmin();
  const { plan } = payload as { plan: 'free' | 'standard' | 'pro' | 'enterprise' };
  if (!['free', 'standard', 'pro', 'enterprise'].includes(plan)) {
    throw new Error(`Invalid plan: ${plan}`);
  }
  const installationId = requireInstallationId(context);
  await setCachedPlan(installationId, plan);
  return { ok: true, plan };
});

resolver.define('listCustomTools', async ({ context }) => {
  await ensureTablesOnce();
  await requireAdmin();
  return await listCustomTools(requireInstallationId(context));
});

resolver.define('createCustomTool', async ({ payload, context }) => {
  await ensureTablesOnce();
  await requireAdmin();
  const p = payload as {
    name: string; description?: string;
    handlerType: 'confluence_page' | 'jira_filter';
    config: Record<string, unknown>;
    requiredPlan?: 'free' | 'standard' | 'pro' | 'enterprise';
  };
  if (!/^[a-z][a-z0-9_]{2,63}$/.test(p.name)) {
    throw new Error('name must be 3-64 chars: lowercase, digits, underscore; start with a letter');
  }
  const id = await createCustomTool({
    installationId: requireInstallationId(context),
    name: p.name,
    description: p.description,
    handlerType: p.handlerType,
    configJson: JSON.stringify(p.config ?? {}),
    requiredPlan: p.requiredPlan ?? 'pro',
  });
  return { id };
});

resolver.define('deleteCustomTool', async ({ payload, context }) => {
  await ensureTablesOnce();
  await requireAdmin();
  const { id } = payload as { id: string };
  await deleteCustomTool(requireInstallationId(context), id);
  return { ok: true };
});

resolver.define('listTeamProfiles', async ({ context }) => {
  await ensureTablesOnce();
  await requireAdmin();
  return await listTeamProfiles(requireInstallationId(context));
});

resolver.define('createTeamProfile', async ({ payload, context }) => {
  await ensureTablesOnce();
  await requireAdmin();
  const { name, allowedToolNames } = payload as { name: string; allowedToolNames: string[] };
  if (!name || name.length > 128) throw new Error('name required (≤128 chars)');
  const id = await createTeamProfile({
    installationId: requireInstallationId(context),
    name,
    allowedToolNames: Array.isArray(allowedToolNames) ? allowedToolNames : [],
  });
  return { id };
});

resolver.define('deleteTeamProfile', async ({ payload, context }) => {
  await ensureTablesOnce();
  await requireAdmin();
  const { id } = payload as { id: string };
  await deleteTeamProfile(requireInstallationId(context), id);
  return { ok: true };
});

resolver.define('assignUserToTeam', async ({ payload }) => {
  await ensureTablesOnce();
  await requireAdmin();
  const { atlassianId, teamId } = payload as { atlassianId: string; teamId: string | null };
  await setUserTeam(atlassianId, teamId);
  return { ok: true };
});

export const handler = resolver.getDefinitions();
