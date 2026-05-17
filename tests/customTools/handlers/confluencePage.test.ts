import { runConfluencePageTool } from '../../../src/customTools/handlers/confluencePage';

const mockRequestConfluence = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestConfluence: mockRequestConfluence }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), ''),
}));
const user = { id: 'u', installationId: 'i', plan: 'pro' as const, teamId: null, scopes: null };
beforeEach(() => mockRequestConfluence.mockReset());

it('fetches the configured page id and returns its title + body text', async () => {
  mockRequestConfluence.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ id: '42', title: 'Onboarding', body: { storage: { value: '<p>Welcome <strong>aboard</strong></p>' } } }),
  });
  const r = await runConfluencePageTool({ pageId: '42' }, {}, user);
  expect(mockRequestConfluence.mock.calls[0][0]).toContain('/wiki/api/v2/pages/42');
  expect(r.isError).toBeFalsy();
  expect(r.content[0].text).toContain('Onboarding');
  expect(r.content[0].text).toContain('Welcome aboard');
});

it('returns isError on non-2xx', async () => {
  mockRequestConfluence.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ errors: [{ title: 'gone' }] }) });
  const r = await runConfluencePageTool({ pageId: '999' }, {}, user);
  expect(r.isError).toBe(true);
});

it('rejects an empty pageId in config without HTTP call', async () => {
  const r = await runConfluencePageTool({ pageId: '' }, {}, user);
  expect(r.isError).toBe(true);
  expect(mockRequestConfluence).not.toHaveBeenCalled();
});
