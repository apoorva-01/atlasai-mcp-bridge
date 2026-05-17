import {
  ALL_SCOPES,
  isValidScope,
  scopesAllowedForPlan,
  parseScopeString,
  scopeStringFor,
} from '../../src/oauth/scopes';

describe('scopes', () => {
  test('ALL_SCOPES contains the seven MCP scopes', () => {
    expect(ALL_SCOPES.sort()).toEqual([
      'confluence.read', 'confluence.write',
      'custom_tools.use',
      'jira.read', 'jira.write',
      'jsm.read', 'jsm.write',
    ]);
  });

  test('isValidScope rejects unknown scope', () => {
    expect(isValidScope('jira.read')).toBe(true);
    expect(isValidScope('jira.admin')).toBe(false);
  });

  test('free plan only allows read scopes', () => {
    expect(scopesAllowedForPlan('free').sort()).toEqual([
      'confluence.read', 'jira.read', 'jsm.read',
    ]);
  });

  test('standard plan adds write scopes', () => {
    expect(scopesAllowedForPlan('standard')).toContain('jira.write');
    expect(scopesAllowedForPlan('standard')).not.toContain('custom_tools.use');
  });

  test('pro plan adds custom_tools.use', () => {
    expect(scopesAllowedForPlan('pro')).toContain('custom_tools.use');
  });

  test('parseScopeString splits and trims, dropping unknown', () => {
    expect(parseScopeString('jira.read jira.admin  confluence.read')).toEqual([
      'jira.read', 'confluence.read',
    ]);
  });

  test('parseScopeString returns empty array for empty input', () => {
    expect(parseScopeString('')).toEqual([]);
    expect(parseScopeString('   ')).toEqual([]);
  });

  test('scopeStringFor formats array space-separated', () => {
    expect(scopeStringFor(['jira.read', 'confluence.read'])).toBe('jira.read confluence.read');
  });
});
