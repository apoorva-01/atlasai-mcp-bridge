import { jsmGetRequest } from '../../../src/tools/jsm/getRequest';

const mockRequestJira = jest.fn();
jest.mock('@forge/api', () => ({
  __esModule: true,
  default: { asApp: () => ({ requestJira: mockRequestJira }) },
  route: (s: TemplateStringsArray, ...v: any[]) => s.reduce((a, x, i) => a + x + (v[i] ?? ''), ''),
}));
const user = { id: 'u1', installationId: 'i1', plan: 'standard' as const, teamId: null, scopes: null };
beforeEach(() => mockRequestJira.mockReset());

it('GETs the request + comments and returns a formatted summary', async () => {
  mockRequestJira
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        issueKey: 'SDESK-1',
        currentStatus: { status: 'Open' },
        reporter: { displayName: 'Alice' },
        requestFieldValues: [
          { fieldId: 'summary', value: 'Printer broken' },
          { fieldId: 'description', value: 'Stuck on PC LOAD LETTER' },
        ],
      }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        values: [
          { author: { displayName: 'Bob' }, body: 'On it', created: '2026-05-17T10:00:00Z' },
        ],
      }),
    });
  const r = await jsmGetRequest({ issueKey: 'SDESK-1' }, user);
  expect(r.isError).toBeFalsy();
  const text = r.content[0].text;
  expect(text).toContain('SDESK-1');
  expect(text).toContain('Printer broken');
  expect(text).toContain('PC LOAD LETTER');
  expect(text).toContain('Bob');
  expect(text).toContain('On it');
});

it('returns isError when the request lookup fails', async () => {
  mockRequestJira.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ errorMessage: 'Not found' }) });
  const r = await jsmGetRequest({ issueKey: 'NOPE-99' }, user);
  expect(r.isError).toBe(true);
});
