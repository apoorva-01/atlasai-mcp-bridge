import React, { useEffect, useState } from 'react';
import { api } from '../api';

export default function Dashboard() {
  const [conns, setConns] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.listConnections().then(setConns).catch(e => setErr(String(e)));
  }, []);

  if (err) return <p style={{ color: 'crimson' }}>Failed to load: {err}</p>;
  if (!conns) return <p>Loading&hellip;</p>;
  if (conns.length === 0) return <p>No users connected yet. Go to &ldquo;Connect User&rdquo; to add one.</p>;

  return (
    <div>
      <h2>Connected Users ({conns.length})</h2>
      <table border={1} cellPadding={6} style={{ borderCollapse: 'collapse' }}>
        <thead><tr><th>User</th><th>Email</th><th>Plan</th><th>Connected</th></tr></thead>
        <tbody>
          {conns.map(c => (
            <tr key={c.id}>
              <td>{c.display_name ?? c.atlassian_id}</td>
              <td>{c.email ?? '—'}</td>
              <td>{c.plan_tier}</td>
              <td>{new Date(c.created_at).toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
