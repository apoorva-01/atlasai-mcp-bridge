import { checkRateLimit, LIMITS } from '../../src/storage/rateLimiter';
import { kvs } from '@forge/kvs';

describe('rateLimiter', () => {
  beforeEach(() => jest.clearAllMocks());

  test('LIMITS table matches plan tiers', () => {
    expect(LIMITS.free).toBe(100);
    expect(LIMITS.standard).toBe(1000);
    expect(LIMITS.pro).toBe(Infinity);
    expect(LIMITS.enterprise).toBe(Infinity);
  });

  test('allows request when under limit, increments counter', async () => {
    (kvs.get as jest.Mock).mockResolvedValue(5);
    (kvs.set as jest.Mock).mockResolvedValue(undefined);

    const ok = await checkRateLimit('user-1', 'free');
    expect(ok).toBe(true);
    expect(kvs.set).toHaveBeenCalledWith(
      expect.stringMatching(/^rate_limit:user-1:/),
      6,
      { ttl: { value: 3600, unit: 'SECONDS' } }
    );
  });

  test('rejects when over limit', async () => {
    (kvs.get as jest.Mock).mockResolvedValue(100);
    const ok = await checkRateLimit('user-1', 'free');
    expect(ok).toBe(false);
    expect(kvs.set).not.toHaveBeenCalled();
  });

  test('treats missing counter as 0', async () => {
    (kvs.get as jest.Mock).mockResolvedValue(undefined);
    const ok = await checkRateLimit('user-1', 'free');
    expect(ok).toBe(true);
    expect(kvs.set).toHaveBeenCalledWith(expect.any(String), 1, { ttl: { value: 3600, unit: 'SECONDS' } });
  });

  test('pro plan never rate-limits', async () => {
    (kvs.get as jest.Mock).mockResolvedValue(999_999);
    const ok = await checkRateLimit('user-1', 'pro');
    expect(ok).toBe(true);
  });
});
