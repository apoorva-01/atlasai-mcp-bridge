import React, { useState } from 'react';
import Button from '@atlaskit/button/new';
import Textfield from '@atlaskit/textfield';
import Heading from '@atlaskit/heading';
import DynamicTable from '@atlaskit/dynamic-table';
import Spinner from '@atlaskit/spinner';
import SectionMessage from '@atlaskit/section-message';
import EmptyState from '@atlaskit/empty-state';
import { Code, CodeBlock } from '@atlaskit/code';
import { api } from '../api';

const head = {
  cells: [
    { key: 'name', content: 'Name' },
    { key: 'email', content: 'Email' },
    { key: 'action', content: '' },
  ],
};

export default function ConnectUser() {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<any[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function search() {
    setSearching(true);
    setErr(null);
    try {
      const res = await api.searchJiraUsers(query);
      setUsers(Array.isArray(res) ? res : []);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally {
      setSearching(false);
    }
  }

  async function connect(u: any) {
    setErr(null);
    try {
      const { token: t } = await api.connectUser(u.accountId, u.displayName, u.emailAddress ?? '');
      setToken(t);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    }
  }

  const jsonSnippet = token
    ? `{
  "mcpServers": {
    "atlasai": {
      "url": "<YOUR_WEB_TRIGGER_URL>?token=${token}"
    }
  }
}`
    : '';

  const rows = (users ?? []).map(u => ({
    key: u.accountId,
    cells: [
      { key: 'name', content: u.displayName },
      { key: 'email', content: u.emailAddress ?? '—' },
      { key: 'action', content: <Button onClick={() => connect(u)}>Generate token</Button> },
    ],
  }));

  return (
    <div>
      <Heading size="large">Connect a user</Heading>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 16, maxWidth: 520 }}>
        <div style={{ flex: 1 }}>
          <Textfield
            placeholder="Search Jira users by name"
            value={query}
            onChange={e => setQuery((e.target as HTMLInputElement).value)}
            onKeyDown={e => { if (e.key === 'Enter' && query) search(); }}
          />
        </div>
        <Button appearance="primary" onClick={search} isDisabled={searching || !query}>
          {searching ? 'Searching…' : 'Search'}
        </Button>
      </div>

      {err && (
        <div style={{ marginTop: 16 }}>
          <SectionMessage appearance="error" title="Something went wrong">
            <p>{err}</p>
          </SectionMessage>
        </div>
      )}

      {searching && <div style={{ marginTop: 16 }}><Spinner /></div>}

      {users && !searching && (
        <div style={{ marginTop: 16 }}>
          {users.length === 0
            ? <EmptyState header="No users matched" description="Try a different name." />
            : <DynamicTable head={head} rows={rows} />}
        </div>
      )}

      {token && (
        <div style={{ marginTop: 24 }}>
          <SectionMessage appearance="success" title="Personal MCP token generated">
            <p><strong>Step 1:</strong> get your web trigger URL. Run <Code>forge webtrigger</Code> from your terminal and pick <Code>mcp-endpoint</Code>.</p>
            <p><strong>Step 2:</strong> paste this snippet into your Claude Desktop MCP config (replace <Code>&lt;YOUR_WEB_TRIGGER_URL&gt;</Code>):</p>
            <CodeBlock language="json" text={jsonSnippet} />
            <p style={{ marginTop: 12 }}>Token (already embedded above):</p>
            <Code>{token}</Code>
          </SectionMessage>
        </div>
      )}
    </div>
  );
}
