import {
  issueTokens, findByAccessToken, findByRefreshToken,
  rotateRefreshToken, revokeByAccessToken, OauthTokenRow,
} from '../../src/storage/oauthTokens';

jest.mock('@forge/sql');

describe('oauthTokens', () => {
  beforeEach(() => {
    const sql = require('@forge/sql').default;
    sql.__reset?.();
  });

  test('issueTokens returns 64-char access + refresh tokens', async () => {
    const r = await issueTokens({
      clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], accessTtlSeconds: 3600, refreshTtlSeconds: 86400 * 30,
    });
    expect(r.accessToken).toMatch(/^[a-f0-9]{64}$/);
    expect(r.refreshToken).toMatch(/^[a-f0-9]{64}$/);
    expect(r.expiresIn).toBe(3600);
  });

  test('findByAccessToken returns row with scopes', async () => {
    const r = await issueTokens({
      clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read', 'confluence.read'],
      accessTtlSeconds: 3600, refreshTtlSeconds: 86400 * 30,
    });
    const row = await findByAccessToken(r.accessToken);
    expect(row?.user_id).toBe('acc-1');
    expect(JSON.parse(row!.scopes_json)).toEqual(['jira.read', 'confluence.read']);
  });

  test('findByAccessToken returns null when revoked', async () => {
    const r = await issueTokens({
      clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], accessTtlSeconds: 3600, refreshTtlSeconds: 86400 * 30,
    });
    await revokeByAccessToken(r.accessToken);
    expect(await findByAccessToken(r.accessToken)).toBeNull();
  });

  test('findByAccessToken returns null when expired', async () => {
    const r = await issueTokens({
      clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], accessTtlSeconds: -10, refreshTtlSeconds: 86400 * 30,
    });
    expect(await findByAccessToken(r.accessToken)).toBeNull();
  });

  test('rotateRefreshToken issues new pair and invalidates the old refresh', async () => {
    const first = await issueTokens({
      clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], accessTtlSeconds: 3600, refreshTtlSeconds: 86400 * 30,
    });
    const second = await rotateRefreshToken(first.refreshToken);
    expect(second?.accessToken).not.toBe(first.accessToken);
    expect(second?.refreshToken).not.toBe(first.refreshToken);
    expect(await findByRefreshToken(first.refreshToken)).toBeNull();
  });
});
