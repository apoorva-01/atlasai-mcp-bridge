import { PlanTier } from './planCache';

export interface ForgeLicense {
  active: boolean;
  type?: string;
  edition?: string;
  supportEntitlementNumber?: string;
  trialEndDate?: string;
  [key: string]: unknown;
}

export const LICENSE_EDITION_TO_PLAN: Record<string, PlanTier> = {
  standard: 'standard',
  pro: 'pro',
  enterprise: 'enterprise',
};

export function resolvePlanFromLicense(license: ForgeLicense | undefined | null): PlanTier {
  if (!license || license.active !== true) return 'free';
  const edition = (license.edition ?? '').toLowerCase();
  return LICENSE_EDITION_TO_PLAN[edition] ?? 'free';
}
