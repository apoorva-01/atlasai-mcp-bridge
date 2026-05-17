import sql from '@forge/sql';
import { randomBytes, createHash } from 'crypto';

export interface OauthClientRow {
  client_id: string;
  client_secret_hash: string | null;
  client_name: string;
  redirect_uris_json: string;
  installation_id: string;
  created_at: number;
}

export async function registerClient(args: {
  clientName: string;
  redirectUris: string[];
  installationId: string;
}): Promise<{ clientId: string; clientSecret: string }> {
  const clientId = randomBytes(16).toString('hex');
  const clientSecret = randomBytes(32).toString('hex');
  const hash = createHash('sha256').update(clientSecret).digest('hex');

  await sql.prepare(
    `INSERT INTO oauth_clients
       (client_id, client_secret_hash, client_name, redirect_uris_json, installation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bindParams(
    clientId, hash, args.clientName,
    JSON.stringify(args.redirectUris), args.installationId, Date.now(),
  ).execute();

  return { clientId, clientSecret };
}

export async function getClient(clientId: string): Promise<OauthClientRow | null> {
  const result = await sql.prepare<OauthClientRow>(
    `SELECT client_id, client_secret_hash, client_name, redirect_uris_json, installation_id, created_at
       FROM oauth_clients WHERE client_id = ?`
  ).bindParams(clientId).execute();
  return result.rows[0] ?? null;
}

export function verifyClientSecret(provided: string, storedHash: string): boolean {
  const computed = createHash('sha256').update(provided).digest('hex');
  return computed === storedHash;
}
