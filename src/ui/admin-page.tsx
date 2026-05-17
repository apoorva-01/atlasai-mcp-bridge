import React, { useState, useEffect, useCallback } from 'react';
import {
  Box,
  Checkbox,
  Inline,
  Stack,
  Heading,
  Text,
  Link,
  Code,
  Tabs,
  Tab,
  TabList,
  TabPanel,
  Button,
  LoadingButton,
  Textfield,
  Form,
  FormSection,
  Label,
  Select,
  Spinner,
  Lozenge,
  SectionMessage,
  DynamicTable,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

// ─── Types ────────────────────────────────────────────────────────────────────

type PlanTier = 'free' | 'standard' | 'pro' | 'enterprise';

interface PublicConnection {
  id: string;
  atlassian_id: string;
  display_name: string | null;
  email: string | null;
  plan_tier: PlanTier;
  created_at: string;
  last_active: string | null;
}

interface JiraUser {
  accountId: string;
  displayName: string;
  emailAddress?: string;
}

interface LicenseStatus {
  plan: PlanTier;
  active: boolean;
  type: string | null;
  edition: string | null;
  trialEndDate: string | null;
  cachedPlan: PlanTier | null;
}

interface DashboardStats {
  totalUsers: number;
  callsLast24h: number;
  topToolLast24h: string | null;
  errorRateLast24h: number;
}

// ─── Tier data ────────────────────────────────────────────────────────────────

const TIERS = [
  { id: 'free',       name: 'Free',       price: '$0',              features: ['Read tools only', '100 calls/hour'] },
  { id: 'standard',  name: 'Standard',   price: '$8 / user / mo',  features: ['+ Write tools', '+ Custom fields', '1000 calls/hour'] },
  { id: 'pro',       name: 'Pro',        price: '$18 / user / mo', features: ['+ Audit log UI', '+ Team profiles', 'Unlimited calls'] },
  { id: 'enterprise',name: 'Enterprise', price: 'from $500 / mo',  features: ['+ SLA & support', '+ Data Center (roadmap)', 'Unlimited calls'] },
];

// ─── Styles ───────────────────────────────────────────────────────────────────

const metricCardStyle = xcss({
  borderRadius: 'radius.medium',
});

const tierCardStyle = xcss({
  borderRadius: 'radius.medium',
});

const tierCardHighlightStyle = xcss({
  borderRadius: 'radius.medium',
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function planAppearance(p: PlanTier): 'default' | 'inprogress' | 'success' | 'new' {
  if (p === 'standard') return 'inprogress';
  if (p === 'pro') return 'success';
  if (p === 'enterprise') return 'new';
  return 'default';
}

function formatRelative(ts: string | null): string {
  if (!ts) return '—';
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

// ─── Metric Card ──────────────────────────────────────────────────────────────

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <Box
      backgroundColor="elevation.surface.sunken"
      padding="space.200"
      xcss={metricCardStyle}
    >
      <Stack space="space.050">
        <Text>{label.toUpperCase()}</Text>
        <Heading as="h3">{value}</Heading>
      </Stack>
    </Box>
  );
}

// ─── Dashboard Tab ─────────────────────────────────────────────────────────────

function DashboardTab({ onSwitchToConnect }: { onSwitchToConnect: () => void }) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [conns, setConns] = useState<PublicConnection[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [s, c] = await Promise.all([
          invoke<DashboardStats>('getDashboardStats'),
          invoke<PublicConnection[]>('listConnections'),
        ]);
        setStats(s);
        setConns(c);
      } catch (e: any) {
        setErr(String(e?.message ?? e));
      }
    })();
  }, [refreshKey]);

  const handleDisconnect = useCallback(async (atlassianId: string) => {
    setDisconnecting(atlassianId);
    try {
      await invoke('disconnectUser', { atlassianId });
      setRefreshKey((k) => k + 1);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally {
      setDisconnecting(null);
    }
  }, []);

  if (err) {
    return (
      <SectionMessage appearance="error" title="Failed to load">
        <Text>{err}</Text>
      </SectionMessage>
    );
  }

  if (!conns || !stats) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" />
        <Text>Loading…</Text>
      </Inline>
    );
  }

  const head = {
    cells: [
      { key: 'user', content: 'User', isSortable: true },
      { key: 'email', content: 'Email' },
      { key: 'plan', content: 'Plan' },
      { key: 'connected', content: 'Connected', isSortable: true },
      { key: 'last_active', content: 'Last active' },
      { key: 'actions', content: '' },
    ],
  };

  const rows = conns.map((c) => ({
    key: c.id,
    cells: [
      { key: 'user', content: c.display_name ?? c.atlassian_id },
      { key: 'email', content: c.email ?? '—' },
      {
        key: 'plan',
        content: (
          <Lozenge appearance={planAppearance(c.plan_tier)}>
            {c.plan_tier.toUpperCase()}
          </Lozenge>
        ),
      },
      { key: 'connected', content: new Date(c.created_at).toLocaleString() },
      { key: 'last_active', content: formatRelative(c.last_active) },
      {
        key: 'actions',
        content: (
          <LoadingButton
            appearance="subtle"
            isLoading={disconnecting === c.atlassian_id}
            onClick={() => handleDisconnect(c.atlassian_id)}
          >
            Disconnect
          </LoadingButton>
        ),
      },
    ],
  }));

  return (
    <Stack space="space.300">
      <Inline space="space.200" shouldWrap>
        <MetricCard label="Connected users" value={String(stats.totalUsers)} />
        <MetricCard label="Calls (24h)" value={String(stats.callsLast24h)} />
        <MetricCard label="Top tool" value={stats.topToolLast24h ?? '—'} />
        <MetricCard label="Error rate" value={`${stats.errorRateLast24h.toFixed(1)}%`} />
      </Inline>

      <Heading as="h3">Connected users ({conns.length})</Heading>

      {conns.length === 0 ? (
        <SectionMessage appearance="discovery" title="No users connected yet">
          <Button onClick={onSwitchToConnect}>Connect a user</Button>
        </SectionMessage>
      ) : (
        <DynamicTable
          head={head}
          rows={rows}
          defaultSortKey="connected"
          defaultSortOrder="DESC"
          rowsPerPage={10}
          defaultPage={1}
        />
      )}
    </Stack>
  );
}

