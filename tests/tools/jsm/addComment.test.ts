import { jsmAddComment } from '../../../src/tools/jsm/addComment';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), ''),
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const, teamId: null, scopes: null };
beforeEach(() => mockRequestJira.mockReset());

it('POSTs comment and returns the id; defaults to public=true', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: '12345' }) });
  const r = await jsmAddComment({ issueKey: 'SDESK-1', body: 'hello' }, user);
  const [, init] = mockRequestJira.mock.calls[0];
  const sent = JSON.parse(init.body);
  expect(sent.body).toBe('hello');
  expect(sent.public).toBe(true);
  expect(r.content[0].text).toContain('12345');
});

it('rejects empty body without HTTP call', async () => {
  const r = await jsmAddComment({ issueKey: 'SDESK-1', body: '   ' }, user);
  expect(r.isError).toBe(true);
  expect(mockRequestJira).not.toHaveBeenCalled();
});
