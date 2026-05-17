import { fetch } from '@forge/api';

export interface UpstreamState {
  sid: string;
  requestedScopes: string[];
}

export function buildAtlassianAuthorizeUrl(args: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const u = new URL('https://auth.atlassian.com/authorize');
  u.searchParams.set('audience', 'api.atlassian.com');
  u.searchParams.set('client_id', args.clientId);
  u.searchParams.set('scope', 'read:me');
  u.searchParams.set('redirect_uri', args.redirectUri);
  u.searchParams.set('state', args.state);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('prompt', 'consent');
  return u.toString();
}

export function parseStateParam(raw: string): UpstreamState | null {
  try {
    const json = Buffer.from(raw, 'base64url').toString('utf8');
    const parsed = JSON.parse(json);
    if (typeof parsed?.sid !== 'string') return null;
    if (!Array.isArray(parsed?.requestedScopes)) return null;
    return parsed as UpstreamState;
  } catch {
    return null;
  }
}

export async function exchangeCodeForAtlassianAccountId(args: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
}): Promise<{ accountId: string; displayName: string; email: string | null }> {
  const tokenRes = await fetch('https://auth.atlassian.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'authorization_code',
      client_id: args.clientId,
      client_secret: args.clientSecret,
      code: args.code,
      redirect_uri: args.redirectUri,
    }),
  });
  if (!tokenRes.ok) throw new Error(`Atlassian token exchange failed (HTTP ${tokenRes.status})`);
  const tokenJson: any = await tokenRes.json();
  const access = tokenJson.access_token;
  if (typeof access !== 'string') throw new Error('Atlassian returned no access_token');

  const meRes = await fetch('https://api.atlassian.com/me', {
    headers: { Authorization: `Bearer ${access}` },
  });
  if (!meRes.ok) throw new Error(`Atlassian /me failed (HTTP ${meRes.status})`);
  const me: any = await meRes.json();
  if (typeof me?.account_id !== 'string') throw new Error('Atlassian /me missing account_id');
  return {
    accountId: me.account_id,
    displayName: me.name ?? me.nickname ?? me.account_id,
    email: typeof me.email === 'string' ? me.email : null,
  };
}
