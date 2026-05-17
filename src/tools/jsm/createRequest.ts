import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

interface CreateRequestInput {
  serviceDeskId: string;
  requestTypeId: string;
  summary: string;
  description?: string;
}

export async function jsmCreateRequest(input: CreateRequestInput, _user: UserContext): Promise<ToolResult> {
  const requestFieldValues: Record<string, string> = { summary: input.summary };
  if (input.description) requestFieldValues.description = input.description;

  const res = await api.asApp().requestJira(route`/rest/servicedeskapi/request` as any, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      serviceDeskId: input.serviceDeskId,
      requestTypeId: input.requestTypeId,
      requestFieldValues,
    }),
  });
  const data: any = await res.json();
  if (!res.ok || !data.issueKey) {
    return { isError: true, content: [{ type: 'text', text: `JSM error: ${JSON.stringify(data.errorMessage ?? data)}` }] };
  }
  return { content: [{ type: 'text', text: `Created ${data.issueKey}` }] };
}

export const jsmCreateRequestTool: ToolDefinition = {
  name: 'jsm_create_request',
  description: 'Create a new Jira Service Management request. Requires serviceDeskId, requestTypeId, summary. Optional description.',
  inputSchema: {
    type: 'object',
    properties: {
      serviceDeskId: { type: 'string' },
      requestTypeId: { type: 'string' },
      summary: { type: 'string' },
      description: { type: 'string' },
    },
    required: ['serviceDeskId', 'requestTypeId', 'summary'],
  },
  handler: jsmCreateRequest,
  requiredPlan: 'standard',
  requiredScopes: ['jsm.write'],
};
