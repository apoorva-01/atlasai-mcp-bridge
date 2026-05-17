import api from '@forge/api';
import { jiraSearch, jiraSearchTool } from '../../../src/tools/jira/search';

describe('jira_search', () => {
  const user = { id: 'u', installationId: 'i', plan: 'free' as const };

  beforeEach(() => jest.clearAllMocks());

  test('tool descriptor has expected shape', () => {
    expect(jiraSearchTool.name).toBe('jira_search');
    expect(jiraSearchTool.requiredPlan).toBe('free');
    expect(jiraSearchTool.inputSchema.required).toEqual(['query']);
  });

  test('treats input as JQL when it contains "="', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ issues: [
        { key: 'AUTH-1', fields: { summary: 'Login bug', status: { name: 'Open' }, assignee: null, priority: { name: 'High' } } }
      ]})
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    const result = await jiraSearch({ query: 'project = AUTH AND status = Open' }, user);

    const calledUrl = mockRequest.mock.calls[0][0];
    expect(calledUrl).toContain('jql=project%20%3D%20AUTH%20AND%20status%20%3D%20Open');
    expect(result.content[0].text).toContain('AUTH-1');
    expect(result.content[0].text).toContain('Login bug');
  });

  test('wraps natural-language query in text search JQL', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ issues: [] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    await jiraSearch({ query: 'login timeout' }, user);

    const calledUrl = mockRequest.mock.calls[0][0];
    expect(decodeURIComponent(calledUrl)).toContain('text ~ "login timeout" ORDER BY updated DESC');
  });

  test('caps maxResults at 20', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ issues: [] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    await jiraSearch({ query: 'x', maxResults: 500 }, user);
    expect(mockRequest.mock.calls[0][0]).toContain('maxResults=20');
  });

  test('returns isError when Jira returns no issues array', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ errorMessages: ['bad jql'] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    const result = await jiraSearch({ query: 'project = NOPE' }, user);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('bad jql');
  });

  test('always scopes by projectKey even when query is JQL', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ issues: [] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    await jiraSearch({ query: 'status = Open', projectKey: 'AUTH' }, user);
    const url = decodeURIComponent(mockRequest.mock.calls[0][0]);
    expect(url).toContain('project = AUTH AND (status = Open)');
  });

  test('escapes backslashes in natural-language query', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ issues: [] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    await jiraSearch({ query: 'path\\to\\thing' }, user);
    const url = decodeURIComponent(mockRequest.mock.calls[0][0]);
    expect(url).toContain('text ~ "path\\\\to\\\\thing"');
  });

  test('uses non-deprecated /search/jql endpoint', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ issues: [] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });
    await jiraSearch({ query: 'x' }, user);
    expect(mockRequest.mock.calls[0][0]).toContain('/rest/api/3/search/jql');
  });
});
