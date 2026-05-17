import { writeAuditRow } from '../../src/storage/auditLog';
import sql from '@forge/sql';

const execute = jest.fn().mockResolvedValue({ rows: [] });
const bindParams = jest.fn().mockReturnValue({ execute });
(sql.prepare as jest.Mock).mockReturnValue({ bindParams });

beforeEach(() => {
  execute.mockClear();
  bindParams.mockClear();
  (sql.prepare as jest.Mock).mockClear();
});

it('inserts a row with the supplied fields', async () => {
  await writeAuditRow({
    userId: 'u1',
    toolName: 'jira_create_issue',
    mcpMethod: 'tools/call',
    inputSummary: 'projectKey=AUTH',
    resultStatus: 'ok',
    durationMs: 42,
  });
  const args = bindParams.mock.calls[0];
  expect(args).toEqual(expect.arrayContaining(['u1', 'jira_create_issue', 'tools/call', 'projectKey=AUTH', 'ok', 42]));
  expect(execute).toHaveBeenCalledTimes(1);
});

it('does not throw if the underlying execute fails (audit must not break user calls)', async () => {
  execute.mockRejectedValueOnce(new Error('connection lost'));
  const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  await expect(writeAuditRow({
    userId: 'u', toolName: 't', mcpMethod: 'tools/call',
    inputSummary: '', resultStatus: 'err', durationMs: 0
  })).resolves.toBeUndefined();
  errSpy.mockRestore();
});
