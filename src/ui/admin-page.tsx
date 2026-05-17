// Forge UI Kit 2: the bundler uses jsxFactory='ForgeUI.createElement' (not React.createElement).
// The namespace import from '@forge/react' provides ForgeUI.createElement via the reconciler.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import * as ForgeUI from '@forge/react';
import { useState, useEffect, useCallback } from 'react';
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
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';

import { ensureTables, createUserConnection, listPublicUserConnections } from '../storage/userConnections';
import type { PublicUserConnection } from '../storage/schema';
import { signToken, hashToken } from '../auth/tokenManager';
import { getTokenSecret } from '../auth/getSecret';
import { resolvePlanFromLicense } from '../billing/license';
import { setCachedPlan } from '../billing/planCache';
import type { ForgeLicense } from '../billing/license';

// ─── Admin check helper ────────────────────────────────────────────────────────

async function isAdmin(): Promise<boolean> {
  const res = await api.asUser().requestJira(
    route`/rest/api/3/mypermissions?permissions=ADMINISTER`
  );
  if (!res.ok) return false;
  const data: any = await res.json();
  return data?.permissions?.ADMINISTER?.havePermission === true;
}

// ─── Plan lozenge appearance mapping ──────────────────────────────────────────

type PlanTier = 'free' | 'standard' | 'pro' | 'enterprise';

function planAppearance(plan: PlanTier): 'default' | 'inprogress' | 'success' | 'new' {
  switch (plan) {
    case 'standard': return 'inprogress';
    case 'pro': return 'success';
    case 'enterprise': return 'new';
    default: return 'default';
  }
}

// ─── Dashboard Tab ─────────────────────────────────────────────────────────────

function DashboardTab() {
  const [conns, setConns] = useState<PublicUserConnection[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        await ensureTables();
        setConns(await listPublicUserConnections());
      } catch (e: any) {
        setError(e?.message ?? 'Failed to load connections');
      }
    })();
  }, []);

  if (error) {
    return (
      <SectionMessage appearance="error" title="Load error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  if (conns === null) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" />
        <Text>Loading connections…</Text>
      </Inline>
    );
  }

  if (conns.length === 0) {
    return (
      <Box>
        <Text>No active user connections yet. Use the Connect User tab to add users.</Text>
      </Box>
    );
  }

  const head = {
    cells: [
      { key: 'user', content: 'User', isSortable: true },
      { key: 'email', content: 'Email', isSortable: true },
      { key: 'plan', content: 'Plan', isSortable: true },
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
        content: new Date(c.created_at).toLocaleDateString(),
      },
    ],
  }));

  return (
    <Stack space="space.200">
      <Heading as="h3">Connected Users ({conns.length})</Heading>
      <DynamicTable
        head={head}
        rows={rows}
        rowsPerPage={10}
        defaultPage={1}
      />
    </Stack>
  );
}

// ─── Connect User Tab ──────────────────────────────────────────────────────────

interface JiraUser {
  accountId: string;
  displayName: string;
  emailAddress?: string;
}

interface TokenResult {
  token: string;
  userId: string;
  displayName: string;
}

