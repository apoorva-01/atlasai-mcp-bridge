import { writeAuditRow, getAuditStats } from '../../src/storage/auditLog';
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

describe('getAuditStats', () => {
  it('returns zeros and null when audit_log is empty', async () => {
    // Three prepare calls: count, top tool, error rate — all return { c: 0 }
    const emptyExecute = jest.fn().mockResolvedValue({ rows: [{ c: 0 }] });
    const emptyBindParams = jest.fn().mockReturnValue({ execute: emptyExecute });
    (sql.prepare as jest.Mock).mockReturnValue({ bindParams: emptyBindParams });

    const stats = await getAuditStats();

    expect(stats.callsLast24h).toBe(0);
    expect(stats.topToolLast24h).toBeNull();
    expect(stats.errorRateLast24h).toBe(0);
    expect(sql.prepare).toHaveBeenCalledTimes(3);
  });

  it('returns correct values when audit_log has data', async () => {
    const countExec = jest.fn().mockResolvedValue({ rows: [{ c: 42 }] });
    const topExec = jest.fn().mockResolvedValue({ rows: [{ tool_name: 'jira_search_issues', c: 30 }] });
    const errExec = jest.fn().mockResolvedValue({ rows: [{ c: 9.52 }] });

    (sql.prepare as jest.Mock)
      .mockReturnValueOnce({ bindParams: jest.fn().mockReturnValue({ execute: countExec }) })
      .mockReturnValueOnce({ bindParams: jest.fn().mockReturnValue({ execute: topExec }) })
      .mockReturnValueOnce({ bindParams: jest.fn().mockReturnValue({ execute: errExec }) });

    const stats = await getAuditStats();

    expect(stats.callsLast24h).toBe(42);
    expect(stats.topToolLast24h).toBe('jira_search_issues');
    expect(stats.errorRateLast24h).toBeCloseTo(9.52);
    expect(sql.prepare).toHaveBeenCalledTimes(3);
  });
});
