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

export const BUILT_IN_TOOLS: ToolDefinition[] = [
  jiraSearchTool,
  jiraGetIssueTool,
  jiraCreateIssueTool,
  jiraUpdateIssueTool,
  jiraTransitionIssueTool,
  jiraAddCommentTool,
  confluenceSearchTool,
  confluenceGetPageTool,
  confluenceCreatePageTool,
];

const PLAN_ORDER = ['free', 'standard', 'pro', 'enterprise'];

function planAllows(userPlan: string, requiredPlan: string): boolean {
  return PLAN_ORDER.indexOf(userPlan) >= PLAN_ORDER.indexOf(requiredPlan);
}

export async function getToolsForUser(user: UserContext): Promise<ToolDefinition[]> {
  return BUILT_IN_TOOLS.filter(t => planAllows(user.plan, t.requiredPlan));
}

export function findTool(name: string): ToolDefinition | undefined {
  return BUILT_IN_TOOLS.find(t => t.name === name);
}
