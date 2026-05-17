// NOTE: @forge/sql v3 does NOT expose a tagged-template SQL API.
// The real surface is sql.prepare(query).bindParams(...args).execute()
// and sql.executeRaw(query) for parameterless queries.
import sql, { migrationRunner } from '@forge/sql';
import { randomUUID } from 'crypto';
import { UserConnectionRow, PublicUserConnection } from './schema';

export async function ensureTables(): Promise<void> {
  await migrationRunner
    .enqueue('v001_create_user_connections', `
      CREATE TABLE IF NOT EXISTS user_connections (
        id              VARCHAR(36)  PRIMARY KEY,
        atlassian_id    VARCHAR(128) NOT NULL,
        display_name    VARCHAR(256),
        email           VARCHAR(256),
        token_hash      VARCHAR(64)  NOT NULL,
        token_expiry    BIGINT       NOT NULL,
        plan_tier       VARCHAR(16)  NOT NULL DEFAULT 'free',
        team_id         VARCHAR(36),
        is_active       TINYINT(1)   NOT NULL DEFAULT 1,
        created_at      BIGINT       NOT NULL,
        last_active     BIGINT,
        UNIQUE (atlassian_id),
        INDEX (token_hash),
        INDEX (is_active)
      )
    `)
    .enqueue('v002_create_audit_log', `
      CREATE TABLE IF NOT EXISTS audit_log (
        id             VARCHAR(36)  PRIMARY KEY,
        user_id        VARCHAR(128) NOT NULL,
        tool_name      VARCHAR(128),
        mcp_method     VARCHAR(64)  NOT NULL,
        input_summary  TEXT,
        result_status  VARCHAR(16),
        duration_ms    INT,
        created_at     BIGINT       NOT NULL,
        INDEX (user_id, created_at),
        INDEX (created_at)
      )
    `)
    .enqueue('v004_create_custom_tools', `
      CREATE TABLE IF NOT EXISTS custom_tools (
        id              VARCHAR(36)  PRIMARY KEY,
        installation_id VARCHAR(64)  NOT NULL,
        name            VARCHAR(64)  NOT NULL,
        description     TEXT,
        handler_type    VARCHAR(32)  NOT NULL,
        config_json     TEXT         NOT NULL,
        required_plan   VARCHAR(16)  NOT NULL DEFAULT 'pro',
        enabled         TINYINT(1)   NOT NULL DEFAULT 1,
        created_by      VARCHAR(128),
        created_at      BIGINT       NOT NULL,
        UNIQUE (installation_id, name),
        INDEX (installation_id, enabled)
      )
    `)
    .enqueue('v005_create_team_profiles', `
      CREATE TABLE IF NOT EXISTS team_profiles (
        id                       VARCHAR(36)  PRIMARY KEY,
        installation_id          VARCHAR(64)  NOT NULL,
        name                     VARCHAR(128) NOT NULL,
        allowed_tool_names_json  TEXT,
        created_at               BIGINT       NOT NULL,
        UNIQUE (installation_id, name)
      )
    `)
    .enqueue('v007_add_team_id_column', `
      ALTER TABLE user_connections
        ADD COLUMN IF NOT EXISTS team_id VARCHAR(36) NULL
    `)
    .enqueue('v008_add_team_id_index', `
      CREATE INDEX IF NOT EXISTS idx_team ON user_connections (team_id)
    `)
    .enqueue('v009_create_oauth_clients', `
      CREATE TABLE IF NOT EXISTS oauth_clients (
        client_id          VARCHAR(64)  PRIMARY KEY,
        client_secret_hash VARCHAR(64),
        client_name        VARCHAR(256) NOT NULL,
        redirect_uris_json TEXT         NOT NULL,
        installation_id    VARCHAR(64)  NOT NULL,
        created_at         BIGINT       NOT NULL,
        INDEX (installation_id)
      )
    `)
    .enqueue('v010_create_oauth_tokens', `
      CREATE TABLE IF NOT EXISTS oauth_tokens (
        id                VARCHAR(36)  PRIMARY KEY,
        access_token_hash VARCHAR(64)  NOT NULL UNIQUE,
        refresh_token_hash VARCHAR(64) UNIQUE,
        client_id         VARCHAR(64)  NOT NULL,
        user_id           VARCHAR(128) NOT NULL,
        installation_id   VARCHAR(64)  NOT NULL,
        scopes_json       TEXT         NOT NULL,
        access_expires_at BIGINT       NOT NULL,
        refresh_expires_at BIGINT,
        revoked           TINYINT(1)   NOT NULL DEFAULT 0,
        created_at        BIGINT       NOT NULL,
        INDEX (access_token_hash),
        INDEX (refresh_token_hash),
        INDEX (user_id)
      )
    `)
    .run();
}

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
