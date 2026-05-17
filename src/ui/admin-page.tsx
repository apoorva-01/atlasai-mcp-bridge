import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Box,
  Checkbox,
  Inline,
  Stack,
  Heading,
  Text,
  Code,
  Link,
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
  team_id: string | null;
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

interface CustomToolRow {
  id: string;
  name: string;
  description: string | null;
  handler_type: 'confluence_page' | 'jira_filter';
  required_plan: PlanTier;
  enabled: number;
  created_at: string;
}

interface TeamProfile {
  id: string;
  name: string;
  allowedToolNames: string[];
  createdAt: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const TOOL_OPTIONS = [
  'jira_search', 'jira_get_issue', 'jira_create_issue', 'jira_update_issue',
  'jira_transition_issue', 'jira_add_comment',
  'confluence_search', 'confluence_get_page', 'confluence_create_page',
  'jsm_get_requests', 'jsm_get_request_details', 'jsm_create_request', 'jsm_add_comment_to_request',
];

const PLAN_LOZENGE: Record<PlanTier, { appearance: 'default' | 'inprogress' | 'success' | 'new'; label: string }> = {
  free:       { appearance: 'default',    label: 'Free' },
  standard:   { appearance: 'inprogress', label: 'Standard' },
  pro:        { appearance: 'success',    label: 'Pro' },
  enterprise: { appearance: 'new',        label: 'Enterprise' },
};

const PLAN_RANK: Record<PlanTier, number> = { free: 0, standard: 1, pro: 2, enterprise: 3 };
const isProOrAbove = (p: PlanTier) => PLAN_RANK[p] >= PLAN_RANK.pro;

const TIERS: Array<{
  id: PlanTier;
  name: string;
  price: string;
  inclusions: string[];
  cta: 'upgrade' | 'contact' | 'downgrade' | 'none';
}> = [
  { id: 'free',       name: 'Free',       price: '$0',
    inclusions: ['Read tools only', '100 calls per hour'], cta: 'none' },
  { id: 'standard',   name: 'Standard',   price: '$8 / user / mo',
    inclusions: ['+ Write tools', '+ Custom fields', '1,000 calls per hour'], cta: 'upgrade' },
  { id: 'pro',        name: 'Pro',        price: '$18 / user / mo',
    inclusions: ['+ Custom tools', '+ Team profiles', 'Unlimited calls'], cta: 'upgrade' },
  { id: 'enterprise', name: 'Enterprise', price: 'from $500 / mo',
    inclusions: ['+ SLA & support', 'Unlimited calls'], cta: 'contact' },
];

// ─── xcss styles ──────────────────────────────────────────────────────────────

const tileStyles = xcss({
  padding: 'space.200',
  borderRadius: 'radius.100',
  backgroundColor: 'elevation.surface.sunken',
});

const tierCardStyles = xcss({
  padding: 'space.300',
  borderRadius: 'radius.200',
  backgroundColor: 'elevation.surface.raised',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
  width: '260px',
});

const tierCardCurrentStyles = xcss({
  padding: 'space.300',
  borderRadius: 'radius.200',
  backgroundColor: 'elevation.surface.raised',
  borderWidth: 'border.width.outline',
  borderStyle: 'solid',
  borderColor: 'color.border.selected',
  width: '260px',
});

const checkboxCellStyles = xcss({
  width: '240px',
});

const summaryRowStyles = xcss({
  padding: 'space.200',
  borderRadius: 'radius.100',
  backgroundColor: 'elevation.surface.sunken',
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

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

function formatDate(ts: string | number): string {
  const d = typeof ts === 'string' ? new Date(ts) : new Date(ts);
  return d.toLocaleString();
}

function formatTrialDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

// ─── MetricTile ───────────────────────────────────────────────────────────────

function MetricTile({ label, value }: { label: string; value: string | number }) {
  return (
    <Box xcss={tileStyles}>
      <Stack space="space.050">
        <Text size="small" color="color.text.subtlest">{label}</Text>
        <Heading size="medium">{String(value)}</Heading>
      </Stack>
    </Box>
  );
}

// ─── ErrorBlock ───────────────────────────────────────────────────────────────

function ErrorBlock({ title, message, onRetry }: { title: string; message: string; onRetry?: () => void }) {
  return (
    <SectionMessage appearance="error" title={title}>
      <Stack space="space.100">
        <Text>JiraLink AI hit an error. This is usually transient — try again, or contact support if it persists.</Text>
        <Code>{message}</Code>
        {onRetry && (
          <Inline>
            <Button appearance="primary" onClick={onRetry}>Retry</Button>
          </Inline>
        )}
      </Stack>
    </SectionMessage>
  );
}

// ─── ProGate ──────────────────────────────────────────────────────────────────

function ProGate({
  title,
  feature,
  onUpgrade,
  onCompare,
}: {
  title: string;
  feature: string;
  onUpgrade: () => void;
  onCompare: () => void;
}) {
  return (
    <Stack space="space.400">
      <Heading size="medium">{title}</Heading>
      <SectionMessage appearance="warning" title={`${title} are a Pro feature`}>
        <Stack space="space.200">
          <Text>{feature}</Text>
          <Inline space="space.100">
            <Button appearance="primary" onClick={onUpgrade}>Upgrade to Pro</Button>
            <Button appearance="subtle" onClick={onCompare}>Compare plans</Button>
          </Inline>
        </Stack>
      </SectionMessage>
    </Stack>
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
    let cancelled = false;
    (async () => {
      try {
        const [s, c] = await Promise.all([
          invoke<DashboardStats>('getDashboardStats'),
          invoke<PublicConnection[]>('listConnections'),
        ]);
        if (cancelled) return;
        setStats(s);
        setConns(c);
      } catch (e: any) {
        if (cancelled) return;
        setErr(String(e?.message ?? e));
      }
    })();
    return () => { cancelled = true; };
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
      <Stack space="space.400">
        <Heading size="medium">Dashboard</Heading>
        <ErrorBlock
          title="Couldn't load the dashboard"
          message={err}
          onRetry={() => { setErr(null); setRefreshKey(k => k + 1); }}
        />
      </Stack>
    );
  }

  if (!conns || !stats) {
    return (
      <Stack space="space.400">
        <Heading size="medium">Dashboard</Heading>
        <Inline space="space.100" alignBlock="center">
          <Spinner size="medium" />
          <Text color="color.text.subtlest">Loading…</Text>
        </Inline>
      </Stack>
    );
  }

  const isEmpty = conns.length === 0;

  return (
    <Stack space="space.400">
      <Heading size="medium">Dashboard</Heading>

      <Inline space="space.200" grow="fill" shouldWrap>
        <MetricTile label="Connected users" value={isEmpty ? 0 : stats.totalUsers} />
        <MetricTile label="Calls (24h)"    value={stats.callsLast24h} />
        <MetricTile label="Top tool"       value={stats.topToolLast24h ?? '—'} />
        <MetricTile label="Error rate"     value={`${stats.errorRateLast24h.toFixed(1)}%`} />
      </Inline>

      {isEmpty ? (
        <SectionMessage appearance="discovery" title="No users connected yet">
          <Stack space="space.200">
            <Text>Connect your first user to expose Jira, Confluence, and JSM to their AI client over MCP.</Text>
            <Inline>
              <Button appearance="primary" onClick={onSwitchToConnect}>Connect a user</Button>
            </Inline>
          </Stack>
        </SectionMessage>
      ) : (
        <>
          <Heading size="small">Connected users ({conns.length})</Heading>
          <DynamicTable
            caption="Connected users"
            isFixedSize
            rowsPerPage={20}
            defaultPage={1}
            defaultSortKey="last"
            defaultSortOrder="DESC"
            head={{
              cells: [
                { key: 'user',  content: 'User',         isSortable: true },
                { key: 'email', content: 'Email' },
                { key: 'plan',  content: 'Plan' },
                { key: 'connected', content: 'Connected' },
                { key: 'last',  content: 'Last active',  isSortable: true },
                { key: 'action', content: '' },
              ],
            }}
            rows={conns.map((c) => {
              const tier = PLAN_LOZENGE[c.plan_tier];
              return {
                key: c.id,
                cells: [
                  { key: 'user',  content: c.display_name ?? c.atlassian_id },
                  { key: 'email', content: c.email ?? '—' },
                  { key: 'plan',  content: <Lozenge appearance={tier.appearance}>{tier.label}</Lozenge> },
                  { key: 'connected', content: formatDate(c.created_at) },
                  { key: 'last',  content: formatRelative(c.last_active) },
                  {
                    key: 'action',
                    content: (
                      <LoadingButton
                        appearance="subtle"
                        spacing="compact"
                        isLoading={disconnecting === c.atlassian_id}
                        onClick={() => handleDisconnect(c.atlassian_id)}
                        aria-label={`Disconnect ${c.display_name ?? c.atlassian_id}`}
                      >
                        Disconnect
                      </LoadingButton>
                    ),
                  },
                ],
              };
            })}
          />
        </>
      )}
    </Stack>
  );
}

// ─── Connect User Tab ──────────────────────────────────────────────────────────

function buildClientConfig(url: string, token: string) {
  return {
    mcpServers: {
      jiralink: {
        url,
        headers: { Authorization: `Bearer ${token}` },
      },
    },
  };
}

function buildInstallLinks(url: string, token: string) {
  const fullConfig = buildClientConfig(url, token);
  const serverOnly = fullConfig.mcpServers.jiralink;
  const fullJson = JSON.stringify(fullConfig, null, 2);
  const serverJson = JSON.stringify(serverOnly);
  const b64 = (s: string) => btoa(unescape(encodeURIComponent(s)));
  return {
    cursor: `cursor://anysphere.cursor-deeplink/mcp/install?name=jiralink&config=${encodeURIComponent(b64(serverJson))}`,
    vscode: `vscode:mcp/install?${encodeURIComponent(serverJson)}`,
    claudeDownload: `data:application/json;charset=utf-8,${encodeURIComponent(fullJson)}`,
    fullJson,
  };
}

function McpUrlSetup({ url, onSaved }: { url: string | null; onSaved: (u: string) => void }) {
  const [editing, setEditing] = useState(!url);
  const [draft, setDraft] = useState(url ?? '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    setSaving(true); setErr(null);
    try {
      await invoke('setMcpUrl', { url: draft.trim() });
      onSaved(draft.trim());
      setEditing(false);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally {
      setSaving(false);
    }
  }

  if (!editing && url) {
    return (
      <SectionMessage appearance="information" title="MCP endpoint URL">
        <Stack space="space.100">
          <Code>{url}</Code>
          <Inline>
            <Button appearance="subtle" spacing="compact" onClick={() => { setDraft(url); setEditing(true); }}>
              Change URL
            </Button>
          </Inline>
        </Stack>
      </SectionMessage>
    );
  }

  return (
    <SectionMessage appearance="warning" title="One-time setup: MCP endpoint URL">
      <Stack space="space.200">
        <Text>
          Run <Code>forge webtrigger create</Code> in your terminal, pick the
          <Code>mcp-endpoint</Code> trigger, and paste the URL below. JiraLink AI saves it
          so future Connect User flows give one-click install links.
        </Text>
        <Box xcss={xcss({ width: '520px' })}>
          <Label labelFor="mcp-url">Web trigger URL</Label>
          <Textfield
            id="mcp-url"
            placeholder="https://....hello.atlassian-dev.net/x1/..."
            value={draft}
            onChange={(e: any) => setDraft(e.target.value)}
          />
        </Box>
        <Inline space="space.100">
          <LoadingButton
            appearance="primary"
            isLoading={saving}
            isDisabled={!/^https:\/\//.test(draft.trim())}
            onClick={save}
          >
            Save URL
          </LoadingButton>
          {url && (
            <Button appearance="subtle" onClick={() => { setDraft(url); setEditing(false); }}>
              Cancel
            </Button>
          )}
        </Inline>
        {err && <Text>{err}</Text>}
      </Stack>
    </SectionMessage>
  );
}

function ConnectUserTab({ connectionsCount }: { connectionsCount: number | null }) {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<JiraUser[] | null>(null);
  const [connectedIds, setConnectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [tokenFor, setTokenFor] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [generatingFor, setGeneratingFor] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [mcpUrl, setMcpUrl] = useState<string | null>(null);

  useEffect(() => {
    invoke<{ url: string | null }>('getMcpUrl')
      .then((r) => setMcpUrl(r.url))
      .catch(() => setMcpUrl(null));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErr(null);
    Promise.all([
      invoke<JiraUser[]>('searchJiraUsers', { query: '' }),
      invoke<PublicConnection[]>('listConnections'),
    ])
      .then(([list, conns]) => {
        if (cancelled) return;
        setUsers(Array.isArray(list) ? list : []);
        setConnectedIds(new Set(conns.map((c) => c.atlassian_id)));
      })
      .catch((e: any) => { if (!cancelled) setErr(String(e?.message ?? e)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [refreshKey]);

  const handleSearch = useCallback(async () => {
    const q = query.trim().slice(0, 100);
    setSearching(true);
    setErr(null);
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

  const reset = useCallback(() => {
    setToken(null);
    setTokenFor(null);
    setQuery('');
    setRefreshKey((k) => k + 1);
  }, []);

  const filtered = useMemo(() => {
    if (!users) return [];
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      (u.displayName ?? '').toLowerCase().includes(q) ||
      (u.emailAddress ?? '').toLowerCase().includes(q),
    );
  }, [users, query]);

  // Token-generated screen (split into success + warning per spec).
  if (token && tokenFor) {
    const hasUrl = !!mcpUrl;
    const links = hasUrl ? buildInstallLinks(mcpUrl!, token) : null;
    return (
      <Stack space="space.400">
        <Heading size="medium">Connect a user</Heading>

        <SectionMessage
          appearance="success"
          title={`Personal MCP token generated for ${tokenFor}`}
        >
          <Stack space="space.200">
            {hasUrl && links ? (
              <>
                <Text>One-click install — pick the AI client {tokenFor} uses:</Text>
                <Inline space="space.200" shouldWrap>
                  <Link href={links.cursor}>Install in Cursor</Link>
                  <Link href={links.vscode}>Install in VS Code</Link>
                  <Link href={links.claudeDownload}>Download Claude Desktop config</Link>
                </Inline>
                <Text size="small" color="color.text.subtlest">
                  Or paste this snippet into the MCP config manually:
                </Text>
                <Code>{links.fullJson}</Code>
              </>
            ) : (
              <>
                <Text>Set the MCP endpoint URL below to enable one-click install links.</Text>
                <Text size="small" color="color.text.subtlest">
                  Meanwhile, here's the token to plug into the AI client config manually:
                </Text>
              </>
            )}
            <Inline space="space.100" alignBlock="center">
              <Text size="small" color="color.text.subtlest">Token</Text>
              <Code>{token}</Code>
            </Inline>
          </Stack>
        </SectionMessage>

        <SectionMessage appearance="warning" title="Save this token now">
          <Text>It's shown only once. If it's lost, generate a new one — the old one keeps working until you do.</Text>
        </SectionMessage>

        {!hasUrl && (
          <McpUrlSetup url={mcpUrl} onSaved={setMcpUrl} />
        )}

        <Inline>
          <Button appearance="subtle" onClick={reset}>Connect another user</Button>
        </Inline>
      </Stack>
    );
  }

  const showInfoBanner = connectionsCount === 0;

  return (
    <Stack space="space.400">
      <Heading size="medium">Connect a user</Heading>

      {showInfoBanner && (
        <SectionMessage appearance="information" title="Connecting users">
          <Text>Pick a Jira user, generate their personal MCP token, then paste it into their AI client config. They keep their own Atlassian permissions.</Text>
        </SectionMessage>
      )}

      <McpUrlSetup url={mcpUrl} onSaved={setMcpUrl} />

      <Form onSubmit={handleSearch}>
        <FormSection>
          <Label labelFor="user-search">Filter by name or email</Label>
          <Inline space="space.100" alignBlock="end">
            <Textfield
              id="user-search"
              value={query}
              onChange={(e: any) => setQuery(e.target.value)}
              placeholder="Start typing to filter…"
            />
            <LoadingButton
              type="submit"
              isLoading={searching}
              onClick={handleSearch}
              aria-label="Search the Atlassian directory"
            >
              Directory search
            </LoadingButton>
          </Inline>
        </FormSection>
      </Form>

      {err && (
        <ErrorBlock title="Couldn't load users" message={err} onRetry={() => setRefreshKey(k => k + 1)} />
      )}

      {loading ? (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" />
          <Text color="color.text.subtlest">Loading users…</Text>
        </Inline>
      ) : users === null || users.length === 0 ? (
        <SectionMessage appearance="information" title="No Atlassian users found">
          <Text>This site has no active Atlassian users to connect. Try Directory search if you expected results.</Text>
        </SectionMessage>
      ) : (
        <>
          <Heading size="small">
            {query.trim()
              ? `Showing ${filtered.length} of ${users.length} users`
              : `Atlassian users (${users.length})`}
          </Heading>
          <DynamicTable
            isFixedSize
            rowsPerPage={10}
            defaultPage={1}
            head={{
              cells: [
                { key: 'name',   content: 'Name', isSortable: true },
                { key: 'email',  content: 'Email' },
                { key: 'status', content: 'Status' },
                { key: 'act',    content: '' },
              ],
            }}
            rows={filtered.map((u) => {
              const isConnected = connectedIds.has(u.accountId);
              return {
                key: u.accountId,
                cells: [
                  { key: 'name',  content: u.displayName },
                  { key: 'email', content: u.emailAddress ?? '—' },
                  {
                    key: 'status',
                    content: isConnected
                      ? <Lozenge appearance="success">Connected</Lozenge>
                      : <Lozenge appearance="default">Not connected</Lozenge>,
                  },
                  {
                    key: 'act',
                    content: (
                      <LoadingButton
                        appearance={isConnected ? 'subtle' : 'primary'}
                        spacing="compact"
                        isLoading={generatingFor === u.accountId}
                        onClick={() => handleConnect(u)}
                        aria-label={`${isConnected ? 'Regenerate' : 'Generate'} MCP token for ${u.displayName}`}
                      >
                        {isConnected ? 'Regenerate token' : 'Generate token'}
                      </LoadingButton>
                    ),
                  },
                ],
              };
            })}
            emptyView={
              <Box padding="space.300">
                <Text color="color.text.subtlest">
                  No users match "{query.trim()}". Try Directory search for users not in the loaded list.
                </Text>
              </Box>
            }
          />
        </>
      )}
    </Stack>
  );
}

// ─── Custom Tools Tab ──────────────────────────────────────────────────────────

function CustomToolsTab({
  plan,
  onUpgrade,
  onCompare,
}: {
  plan: PlanTier;
  onUpgrade: () => void;
  onCompare: () => void;
}) {
  if (!isProOrAbove(plan)) {
    return (
      <ProGate
        title="Custom tools"
        feature="Pro plan lets you expose Confluence pages and Jira filters as named MCP tools, plus scope them per team."
        onUpgrade={onUpgrade}
        onCompare={onCompare}
      />
    );
  }

  const [tools, setTools] = useState<CustomToolRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showForm, setShowForm] = useState(true);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [handlerType, setHandlerType] = useState<'confluence_page' | 'jira_filter'>('confluence_page');
  const [pageId, setPageId] = useState('');
  const [filterId, setFilterId] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    invoke<CustomToolRow[]>('listCustomTools')
      .then((r) => { setTools(r); setShowForm(r.length === 0); })
      .catch((e: any) => setErr(String(e?.message ?? e)));
  }, [refreshKey]);

  async function create() {
    setCreating(true); setErr(null);
    try {
      const config = handlerType === 'confluence_page' ? { pageId } : { filterId };
      await invoke('createCustomTool', { name, description, handlerType, config });
      setName(''); setDescription(''); setPageId(''); setFilterId('');
      setRefreshKey(k => k + 1);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally {
      setCreating(false);
    }
  }

  async function remove(id: string) {
    try {
      await invoke('deleteCustomTool', { id });
      setRefreshKey(k => k + 1);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    }
  }

  const hasTools = (tools?.length ?? 0) > 0;
  const submitDisabled = !name || (handlerType === 'confluence_page' ? !pageId : !filterId);

  return (
    <Stack space="space.400">
      <Heading size="medium">Custom tools</Heading>

      {!hasTools && (
        <SectionMessage appearance="discovery" title="Define your own MCP tools">
          <Text>Expose a specific Confluence page or a saved Jira filter as a named tool. Your team's AI client sees it alongside the built-in tools.</Text>
        </SectionMessage>
      )}

      {err && <ErrorBlock title="Custom tools failed" message={err} />}

      {hasTools && (
        <Inline>
          <Button
            appearance="subtle"
            onClick={() => setShowForm(s => !s)}
            aria-expanded={showForm}
          >
            {showForm ? 'Hide create form' : 'Create another tool'}
          </Button>
        </Inline>
      )}

      {showForm && (
        <Stack space="space.300">
          <Heading size="small">Create a tool</Heading>
          <Stack space="space.200">
            <Inline space="space.200" shouldWrap alignBlock="start">
              <Box xcss={xcss({ width: '240px' })}>
                <Stack space="space.100">
                  <Label labelFor="ct-name">Tool name</Label>
                  <Textfield
                    id="ct-name"
                    placeholder="my_runbook"
                    value={name}
                    onChange={(e: any) => setName(e.target.value)}
                  />
                  <Text size="small" color="color.text.subtlest">Lowercase letters, numbers, and underscores.</Text>
                </Stack>
              </Box>
              <Box xcss={xcss({ width: '320px' })}>
                <Stack space="space.100">
                  <Label labelFor="ct-desc">Description</Label>
                  <Textfield
                    id="ct-desc"
                    placeholder="What this tool returns"
                    value={description}
                    onChange={(e: any) => setDescription(e.target.value)}
                  />
                  <Text size="small" color="color.text.subtlest">Shown to the AI client.</Text>
                </Stack>
              </Box>
            </Inline>
            <Inline space="space.200" shouldWrap alignBlock="start">
              <Box xcss={xcss({ width: '240px' })}>
                <Stack space="space.100">
                  <Label labelFor="ct-type">Handler type</Label>
                  <Select
                    inputId="ct-type"
                    options={[
                      { label: 'Confluence page', value: 'confluence_page' },
                      { label: 'Jira filter',     value: 'jira_filter' },
                    ]}
                    value={{
                      label: handlerType === 'confluence_page' ? 'Confluence page' : 'Jira filter',
                      value: handlerType,
                    }}
                    onChange={(opt: any) => setHandlerType(opt.value)}
                  />
                </Stack>
              </Box>
              {handlerType === 'confluence_page' ? (
                <Box xcss={xcss({ width: '240px' })}>
                  <Stack space="space.100">
                    <Label labelFor="ct-page">Page id</Label>
                    <Textfield id="ct-page" placeholder="123456" value={pageId} onChange={(e: any) => setPageId(e.target.value)} />
                  </Stack>
                </Box>
              ) : (
                <Box xcss={xcss({ width: '240px' })}>
                  <Stack space="space.100">
                    <Label labelFor="ct-filter">Filter id</Label>
                    <Textfield id="ct-filter" placeholder="10101" value={filterId} onChange={(e: any) => setFilterId(e.target.value)} />
                  </Stack>
                </Box>
              )}
            </Inline>
            <Inline>
              <LoadingButton
                appearance="primary"
                isLoading={creating}
                isDisabled={submitDisabled}
                onClick={create}
              >
                Create tool
              </LoadingButton>
            </Inline>
          </Stack>
        </Stack>
      )}

      <Heading size="small">{hasTools ? `Existing tools (${tools!.length})` : 'Existing tools'}</Heading>
      {tools === null ? (
        <Spinner />
      ) : tools.length === 0 ? (
        <SectionMessage appearance="information" title="No custom tools yet">
          <Text>Create one above. It'll show up in your team's AI client on their next session.</Text>
        </SectionMessage>
      ) : (
        <DynamicTable
          head={{
            cells: [
              { key: 'name', content: 'Name', isSortable: true },
              { key: 'type', content: 'Type' },
              { key: 'desc', content: 'Description' },
              { key: 'act',  content: '' },
            ],
          }}
          rows={tools.map((t) => ({
            key: t.id,
            cells: [
              { key: 'name', content: <Code>{t.name}</Code> },
              {
                key: 'type',
                content: (
                  <Lozenge appearance="default">
                    {t.handler_type === 'confluence_page' ? 'Confluence page' : 'Jira filter'}
                  </Lozenge>
                ),
              },
              { key: 'desc', content: t.description ?? '—' },
              {
                key: 'act',
                content: (
                  <Button
                    appearance="subtle"
                    spacing="compact"
                    onClick={() => remove(t.id)}
                    aria-label={`Delete custom tool ${t.name}`}
                  >
                    Delete
                  </Button>
                ),
              },
            ],
          }))}
        />
      )}
    </Stack>
  );
}

// ─── Team Profiles Tab ─────────────────────────────────────────────────────────

const TOOLS_VISIBLE = 6;

function TeamProfilesTab({
  plan,
  onUpgrade,
  onCompare,
}: {
  plan: PlanTier;
  onUpgrade: () => void;
  onCompare: () => void;
}) {
  if (!isProOrAbove(plan)) {
    return (
      <ProGate
        title="Team profiles"
        feature="Pro plan lets you scope which tools each team's AI client can call."
        onUpgrade={onUpgrade}
        onCompare={onCompare}
      />
    );
  }

  const [teams, setTeams] = useState<TeamProfile[] | null>(null);
  const [users, setUsers] = useState<PublicConnection[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [newName, setNewName] = useState('');
  const [allowed, setAllowed] = useState<Record<string, boolean>>({});
  const [creating, setCreating] = useState(false);
  const [pendingAssignId, setPendingAssignId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      invoke<TeamProfile[]>('listTeamProfiles'),
      invoke<PublicConnection[]>('listConnections'),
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
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally {
      setCreating(false);
    }
  }

  async function remove(id: string) {
    try {
      await invoke('deleteTeamProfile', { id });
      setRefreshKey(k => k + 1);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    }
  }

  async function assignUser(atlassianId: string, teamId: string | null) {
    setPendingAssignId(atlassianId);
    try {
      await invoke('assignUserToTeam', { atlassianId, teamId });
      setSavedId(atlassianId);
      setTimeout(() => setSavedId((cur) => (cur === atlassianId ? null : cur)), 2000);
      setRefreshKey(k => k + 1);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally {
      setPendingAssignId(null);
    }
  }

  const selectAll = () => setAllowed(Object.fromEntries(TOOL_OPTIONS.map(n => [n, true])));
  const clearAll = () => setAllowed({});

  const hasTeams = (teams?.length ?? 0) > 0;
  const teamOptions = useMemo(
    () => [
      { label: '— none —', value: '' },
      ...(teams ?? []).map((t) => ({ label: t.name, value: t.id })),
    ],
    [teams],
  );

  return (
    <Stack space="space.400">
      <Heading size="medium">Team profiles</Heading>

      {!hasTeams && (
        <SectionMessage appearance="discovery" title="Scope what each team can see">
          <Text>A team profile picks which tools its members can call from their AI client. Members with no team see everything their plan allows.</Text>
        </SectionMessage>
      )}

      {err && <ErrorBlock title="Team profiles failed" message={err} />}

      <Heading size="small">Create a team</Heading>
      <Stack space="space.200">
        <Box xcss={xcss({ width: '320px' })}>
          <Stack space="space.100">
            <Label labelFor="tp-name">Team name</Label>
            <Textfield
              id="tp-name"
              placeholder="Support engineers"
              value={newName}
              onChange={(e: any) => setNewName(e.target.value)}
            />
          </Stack>
        </Box>
        <Stack space="space.100">
          <Label labelFor="tp-tools-grid">Allowed tools</Label>
          <Inline space="space.100" shouldWrap>
            {TOOL_OPTIONS.map((n) => (
              <Box key={n} xcss={checkboxCellStyles}>
                <Checkbox
                  label={n}
                  isChecked={!!allowed[n]}
                  onChange={(e: any) => {
                    const checked = e.target.checked;
                    setAllowed(prev => ({ ...prev, [n]: checked }));
                  }}
                />
              </Box>
            ))}
          </Inline>
          <Inline space="space.100">
            <Button appearance="subtle" spacing="compact" onClick={selectAll}>Select all</Button>
            <Button appearance="subtle" spacing="compact" onClick={clearAll}>Clear</Button>
          </Inline>
        </Stack>
        <Inline>
          <LoadingButton
            appearance="primary"
            isLoading={creating}
            isDisabled={!newName}
            onClick={create}
          >
            Create team
          </LoadingButton>
        </Inline>
      </Stack>

      {hasTeams && (
        <>
          <Heading size="small">Existing teams ({teams!.length})</Heading>
          <DynamicTable
            head={{
              cells: [
                { key: 'name',  content: 'Name' },
                { key: 'tools', content: 'Allowed tools' },
                { key: 'act',   content: '' },
              ],
            }}
            rows={teams!.map((t) => {
              const visible = t.allowedToolNames.slice(0, TOOLS_VISIBLE);
              const overflow = t.allowedToolNames.length - visible.length;
              return {
                key: t.id,
                cells: [
                  { key: 'name', content: t.name },
                  {
                    key: 'tools',
                    content: (
                      <Inline space="space.050" shouldWrap>
                        {visible.map((tool) => (
                          <Lozenge key={tool} appearance="default">{tool}</Lozenge>
                        ))}
                        {overflow > 0 && (
                          <Lozenge
                            appearance="default"
                            
                            aria-label={`${overflow} more tools: ${t.allowedToolNames.slice(TOOLS_VISIBLE).join(', ')}`}
                          >
                            +{overflow} more
                          </Lozenge>
                        )}
                      </Inline>
                    ),
                  },
                  {
                    key: 'act',
                    content: (
                      <Button
                        appearance="subtle"
                        spacing="compact"
                        onClick={() => remove(t.id)}
                        aria-label={`Delete team ${t.name}`}
                      >
                        Delete
                      </Button>
                    ),
                  },
                ],
              };
            })}
          />
        </>
      )}

      {hasTeams && (users?.length ?? 0) > 0 && (
        <>
          <Heading size="small">Assign users to a team</Heading>
          <DynamicTable
            rowsPerPage={20}
            head={{
              cells: [
                { key: 'user', content: 'User' },
                { key: 'team', content: 'Team' },
              ],
            }}
            rows={users!.map((u) => ({
              key: u.id,
              cells: [
                { key: 'user', content: u.display_name ?? u.atlassian_id },
                {
                  key: 'team',
                  content: (
                    <Inline space="space.100" alignBlock="center">
                      <Select
                        
                        aria-label={`Team for ${u.display_name ?? u.atlassian_id}`}
                        options={teamOptions}
                        value={teamOptions.find((o) => o.value === (u.team_id ?? ''))}
                        isDisabled={pendingAssignId === u.atlassian_id}
                        onChange={(o: any) => assignUser(u.atlassian_id, o.value || null)}
                      />
                      {savedId === u.atlassian_id && (
                        <Lozenge appearance="success">Saved</Lozenge>
                      )}
                    </Inline>
                  ),
                },
              ],
            }))}
          />
        </>
      )}
    </Stack>
  );
}

// ─── Billing Tab ───────────────────────────────────────────────────────────────

function PlanOverridePanel({ current, onApplied }: { current: PlanTier; onApplied: () => void }) {
  const [target, setTarget] = useState<PlanTier>(current);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function apply() {
    setSaving(true); setErr(null);
    try {
      await invoke('setPlanOverride', { plan: target });
      onApplied();
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionMessage appearance="warning" title="Plan override (admin / testing)">
      <Stack space="space.200">
        <Text>
          Forge UI Kit's license context doesn't expose <Code>edition</Code> yet, so the
          plan is forced to <Code>free</Code> until a Marketplace purchase lands. Override
          the cached plan here to unlock Custom Tools and Team Profiles for testing. The
          override is per-installation and persists until the next license-derived refresh
          (about six hours after Marketplace edition data flows through).
        </Text>
        <Inline space="space.100" alignBlock="end">
          <Box xcss={xcss({ width: '200px' })}>
            <Label labelFor="plan-override">Set plan to</Label>
            <Select
              inputId="plan-override"
              options={[
                { label: 'Free',       value: 'free' },
                { label: 'Standard',   value: 'standard' },
                { label: 'Pro',        value: 'pro' },
                { label: 'Enterprise', value: 'enterprise' },
              ]}
              value={{
                label: PLAN_LOZENGE[target].label,
                value: target,
              }}
              onChange={(opt: any) => setTarget(opt.value as PlanTier)}
            />
          </Box>
          <LoadingButton
            appearance="primary"
            isLoading={saving}
            isDisabled={target === current}
            onClick={apply}
          >
            Apply override
          </LoadingButton>
        </Inline>
        {err && <Text>Failed: {err}</Text>}
      </Stack>
    </SectionMessage>
  );
}

function BillingTab({ status, err, onReload }: {
  status: LicenseStatus | null;
  err: string | null;
  onReload: () => void;
}) {
  if (err) {
    return (
      <Stack space="space.400">
        <Heading size="medium">Subscription & billing</Heading>
        <ErrorBlock title="Couldn't confirm your license" message={err} onRetry={onReload} />
      </Stack>
    );
  }

  if (!status) {
    return (
      <Stack space="space.400">
        <Heading size="medium">Subscription & billing</Heading>
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" />
          <Text color="color.text.subtlest">Loading license info…</Text>
        </Inline>
      </Stack>
    );
  }

  const tier = PLAN_LOZENGE[status.plan];

  return (
    <Stack space="space.400">
      <Heading size="medium">Subscription & billing</Heading>

      <Box xcss={summaryRowStyles}>
        <Inline space="space.200" alignBlock="center" shouldWrap>
          <Text color="color.text.subtlest">Current plan</Text>
          <Lozenge appearance={tier.appearance}>{tier.label}</Lozenge>
          <Lozenge appearance={status.active ? 'success' : 'removed'}>
            License {status.active ? 'active' : 'inactive'}
          </Lozenge>
          {status.trialEndDate && (
            <Lozenge appearance="moved">
              Trial ends {formatTrialDate(status.trialEndDate)}
            </Lozenge>
          )}
        </Inline>
      </Box>

      <Heading size="small">Compare plans</Heading>

      <Inline space="space.200" shouldWrap alignBlock="stretch">
        {TIERS.map((t) => {
          const isCurrent = t.id === status.plan;
          const tierLoz = PLAN_LOZENGE[t.id];
          return (
            <Box key={t.id} xcss={isCurrent ? tierCardCurrentStyles : tierCardStyles}>
              <Stack space="space.200">
                <Inline space="space.100" alignBlock="center" spread="space-between">
                  <Inline space="space.100" alignBlock="center">
                    <Lozenge appearance={tierLoz.appearance}>{tierLoz.label}</Lozenge>
                  </Inline>
                  {isCurrent && <Lozenge appearance="inprogress">Current</Lozenge>}
                </Inline>
                <Heading size="large">{t.price}</Heading>
                <Stack space="space.050">
                  {t.inclusions.map((line) => (
                    <Text key={line} size="small">{line}</Text>
                  ))}
                </Stack>
                {isCurrent && (
                  <Text size="small" color="color.text.subtlest">Your current plan</Text>
                )}
                {!isCurrent && t.cta === 'upgrade' && (
                  <Button appearance="primary" shouldFitContainer>Upgrade</Button>
                )}
                {!isCurrent && t.cta === 'contact' && (
                  <Button shouldFitContainer>Contact sales</Button>
                )}
                {!isCurrent && t.cta === 'downgrade' && (
                  <Button appearance="subtle" shouldFitContainer>Downgrade</Button>
                )}
              </Stack>
            </Box>
          );
        })}
      </Inline>

      <SectionMessage appearance="information" title="Manage your subscription in Atlassian Admin">
        <Text>Plan changes are made in Atlassian Admin → Apps → JiraLink AI. Upgrades propagate to this page within about six hours.</Text>
      </SectionMessage>

      <PlanOverridePanel current={status.plan} onApplied={onReload} />
    </Stack>
  );
}

// ─── Root Admin Page ───────────────────────────────────────────────────────────

export default function AdminPage() {
  const [selected, setSelected] = useState(0);
  const [license, setLicense] = useState<LicenseStatus | null>(null);
  const [licenseErr, setLicenseErr] = useState<string | null>(null);
  const [connectionsCount, setConnectionsCount] = useState<number | null>(null);
  const [licenseRefresh, setLicenseRefresh] = useState(0);

  useEffect(() => {
    invoke<LicenseStatus>('getLicenseStatus')
      .then(setLicense)
      .catch((e: any) => setLicenseErr(String(e?.message ?? e)));
  }, [licenseRefresh]);

  useEffect(() => {
    invoke<PublicConnection[]>('listConnections')
      .then((c) => setConnectionsCount(c.length))
      .catch(() => setConnectionsCount(0));
  }, []);

  const plan: PlanTier = license?.plan ?? 'free';
  const switchToBilling = useCallback(() => setSelected(4), []);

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
          <Box paddingBlockStart="space.600">
            <DashboardTab onSwitchToConnect={() => setSelected(1)} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlockStart="space.600">
            <ConnectUserTab connectionsCount={connectionsCount} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlockStart="space.600">
            <CustomToolsTab plan={plan} onUpgrade={switchToBilling} onCompare={switchToBilling} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlockStart="space.600">
            <TeamProfilesTab plan={plan} onUpgrade={switchToBilling} onCompare={switchToBilling} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlockStart="space.600">
            <BillingTab
              status={license}
              err={licenseErr}
              onReload={() => { setLicenseErr(null); setLicenseRefresh(k => k + 1); }}
            />
          </Box>
        </TabPanel>
      </Tabs>
    </Box>
  );
}
