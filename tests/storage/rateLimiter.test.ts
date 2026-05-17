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

    const r = await checkRateLimit('user-1', 'free');
    expect(r).toEqual({ allowed: true });
    expect(kvs.set).toHaveBeenCalledWith(
      expect.stringMatching(/^rate_limit:user-1:/),
      6,
      { ttl: { value: 3600, unit: 'SECONDS' } }
    );
  });

  test('rejects when over limit and returns retryAfter seconds', async () => {
    (kvs.get as jest.Mock).mockResolvedValue(100);
    const r = await checkRateLimit('user-1', 'free');
    expect(r.allowed).toBe(false);
    expect(r.retryAfter).toBeGreaterThan(0);
    expect(r.retryAfter).toBeLessThanOrEqual(3600);
    expect(kvs.set).not.toHaveBeenCalled();
  });

  test('treats missing counter as 0', async () => {
    (kvs.get as jest.Mock).mockResolvedValue(undefined);
    const r = await checkRateLimit('user-1', 'free');
    expect(r).toEqual({ allowed: true });
    expect(kvs.set).toHaveBeenCalledWith(expect.any(String), 1, { ttl: { value: 3600, unit: 'SECONDS' } });
  });

  test('pro and enterprise never rate-limit, never touch kvs', async () => {
    expect((await checkRateLimit('u', 'pro')).allowed).toBe(true);
    expect((await checkRateLimit('u', 'enterprise')).allowed).toBe(true);
    expect(kvs.get).not.toHaveBeenCalled();
  });

  test('standard plan uses 1000/hr threshold', async () => {
    (kvs.get as jest.Mock).mockResolvedValueOnce(999);
    expect((await checkRateLimit('u', 'standard')).allowed).toBe(true);
    (kvs.get as jest.Mock).mockResolvedValueOnce(1000);
    expect((await checkRateLimit('u', 'standard')).allowed).toBe(false);
  });
});
