import { ToolDefinition, ToolResult } from '../tools/types';
import { UserContext } from '../auth/userContext';
import { CustomToolRow, listCustomTools as sqlList, getCustomToolByName as sqlGet } from '../storage/customTools';
import { runConfluencePageTool, ConfluencePageConfig } from './handlers/confluencePage';
import { runJiraFilterTool, JiraFilterConfig } from './handlers/jiraFilter';

export function rowToToolDefinition(row: CustomToolRow): ToolDefinition {
  let config: unknown;
  try {
    config = JSON.parse(row.config_json);
  } catch {
    throw new Error(`custom tool '${row.name}' has invalid config_json`);
  }

  let handler: (input: any, user: UserContext) => Promise<ToolResult>;
  switch (row.handler_type) {
    case 'confluence_page':
      handler = (input, user) => runConfluencePageTool(config as ConfluencePageConfig, input ?? {}, user);
      break;
    case 'jira_filter':
      handler = (input, user) => runJiraFilterTool(config as JiraFilterConfig, input ?? {}, user);
      break;
    default:
      throw new Error(`unknown handler type for custom tool '${row.name}': ${row.handler_type}`);
  }

  return {
    name: row.name,
    description: row.description ?? `Custom tool: ${row.name}`,
    inputSchema: { type: 'object', properties: {} },
    handler,
    requiredPlan: row.required_plan,
    requiredScopes: ['custom_tools.use'],
  };
}

export async function loadCustomTools(installationId: string): Promise<ToolDefinition[]> {
  const rows = await sqlList(installationId);
  return rows
    .map(r => { try { return rowToToolDefinition(r); } catch { return null; } })
    .filter((t): t is ToolDefinition => t !== null);
}

export async function loadCustomTool(installationId: string, name: string): Promise<ToolDefinition | undefined> {
  const row = await sqlGet(installationId, name);
  if (!row) return undefined;
  try { return rowToToolDefinition(row); } catch { return undefined; }
}
