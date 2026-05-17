import { HttpResponse } from '../mcpProtocol';
import { kvs } from '@forge/kvs';
import {
  parseStateParam, exchangeCodeForAtlassianAccountId,
} from '../../oauth/atlassian3lo';
import { mintAuthCode } from '../../oauth/authCodes';
import type { PendingAuthorize } from './authorize';

interface CallbackEvent {
  queryParameters?: Record<string, string | string[] | undefined>;
}

function getQ(q: Record<string, string | string[] | undefined>, k: string): string | undefined {
  const v = q[k];
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v[0];
  return undefined;
}

export async function handler(event: CallbackEvent): Promise<HttpResponse> {
  const q = event.queryParameters ?? {};
  const upstreamCode = getQ(q, 'code');
  const stateParam = getQ(q, 'state') ?? '';
  const errorParam = getQ(q, 'error');

  if (errorParam) {
    return htmlError(`Atlassian denied authorization: ${errorParam}`);
  }
  if (!upstreamCode) return htmlError('Missing code parameter');

  const state = parseStateParam(stateParam);
  if (!state) return htmlError('Invalid state parameter');

  const pending = await kvs.get<PendingAuthorize>(`oauth_pending:${state.sid}`);
  if (!pending) return htmlError('Authorization session expired or unknown');
  await kvs.delete(`oauth_pending:${state.sid}`);

  const atlClientId = process.env.ATLASSIAN_3LO_CLIENT_ID ?? '';
  const atlClientSecret = process.env.ATLASSIAN_3LO_CLIENT_SECRET ?? '';
  const callbackUrl = process.env.OAUTH_CALLBACK_URL;
  if (!callbackUrl) return htmlError('OAUTH_CALLBACK_URL not configured');

  let me: { accountId: string; displayName: string; email: string | null };
  try {
    me = await exchangeCodeForAtlassianAccountId({
      clientId: atlClientId,
      clientSecret: atlClientSecret,
      code: upstreamCode,
      redirectUri: callbackUrl,
    });
  } catch (err: any) {
    return htmlError(`Atlassian exchange failed: ${err?.message ?? err}`);
  }

  const ourCode = await mintAuthCode({
    clientId: pending.clientId,
    userId: me.accountId,
    installationId: pending.installationId,
    scopes: pending.scopes,
    redirectUri: pending.redirectUri,
    pkceChallenge: pending.pkceChallenge,
    pkceMethod: pending.pkceMethod,
  });

  const redirect = new URL(pending.redirectUri);
  redirect.searchParams.set('code', ourCode);
  if (pending.state) redirect.searchParams.set('state', pending.state);

  return {
    statusCode: 302,
    headers: { Location: [redirect.toString()] },
    body: '',
  };
}

function htmlError(msg: string): HttpResponse {
  return {
    statusCode: 400,
    headers: { 'Content-Type': ['text/html; charset=utf-8'] },
    body: `<!doctype html><html><body><h1>OAuth error</h1><p>${msg.replace(/</g, '&lt;')}</p></body></html>`,
  };
}
