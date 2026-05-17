import { getCachedPlan, setCachedPlan, PLAN_CACHE_TTL_SECONDS } from '../../src/billing/planCache';
import { kvs } from '@forge/kvs';

const mockKvs = kvs as jest.Mocked<typeof kvs>;

describe('planCache', () => {
  beforeEach(() => jest.clearAllMocks());

  it('returns null when nothing cached', async () => {
    (mockKvs.get as jest.Mock).mockResolvedValueOnce(null);
    expect(await getCachedPlan('inst-1')).toBeNull();
    expect(mockKvs.get).toHaveBeenCalledWith('plan:inst-1');
  });

  it('returns the cached plan tier', async () => {
    (mockKvs.get as jest.Mock).mockResolvedValueOnce({ plan: 'standard' });
    expect(await getCachedPlan('inst-1')).toBe('standard');
  });

  it('rejects an invalid stored plan value', async () => {
    (mockKvs.get as jest.Mock).mockResolvedValueOnce({ plan: 'nonsense' });
    expect(await getCachedPlan('inst-1')).toBeNull();
  });

  it('sets the plan with a TTL', async () => {
    await setCachedPlan('inst-1', 'pro');
    expect(mockKvs.set).toHaveBeenCalledWith(
      'plan:inst-1',
      { plan: 'pro' },
      { ttl: { value: PLAN_CACHE_TTL_SECONDS, unit: 'SECONDS' } }
    );
  });
});
