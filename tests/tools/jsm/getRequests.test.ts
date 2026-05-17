import { jsmGetRequests } from '../../../src/tools/jsm/getRequests';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), ''),
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const, teamId: null, scopes: null };
beforeEach(() => mockRequestJira.mockReset());

it('GETs /rest/servicedeskapi/request and returns a summary list', async () => {
  mockRequestJira.mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      values: [
        { issueKey: 'SDESK-1', requestTypeId: '10', currentStatus: { status: 'Open' }, reporter: { displayName: 'A' }, requestFieldValues: [{ fieldId: 'summary', value: 'Help' }] },
        { issueKey: 'SDESK-2', requestTypeId: '10', currentStatus: { status: 'Closed' }, reporter: { displayName: 'B' }, requestFieldValues: [{ fieldId: 'summary', value: 'Fixed' }] },
      ],
    }),
  });
  const r = await jsmGetRequests({ requestOwnership: 'OWNED_REQUESTS', limit: 10 }, user);
  const [url] = mockRequestJira.mock.calls[0];
  expect(url).toContain('/rest/servicedeskapi/request');
  expect(url).toContain('requestOwnership=OWNED_REQUESTS');
  expect(url).toContain('limit=10');
  expect(r.isError).toBeFalsy();
  expect(r.content[0].text).toContain('SDESK-1');
  expect(r.content[0].text).toContain('SDESK-2');
});

it('clamps limit to 50 max', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: true, json: async () => ({ values: [] }) });
  await jsmGetRequests({ limit: 999 }, user);
  expect(mockRequestJira.mock.calls[0][0]).toContain('limit=50');
});

it('returns isError when JSM responds with non-2xx', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ errorMessage: 'No JSM access' }) });
  const r = await jsmGetRequests({}, user);
  expect(r.isError).toBe(true);
  expect(r.content[0].text).toMatch(/No JSM access/);
});
