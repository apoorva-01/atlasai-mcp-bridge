import React, { useState } from 'react';
import { api } from '../api';

export default function ConnectUser() {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  async function search() {
    setSearching(true);
    try {
      const res = await api.searchJiraUsers(query);
      setUsers(Array.isArray(res) ? res : []);
    } finally {
      setSearching(false);
    }
  }

  async function connect(u: any) {
    const { token: t } = await api.connectUser(u.accountId, u.displayName, u.emailAddress ?? '');
    setToken(t);
  }

  return (
    <div>
      <h2>Connect a user</h2>
      <input
        value={query}
        onChange={e => setQuery(e.target.value)}
        placeholder="Search Jira users by name"
        style={{ width: 320 }}
      />{' '}
      <button onClick={search} disabled={searching || !query}>Search</button>

      <ul>
        {users.map(u => (
          <li key={u.accountId}>
            {u.displayName} ({u.emailAddress ?? 'no email'}){' '}
            <button onClick={() => connect(u)}>Generate token</button>
          </li>
        ))}
      </ul>

      {token && (
        <div style={{ marginTop: 24, padding: 16, background: '#f4f5f7' }}>
          <h3>Personal MCP token</h3>
          <p>
            Step 1: get your web trigger URL by running <code>forge webtrigger -f mcpEndpoint</code> in your terminal.
          </p>
          <p>
            Step 2: paste the URL plus this token into Claude Desktop config:
          </p>
          <pre style={{ background: 'white', padding: 8, overflowX: 'auto' }}>{`{
  "mcpServers": {
    "atlasai": {
      "url": "<YOUR_WEB_TRIGGER_URL>?token=${token}"
    }
  }
}`}</pre>
          <p>Token (also embedded in the snippet above):</p>
          <code style={{ wordBreak: 'break-all', display: 'block', padding: 8, background: 'white' }}>
            {token}
          </code>
        </div>
      )}
    </div>
  );
}
