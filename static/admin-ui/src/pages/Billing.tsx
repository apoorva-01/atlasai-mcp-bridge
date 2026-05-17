import React, { useEffect, useState } from 'react';
import Heading from '@atlaskit/heading';
import Lozenge from '@atlaskit/lozenge';
import Spinner from '@atlaskit/spinner';
import SectionMessage from '@atlaskit/section-message';
import { api } from '../api';

type Status = Awaited<ReturnType<typeof api.getLicenseStatus>>;
type PlanTier = 'free' | 'standard' | 'pro' | 'enterprise';

const PLAN_APPEARANCE: Record<PlanTier, 'default' | 'inprogress' | 'success' | 'new'> = {
  free: 'default',
  standard: 'inprogress',
  pro: 'success',
  enterprise: 'new',
};

export default function Billing() {
  const [s, setS] = useState<Status | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.getLicenseStatus().then(setS).catch(e => setErr(String(e)));
  }, []);

  if (err) {
    return (
      <SectionMessage appearance="error" title="Failed to load billing status">
        <p>{err}</p>
      </SectionMessage>
    );
  }
  if (!s) return <Spinner size="large" />;

  return (
    <div>
      <Heading size="large">Billing</Heading>

      <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: '120px 1fr', rowGap: 12, maxWidth: 520 }}>
        <div style={{ color: '#6B778C' }}>Current plan</div>
        <div><Lozenge appearance={PLAN_APPEARANCE[s.plan]}>{s.plan}</Lozenge></div>

        <div style={{ color: '#6B778C' }}>License</div>
        <div>{s.active ? 'Active' : 'Inactive'}{s.edition && <> · edition <code>{s.edition}</code></>}</div>

        {s.trialEndDate && (
          <>
            <div style={{ color: '#6B778C' }}>Trial ends</div>
            <div>{new Date(s.trialEndDate).toLocaleDateString()}</div>
          </>
        )}
      </div>

      <div style={{ marginTop: 24 }}>
        <SectionMessage appearance="information" title="Manage subscription">
          <p>
            Open <a href="https://marketplace.atlassian.com/manage/promotions" target="_blank" rel="noreferrer">Atlassian Admin → Apps</a>
            {' '}to upgrade, downgrade, or cancel. Plan changes propagate automatically within ~6 hours; re-open this tab to force an immediate refresh.
          </p>
        </SectionMessage>
      </div>
    </div>
  );
}