// ─── Connect User Tab ──────────────────────────────────────────────────────────

function ConnectUserTab() {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<JiraUser[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [tokenFor, setTokenFor] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [generatingFor, setGeneratingFor] = useState<string | null>(null);

  const handleSearch = useCallback(async () => {
    const q = query.trim().slice(0, 100);
    if (!q) return;
    setSearching(true);
    setErr(null);
    setUsers(null);
    try {
      const res = await invoke<JiraUser[]>('searchJiraUsers', { query: q });
      setUsers(Array.isArray(res) ? res : []);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally {
      setSearching(false);
    }
  }, [query]);

  const handleConnect = useCallback(async (u: JiraUser) => {
    setGeneratingFor(u.accountId);
    setErr(null);
    setToken(null);
    setTokenFor(null);
    try {
      const r = await invoke<{ token: string; expiry: number }>('connectUser', {
        atlassianId: u.accountId,
        displayName: u.displayName,
        email: u.emailAddress ?? '',
      });
      setToken(r.token);
      setTokenFor(u.displayName);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally {
      setGeneratingFor(null);
    }
  }, []);

  const userHead = {
    cells: [
      { key: 'name', content: 'Name' },
      { key: 'email', content: 'Email' },
      { key: 'action', content: '' },
    ],
  };

  const userRows = (users ?? []).map((u) => ({
    key: u.accountId,
    cells: [
      { key: 'name', content: u.displayName },
      { key: 'email', content: u.emailAddress ?? '—' },
      {
        key: 'action',
        content: (
          <LoadingButton
            appearance="primary"
            isLoading={generatingFor === u.accountId}
            onClick={() => handleConnect(u)}
          >
            Generate token
          </LoadingButton>
        ),
      },
    ],
  }));

  return (
    <Stack space="space.300">
      <Form onSubmit={handleSearch}>
        <FormSection>
          <Label labelFor="user-search">Search by name or email</Label>
          <Inline space="space.100" alignBlock="center">
            <Textfield
              id="user-search"
              value={query}
              onChange={(e: any) => setQuery(e.target.value)}
              placeholder="e.g. Jane Smith"
            />
            <LoadingButton appearance="primary" isLoading={searching} isDisabled={!query} onClick={handleSearch}>
              Search
            </LoadingButton>
          </Inline>
        </FormSection>
      </Form>

      {err && (
        <SectionMessage appearance="error" title="Something went wrong">
          <Text>{err}</Text>
        </SectionMessage>
      )}

      {users !== null && users.length === 0 && (
        <Text>No users matched. Try a different name.</Text>
      )}

      {users !== null && users.length > 0 && (
        <DynamicTable head={userHead} rows={userRows} />
      )}

      {token && (
        <SectionMessage appearance="success" title={`Token generated${tokenFor ? ` for ${tokenFor}` : ''}`}>
          <Stack space="space.100">
            <Text>Step 1: run <Code>forge webtrigger</Code> and pick <Code>mcp-endpoint</Code>.</Text>
            <Text>Step 2: paste this snippet into your Claude Desktop MCP config and replace the URL placeholder:</Text>
            <Code>{`{\n  "mcpServers": {\n    "atlasai": {\n      "url": "<YOUR_WEB_TRIGGER_URL>?token=${token}"\n    }\n  }\n}`}</Code>
            <Text>Token value:</Text>
            <Code>{token}</Code>
          </Stack>
        </SectionMessage>
      )}
    </Stack>
  );
}

// ─── Billing Tab ───────────────────────────────────────────────────────────────

function BillingTab() {
  const [status, setStatus] = useState<LicenseStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    invoke<LicenseStatus>('getLicenseStatus')
      .then(setStatus)
      .catch((e: any) => setErr(String(e?.message ?? e)));
  }, []);

  if (err) {
    return (
      <SectionMessage appearance="error" title="Failed to load billing status">
        <Text>{err}</Text>
      </SectionMessage>
    );
  }

  if (!status) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" />
        <Text>Loading license info…</Text>
      </Inline>
    );
  }

  return (
    <Stack space="space.400">
      <Inline space="space.100" alignBlock="center">
        <Text>Current plan:</Text>
        <Lozenge appearance={planAppearance(status.plan)}>{status.plan.toUpperCase()}</Lozenge>
        <Lozenge appearance={status.active ? 'success' : 'removed'}>
          {status.active ? 'Active' : 'Inactive'}
        </Lozenge>
        {status.trialEndDate && (
          <Text>Trial ends {new Date(status.trialEndDate).toLocaleDateString()}</Text>
        )}
      </Inline>

      <Inline space="space.200" shouldWrap>
        {TIERS.map((tier) => {
          const isCurrent = tier.id === status.plan;
          return (
            <Box
              key={tier.id}
              backgroundColor={isCurrent ? 'elevation.surface.raised' : 'elevation.surface.sunken'}
              padding="space.300"
              xcss={isCurrent ? tierCardHighlightStyle : tierCardStyle}
            >
              <Stack space="space.150">
                <Inline space="space.100" alignBlock="center">
                  <Heading as="h4">{tier.name}</Heading>
                  {isCurrent && <Lozenge appearance="success">Current</Lozenge>}
                </Inline>
                <Text>{tier.price}</Text>
                <Stack space="space.050">
                  {tier.features.map((f) => (
                    <Text key={f}>• {f}</Text>
                  ))}
                </Stack>
                {!isCurrent && (
                  <Link href="https://marketplace.atlassian.com" openNewTab>
                    {TIERS.indexOf(tier) > TIERS.findIndex((t) => t.id === status.plan)
                      ? 'Upgrade'
                      : 'Downgrade'}
                  </Link>
                )}
              </Stack>
            </Box>
          );
        })}
      </Inline>

      <SectionMessage appearance="information" title="Manage subscription">
        <Text>
          To upgrade or manage your AtlasAI MCP Bridge plan, visit the{' '}
          <Link href="https://marketplace.atlassian.com" openNewTab>
            Atlassian Marketplace
          </Link>
          . Plan changes propagate automatically within ~6 hours.
        </Text>
      </SectionMessage>
    </Stack>
  );
}

