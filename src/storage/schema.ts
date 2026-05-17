export interface UserConnectionRow {
  id: string;
  atlassian_id: string;
  display_name: string | null;
  email: string | null;
  token_hash: string;
  token_expiry: number;
  plan_tier: 'free' | 'standard' | 'pro' | 'enterprise';
  team_id: string | null;
  is_active: boolean;
  created_at: number;
  last_active: number | null;
}

export interface PublicUserConnection {
  id: string;
  atlassian_id: string;
  display_name: string | null;
  email: string | null;
  plan_tier: 'free' | 'standard' | 'pro' | 'enterprise';
  team_id: string | null;
  is_active: boolean;
  created_at: number;
  last_active: number | null;
}
