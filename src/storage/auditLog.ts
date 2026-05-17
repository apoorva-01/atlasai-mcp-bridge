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
