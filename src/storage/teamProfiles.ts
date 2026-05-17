import sql from '@forge/sql';
import { randomUUID } from 'crypto';

export interface TeamProfile {
  id: string;
  installationId: string;
  name: string;
  allowedToolNames: string[];
  createdAt: number;
}

interface TeamProfileRow {
  id: string;
  installation_id: string;
  name: string;
  allowed_tool_names_json: string | null;
  created_at: number;
}

function rowToProfile(r: TeamProfileRow): TeamProfile {
  let allowed: string[] = [];
  if (r.allowed_tool_names_json) {
    try { allowed = JSON.parse(r.allowed_tool_names_json); } catch { allowed = []; }
  }
  return {
    id: r.id,
    installationId: r.installation_id,
    name: r.name,
    allowedToolNames: allowed,
    createdAt: r.created_at,
  };
}

export async function createTeamProfile(args: {
  installationId: string;
  name: string;
  allowedToolNames: string[];
}): Promise<string> {
  const id = randomUUID();
  await sql.prepare(
    `INSERT INTO team_profiles (id, installation_id, name, allowed_tool_names_json, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).bindParams(
    id, args.installationId, args.name, JSON.stringify(args.allowedToolNames), Date.now()
  ).execute();
  return id;
}

export async function listTeamProfiles(installationId: string): Promise<TeamProfile[]> {
  const result = await sql.prepare<TeamProfileRow>(
    `SELECT id, installation_id, name, allowed_tool_names_json, created_at
     FROM team_profiles WHERE installation_id = ? ORDER BY name`
  ).bindParams(installationId).execute();
  return (result.rows as TeamProfileRow[]).map(rowToProfile);
}

export async function getTeamProfile(installationId: string, teamId: string): Promise<TeamProfile | null> {
  const result = await sql.prepare<TeamProfileRow>(
    `SELECT id, installation_id, name, allowed_tool_names_json, created_at
     FROM team_profiles WHERE installation_id = ? AND id = ?`
  ).bindParams(installationId, teamId).execute();
  const row = result.rows[0] as TeamProfileRow | undefined;
  return row ? rowToProfile(row) : null;
}

export async function deleteTeamProfile(installationId: string, teamId: string): Promise<void> {
  await sql.prepare(
    `DELETE FROM team_profiles WHERE installation_id = ? AND id = ?`
  ).bindParams(installationId, teamId).execute();
  await sql.prepare(
    `UPDATE user_connections SET team_id = NULL WHERE team_id = ?`
  ).bindParams(teamId).execute();
}

export async function setUserTeam(atlassianId: string, teamId: string | null): Promise<void> {
  await sql.prepare(
    `UPDATE user_connections SET team_id = ? WHERE atlassian_id = ?`
  ).bindParams(teamId, atlassianId).execute();
}
