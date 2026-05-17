export type CustomToolHandlerType = 'confluence_page' | 'jira_filter';

export interface CustomToolDefinitionView {
  name: string;
  description: string | null;
  handlerType: CustomToolHandlerType;
  requiredPlan: 'free' | 'standard' | 'pro' | 'enterprise';
}