// ─── Custom Tools Tab ──────────────────────────────────────────────────────────

function CustomToolsTab() {
  const [tools, setTools] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Create form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [handlerType, setHandlerType] = useState<'confluence_page' | 'jira_filter'>('confluence_page');
  const [pageId, setPageId] = useState('');
  const [filterId, setFilterId] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    invoke<any[]>('listCustomTools').then(setTools).catch((e: any) => setErr(String(e?.message ?? e)));
  }, [refreshKey]);

  async function create() {
    setCreating(true); setErr(null);
    try {
      const config = handlerType === 'confluence_page' ? { pageId } : { filterId };
      await invoke('createCustomTool', { name, description, handlerType, config });
      setName(''); setDescription(''); setPageId(''); setFilterId('');
      setRefreshKey(k => k + 1);
    } catch (e: any) { setErr(String(e?.message ?? e)); }
    finally { setCreating(false); }
  }

  async function remove(id: string) {
    try { await invoke('deleteCustomTool', { id }); setRefreshKey(k => k + 1); }
    catch (e: any) { setErr(String(e?.message ?? e)); }
  }

  return (
    <Stack space="space.300">
      <Heading size="medium">Custom tools</Heading>
      <SectionMessage appearance="discovery" title="Define your own MCP tools">
        <Text>Custom tools let admins expose specific Confluence pages or saved Jira filters as named MCP tools. Available on Pro plan.</Text>
      </SectionMessage>

      {err && <SectionMessage appearance="error" title="Failed"><Text>{err}</Text></SectionMessage>}

      <Heading size="small">Create a tool</Heading>
      <Stack space="space.100">
        <Inline space="space.100">
          <Box xcss={{ width: '240px' }}>
            <Label labelFor="ct-name">Tool name</Label>
            <Textfield id="ct-name" placeholder="my_runbook" value={name} onChange={(e: any) => setName(e.target.value)} />
          </Box>
          <Box xcss={{ width: '320px' }}>
            <Label labelFor="ct-desc">Description</Label>
            <Textfield id="ct-desc" placeholder="What does this tool return?" value={description} onChange={(e: any) => setDescription(e.target.value)} />
          </Box>
        </Inline>
        <Inline space="space.100">
          <Box>
            <Label labelFor="ct-type">Handler type</Label>
            <Select
              inputId="ct-type"
              options={[
                { label: 'Confluence page', value: 'confluence_page' },
                { label: 'Jira filter',     value: 'jira_filter' },
              ]}
              value={{ label: handlerType === 'confluence_page' ? 'Confluence page' : 'Jira filter', value: handlerType }}
              onChange={(opt: any) => setHandlerType(opt.value)}
            />
          </Box>
          {handlerType === 'confluence_page' ? (
            <Box xcss={{ width: '240px' }}>
              <Label labelFor="ct-page">Page id</Label>
              <Textfield id="ct-page" placeholder="123456" value={pageId} onChange={(e: any) => setPageId(e.target.value)} />
            </Box>
          ) : (
            <Box xcss={{ width: '240px' }}>
              <Label labelFor="ct-filter">Filter id</Label>
              <Textfield id="ct-filter" placeholder="10101" value={filterId} onChange={(e: any) => setFilterId(e.target.value)} />
            </Box>
          )}
        </Inline>
        <Inline>
          <LoadingButton
            appearance="primary"
            isLoading={creating}
            isDisabled={!name || (handlerType === 'confluence_page' ? !pageId : !filterId)}
            onClick={create}
          >
            Create tool
          </LoadingButton>
        </Inline>
      </Stack>

      <Heading size="small">Existing tools</Heading>
      {tools === null
        ? <Spinner />
        : tools.length === 0
          ? <Text>No custom tools yet.</Text>
          : <DynamicTable
              head={{ cells: [
                { key: 'name', content: 'Name', isSortable: true },
                { key: 'type', content: 'Type' },
                { key: 'desc', content: 'Description' },
                { key: 'action', content: '' },
              ]}}
              rows={tools.map((t: any) => ({
                key: t.id,
                cells: [
                  { key: 'name', content: <Code>{t.name}</Code> },
                  { key: 'type', content: t.handler_type },
                  { key: 'desc', content: t.description ?? '—' },
                  { key: 'action', content: <Button onClick={() => remove(t.id)}>Delete</Button> },
                ],
              }))}
            />
      }
    </Stack>
  );
}

