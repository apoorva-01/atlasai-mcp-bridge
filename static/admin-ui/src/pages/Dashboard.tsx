import React, { useEffect, useState } from 'react';
import DynamicTable from '@atlaskit/dynamic-table';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import Spinner from '@atlaskit/spinner';
import SectionMessage from '@atlaskit/section-message';
import EmptyState from '@atlaskit/empty-state';
import { api } from '../api';

type PlanTier = 'free' | 'standard' | 'pro' | 'enterprise';

const PLAN_APPEARANCE: Record<PlanTier, 'default' | 'inprogress' | 'success' | 'new'> = {
  free: 'default',
  standard: 'inprogress',
  pro: 'success',
  enterprise: 'new',
};

const head = {
  cells: [
    { key: 'user', content: 'User', isSortable: true },
    { key: 'email', content: 'Email' },
    { key: 'plan', content: 'Plan' },
    { key: 'connected', content: 'Connected', isSortable: true },
  ],
};

export default function Dashboard() {
  const [conns, setConns] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.listConnections().then(setConns).catch(e => setErr(String(e)));
  }, []);

  if (err) {
    return (
      <SectionMessage appearance="error" title="Failed to load connected users">
        <p>{err}</p>
      </SectionMessage>
    );
  }
  if (!conns) return <Spinner size="large" />;

  if (conns.length === 0) {
    return (
      <EmptyState
        header="No users connected yet"
        description="Head to the Connect User tab to add your first one."
      />
    );
  }

  const rows = conns.map(c => ({
    key: c.id,
    cells: [
      { key: 'user', content: c.display_name ?? c.atlassian_id },
      { key: 'email', content: c.email ?? '—' },
      { key: 'plan', content: <Lozenge appearance={PLAN_APPEARANCE[c.plan_tier as PlanTier] ?? 'default'}>{c.plan_tier}</Lozenge> },
      { key: 'connected', content: new Date(c.created_at).toLocaleString() },
    ],
  }));

  return (
    <div>
      <Heading size="large">Connected users ({conns.length})</Heading>
      <div style={{ marginTop: 16 }}>
        <DynamicTable head={head} rows={rows} defaultSortKey="connected" defaultSortOrder="DESC" />
      </div>
    </div>
  );
}
