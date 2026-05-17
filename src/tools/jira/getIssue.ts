import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';
import { stripHtml, extractAdfText } from '../util';

export async function jiraGetIssue(
  input: { issueKey: string },
  _user: UserContext
): Promise<ToolResult> {
  const url = `/rest/api/3/issue/${encodeURIComponent(input.issueKey)}?expand=${encodeURIComponent('renderedFields')}`;
  const res = await api.asApp().requestJira(route`${url}` as any);
  const data: any = await res.json();

  if (!data.key) {
    return {
      isError: true,
      content: [{ type: 'text', text: `Jira error: ${JSON.stringify(data.errorMessages ?? data)}` }]
    };
  }

  const f = data.fields;
  const comments = (f.comment?.comments ?? []).slice(-10).map((c: any) => {
    const author = c.author?.displayName ?? '?';
    const created = c.created ?? '';
    const text = extractAdfText(c.body);
    return `  - [${created}] ${author}: ${text}`;
  });

  const renderedDesc = data.renderedFields?.description;
  const description = typeof renderedDesc === 'string'
    ? stripHtml(renderedDesc)
    : (typeof f.description === 'string' ? f.description : JSON.stringify(f.description ?? ''));

  const text = [
    `${data.key}: ${f.summary}`,
    `Status: ${f.status?.name ?? '—'}`,
    `Assignee: ${f.assignee?.displayName ?? 'Unassigned'}`,
    `Reporter: ${f.reporter?.displayName ?? '—'}`,
    `Priority: ${f.priority?.name ?? '—'}`,
    '',
    'Description:',
    description,
    '',
    `Comments (last ${comments.length}):`,
    ...comments
  ].join('\n');

  return { content: [{ type: 'text', text }] };
}

export const jiraGetIssueTool: ToolDefinition = {
  name: 'jira_get_issue',
  description: 'Fetch full details for a single Jira issue by its key (e.g. AUTH-123). Returns summary, status, assignee, reporter, priority, description, and the last 10 comments. Use when the user references a specific ticket.',
  inputSchema: {
    type: 'object',
    properties: { issueKey: { type: 'string', description: 'Jira issue key like AUTH-123' } },
    required: ['issueKey']
  },
  handler: jiraGetIssue,
  requiredPlan: 'free'
};
