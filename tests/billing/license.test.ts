import { resolvePlanFromLicense, LICENSE_EDITION_TO_PLAN } from '../../src/billing/license';

describe('resolvePlanFromLicense', () => {
  it('returns free when license is undefined', () => {
    expect(resolvePlanFromLicense(undefined)).toBe('free');
  });
  it('returns free when license is inactive', () => {
    expect(resolvePlanFromLicense({ active: false, edition: 'standard' })).toBe('free');
  });
  it('maps active standard edition to standard', () => {
    expect(resolvePlanFromLicense({ active: true, edition: 'standard' })).toBe('standard');
  });
  it('maps active pro edition to pro', () => {
    expect(resolvePlanFromLicense({ active: true, edition: 'pro' })).toBe('pro');
  });
  it('maps active enterprise edition to enterprise', () => {
    expect(resolvePlanFromLicense({ active: true, edition: 'enterprise' })).toBe('enterprise');
  });
  it('returns free for unknown edition slugs', () => {
    expect(resolvePlanFromLicense({ active: true, edition: 'mystery' })).toBe('free');
  });
});

it('LICENSE_EDITION_TO_PLAN covers all paid plans exactly once', () => {
  expect(Object.values(LICENSE_EDITION_TO_PLAN).sort()).toEqual(['enterprise', 'pro', 'standard']);
});
