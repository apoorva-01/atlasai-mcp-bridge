import { invoke } from '@forge/bridge';

export const api = {
  listConnections: () => invoke<any[]>('listConnections'),
  searchJiraUsers: (query: string) => invoke<any>('searchJiraUsers', { query }),
  connectUser: (atlassianId: string, displayName: string, email: string) =>
    invoke<{ token: string; expiry: number }>('connectUser', { atlassianId, displayName, email }),
  getLicenseStatus: () => invoke<{
    plan: 'free' | 'standard' | 'pro' | 'enterprise';
    active: boolean;
    type: string | null;
    edition: string | null;
    trialEndDate: string | null;
    cachedPlan: string | null;
  }>('getLicenseStatus'),
};
