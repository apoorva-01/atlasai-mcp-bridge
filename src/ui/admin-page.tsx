import React, { useState, useEffect, useCallback } from 'react';
import {
  Box,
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
  Spinner,
  Lozenge,
  SectionMessage,
  DynamicTable,
  useProductContext,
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

// ─── Helpers ──────────────────────────────────────────────────────────────────

function planAppearance(p: PlanTier): 'default' | 'inprogress' | 'success' | 'new' {
  if (p === 'standard') return 'inprogress';
  if (p === 'pro') return 'success';
  if (p === 'enterprise') return 'new';
  return 'default';
}

// ─── Dashboard Tab ─────────────────────────────────────────────────────────────

function DashboardTab() {
  const [conns, setConns] = useState<PublicConnection[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    invoke<PublicConnection[]>('listConnections')
      .then(setConns)
      .catch((e: any) => setErr(String(e?.message ?? e)));
  }, []);

  if (err) {
    return (
      <SectionMessage appearance="error" title="Failed to load">
        <Text>{err}</Text>
      </SectionMessage>
    );
  }

  if (!conns) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" />
        <Text>Loading connections…</Text>
      </Inline>
    );
  }

  if (conns.length === 0) {
    return <Text>No users connected yet. Open the Connect User tab to add one.</Text>;
  }

  const head = {
    cells: [
      { key: 'user', content: 'User', isSortable: true },
      { key: 'email', content: 'Email' },
      { key: 'plan', content: 'Plan' },
      { key: 'connected', content: 'Connected', isSortable: true },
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
      {
        key: 'connected',
        content: new Date(c.created_at).toLocaleString(),
      },
    ],
  }));

  return (
    <Stack space="space.200">
      <Heading as="h3">Connected users ({conns.length})</Heading>
      <DynamicTable
        head={head}
        rows={rows}
        defaultSortKey="connected"
        defaultSortOrder="DESC"
        rowsPerPage={10}
        defaultPage={1}
      />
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
      <Heading as="h3">Search Jira Users</Heading>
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
    <Stack space="space.300">
      <Heading as="h3">Subscription & Billing</Heading>

      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center">
          <Text>Plan:</Text>
          <Lozenge appearance={planAppearance(status.plan)}>{status.plan.toUpperCase()}</Lozenge>
        </Inline>

        <Inline space="space.100" alignBlock="center">
          <Text>License active:</Text>
          <Lozenge appearance={status.active ? 'success' : 'removed'}>
            {status.active ? 'YES' : 'NO'}
          </Lozenge>
        </Inline>

        {status.type && (
          <Text>Type: {status.type}</Text>
        )}

        {status.trialEndDate && (
          <Text>Trial ends: {new Date(status.trialEndDate).toLocaleDateString()}</Text>
        )}
      </Stack>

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

// ─── Root Admin Page ───────────────────────────────────────────────────────────

export default function AdminPage() {
  return (
    <Box padding="space.400">
      <Stack space="space.400">
        <Heading as="h2">AtlasAI MCP Bridge — Admin</Heading>
        <Tabs id="admin-tabs">
          <TabList>
            <Tab>Dashboard</Tab>
            <Tab>Connect User</Tab>
            <Tab>Billing</Tab>
          </TabList>
          <TabPanel>
            <Box paddingBlockStart="space.300">
              <DashboardTab />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlockStart="space.300">
              <ConnectUserTab />
            </Box>
          </TabPanel>
          <TabPanel>
            <Box paddingBlockStart="space.300">
              <BillingTab />
            </Box>
          </TabPanel>
        </Tabs>
      </Stack>
    </Box>
  );
}
