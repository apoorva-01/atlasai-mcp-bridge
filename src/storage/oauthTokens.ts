import sql from '@forge/sql';
import { randomBytes, createHash } from 'crypto';
import { randomUUID } from 'crypto';

export interface OauthTokenRow {
  id: string;
  access_token_hash: string;
  refresh_token_hash: string | null;
  client_id: string;
  user_id: string;
  installation_id: string;
  scopes_json: string;
  access_expires_at: number;
  refresh_expires_at: number | null;
  revoked: number;
  created_at: number;
}

function hash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function issueTokens(args: {
  clientId: string;
  userId: string;
  installationId: string;
  scopes: string[];
  accessTtlSeconds: number;
  refreshTtlSeconds: number;
}): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
  const accessToken = randomBytes(32).toString('hex');
  const refreshToken = randomBytes(32).toString('hex');
  const now = Date.now();
  await sql.prepare(
    `INSERT INTO oauth_tokens
       (id, access_token_hash, refresh_token_hash, client_id, user_id, installation_id,
        scopes_json, access_expires_at, refresh_expires_at, revoked, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).bindParams(
    randomUUID(), hash(accessToken), hash(refreshToken),
    args.clientId, args.userId, args.installationId,
    JSON.stringify(args.scopes),
    now + args.accessTtlSeconds * 1000,
    now + args.refreshTtlSeconds * 1000,
    now,
  ).execute();
  return { accessToken, refreshToken, expiresIn: args.accessTtlSeconds };
}

export async function findByAccessToken(token: string): Promise<OauthTokenRow | null> {
  const result = await sql.prepare<OauthTokenRow>(
    `SELECT * FROM oauth_tokens WHERE access_token_hash = ?`
  ).bindParams(hash(token)).execute();
  const row = result.rows[0];
  if (!row) return null;
  if (row.revoked) return null;
  if (row.access_expires_at < Date.now()) return null;
  return row;
}

export async function findByRefreshToken(token: string): Promise<OauthTokenRow | null> {
  const result = await sql.prepare<OauthTokenRow>(
    `SELECT * FROM oauth_tokens WHERE refresh_token_hash = ?`
  ).bindParams(hash(token)).execute();
  const row = result.rows[0];
  if (!row) return null;
  if (row.revoked) return null;
  if (row.refresh_expires_at && row.refresh_expires_at < Date.now()) return null;
  return row;
}

export async function rotateRefreshToken(oldRefresh: string): Promise<
  { accessToken: string; refreshToken: string; expiresIn: number } | null
> {
  const old = await findByRefreshToken(oldRefresh);
  if (!old) return null;
  await sql.prepare(`UPDATE oauth_tokens SET revoked = 1 WHERE id = ?`)
    .bindParams(old.id).execute();
  return await issueTokens({
    clientId: old.client_id,
    userId: old.user_id,
    installationId: old.installation_id,
    scopes: JSON.parse(old.scopes_json),
    accessTtlSeconds: 3600,
    refreshTtlSeconds: 86400 * 30,
  });
}

export async function revokeByAccessToken(token: string): Promise<void> {
  await sql.prepare(`UPDATE oauth_tokens SET revoked = 1 WHERE access_token_hash = ?`)
    .bindParams(hash(token)).execute();
}
