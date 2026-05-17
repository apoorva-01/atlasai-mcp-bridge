import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';
import { buildFieldsPayload } from './customFields';

interface CreateInput {
  projectKey: string;
  issueType: string;
  summary: string;
  description?: string;
  assigneeAccountId?: string;
  extraFields?: Record<string, unknown>;
}

export async function jiraCreateIssue(input: CreateInput, _user: UserContext): Promise<ToolResult> {
  let extra: Record<string, unknown> = {};
  try {
    extra = buildFieldsPayload(input.extraFields ?? {}, {});
  } catch (e: any) {
    return { isError: true, content: [{ type: 'text', text: e.message }] };
  }

  const fields: Record<string, unknown> = {
    project: { key: input.projectKey },
    issuetype: { name: input.issueType },
    summary: input.summary,
    ...extra
  };

  if (input.description) {
    fields.description = {
      type: 'doc',
      version: 1,
      content: [{ type: 'paragraph', content: [{ type: 'text', text: input.description }] }]
    };
  }

  if (input.assigneeAccountId) {
    fields.assignee = { accountId: input.assigneeAccountId };
  }

  const res = await api.asApp().requestJira(route`/rest/api/3/issue` as any, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ fields })
  });

  const data: any = await res.json();

  if (!res.ok || !data.key) {
    return {
      isError: true,
      content: [{ type: 'text', text: `Jira error: ${JSON.stringify(data.errors ?? data.errorMessages ?? data)}` }]
    };
  }

  return { content: [{ type: 'text', text: `Created ${data.key} (id ${data.id})` }] };
}

export const jiraCreateIssueTool: ToolDefinition = {
  name: 'jira_create_issue',
  description: 'Create a new Jira issue. Requires projectKey, issueType (e.g. "Task", "Bug"), and summary. Optional: description (plain text), assigneeAccountId, extraFields (object of system or cf_* fields). Returns the new issue key.',
  inputSchema: {
    type: 'object',
    properties: {
      projectKey: { type: 'string' },
      issueType: { type: 'string' },
      summary: { type: 'string' },
      description: { type: 'string' },
      assigneeAccountId: { type: 'string' },
      extraFields: { type: 'object', additionalProperties: true }
    },
    required: ['projectKey', 'issueType', 'summary']
  },
  handler: jiraCreateIssue,
  requiredPlan: 'standard',
  requiredScopes: ['jira.write'],
};
