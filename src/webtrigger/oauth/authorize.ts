import { HttpResponse } from '../mcpProtocol';
import { kvs } from '@forge/kvs';
import { getClient } from '../../storage/oauthClients';
import { parseScopeString, scopesAllowedForPlan } from '../../oauth/scopes';
import { getCachedPlan } from '../../billing/planCache';
import { buildAtlassianAuthorizeUrl } from '../../oauth/atlassian3lo';
import { randomBytes } from 'crypto';
import { ensureTables } from '../../storage/userConnections';
import { resolveInstallationId } from './installationId';

interface AuthorizeEvent {
  queryParameters?: Record<string, string | string[] | undefined>;
  context?: { installContext?: string };
}

function getQ(q: Record<string, string | string[] | undefined>, k: string): string | undefined {
  const v = q[k];
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v[0];
  return undefined;
}

export interface PendingAuthorize {
  clientId: string;
  redirectUri: string;
  state: string;
  scopes: string[];
  pkceChallenge: string;
  pkceMethod: 'S256';
  installationId: string;
  createdAt: number;
}

export async function handler(event: AuthorizeEvent): Promise<HttpResponse> {
  await ensureTables();

  const q = event.queryParameters ?? {};
  const clientId = getQ(q, 'client_id');
  const redirectUri = getQ(q, 'redirect_uri');
  const state = getQ(q, 'state') ?? '';
  const scopeRaw = getQ(q, 'scope') ?? '';
  const codeChallenge = getQ(q, 'code_challenge');
  const codeChallengeMethod = getQ(q, 'code_challenge_method');

  if (!clientId || !redirectUri || !codeChallenge) {
    return htmlError('Missing required parameter');
  }
  if (codeChallengeMethod !== 'S256') {
    return htmlError('code_challenge_method must be S256');
  }

  const client = await getClient(clientId);
  if (!client) return htmlError(`Unknown client_id: ${clientId}`);
  const allowedUris = JSON.parse(client.redirect_uris_json) as string[];
  if (!allowedUris.includes(redirectUri)) {
    return htmlError('redirect_uri not registered for this client');
  }

  const installationId = resolveInstallationId(event);

  const requested = parseScopeString(scopeRaw);
  const plan = (await getCachedPlan(installationId)) ?? 'free';
  const allowedScopes = scopesAllowedForPlan(plan);
  const grantable = requested.filter((s) => allowedScopes.includes(s));
  if (grantable.length === 0) {
    return htmlError('No requested scopes are allowed on the current plan.');
  }

  const sid = randomBytes(16).toString('hex');
  const pending: PendingAuthorize = {
    clientId, redirectUri, state,
    scopes: grantable, pkceChallenge: codeChallenge, pkceMethod: 'S256',
    installationId, createdAt: Date.now(),
  };
  await kvs.set(`oauth_pending:${sid}`, pending, { ttl: { value: 600, unit: 'SECONDS' } });

  const atlClientId = process.env.ATLASSIAN_3LO_CLIENT_ID ?? '';
  const callbackUrl = process.env.OAUTH_CALLBACK_URL;
  if (!callbackUrl) return htmlError('OAUTH_CALLBACK_URL not configured');
  const upstreamState = Buffer.from(JSON.stringify({ sid, requestedScopes: grantable }))
    .toString('base64url');
  const upstreamUrl = buildAtlassianAuthorizeUrl({
    clientId: atlClientId,
    redirectUri: callbackUrl,
    state: upstreamState,
  });

  return {
    statusCode: 302,
    headers: { Location: [upstreamUrl] },
    body: '',
  };
}

function htmlError(msg: string): HttpResponse {
  return {
    statusCode: 400,
    headers: { 'Content-Type': ['text/html; charset=utf-8'] },
    body: `<!doctype html><html><body><h1>OAuth error</h1><p>${escapeHtml(msg)}</p></body></html>`,
  };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