function ConnectUserTab() {
  const context = useProductContext();
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [users, setUsers] = useState<JiraUser[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [tokenResult, setTokenResult] = useState<TokenResult | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [generatingFor, setGeneratingFor] = useState<string | null>(null);

  const cloudId = context?.cloudId;

  const handleSearch = useCallback(async () => {
    const q = query.trim().slice(0, 100);
    if (!q) return;
    setSearching(true);
    setSearchError(null);
    setUsers(null);
    try {
      const res = await api.asApp().requestJira(
        route`/rest/api/3/user/search?query=${q}&maxResults=10` as any
      );
      if (!res.ok) throw new Error(`Search failed (HTTP ${res.status})`);
      const data: JiraUser[] = await res.json();
      setUsers(data);
    } catch (e: any) {
      setSearchError(e?.message ?? 'Search failed');
    } finally {
      setSearching(false);
    }
  }, [query]);

  const handleGenerateToken = useCallback(async (user: JiraUser) => {
    if (!cloudId) {
      setTokenError('Cloud ID not available from context');
      return;
    }

    setGeneratingFor(user.accountId);
    setTokenError(null);
    setTokenResult(null);

    try {
      const adminOk = await isAdmin();
      if (!adminOk) throw new Error('Admin permission required to generate tokens');

      const SECRET = getTokenSecret();
      const expiry = Date.now() + 30 * 24 * 3_600_000;

      const token = signToken(
        { userId: user.accountId, installationId: cloudId, plan: 'free', expiry },
        SECRET
      );
      const tokenHash = hashToken(token);

      await ensureTables();
      await createUserConnection({
        atlassianId: user.accountId,
        displayName: user.displayName,
        email: user.emailAddress ?? '',
        tokenHash,
        tokenExpiry: expiry,
      });

      await kvs.set(
        `user_token:${tokenHash}`,
        { active: true },
        { ttl: { value: 30, unit: 'DAYS' } }
      );

      setTokenResult({ token, userId: user.accountId, displayName: user.displayName });
    } catch (e: any) {
      setTokenError(e?.message ?? 'Token generation failed');
    } finally {
      setGeneratingFor(null);
    }
  }, [cloudId]);

  const userHead = {
    cells: [
      { key: 'name', content: 'Name' },
      { key: 'email', content: 'Email' },
      { key: 'action', content: 'Action' },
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
            onClick={() => handleGenerateToken(u)}
          >
            Generate token
          </LoadingButton>
        ),
      },
    ],
  }));

  return (
    <Stack space="space.300">
      <Stack space="space.100">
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
              <LoadingButton appearance="primary" isLoading={searching} onClick={handleSearch}>
                Search
              </LoadingButton>
            </Inline>
          </FormSection>
        </Form>
      </Stack>

      {searchError && (
        <SectionMessage appearance="error" title="Search error">
          <Text>{searchError}</Text>
        </SectionMessage>
      )}

      {users !== null && users.length === 0 && (
        <Text>No users found for "{query}".</Text>
      )}

      {users !== null && users.length > 0 && (
        <DynamicTable head={userHead} rows={userRows} />
      )}

      {tokenError && (
        <SectionMessage appearance="error" title="Token generation failed">
          <Text>{tokenError}</Text>
        </SectionMessage>
      )}

      {tokenResult && (
        <SectionMessage appearance="success" title={`Token generated for ${tokenResult.displayName}`}>
          <Stack space="space.100">
            <Text>Add this to your Claude Desktop config (~/.claude/claude_desktop_config.json):</Text>
            <Code>
              {JSON.stringify(
                {
                  mcpServers: {
                    'atlasai-jira': {
                      command: 'curl',
                      args: [
                        '-s',
                        '-X', 'POST',
                        '-H', `Authorization: Bearer ${tokenResult.token}`,
                        'https://your-forge-app-url/mcp',
                      ],
                    },
                  },
                },
                null,
                2
              )}
            </Code>
          </Stack>
        </SectionMessage>
      )}
    </Stack>
  );
}

// ─── Billing Tab ───────────────────────────────────────────────────────────────

function BillingTab() {
  const context = useProductContext();
  const cloudId = context?.cloudId;
  // context.license is @forge/bridge's LicenseDetails which has no `edition` field.
  // Cast to ForgeLicense for resolvePlanFromLicense; plan will be 'free' until license.ts is updated.
  const bridgeLicense = context?.license;
  const license = bridgeLicense as unknown as ForgeLicense | undefined;
  const plan = resolvePlanFromLicense(license);

  useEffect(() => {
    if (cloudId && plan) {
      setCachedPlan(cloudId, plan).catch(() => {});
    }
  }, [cloudId, plan]);

  if (!context) {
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
          <Lozenge appearance={planAppearance(plan)}>{plan.toUpperCase()}</Lozenge>
        </Inline>

        <Inline space="space.100" alignBlock="center">
          <Text>License active:</Text>
          <Lozenge appearance={bridgeLicense?.active ? 'success' : 'removed'}>
            {bridgeLicense?.active ? 'YES' : 'NO'}
          </Lozenge>
        </Inline>

        {bridgeLicense?.type && (
          <Inline space="space.100">
            <Text>Type: {bridgeLicense.type}</Text>
          </Inline>
        )}

        {bridgeLicense?.trialEndDate && (
          <Inline space="space.100">
            <Text>Trial ends: {bridgeLicense.trialEndDate}</Text>
          </Inline>
        )}

        {bridgeLicense?.subscriptionEndDate && (
          <Inline space="space.100">
            <Text>Subscription end: {bridgeLicense.subscriptionEndDate}</Text>
          </Inline>
        )}
      </Stack>

      <SectionMessage appearance="information" title="Manage subscription">
        <Text>
          To upgrade or manage your AtlasAI MCP Bridge plan, visit the{' '}
          <Link href="https://marketplace.atlassian.com" openNewTab>
            Atlassian Marketplace
          </Link>
          .
        </Text>
      </SectionMessage>
    </Stack>
  );
}

// ─── Root Admin Page ───────────────────────────────────────────────────────────

export default function AdminPage() {
  const [adminChecked, setAdminChecked] = useState(false);
  const [adminOk, setAdminOk] = useState(false);

  useEffect(() => {
    isAdmin().then((ok) => {
      setAdminOk(ok);
      setAdminChecked(true);
    }).catch(() => {
      setAdminOk(false);
      setAdminChecked(true);
    });
  }, []);

  if (!adminChecked) {
    return (
      <Box padding="space.400">
        <Inline space="space.100" alignBlock="center">
          <Spinner />
          <Text>Checking admin permissions…</Text>
        </Inline>
      </Box>
    );
  }

  if (!adminOk) {
    return (
      <Box padding="space.400">
        <SectionMessage appearance="error" title="Access denied">
          <Text>Admin access required. Only Jira administrators can access this page.</Text>
        </SectionMessage>
      </Box>
    );
  }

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
