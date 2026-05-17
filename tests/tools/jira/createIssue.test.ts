import { jiraCreateIssue } from '../../../src/tools/jira/createIssue';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (strings: TemplateStringsArray, ...vals: any[]) =>
    strings.reduce((acc, s, i) => acc + s + (vals[i] ?? ''), '')
}));

const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const, teamId: null, scopes: null };

beforeEach(() => mockRequestJira.mockReset());

it('POSTs to /rest/api/3/issue and returns the new key', async () => {
  mockRequestJira.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ key: 'AUTH-42', id: '10042', self: 'https://x/AUTH-42' })
  });

  const result = await jiraCreateIssue(
    { projectKey: 'AUTH', issueType: 'Task', summary: 'Test', description: 'Body' },
    user
  );

  expect(mockRequestJira).toHaveBeenCalledTimes(1);
  const [, init] = mockRequestJira.mock.calls[0];
  expect(init.method).toBe('POST');
  const body = JSON.parse(init.body);
  expect(body.fields.project.key).toBe('AUTH');
  expect(body.fields.issuetype.name).toBe('Task');
  expect(body.fields.summary).toBe('Test');
  expect(result.isError).toBeFalsy();
  expect(result.content[0].text).toContain('AUTH-42');
});

it('returns isError when Jira responds with errors', async () => {
  mockRequestJira.mockResolvedValueOnce({
    ok: false,
    json: async () => ({ errorMessages: ['Project does not exist'] })
  });

  const result = await jiraCreateIssue(
    { projectKey: 'NOPE', issueType: 'Task', summary: 'x' },
    user
  );

  expect(result.isError).toBe(true);
  expect(result.content[0].text).toMatch(/Project does not exist/);
});

it('rejects unknown cf_ shortnames before calling Jira', async () => {
  const result = await jiraCreateIssue(
    { projectKey: 'AUTH', issueType: 'Task', summary: 'x', extraFields: { cf_storypoints: 5 } },
    user
  );
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toMatch(/unknown custom field/i);
  expect(mockRequestJira).not.toHaveBeenCalled();
});
