import sql from '@forge/sql';
import { randomUUID } from 'crypto';

export interface AuditRow {
  userId: string;
  toolName: string | null;
  mcpMethod: string;
  inputSummary: string;
  resultStatus: 'ok' | 'err' | 'denied';
  durationMs: number;
}

export interface AuditStats {
  callsLast24h: number;
  topToolLast24h: string | null;
  errorRateLast24h: number;
}

export async function writeAuditRow(row: AuditRow): Promise<void> {
  try {
    await sql.prepare(
      `INSERT INTO audit_log
         (id, user_id, tool_name, mcp_method, input_summary, result_status, duration_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bindParams(
      randomUUID(), row.userId, row.toolName, row.mcpMethod,
      row.inputSummary.slice(0, 500), row.resultStatus, row.durationMs, Date.now()
    ).execute();
  } catch (err) {
    // Boundary: audit is best-effort. Logging only.
    console.error('audit_log write failed:', err);
  }
}

export async function getAuditStats(): Promise<AuditStats> {
  const cutoff = Date.now() - 24 * 3_600_000;

  const countResult = await sql
    .prepare<{ c: number }>(`SELECT COUNT(*) AS c FROM audit_log WHERE created_at > ?`)
    .bindParams(cutoff)
    .execute();
  const callsLast24h = Number(countResult.rows[0]?.c ?? 0);

  const topResult = await sql
    .prepare<{ tool_name: string; c: number }>(
      `SELECT tool_name, COUNT(*) AS c FROM audit_log
       WHERE created_at > ? AND tool_name IS NOT NULL
       GROUP BY tool_name ORDER BY c DESC LIMIT 1`
    )
    .bindParams(cutoff)
    .execute();
  const topToolLast24h: string | null = topResult.rows[0]?.tool_name ?? null;

  const errResult = await sql
    .prepare<{ c: number }>(
      `SELECT (SUM(CASE WHEN result_status='err' THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*),0)) AS c
       FROM audit_log WHERE created_at > ?`
    )
    .bindParams(cutoff)
    .execute();
  const errorRateLast24h = Number(errResult.rows[0]?.c ?? 0);

  return { callsLast24h, topToolLast24h, errorRateLast24h };
}
