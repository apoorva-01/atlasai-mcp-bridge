import { getToolsForUser, BUILT_IN_TOOLS } from '../../src/tools/registry';
import { UserContext } from '../../src/auth/userContext';

describe('tools/registry', () => {
  const freeUser: UserContext = { id: 'u', installationId: 'i', plan: 'free' };

  test('BUILT_IN_TOOLS includes the 4 MVP tools', () => {
    const names = BUILT_IN_TOOLS.map(t => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'jira_search', 'jira_get_issue',
        'confluence_search', 'confluence_get_page'
      ])
    );
  });

  test('every tool has name, description, inputSchema, handler, requiredPlan', () => {
    for (const t of BUILT_IN_TOOLS) {
      expect(typeof t.name).toBe('string');
      expect(t.description.length).toBeGreaterThan(20);
      expect(t.description.length).toBeLessThanOrEqual(512);
      expect(t.inputSchema.type).toBe('object');
      expect(typeof t.handler).toBe('function');
      expect(['free', 'standard', 'pro', 'enterprise']).toContain(t.requiredPlan);
    }
  });

  test('getToolsForUser returns all free-tier tools for free user', async () => {
    const tools = await getToolsForUser(freeUser);
    const names = tools.map(t => t.name);
    expect(names).toContain('jira_search');
    expect(names).toContain('confluence_search');
  });

  test('returns the MCP-protocol-shaped descriptor (name, description, inputSchema)', async () => {
    const tools = await getToolsForUser(freeUser);
    const t = tools[0];
    expect(t).toHaveProperty('name');
    expect(t).toHaveProperty('description');
    expect(t).toHaveProperty('inputSchema');
  });
});
