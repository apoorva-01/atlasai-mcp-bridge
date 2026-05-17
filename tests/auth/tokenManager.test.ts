import { signToken, verifyToken, TokenPayload } from '../../src/auth/tokenManager';

const SECRET = 'test-secret-do-not-use-in-prod';

describe('tokenManager', () => {
  test('signs and verifies a round-trip token', () => {
    const payload: TokenPayload = {
      userId: 'acc-123',
      installationId: 'inst-456',
      plan: 'free',
      expiry: Date.now() + 60_000
    };
    const token = signToken(payload, SECRET);
    expect(typeof token).toBe('string');
    expect(token.split('.').length).toBe(2);

    const verified = verifyToken(token, SECRET);
    expect(verified).toEqual(payload);
  });

  test('rejects token with bad signature', () => {
    const payload: TokenPayload = {
      userId: 'acc-123', installationId: 'inst-456', plan: 'free',
      expiry: Date.now() + 60_000
    };
    const token = signToken(payload, SECRET);
    const tampered = token.slice(0, -2) + 'XX';
    expect(verifyToken(tampered, SECRET)).toBeNull();
  });

  test('rejects expired token', () => {
    const payload: TokenPayload = {
      userId: 'acc-123', installationId: 'inst-456', plan: 'free',
      expiry: Date.now() - 1000
    };
    const token = signToken(payload, SECRET);
    expect(verifyToken(token, SECRET)).toBeNull();
  });

  test('rejects token signed with different secret', () => {
    const payload: TokenPayload = {
      userId: 'acc-123', installationId: 'inst-456', plan: 'free',
      expiry: Date.now() + 60_000
    };
    const token = signToken(payload, SECRET);
    expect(verifyToken(token, 'other-secret')).toBeNull();
  });

  test('hashToken returns deterministic sha256 hex of 64 chars', () => {
    const { hashToken } = require('../../src/auth/tokenManager');
    const h1 = hashToken('abc.def');
    const h2 = hashToken('abc.def');
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
  });
});
