import { jiraUpdateIssue } from '../../../src/tools/jira/updateIssue';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (strings: TemplateStringsArray, ...vals: any[]) =>
    strings.reduce((acc, s, i) => acc + s + (vals[i] ?? ''), '')
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const, teamId: null, scopes: null };
beforeEach(() => mockRequestJira.mockReset());

it('PUTs to /rest/api/3/issue/{key} with the fields payload', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: true, status: 204, json: async () => ({}) });

  const result = await jiraUpdateIssue(
    { issueKey: 'AUTH-1', fields: { summary: 'New', priority: { name: 'High' } } },
    user
  );

  const [url, init] = mockRequestJira.mock.calls[0];
  expect(url).toContain('/rest/api/3/issue/AUTH-1');
  expect(init.method).toBe('PUT');
  expect(JSON.parse(init.body)).toEqual({
    fields: { summary: 'New', priority: { name: 'High' } }
  });
  expect(result.isError).toBeFalsy();
  expect(result.content[0].text).toMatch(/Updated AUTH-1/);
});

it('returns isError on non-2xx', async () => {
  mockRequestJira.mockResolvedValueOnce({
    ok: false, status: 400,
    json: async () => ({ errors: { summary: 'is required' } })
  });
  const result = await jiraUpdateIssue({ issueKey: 'AUTH-1', fields: { summary: '' } }, user);
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toMatch(/is required/);
});

it('rejects empty fields object', async () => {
  const result = await jiraUpdateIssue({ issueKey: 'AUTH-1', fields: {} }, user);
  expect(result.isError).toBe(true);
  expect(mockRequestJira).not.toHaveBeenCalled();
});
