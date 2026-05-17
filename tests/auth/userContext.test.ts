import { resolveUserFromToken } from '../../src/auth/userContext';
import { signToken } from '../../src/auth/tokenManager';
import { kvs } from '@forge/kvs';

const SECRET = 'test-secret-at-least-sixteen-chars';

describe('userContext.resolveUserFromToken', () => {
  beforeEach(() => jest.clearAllMocks());

  test('returns user when token is valid and active', async () => {
    const payload = {
      userId: 'acc-1', installationId: 'inst-1', plan: 'free' as const,
      expiry: Date.now() + 60_000
    };
    const token = signToken(payload, SECRET);
    (kvs.get as jest.Mock).mockResolvedValue({ active: true });

    const user = await resolveUserFromToken(token, SECRET);
    expect(user).toEqual({
      id: 'acc-1', installationId: 'inst-1', plan: 'free', teamId: null, scopes: null
    });
  });

  test('returns null when token signature invalid', async () => {
    const user = await resolveUserFromToken('garbage.token', SECRET);
    expect(user).toBeNull();
  });

  test('returns null when token revoked in KVS', async () => {
    const token = signToken({
      userId: 'acc-1', installationId: 'inst-1', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock).mockResolvedValue({ active: false });
    expect(await resolveUserFromToken(token, SECRET)).toBeNull();
  });

  test('returns null when no KVS record exists', async () => {
    const token = signToken({
      userId: 'acc-1', installationId: 'inst-1', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock).mockResolvedValue(undefined);
    expect(await resolveUserFromToken(token, SECRET)).toBeNull();
  });
});
