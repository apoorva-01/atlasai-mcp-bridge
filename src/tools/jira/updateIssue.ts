import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';
import { buildFieldsPayload } from './customFields';

interface UpdateInput {
  issueKey: string;
  fields: Record<string, unknown>;
}

export async function jiraUpdateIssue(input: UpdateInput, _user: UserContext): Promise<ToolResult> {
  if (!input.fields || Object.keys(input.fields).length === 0) {
    return { isError: true, content: [{ type: 'text', text: 'fields must not be empty' }] };
  }
  let fields: Record<string, unknown>;
  try {
    fields = buildFieldsPayload(input.fields, {});
  } catch (e: any) {
    return { isError: true, content: [{ type: 'text', text: e.message }] };
  }

  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${input.issueKey}` as any,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ fields })
    }
  );
  if (!res.ok) {
    const data: any = await res.json().catch(() => ({}));
    return {
      isError: true,
      content: [{ type: 'text', text: `Jira error (HTTP ${res.status}): ${JSON.stringify(data.errors ?? data.errorMessages ?? data)}` }]
    };
  }
  return { content: [{ type: 'text', text: `Updated ${input.issueKey}` }] };
}

export const jiraUpdateIssueTool: ToolDefinition = {
  name: 'jira_update_issue',
  description: 'Update fields on an existing Jira issue. Accepts system fields (summary, priority, assignee, ...) and cf_* / customfield_* keys. Returns confirmation.',
  inputSchema: {
    type: 'object',
    properties: {
      issueKey: { type: 'string' },
      fields: { type: 'object', additionalProperties: true }
    },
    required: ['issueKey', 'fields']
  },
  handler: jiraUpdateIssue,
  requiredPlan: 'standard',
  requiredScopes: ['jira.write'],
};
