import { confluenceCreatePage } from '../../../src/tools/confluence/createPage';

const mockRequestConfluence = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestConfluence: mockRequestConfluence }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), '')
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const, teamId: null, scopes: null };
beforeEach(() => mockRequestConfluence.mockReset());

it('POSTs to /wiki/api/v2/pages and returns the new id and url', async () => {
  mockRequestConfluence.mockResolvedValueOnce({
    ok: true, status: 200,
    json: async () => ({ id: '99', title: 'Hi', _links: { webui: '/spaces/X/pages/99' } })
  });
  const r = await confluenceCreatePage(
    { spaceId: '12345', title: 'Hi', body: '<p>hello</p>' },
    user
  );
  const [url, init] = mockRequestConfluence.mock.calls[0];
  expect(url).toContain('/wiki/api/v2/pages');
  expect(init.method).toBe('POST');
  const sent = JSON.parse(init.body);
  expect(sent.spaceId).toBe('12345');
  expect(sent.title).toBe('Hi');
  expect(sent.body.representation).toBe('storage');
  expect(sent.body.value).toBe('<p>hello</p>');
  expect(r.content[0].text).toMatch(/99/);
});

it('returns isError on non-2xx', async () => {
  mockRequestConfluence.mockResolvedValueOnce({
    ok: false, status: 403,
    json: async () => ({ errors: [{ title: 'forbidden' }] })
  });
  const r = await confluenceCreatePage(
    { spaceId: 'x', title: 't', body: 'b' }, user
  );
  expect(r.isError).toBe(true);
});
