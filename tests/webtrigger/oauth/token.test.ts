import { handler as tokenHandler } from '../../../src/webtrigger/oauth/token';
import { registerClient } from '../../../src/storage/oauthClients';
import { mintAuthCode } from '../../../src/oauth/authCodes';
import { createHash } from 'crypto';

jest.mock('@forge/sql');
jest.mock('@forge/kvs');

function pkceVerifierAndChallenge() {
  const verifier = 'a'.repeat(64);
  const challenge = createHash('sha256').update(verifier).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return { verifier, challenge };
}

function formBody(obj: Record<string, string>): string {
  return Object.entries(obj).map(([k, v]) =>
    `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

describe('/oauth/token', () => {
  beforeEach(() => {
    require('@forge/sql').default.__reset?.();
    require('@forge/kvs').kvs.__reset?.();
  });

  test('authorization_code grant returns access + refresh tokens', async () => {
    const { clientId, clientSecret } = await registerClient({
      clientName: 'Test', redirectUris: ['https://x/cb'], installationId: 'inst-1',
    });
    const { verifier, challenge } = pkceVerifierAndChallenge();
    const code = await mintAuthCode({
      clientId, userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], redirectUri: 'https://x/cb',
      pkceChallenge: challenge, pkceMethod: 'S256',
    });

    const res = await tokenHandler({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: formBody({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: 'https://x/cb',
        code_verifier: verifier,
      }),
    } as any);

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.access_token).toMatch(/^[a-f0-9]{64}$/);
    expect(body.refresh_token).toMatch(/^[a-f0-9]{64}$/);
    expect(body.token_type).toBe('Bearer');
    expect(body.scope).toBe('jira.read');
  });

  test('authorization_code grant rejects wrong PKCE verifier', async () => {
    const { clientId, clientSecret } = await registerClient({
      clientName: 'Test', redirectUris: ['https://x/cb'], installationId: 'inst-1',
    });
    const { challenge } = pkceVerifierAndChallenge();
    const code = await mintAuthCode({
      clientId, userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], redirectUri: 'https://x/cb',
      pkceChallenge: challenge, pkceMethod: 'S256',
    });

    const res = await tokenHandler({
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: formBody({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: 'https://x/cb',
        code_verifier: 'wrong-verifier-' + 'x'.repeat(50),
      }),
    } as any);

    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toBe('invalid_grant');
  });
});
