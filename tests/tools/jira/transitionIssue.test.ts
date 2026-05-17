import { jiraTransitionIssue } from '../../../src/tools/jira/transitionIssue';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), '')
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const, teamId: null, scopes: null };
beforeEach(() => mockRequestJira.mockReset());

it('looks up transitions by name and POSTs the matching id', async () => {
  mockRequestJira
    .mockResolvedValueOnce({ ok: true, json: async () => ({ transitions: [
      { id: '11', name: 'To Do' }, { id: '21', name: 'In Progress' }, { id: '31', name: 'Done' }
    ]}) })
    .mockResolvedValueOnce({ ok: true, status: 204, json: async () => ({}) });

  const r = await jiraTransitionIssue({ issueKey: 'A-1', transitionName: 'in progress' }, user);
  expect(mockRequestJira).toHaveBeenCalledTimes(2);
  const [, postInit] = mockRequestJira.mock.calls[1];
  expect(JSON.parse(postInit.body)).toEqual({ transition: { id: '21' } });
  expect(r.isError).toBeFalsy();
});

it('accepts transitionId directly without the lookup call', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: true, status: 204, json: async () => ({}) });
  const r = await jiraTransitionIssue({ issueKey: 'A-1', transitionId: '31' }, user);
  expect(mockRequestJira).toHaveBeenCalledTimes(1);
  expect(r.isError).toBeFalsy();
});

it('reports available transitions when name not found', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: true, json: async () => ({ transitions: [
    { id: '11', name: 'To Do' }, { id: '21', name: 'Done' }
  ]}) });
  const r = await jiraTransitionIssue({ issueKey: 'A-1', transitionName: 'Resolve' }, user);
  expect(r.isError).toBe(true);
  expect(r.content[0].text).toMatch(/available: To Do, Done/);
});