// ─── Team Profiles Tab ─────────────────────────────────────────────────────────

const TOOL_OPTIONS = [
  'jira_search', 'jira_get_issue', 'jira_create_issue', 'jira_update_issue',
  'jira_transition_issue', 'jira_add_comment',
  'confluence_search', 'confluence_get_page', 'confluence_create_page',
  'jsm_get_requests', 'jsm_get_request_details', 'jsm_create_request', 'jsm_add_comment_to_request',
];

function TeamProfilesTab() {
  const [teams, setTeams] = useState<any[] | null>(null);
  const [users, setUsers] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [newName, setNewName] = useState('');
  const [allowed, setAllowed] = useState<Record<string, boolean>>({});
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    Promise.all([
      invoke<any[]>('listTeamProfiles'),
      invoke<any[]>('listConnections'),
    ]).then(([t, u]) => { setTeams(t); setUsers(u); })
      .catch((e: any) => setErr(String(e?.message ?? e)));
  }, [refreshKey]);

  async function create() {
    setCreating(true); setErr(null);
    try {
      const allowedToolNames = TOOL_OPTIONS.filter(n => allowed[n]);
      await invoke('createTeamProfile', { name: newName, allowedToolNames });
      setNewName(''); setAllowed({});
      setRefreshKey(k => k + 1);
    } catch (e: any) { setErr(String(e?.message ?? e)); }
    finally { setCreating(false); }
  }

  async function remove(id: string) {
    try { await invoke('deleteTeamProfile', { id }); setRefreshKey(k => k + 1); }
    catch (e: any) { setErr(String(e?.message ?? e)); }
  }

  async function assignUser(atlassianId: string, teamId: string | null) {
    try { await invoke('assignUserToTeam', { atlassianId, teamId }); setRefreshKey(k => k + 1); }
    catch (e: any) { setErr(String(e?.message ?? e)); }
  }

  return (
    <Stack space="space.300">
      <Heading size="medium">Team profiles</Heading>
      <SectionMessage appearance="discovery" title="Scope what each team can see">
        <Text>A team profile picks which tools its members can see in their MCP client. Members with no team see everything their plan allows.</Text>
      </SectionMessage>

      {err && <SectionMessage appearance="error" title="Failed"><Text>{err}</Text></SectionMessage>}

      <Heading size="small">Create a team</Heading>
      <Stack space="space.100">
        <Box xcss={{ width: '320px' }}>
          <Label labelFor="tp-name">Team name</Label>
          <Textfield id="tp-name" placeholder="Support engineers" value={newName} onChange={(e: any) => setNewName(e.target.value)} />
        </Box>
        <Text>Allowed tools:</Text>
        <Inline shouldWrap space="space.100">
          {TOOL_OPTIONS.map(n => (
            <Checkbox
              key={n}
              label={n}
              isChecked={!!allowed[n]}
              onChange={(e: any) => {
                const checked = e.target.checked;
                setAllowed(prev => ({ ...prev, [n]: checked }));
              }}
            />
          ))}
        </Inline>
        <Inline>
          <LoadingButton
            appearance="primary"
            isLoading={creating}
            isDisabled={!newName}
            onClick={create}
          >Create team</LoadingButton>
        </Inline>
      </Stack>

      <Heading size="small">Existing teams</Heading>
      {teams === null
        ? <Spinner />
        : teams.length === 0
          ? <Text>No teams yet.</Text>
          : <DynamicTable
              head={{ cells: [
                { key: 'name', content: 'Name', isSortable: true },
                { key: 'tools', content: 'Allowed tools' },
                { key: 'action', content: '' },
              ]}}
              rows={teams.map((t: any) => ({
                key: t.id,
                cells: [
                  { key: 'name', content: t.name },
                  { key: 'tools', content: (t.allowedToolNames ?? []).join(', ') },
                  { key: 'action', content: <Button onClick={() => remove(t.id)}>Delete</Button> },
                ],
              }))}
            />
      }

      <Heading size="small">Assign users to a team</Heading>
      {users === null
        ? <Spinner />
        : users.length === 0
          ? <Text>No users connected yet.</Text>
          : <DynamicTable
              head={{ cells: [
                { key: 'user', content: 'User' },
                { key: 'team', content: 'Team' },
              ]}}
              rows={users.map((u: any) => ({
                key: u.id,
                cells: [
                  { key: 'user', content: u.display_name ?? u.atlassian_id },
                  { key: 'team', content: (
                    <Select
                      options={[
                        { label: '— none —', value: '' },
                        ...((teams ?? []) as any[]).map((t: any) => ({ label: t.name, value: t.id })),
                      ]}
                      value={(() => {
                        const t = (teams ?? []).find((tt: any) => tt.id === u.team_id);
                        return { label: t?.name ?? '— none —', value: u.team_id ?? '' };
                      })()}
                      onChange={(opt: any) => assignUser(u.atlassian_id, opt.value || null)}
                    />
                  )},
                ],
              }))}
            />
      }
    </Stack>
  );
}

// ─── Root Admin Page ───────────────────────────────────────────────────────────

export default function AdminPage() {
  const [selected, setSelected] = useState(0);

  return (
    <Box padding="space.400">
      <Tabs id="admin-tabs" selected={selected} onChange={setSelected}>
        <TabList>
          <Tab>Dashboard</Tab>
          <Tab>Connect User</Tab>
          <Tab>Custom Tools</Tab>
          <Tab>Team Profiles</Tab>
          <Tab>Billing</Tab>
        </TabList>
        <TabPanel>
          <Box paddingBlockStart="space.300">
            <DashboardTab onSwitchToConnect={() => setSelected(1)} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlockStart="space.300">
            <ConnectUserTab />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlockStart="space.300">
            <CustomToolsTab />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlockStart="space.300">
            <TeamProfilesTab />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlockStart="space.300">
            <BillingTab />
          </Box>
        </TabPanel>
      </Tabs>
    </Box>
  );
}
