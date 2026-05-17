import { HttpResponse } from '../mcpProtocol';
import { kvs } from '@forge/kvs';
import { getClient } from '../../storage/oauthClients';
import { parseScopeString, scopesAllowedForPlan } from '../../oauth/scopes';
import { getCachedPlan } from '../../billing/planCache';
import { buildAtlassianAuthorizeUrl } from '../../oauth/atlassian3lo';
import { randomBytes } from 'crypto';
import { ensureTables } from '../../storage/userConnections';

interface AuthorizeEvent {
  queryParameters?: Record<string, string[] | undefined>;
  context?: { installContext?: string };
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
  const clientId = q.client_id?.[0];
  const redirectUri = q.redirect_uri?.[0];
  const state = q.state?.[0] ?? '';
  const scopeRaw = q.scope?.[0] ?? '';
  const codeChallenge = q.code_challenge?.[0];
  const codeChallengeMethod = q.code_challenge_method?.[0];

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

  const ari = event.context?.installContext;
  if (typeof ari !== 'string' || !ari.startsWith('ari:cloud:jira::site/')) {
    return htmlError('Missing installContext');
  }
  const installationId = ari.replace('ari:cloud:jira::site/', '');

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
