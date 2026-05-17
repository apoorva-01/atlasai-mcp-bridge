import api, { route } from '@forge/api';
import { ToolResult } from '../../tools/types';
import { UserContext } from '../../auth/userContext';

export interface JiraFilterConfig {
  filterId: string;
}

export async function runJiraFilterTool(
  config: JiraFilterConfig,
  _input: Record<string, unknown>,
  _user: UserContext
): Promise<ToolResult> {
  if (!config.filterId) {
    return { isError: true, content: [{ type: 'text', text: 'custom tool misconfigured: filterId is empty' }] };
  }
  const filterRes = await api.asApp().requestJira(
    route`/rest/api/3/filter/${config.filterId}` as any
  );
  if (!filterRes.ok) {
    const data: any = await filterRes.json().catch(() => ({}));
    return { isError: true, content: [{ type: 'text', text: `Jira error: ${JSON.stringify(data.errorMessages ?? data)}` }] };
  }
  const filter: any = await filterRes.json();
  const jql: string = filter.jql ?? '';

  const params = new URLSearchParams({ jql, maxResults: '20', fields: 'summary,status' });
  const searchRes = await api.asApp().requestJira(
    route`/rest/api/3/search?${params.toString()}` as any
  );
  const searchData: any = await searchRes.json();
  if (!searchRes.ok) {
    return { isError: true, content: [{ type: 'text', text: `Jira search error: ${JSON.stringify(searchData)}` }] };
  }
  const lines = (searchData.issues ?? []).map((i: any) =>
    `${i.key} [${i.fields?.status?.name ?? '?'}] ${i.fields?.summary ?? ''}`
  );
  const text = lines.length === 0 ? 'No issues match this filter.' : lines.join('\n');
  return { content: [{ type: 'text', text }] };
}
