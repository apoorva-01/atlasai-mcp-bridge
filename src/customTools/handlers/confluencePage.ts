import api, { route } from '@forge/api';
import { ToolResult } from '../../tools/types';
import { UserContext } from '../../auth/userContext';
import { stripHtml } from '../../tools/util';

export interface ConfluencePageConfig {
  pageId: string;
}

export async function runConfluencePageTool(
  config: ConfluencePageConfig,
  _input: Record<string, unknown>,
  _user: UserContext
): Promise<ToolResult> {
  if (!config.pageId || config.pageId.trim() === '') {
    return { isError: true, content: [{ type: 'text', text: 'custom tool misconfigured: pageId is empty' }] };
  }
  const res = await api.asApp().requestConfluence(
    route`/wiki/api/v2/pages/${config.pageId}?body-format=storage` as any
  );
  const data: any = await res.json();
  if (!res.ok || !data.id) {
    return { isError: true, content: [{ type: 'text', text: `Confluence error: ${JSON.stringify(data)}` }] };
  }
  const body = data.body?.storage?.value ?? '';
  return { content: [{ type: 'text', text: `# ${data.title}\n\n${stripHtml(body)}` }] };
}
