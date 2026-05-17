import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

export async function jiraAddComment(
  input: { issueKey: string; body: string },
  _user: UserContext
): Promise<ToolResult> {
  if (!input.body || input.body.trim() === '') {
    return { isError: true, content: [{ type: 'text', text: 'body must not be empty' }] };
  }

  const adfBody = {
    type: 'doc',
    version: 1,
    content: [{ type: 'paragraph', content: [{ type: 'text', text: input.body }] }]
  };

  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${input.issueKey}/comment` as any,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ body: adfBody })
    }
  );

  const data: any = await res.json();

  if (!res.ok || !data.id) {
    return { isError: true, content: [{ type: 'text', text: `Jira error: ${JSON.stringify(data)}` }] };
  }

  return { content: [{ type: 'text', text: `Added comment ${data.id} to ${input.issueKey}` }] };
}

export const jiraAddCommentTool: ToolDefinition = {
  name: 'jira_add_comment',
  description: 'Add a plain-text comment to a Jira issue. Returns the new comment id.',
  inputSchema: {
    type: 'object',
    properties: {
      issueKey: { type: 'string' },
      body: { type: 'string' }
    },
    required: ['issueKey', 'body']
  },
  handler: jiraAddComment,
  requiredPlan: 'standard',
  requiredScopes: ['jira.write'],
};
