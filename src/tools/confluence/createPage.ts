import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

interface CreatePageInput {
  spaceId: string;
  title: string;
  body: string;
  parentId?: string;
}

export async function confluenceCreatePage(
  input: CreatePageInput,
  _user: UserContext
): Promise<ToolResult> {
  const payload: Record<string, unknown> = {
    spaceId: input.spaceId,
    status: 'current',
    title: input.title,
    body: { representation: 'storage', value: input.body }
  };
  if (input.parentId) payload.parentId = input.parentId;

  const res = await api.asApp().requestConfluence(
    route`/wiki/api/v2/pages` as any,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload)
    }
  );
  const data: any = await res.json();

  if (!res.ok || !data.id) {
    return {
      isError: true,
      content: [{ type: 'text', text: `Confluence error: ${JSON.stringify(data)}` }]
    };
  }

  return {
    content: [{
      type: 'text',
      text: `Created page ${data.id} (${data.title}) at ${data._links?.webui ?? ''}`
    }]
  };
}

export const confluenceCreatePageTool: ToolDefinition = {
  name: 'confluence_create_page',
  description: 'Create a Confluence page from storage-format HTML. Requires spaceId (numeric, not key), title, body. Optional parentId. Returns new page id and webui path.',
  inputSchema: {
    type: 'object',
    properties: {
      spaceId: { type: 'string' },
      title: { type: 'string' },
      body: { type: 'string', description: 'Confluence storage-format HTML' },
      parentId: { type: 'string' }
    },
    required: ['spaceId', 'title', 'body']
  },
  handler: confluenceCreatePage,
  requiredPlan: 'standard',
  requiredScopes: ['confluence.write'],
};
