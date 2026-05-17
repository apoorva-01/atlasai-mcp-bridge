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
}): Promise<UserConnectionRow> {
  const row: UserConnectionRow = {
    id: randomUUID(),
    atlassian_id: args.atlassianId,
    display_name: args.displayName,
    email: args.email,
    token_hash: args.tokenHash,
    token_expiry: args.tokenExpiry,
    plan_tier: args.planTier ?? 'free',
    team_id: null,
    is_active: true,
    created_at: Date.now(),
    last_active: null,
  };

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
      row.id,
      row.atlassian_id,
      row.display_name,
      row.email,
      row.token_hash,
      row.token_expiry,
      row.plan_tier,
      row.is_active,
      row.created_at
    )
    .execute();

  return row;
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
