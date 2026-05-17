import {
  mintAuthCode, consumeAuthCode, AuthCodeRecord,
} from '../../src/oauth/authCodes';

jest.mock('@forge/kvs');

describe('authCodes', () => {
  beforeEach(() => {
    const { kvs } = require('@forge/kvs');
    kvs.__reset?.();
  });

  test('mintAuthCode returns 32-byte hex string', async () => {
    const rec: Omit<AuthCodeRecord, 'createdAt'> = {
      clientId: 'client-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], redirectUri: 'https://x/cb',
      pkceChallenge: 'abc', pkceMethod: 'S256',
    };
    const code = await mintAuthCode(rec);
    expect(code).toMatch(/^[a-f0-9]{64}$/);
  });

  test('consumeAuthCode returns record and prevents re-use', async () => {
    const rec: Omit<AuthCodeRecord, 'createdAt'> = {
      clientId: 'client-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], redirectUri: 'https://x/cb',
      pkceChallenge: 'abc', pkceMethod: 'S256',
    };
    const code = await mintAuthCode(rec);
    const first = await consumeAuthCode(code);
    expect(first?.userId).toBe('acc-1');
    const second = await consumeAuthCode(code);
    expect(second).toBeNull();
  });

  test('consumeAuthCode returns null for unknown code', async () => {
    expect(await consumeAuthCode('deadbeef')).toBeNull();
  });
});
