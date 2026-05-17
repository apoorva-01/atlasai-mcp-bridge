import { jiraAddComment } from '../../../src/tools/jira/addComment';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), '')
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const, teamId: null, scopes: null };
beforeEach(() => mockRequestJira.mockReset());

it('POSTs an ADF-wrapped comment and returns the new id', async () => {
  mockRequestJira.mockResolvedValueOnce({
    ok: true, status: 201, json: async () => ({ id: '10005' })
  });
  const r = await jiraAddComment({ issueKey: 'A-1', body: 'hello world' }, user);
  const [, init] = mockRequestJira.mock.calls[0];
  const sent = JSON.parse(init.body);
  expect(sent.body.type).toBe('doc');
  expect(sent.body.content[0].content[0].text).toBe('hello world');
  expect(r.content[0].text).toMatch(/10005/);
});

it('rejects empty body', async () => {
  const r = await jiraAddComment({ issueKey: 'A-1', body: '' }, user);
  expect(r.isError).toBe(true);
  expect(mockRequestJira).not.toHaveBeenCalled();
});
