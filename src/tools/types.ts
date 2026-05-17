import { UserContext } from '../auth/userContext';

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: { type: 'object'; properties: Record<string, any>; required?: string[] };
  handler: ToolHandler;
  requiredPlan: 'free' | 'standard' | 'pro' | 'enterprise';
  requiredScopes: string[];
}

export type ToolHandler = (input: any, user: UserContext) => Promise<ToolResult>;

export interface ToolResult {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
}
