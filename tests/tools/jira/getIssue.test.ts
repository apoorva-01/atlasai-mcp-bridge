import api from '@forge/api';
import { jiraGetIssue, jiraGetIssueTool } from '../../../src/tools/jira/getIssue';

describe('jira_get_issue', () => {
  const user = { id: 'u', installationId: 'i', plan: 'free' as const, teamId: null, scopes: null };
  beforeEach(() => jest.clearAllMocks());

  test('tool descriptor', () => {
    expect(jiraGetIssueTool.name).toBe('jira_get_issue');
    expect(jiraGetIssueTool.inputSchema.required).toEqual(['issueKey']);
  });

  test('calls correct endpoint with expand=renderedFields', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({
        key: 'AUTH-1',
        fields: {
          summary: 'Login bug',
          description: 'desc text',
          status: { name: 'Open' },
          assignee: { displayName: 'Jane' },
          reporter: { displayName: 'John' },
          priority: { name: 'High' },
          comment: { comments: [] }
        }
      })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    const result = await jiraGetIssue({ issueKey: 'AUTH-1' }, user);

    expect(mockRequest.mock.calls[0][0]).toContain('/rest/api/3/issue/AUTH-1');
    expect(mockRequest.mock.calls[0][0]).toContain('expand=renderedFields');
    expect(mockRequest.mock.calls[0][0]).not.toContain('changelog');
    expect(result.content[0].text).toContain('AUTH-1');
    expect(result.content[0].text).toContain('Jane');
  });

  test('prefers renderedFields.description over ADF', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({
        key: 'AUTH-2',
        renderedFields: { description: '<p>Hello <b>HTML</b></p>' },
        fields: {
          summary: 's',
          description: { content: [{ type: 'doc' }] },
          status: { name: 'Open' },
          assignee: null,
          reporter: null,
          priority: null,
          comment: { comments: [] }
        }
      })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    const result = await jiraGetIssue({ issueKey: 'AUTH-2' }, user);
    expect(result.content[0].text).toContain('Hello HTML');
    expect(result.content[0].text).not.toContain('<b>');
  });

  test('includes last 10 comments', async () => {
    const comments = Array.from({ length: 15 }, (_, i) => ({
      author: { displayName: `u${i}` },
      body: `comment ${i}`,
      created: '2026-05-17T00:00:00Z'
    }));
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({
        key: 'AUTH-1',
        fields: {
          summary: 's', description: '', status: { name: 'Open' },
          assignee: null, reporter: { displayName: 'r' }, priority: null,
          comment: { comments }
        }
      })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    const result = await jiraGetIssue({ issueKey: 'AUTH-1' }, user);
    expect(result.content[0].text).toContain('comment 14');
    expect(result.content[0].text).toContain('comment 5');
    expect(result.content[0].text).not.toContain('comment 4');
  });

  test('returns isError on 404', async () => {
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({ errorMessages: ['Issue does not exist'] })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    const result = await jiraGetIssue({ issueKey: 'NOPE-1' }, user);
    expect(result.isError).toBe(true);
  });

  test('extracts plain text from ADF comment body', async () => {
    const adfBody = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [
          { type: 'text', text: 'Hello ' },
          { type: 'text', text: 'world' }
        ]}
      ]
    };
    const mockRequest = jest.fn().mockResolvedValue({
      json: () => Promise.resolve({
        key: 'AUTH-3',
        fields: {
          summary: 's', description: '', status: { name: 'Open' },
          assignee: null, reporter: null, priority: null,
          comment: { comments: [{ author: { displayName: 'Alice' }, body: adfBody, created: '2026-01-01' }] }
        }
      })
    });
    (api.asApp as jest.Mock).mockReturnValue({ requestJira: mockRequest });

    const result = await jiraGetIssue({ issueKey: 'AUTH-3' }, user);
    expect(result.content[0].text).toContain('Hello world');
  });
});
