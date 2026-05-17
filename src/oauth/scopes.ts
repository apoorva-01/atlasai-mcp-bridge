import { PlanTier } from '../billing/planCache';

export type Scope =
  | 'jira.read' | 'jira.write'
  | 'confluence.read' | 'confluence.write'
  | 'jsm.read' | 'jsm.write'
  | 'custom_tools.use';

export const ALL_SCOPES: Scope[] = [
  'jira.read', 'jira.write',
  'confluence.read', 'confluence.write',
  'jsm.read', 'jsm.write',
  'custom_tools.use',
];

const PLAN_SCOPE_ALLOWLIST: Record<PlanTier, Scope[]> = {
  free:       ['jira.read', 'confluence.read', 'jsm.read'],
  standard:   ['jira.read', 'jira.write', 'confluence.read', 'confluence.write', 'jsm.read', 'jsm.write'],
  pro:        [...ALL_SCOPES],
  enterprise: [...ALL_SCOPES],
};

export function isValidScope(s: string): s is Scope {
  return (ALL_SCOPES as readonly string[]).includes(s);
}

export function scopesAllowedForPlan(plan: PlanTier): Scope[] {
  return PLAN_SCOPE_ALLOWLIST[plan] ?? [];
}

export function parseScopeString(raw: string): Scope[] {
  return raw
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(isValidScope);
}

export function scopeStringFor(scopes: readonly string[]): string {
  return scopes.join(' ');
}
