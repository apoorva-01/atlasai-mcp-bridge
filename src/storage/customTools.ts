import sql from '@forge/sql';
import { randomUUID } from 'crypto';

export type CustomToolHandlerType = 'confluence_page' | 'jira_filter';

export interface CustomToolRow {
  id: string;
  installation_id: string;
  name: string;
  description: string | null;
  handler_type: CustomToolHandlerType;
  config_json: string;
  required_plan: 'free' | 'standard' | 'pro' | 'enterprise';
  enabled: 0 | 1;
  created_by: string | null;
  created_at: number;
}

export async function createCustomTool(args: {
  installationId: string;
  name: string;
  description?: string;
  handlerType: CustomToolHandlerType;
  configJson: string;
  requiredPlan: 'free' | 'standard' | 'pro' | 'enterprise';
  createdBy?: string;
}): Promise<string> {
  const id = randomUUID();
  const created_at = Date.now();
  await sql.prepare(
    `INSERT INTO custom_tools
       (id, installation_id, name, description, handler_type, config_json, required_plan, enabled, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bindParams(
    id, args.installationId, args.name, args.description ?? null,
    args.handlerType, args.configJson, args.requiredPlan, 1,
    args.createdBy ?? null, created_at
  ).execute();
  return id;
}

export async function listCustomTools(installationId: string): Promise<CustomToolRow[]> {
  const result = await sql.prepare<CustomToolRow>(
    `SELECT id, installation_id, name, description, handler_type, config_json,
            required_plan, enabled, created_by, created_at
     FROM custom_tools
     WHERE installation_id = ? AND enabled = 1
     ORDER BY name`
  ).bindParams(installationId).execute();
  return result.rows as CustomToolRow[];
}

export async function getCustomToolByName(
  installationId: string,
  name: string,
): Promise<CustomToolRow | null> {
  const result = await sql.prepare<CustomToolRow>(
    `SELECT id, installation_id, name, description, handler_type, config_json,
            required_plan, enabled, created_by, created_at
     FROM custom_tools
     WHERE installation_id = ? AND name = ? AND enabled = 1`
  ).bindParams(installationId, name).execute();
  return (result.rows[0] as CustomToolRow) ?? null;
}

export async function deleteCustomTool(installationId: string, id: string): Promise<void> {
  await sql.prepare(
    `DELETE FROM custom_tools WHERE installation_id = ? AND id = ?`
  ).bindParams(installationId, id).execute();
}
