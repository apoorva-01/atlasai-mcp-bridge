import { runJiraFilterTool } from '../../../src/customTools/handlers/jiraFilter';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), ''),
}));
const user = { id: 'u', installationId: 'i', plan: 'pro' as const, teamId: null, scopes: null };
beforeEach(() => mockRequestJira.mockReset());

it('resolves the filter id to JQL then runs /search', async () => {
  mockRequestJira
    .mockResolvedValueOnce({ ok: true, json: async () => ({ id: '100', jql: 'assignee = currentUser()' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ issues: [
      { key: 'PROJ-1', fields: { summary: 'Hello', status: { name: 'Open' } } },
    ]}) });
  const r = await runJiraFilterTool({ filterId: '100' }, {}, user);
  expect(mockRequestJira).toHaveBeenCalledTimes(2);
  expect(mockRequestJira.mock.calls[0][0]).toContain('/rest/api/3/filter/100');
  expect(mockRequestJira.mock.calls[1][0]).toContain('/rest/api/3/search');
  expect(r.content[0].text).toContain('PROJ-1');
  expect(r.content[0].text).toContain('Hello');
});

it('returns isError when the filter id is unknown', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ errorMessages: ['Filter not found'] }) });
  const r = await runJiraFilterTool({ filterId: '999' }, {}, user);
  expect(r.isError).toBe(true);
  expect(r.content[0].text).toMatch(/Filter not found/);
});
