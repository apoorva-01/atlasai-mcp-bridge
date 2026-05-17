import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

export async function jsmGetRequest(
  input: { issueKey: string },
  _user: UserContext
): Promise<ToolResult> {
  const reqRes = await api.asApp().requestJira(
    route`/rest/servicedeskapi/request/${input.issueKey}` as any
  );
  if (!reqRes.ok) {
    const data: any = await reqRes.json().catch(() => ({}));
    return {
      isError: true,
      content: [{ type: 'text', text: `JSM error (HTTP ${reqRes.status}): ${JSON.stringify(data.errorMessage ?? data)}` }],
    };
  }
  const r: any = await reqRes.json();
  const summary = (r.requestFieldValues ?? []).find((f: any) => f.fieldId === 'summary')?.value ?? '';
  const description = (r.requestFieldValues ?? []).find((f: any) => f.fieldId === 'description')?.value ?? '';

  const cmtRes = await api.asApp().requestJira(
    route`/rest/servicedeskapi/request/${input.issueKey}/comment?limit=10` as any
  );
  const cmtData: any = cmtRes.ok ? await cmtRes.json() : { values: [] };
  const comments = (cmtData.values ?? []).map((c: any) =>
    `  - [${c.created ?? ''}] ${c.author?.displayName ?? '?'}: ${typeof c.body === 'string' ? c.body : JSON.stringify(c.body)}`
  );

  const text = [
    `${r.issueKey}: ${summary}`,
    `Status: ${r.currentStatus?.status ?? '?'}`,
    `Reporter: ${r.reporter?.displayName ?? '?'}`,
    '',
    'Description:',
    description,
    '',
    `Comments (last ${comments.length}):`,
    ...comments,
  ].join('\n');

  return { content: [{ type: 'text', text }] };
}

export const jsmGetRequestTool: ToolDefinition = {
  name: 'jsm_get_request_details',
  description: 'Fetch full details for a Jira Service Management request by its issue key (e.g. SDESK-123). Returns summary, status, reporter, description, and the last 10 comments.',
  inputSchema: {
    type: 'object',
    properties: { issueKey: { type: 'string' } },
    required: ['issueKey'],
  },
  handler: jsmGetRequest,
  requiredPlan: 'standard',
  requiredScopes: ['jsm.read'],
};
