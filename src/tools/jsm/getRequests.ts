import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

interface GetRequestsInput {
  requestOwnership?: 'OWNED_REQUESTS' | 'PARTICIPATED_REQUESTS' | 'ALL_REQUESTS';
  status?: 'OPEN_REQUESTS' | 'CLOSED_REQUESTS' | 'ALL_REQUESTS';
  searchTerm?: string;
  limit?: number;
}

export async function jsmGetRequests(input: GetRequestsInput, _user: UserContext): Promise<ToolResult> {
  const limit = Math.min(Math.max(input.limit ?? 25, 1), 50);
  const params = new URLSearchParams({ limit: String(limit) });
  if (input.requestOwnership) params.set('requestOwnership', input.requestOwnership);
  if (input.status) params.set('requestStatus', input.status);
  if (input.searchTerm) params.set('searchTerm', input.searchTerm);

  const res = await api.asApp().requestJira(
    route`/rest/servicedeskapi/request?${params.toString()}` as any
  );
  const data: any = await res.json();

  if (!res.ok) {
    return {
      isError: true,
      content: [{ type: 'text', text: `JSM error (HTTP ${res.status}): ${JSON.stringify(data.errorMessage ?? data)}` }],
    };
  }

  const lines = (data.values ?? []).map((r: any) => {
    const summary = (r.requestFieldValues ?? []).find((f: any) => f.fieldId === 'summary')?.value ?? '(no summary)';
    const status = r.currentStatus?.status ?? '?';
    const reporter = r.reporter?.displayName ?? '?';
    return `${r.issueKey} [${status}] ${summary} — reporter ${reporter}`;
  });
  const text = lines.length === 0 ? 'No service desk requests found.' : lines.join('\n');

  return { content: [{ type: 'text', text }] };
}

export const jsmGetRequestsTool: ToolDefinition = {
  name: 'jsm_get_requests',
  description: 'List Jira Service Management requests. Optional filters: requestOwnership (OWNED_REQUESTS|PARTICIPATED_REQUESTS|ALL_REQUESTS), status (OPEN_REQUESTS|CLOSED_REQUESTS|ALL_REQUESTS), searchTerm, limit (1-50).',
  inputSchema: {
    type: 'object',
    properties: {
      requestOwnership: { type: 'string', enum: ['OWNED_REQUESTS', 'PARTICIPATED_REQUESTS', 'ALL_REQUESTS'] },
      status: { type: 'string', enum: ['OPEN_REQUESTS', 'CLOSED_REQUESTS', 'ALL_REQUESTS'] },
      searchTerm: { type: 'string' },
      limit: { type: 'number' },
    },
  },
  handler: jsmGetRequests,
  requiredPlan: 'standard',
  requiredScopes: ['jsm.read'],
};
