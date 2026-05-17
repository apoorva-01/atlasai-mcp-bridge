import { getToolsForUser, BUILT_IN_TOOLS } from '../../src/tools/registry';
import { UserContext } from '../../src/auth/userContext';
import * as teamProfiles from '../../src/storage/teamProfiles';

jest.mock('../../src/storage/teamProfiles');

describe('tools/registry', () => {
  const freeUser: UserContext = { id: 'u', installationId: 'i', plan: 'free', teamId: null, scopes: null };

  beforeEach(() => {
    (teamProfiles.getTeamProfile as jest.Mock).mockResolvedValue(null);
  });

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

  it('exposes all 5 write tools to standard tier', async () => {
    const user = { id: 'u', installationId: 'i', plan: 'standard' as const, teamId: null, scopes: null };
    const names = (await getToolsForUser(user)).map(t => t.name);
    for (const w of ['jira_create_issue', 'jira_update_issue', 'jira_transition_issue', 'jira_add_comment', 'confluence_create_page']) {
      expect(names).toContain(w);
    }
  });

  it('hides write tools from free tier', async () => {
    const user = { id: 'u', installationId: 'i', plan: 'free' as const, teamId: null, scopes: null };
    const names = (await getToolsForUser(user)).map(t => t.name);
    for (const w of ['jira_create_issue', 'jira_update_issue', 'jira_transition_issue', 'jira_add_comment', 'confluence_create_page']) {
      expect(names).not.toContain(w);
    }
  });

  it('all built-in tools have unique names', () => {
    const names = BUILT_IN_TOOLS.map(t => t.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('exposes the 4 JSM tools to standard tier', async () => {
    const user = { id: 'u', installationId: 'i', plan: 'standard' as const, teamId: null, scopes: null };
    const names = (await getToolsForUser(user)).map(t => t.name);
    for (const w of ['jsm_get_requests', 'jsm_get_request_details', 'jsm_create_request', 'jsm_add_comment_to_request']) {
      expect(names).toContain(w);
    }
  });

  test('getToolsForUser filters by scopes when provided', async () => {
    const user = { id: 'u', installationId: 'inst', plan: 'pro' as const, teamId: null, scopes: null };
    const readOnly = await getToolsForUser(user, ['jira.read']);
    expect(readOnly.map(t => t.name)).toContain('jira_search');
    expect(readOnly.map(t => t.name)).not.toContain('jira_create_issue');
  });

  test('getToolsForUser without scopes returns all plan-allowed tools (backwards compatibility)', async () => {
    const user = { id: 'u', installationId: 'inst', plan: 'pro' as const, teamId: null, scopes: null };
    const all = await getToolsForUser(user);
    expect(all.map(t => t.name)).toContain('jira_search');
    expect(all.map(t => t.name)).toContain('jira_create_issue');
  });

  it('team profile filters merged tools down to the allowed list', async () => {
    (teamProfiles.getTeamProfile as jest.Mock).mockResolvedValueOnce({
      id: 'team-1', installationId: 'i', name: 'Support',
      allowedToolNames: ['jira_search'], createdAt: 0,
    });
    const user = { id: 'u', installationId: 'i', plan: 'pro' as const, teamId: 'team-1', scopes: null };
    const tools = await getToolsForUser(user);
    expect(tools.map(t => t.name)).toEqual(['jira_search']);
  });
});
