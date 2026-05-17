import { jsmCreateRequest } from '../../../src/tools/jsm/createRequest';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), ''),
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const, teamId: null, scopes: null };
beforeEach(() => mockRequestJira.mockReset());

it('POSTs to /rest/servicedeskapi/request with the required fields', async () => {
  mockRequestJira.mockResolvedValueOnce({
    ok: true, status: 201,
    json: async () => ({ issueKey: 'SDESK-9' }),
  });
  const r = await jsmCreateRequest({
    serviceDeskId: '1',
    requestTypeId: '10',
    summary: 'Need access',
    description: 'Please grant',
  }, user);
  const [, init] = mockRequestJira.mock.calls[0];
  const body = JSON.parse(init.body);
  expect(body.serviceDeskId).toBe('1');
  expect(body.requestTypeId).toBe('10');
  expect(body.requestFieldValues.summary).toBe('Need access');
  expect(body.requestFieldValues.description).toBe('Please grant');
  expect(r.content[0].text).toContain('SDESK-9');
});

it('returns isError on non-2xx', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ errorMessage: 'bad' }) });
  const r = await jsmCreateRequest({ serviceDeskId: '1', requestTypeId: '10', summary: 'x' }, user);
  expect(r.isError).toBe(true);
});
