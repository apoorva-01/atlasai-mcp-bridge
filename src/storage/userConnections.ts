// NOTE: @forge/sql v3 does NOT expose a tagged-template SQL API.
// The real surface is sql.prepare(query).bindParams(...args).execute()
// and sql.executeRaw(query) for parameterless queries.
import { sql } from '@forge/sql';
import { randomUUID } from 'crypto';
import { UserConnectionRow, PublicUserConnection } from './schema';

export async function createUserConnection(args: {
  atlassianId: string;
  displayName: string;
  email: string;
  tokenHash: string;
  tokenExpiry: number;
  planTier?: 'free' | 'standard' | 'pro' | 'enterprise';
}): Promise<void> {
  const id = randomUUID();
  const created_at = Date.now();

  await sql
    .prepare(
      `INSERT INTO user_connections
         (id, atlassian_id, display_name, email, token_hash, token_expiry, plan_tier, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         token_hash = VALUES(token_hash),
         token_expiry = VALUES(token_expiry),
         is_active = TRUE`
    )
    .bindParams(
      id,
      args.atlassianId,
      args.displayName,
      args.email,
      args.tokenHash,
      args.tokenExpiry,
      args.planTier ?? 'free',
      true,
      created_at
    )
    .execute();
}

export async function listUserConnections(): Promise<UserConnectionRow[]> {
  const result = await sql
    .prepare<UserConnectionRow>(
      `SELECT id, atlassian_id, display_name, email, token_hash, token_expiry,
              plan_tier, team_id, is_active, created_at, last_active
       FROM user_connections
       WHERE is_active = TRUE
       ORDER BY created_at DESC`
    )
    .execute();
  return result.rows as UserConnectionRow[];
}

export async function listPublicUserConnections(): Promise<PublicUserConnection[]> {
  // Project: exclude token_hash and token_expiry from the wire
  const result = await sql.prepare<PublicUserConnection>(`
    SELECT id, atlassian_id, display_name, email,
           plan_tier, team_id, is_active, created_at, last_active
    FROM user_connections
    WHERE is_active = TRUE
    ORDER BY created_at DESC
  `).execute();
  return result.rows;
}

export async function findUserConnectionByAtlassianId(
  atlassianId: string
): Promise<UserConnectionRow | null> {
  const result = await sql.prepare<UserConnectionRow>(`
    SELECT id, atlassian_id, display_name, email, token_hash, token_expiry,
           plan_tier, team_id, is_active, created_at, last_active
    FROM user_connections
    WHERE atlassian_id = ?
  `).bindParams(atlassianId).execute();
  return result.rows[0] ?? null;
}

export async function deactivateUserConnection(atlassianId: string): Promise<void> {
  await sql
    .prepare(`UPDATE user_connections SET is_active = FALSE WHERE atlassian_id = ?`)
    .bindParams(atlassianId)
    .execute();
}
