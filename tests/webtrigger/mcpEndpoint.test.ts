import { handler } from '../../src/webtrigger/mcpEndpoint';
import { kvs } from '@forge/kvs';
import { signToken } from '../../src/auth/tokenManager';
import { issueTokens } from '../../src/storage/oauthTokens';

const SECRET = 'test-secret-at-least-sixteen-chars';
process.env.MCP_TOKEN_SECRET = SECRET;

function makeEvent(body: any, token?: string, queryToken?: string) {
  return {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    queryParameters: queryToken ? { token: [queryToken] } : {},
    body: typeof body === 'string' ? body : JSON.stringify(body)
  };
}

describe('mcpEndpoint.handler', () => {
  beforeEach(() => jest.clearAllMocks());

  test('returns 401 when no token provided', async () => {
    const res = await handler(makeEvent({ jsonrpc: '2.0', id: 1, method: 'tools/list' }));
    expect(res.statusCode).toBe(401);
  });

  test('returns 401 when token invalid', async () => {
    const res = await handler(makeEvent({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'bogus'));
    expect(res.statusCode).toBe(401);
  });

  test('accepts token from query parameter as well as bearer', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(0);

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      undefined, token
    ));
    expect(res.statusCode).toBe(200);
  });

  test('initialize returns serverInfo and protocolVersion', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(0);

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, token
    ));
    const body = JSON.parse(res.body);
    expect(body.result.protocolVersion).toBe('2024-11-05');
    expect(body.result.serverInfo.name).toBe('atlasai-mcp-bridge');
    expect(body.result.capabilities.tools).toBeDefined();
  });

  test('tools/list returns the 4 MVP tools', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(0);

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 2, method: 'tools/list' }, token
    ));
    const body = JSON.parse(res.body);
    const names = body.result.tools.map((t: any) => t.name);
    expect(names).toEqual(
      expect.arrayContaining(['jira_search', 'jira_get_issue', 'confluence_search', 'confluence_get_page'])
    );
  });

  test('returns 429 when rate-limited', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(100);

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 3, method: 'tools/list' }, token
    ));
    expect(res.statusCode).toBe(429);
  });

  test('tools/call routes to registered handler', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(0);

    const api = require('@forge/api').default;
    (api.asApp as jest.Mock).mockReturnValue({
      requestJira: jest.fn().mockResolvedValue({
        json: () => Promise.resolve({ issues: [] })
      })
    });

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'jira_search', arguments: { query: 'foo' } } },
      token
    ));
    const body = JSON.parse(res.body);
    expect(body.result.content[0].text).toContain('No issues found');
  });

  test('tools/call returns error for unknown tool', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(0);

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nope', arguments: {} } },
      token
    ));
    const body = JSON.parse(res.body);
    expect(body.error.message).toMatch(/unknown tool/i);
  });

  test('tools/call with null params returns missing-name error, does not crash', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(0);

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 9, method: 'tools/call', params: null },
      token
    ));
    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.error.message).toMatch(/requires params.name/i);
  });

  test('tools/call returns structured error envelope when tool throws', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(0);

    // Make the underlying jira API throw
    const api = require('@forge/api').default;
    (api.asApp as jest.Mock).mockReturnValue({
      requestJira: jest.fn().mockRejectedValue(new Error('boom'))
    });

    // Silence the console.error during this test
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'jira_search', arguments: { query: 'x' } } },
      token
    ));
    expect(res.statusCode).toBe(500);
    const body = JSON.parse(res.body);
    expect(body.id).toBe(10);
    expect(body.error.message).toContain('boom');
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });

  test('plan cache overrides token-embedded plan tier', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })       // user_token
      .mockResolvedValueOnce({ plan: 'standard' })   // plan cache hit
      .mockResolvedValueOnce(0);                     // rate_limit

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 11, method: 'tools/list' }, token
    ));
    const body = JSON.parse(res.body);
    const names = body.result.tools.map((t: any) => t.name);
    expect(names).toEqual(expect.arrayContaining([
      'jira_search', 'jira_create_issue', 'jira_update_issue',
      'jira_transition_issue', 'jira_add_comment', 'confluence_create_page'
    ]));
  });

  test('event.context.license refreshes plan cache when it differs', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })   // user_token
      .mockResolvedValueOnce(null)               // plan cache empty
      .mockResolvedValueOnce(0);                 // rate_limit
    (kvs.set as jest.Mock).mockClear();

    const event = {
      headers: { authorization: `Bearer ${token}` },
      queryParameters: {},
      body: JSON.stringify({ jsonrpc: '2.0', id: 12, method: 'tools/list' }),
      context: { license: { active: true, edition: 'pro' } },
    } as any;
    const res = await handler(event);
    expect(res.statusCode).toBe(200);
    // setCachedPlan was called with the live plan
    expect(kvs.set).toHaveBeenCalledWith(
      'plan:i',
      { plan: 'pro' },
      expect.objectContaining({ ttl: expect.anything() })
    );
  });

  test('returns 403 when a free user calls a standard-only tool', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock).mockReset();
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })   // user_token
      .mockResolvedValueOnce(null)               // plan cache (miss → token plan='free')
      .mockResolvedValueOnce(0);                 // rate_limit

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 14, method: 'tools/call',
        params: { name: 'jira_create_issue', arguments: { projectKey: 'A', issueType: 'Task', summary: 'x' } } },
      token
    ));
    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.body);
    expect(body.error.message).toMatch(/standard plan/);
  });

  test('429 response includes a Retry-After header', async () => {
    const token = signToken({
      userId: 'u', installationId: 'i', plan: 'free',
      expiry: Date.now() + 60_000
    }, SECRET);
    (kvs.get as jest.Mock).mockReset();
    (kvs.get as jest.Mock)
      .mockResolvedValueOnce({ active: true })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(100);

    const res = await handler(makeEvent(
      { jsonrpc: '2.0', id: 13, method: 'tools/list' }, token
    ));
    expect(res.statusCode).toBe(429);
    expect(res.headers['Retry-After']).toBeDefined();
    expect(Array.isArray(res.headers['Retry-After'])).toBe(true);
    const [secondsStr] = res.headers['Retry-After'] as string[];
    expect(Number(secondsStr)).toBeGreaterThan(0);
    expect(Number(secondsStr)).toBeLessThanOrEqual(3600);
  });

  test('accepts a valid OAuth bearer and exposes only scoped tools', async () => {
    const { accessToken } = await issueTokens({
      clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], accessTtlSeconds: 3600, refreshTtlSeconds: 86400,
    });
    const res = await handler({
      headers: { authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    } as any);
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    const names = body.result.tools.map((t: any) => t.name);
    expect(names).toContain('jira_search');
    expect(names).not.toContain('jira_create_issue');
  });

  test('denies tools/call when scope is missing', async () => {
    const { accessToken } = await issueTokens({
      clientId: 'c-1', userId: 'acc-1', installationId: 'inst-1',
      scopes: ['jira.read'], accessTtlSeconds: 3600, refreshTtlSeconds: 86400,
    });
    const res = await handler({
      headers: { authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 2, method: 'tools/call',
        params: { name: 'jira_create_issue', arguments: {} },
      }),
    } as any);
    expect(res.statusCode).toBe(403);
  });
});
