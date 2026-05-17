import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

export async function confluenceSearch(
  input: { query: string; maxResults?: number },
  _user: UserContext
): Promise<ToolResult> {
  const max = Math.min(input.maxResults ?? 10, 20);
  const escaped = input.query.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const cql = `text~"${escaped}" AND type=page`;
  const res = await api.asApp().requestConfluence(
    route`/wiki/rest/api/content/search?cql=${cql}&limit=${max}&expand=space,history.lastUpdated` as any
  );
  const data: any = await res.json();

  if (!Array.isArray(data.results) || data.results.length === 0) {
    return { content: [{ type: 'text', text: 'No pages found.' }] };
  }

  const lines = data.results.map((r: any) => {
    const space = r.space?.name ?? '—';
    const upd = r.history?.lastUpdated?.when ?? '?';
    const by = r.history?.lastUpdated?.by?.displayName ?? '?';
    const excerpt = (r.excerpt ?? '').slice(0, 200);
    return `[${space}] ${r.title}  (updated ${upd} by ${by})\n  ${excerpt}`;
  });
  return { content: [{ type: 'text', text: lines.join('\n\n') }] };
}

export const confluenceSearchTool: ToolDefinition = {
  name: 'confluence_search',
  description: 'Search Confluence pages by keyword. Returns up to 20 pages with title, space, last-updated info, and a 200-char excerpt. Use when the user asks about documentation, guides, runbooks, or any written content.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Keyword or phrase to search for' },
      maxResults: { type: 'number', description: 'Max pages to return (default 10, cap 20)' }
    },
    required: ['query']
  },
  handler: confluenceSearch,
  requiredPlan: 'free',
  requiredScopes: ['confluence.read'],
};
