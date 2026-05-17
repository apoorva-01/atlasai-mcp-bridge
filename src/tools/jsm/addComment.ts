import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

export async function jsmAddComment(
  input: { issueKey: string; body: string; isPublic?: boolean },
  _user: UserContext
): Promise<ToolResult> {
  if (!input.body || input.body.trim() === '') {
    return { isError: true, content: [{ type: 'text', text: 'body must not be empty' }] };
  }
  const res = await api.asApp().requestJira(
    route`/rest/servicedeskapi/request/${input.issueKey}/comment` as any,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ body: input.body, public: input.isPublic ?? true }),
    }
  );
  const data: any = await res.json();
  if (!res.ok || !data.id) {
    return { isError: true, content: [{ type: 'text', text: `JSM error: ${JSON.stringify(data)}` }] };
  }
  return { content: [{ type: 'text', text: `Added comment ${data.id} to ${input.issueKey}` }] };
}

export const jsmAddCommentTool: ToolDefinition = {
  name: 'jsm_add_comment_to_request',
  description: 'Add a comment to a Jira Service Management request. Set isPublic=false for internal comments.',
  inputSchema: {
    type: 'object',
    properties: {
      issueKey: { type: 'string' },
      body: { type: 'string' },
      isPublic: { type: 'boolean' },
    },
    required: ['issueKey', 'body'],
  },
  handler: jsmAddComment,
  requiredPlan: 'standard',
  requiredScopes: ['jsm.write'],
};
