import { ToolDefinition } from './types';
import { UserContext } from '../auth/userContext';
import { jiraSearchTool } from './jira/search';
import { jiraGetIssueTool } from './jira/getIssue';
import { jiraCreateIssueTool } from './jira/createIssue';
import { jiraUpdateIssueTool } from './jira/updateIssue';
import { jiraTransitionIssueTool } from './jira/transitionIssue';
import { jiraAddCommentTool } from './jira/addComment';
import { confluenceSearchTool } from './confluence/search';
import { confluenceGetPageTool } from './confluence/getPage';
import { confluenceCreatePageTool } from './confluence/createPage';
import { jsmGetRequestsTool } from './jsm/getRequests';
import { jsmGetRequestTool } from './jsm/getRequest';
import { jsmCreateRequestTool } from './jsm/createRequest';
import { jsmAddCommentTool } from './jsm/addComment';
import { loadCustomTools, loadCustomTool } from '../customTools/registry';
import { getTeamProfile } from '../storage/teamProfiles';

export const BUILT_IN_TOOLS: ToolDefinition[] = [
  jiraSearchTool, jiraGetIssueTool, jiraCreateIssueTool, jiraUpdateIssueTool,
  jiraTransitionIssueTool, jiraAddCommentTool,
  confluenceSearchTool, confluenceGetPageTool, confluenceCreatePageTool,
  jsmGetRequestsTool, jsmGetRequestTool, jsmCreateRequestTool, jsmAddCommentTool,
];

const PLAN_ORDER = ['free', 'standard', 'pro', 'enterprise'];

function planAllows(userPlan: string, requiredPlan: string): boolean {
  return PLAN_ORDER.indexOf(userPlan) >= PLAN_ORDER.indexOf(requiredPlan);
}

export async function getToolsForUser(
  user: UserContext,
  scopes?: string[],
): Promise<ToolDefinition[]> {
  const planFiltered = BUILT_IN_TOOLS.filter(t => planAllows(user.plan, t.requiredPlan));

  let custom: ToolDefinition[] = [];
  if (planAllows(user.plan, 'pro')) {
    custom = (await loadCustomTools(user.installationId))
      .filter(t => planAllows(user.plan, t.requiredPlan));
  }

  let merged = [...planFiltered, ...custom];

  if (scopes !== undefined) {
    merged = merged.filter(t => t.requiredScopes.every(rs => scopes.includes(rs)));
  }

  if (user.teamId) {
    const team = await getTeamProfile(user.installationId, user.teamId);
    if (team && team.allowedToolNames.length > 0) {
      return merged.filter(t => team.allowedToolNames.includes(t.name));
    }
  }
  return merged;
}

export async function findTool(installationId: string, name: string): Promise<ToolDefinition | undefined> {
  const builtIn = BUILT_IN_TOOLS.find(t => t.name === name);
  if (builtIn) return builtIn;
  return await loadCustomTool(installationId, name);
}
