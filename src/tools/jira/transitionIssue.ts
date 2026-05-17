import api, { route } from '@forge/api';
import { ToolDefinition, ToolResult } from '../types';
import { UserContext } from '../../auth/userContext';

interface TransitionInput {
  issueKey: string;
  transitionId?: string;
  transitionName?: string;
}

export async function jiraTransitionIssue(input: TransitionInput, _user: UserContext): Promise<ToolResult> {
  if (!input.transitionId && !input.transitionName) {
    return { isError: true, content: [{ type: 'text', text: 'Provide transitionId or transitionName' }] };
  }

  let transitionId = input.transitionId;
  if (!transitionId) {
    const listRes = await api.asApp().requestJira(
      route`/rest/api/3/issue/${input.issueKey}/transitions` as any
    );
    if (!listRes.ok) {
      return { isError: true, content: [{ type: 'text', text: `Failed to list transitions (HTTP ${listRes.status})` }] };
    }
    const { transitions } = await listRes.json() as { transitions: { id: string; name: string }[] };
    const wanted = input.transitionName!.toLowerCase();
    const match = transitions.find(t => t.name.toLowerCase() === wanted);
    if (!match) {
      const names = transitions.map(t => t.name).join(', ');
      return { isError: true, content: [{ type: 'text', text: `No transition named "${input.transitionName}" — available: ${names}` }] };
    }
    transitionId = match.id;
  }

  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${input.issueKey}/transitions` as any,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ transition: { id: transitionId } })
    }
  );
  if (!res.ok) {
    const data: any = await res.json().catch(() => ({}));
    return { isError: true, content: [{ type: 'text', text: `Transition failed: ${JSON.stringify(data)}` }] };
  }
  return { content: [{ type: 'text', text: `Transitioned ${input.issueKey} (transition ${transitionId})` }] };
}

export const jiraTransitionIssueTool: ToolDefinition = {
  name: 'jira_transition_issue',
  description: 'Move a Jira issue through a workflow transition. Provide either transitionId or transitionName. Returns confirmation or the list of valid transitions on failure.',
  inputSchema: {
    type: 'object',
    properties: {
      issueKey: { type: 'string' },
      transitionId: { type: 'string' },
      transitionName: { type: 'string' }
    },
    required: ['issueKey']
  },
  handler: jiraTransitionIssue,
  requiredPlan: 'standard',
  requiredScopes: ['jira.write'],
};
