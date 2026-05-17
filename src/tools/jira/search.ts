import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

function looksLikeJql(q: string): boolean {
  return /=|ORDER BY/i.test(q);
}

function escapeJqlString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export async function jiraSearch(
  input: { query: string; projectKey?: string; maxResults?: number },
  _user: UserContext
): Promise<ToolResult> {
  const max = Math.min(input.maxResults ?? 10, 20);
  let jql = looksLikeJql(input.query)
    ? input.query
    : `text ~ "${escapeJqlString(input.query)}" ORDER BY updated DESC`;
  if (input.projectKey) {
    jql = `project = ${input.projectKey} AND (${jql})`;
  }

  const url = `/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&maxResults=${max}&fields=summary,status,assignee,priority`;
  const res = await api.asApp().requestJira(route`${url}` as any);
  const data: any = await res.json();

  if (!Array.isArray(data.issues)) {
    return {
      isError: true,
      content: [{ type: 'text', text: `Jira error: ${JSON.stringify(data.errorMessages ?? data)}` }]
    };
  }

  const lines = data.issues.map((i: any) => {
    const assignee = i.fields.assignee?.displayName ?? 'Unassigned';
    const priority = i.fields.priority?.name ?? '—';
    return `${i.key}  [${i.fields.status?.name ?? '—'}]  ${i.fields.summary}  (assignee: ${assignee}, priority: ${priority})`;
  });
  const text = lines.length === 0 ? 'No issues found.' : lines.join('\n');

  return { content: [{ type: 'text', text }] };
}

export const jiraSearchTool: ToolDefinition = {
  name: 'jira_search',
  description: 'Search Jira issues using natural language or JQL. Use when the user asks about tasks, bugs, stories, epics, or any Jira work items. Returns a list with issue key, status, summary, assignee, and priority.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Natural language query or raw JQL' },
      projectKey: { type: 'string', description: 'Optional: limit to a project key like AUTH' },
      maxResults: { type: 'number', description: 'Max issues to return (default 10, hard cap 20)' }
    },
    required: ['query']
  },
  handler: jiraSearch,
  requiredPlan: 'free'
};
