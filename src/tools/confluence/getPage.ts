import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';
import { stripHtml } from '../util';

export async function confluenceGetPage(
  input: { pageId: string },
  _user: UserContext
): Promise<ToolResult> {
  const res = await api.asApp().requestConfluence(
    route`/wiki/api/v2/pages/${input.pageId}?body-format=storage` as any
  );
  const data: any = await res.json();

  if (!data.id) {
    return {
      isError: true,
      content: [{ type: 'text', text: `Confluence error: ${JSON.stringify(data.errors ?? data)}` }]
    };
  }

  const body = stripHtml(data.body?.storage?.value ?? '');
  const text = [
    `${data.title}`,
    `Page ID: ${data.id}   Version: ${data.version?.number ?? '?'}`,
    '',
    body
  ].join('\n');

  return { content: [{ type: 'text', text }] };
}

export const confluenceGetPageTool: ToolDefinition = {
  name: 'confluence_get_page',
  description: 'Fetch a single Confluence page by its ID. Returns title, version, and the page body as readable text. Use when the user references a specific page or follow-up after confluence_search.',
  inputSchema: {
    type: 'object',
    properties: { pageId: { type: 'string', description: 'Confluence page ID (numeric string)' } },
    required: ['pageId']
  },
  handler: confluenceGetPage,
  requiredPlan: 'free',
  requiredScopes: ['confluence.read'],
};
