import React, { useEffect, useState } from 'react';
import { api } from '../api';

type Status = Awaited<ReturnType<typeof api.getLicenseStatus>>;

export default function Billing() {
  const [s, setS] = useState<Status | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.getLicenseStatus().then(setS).catch(e => setErr(String(e)));
  }, []);

  if (err) return <p style={{ color: 'crimson' }}>Failed to load: {err}</p>;
  if (!s) return <p>Loading&hellip;</p>;

  return (
    <div>
      <h2>Billing</h2>
      <p>
        Current plan: <strong>{s.plan}</strong>
        {s.trialEndDate && <span> (trial until {new Date(s.trialEndDate).toLocaleDateString()})</span>}
      </p>
      <p>License active: {s.active ? 'yes' : 'no'} {s.edition && <>· edition: <code>{s.edition}</code></>}</p>
      <p>
        Manage subscription in the <a
          href="https://marketplace.atlassian.com/manage/promotions"
          target="_blank" rel="noreferrer"
        >Atlassian admin → Apps</a> section of your site.
      </p>
      <p style={{ color: '#666', fontSize: 12 }}>
        Plan changes propagate automatically within ~6 hours; trigger an immediate refresh by re-opening this tab.
      </p>
    </div>
  );
}
