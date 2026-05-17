import React, { useState } from 'react';
import Dashboard from './pages/Dashboard';
import ConnectUser from './pages/ConnectUser';
import Billing from './pages/Billing';

type Tab = 'dashboard' | 'connect' | 'billing';

export default function App() {
  const [tab, setTab] = useState<Tab>('dashboard');
  return (
    <div style={{ padding: 24, fontFamily: 'sans-serif' }}>
      <h1>AtlasAI — MCP Bridge</h1>
      <nav style={{ marginBottom: 24 }}>
        <button onClick={() => setTab('dashboard')} disabled={tab === 'dashboard'}>Dashboard</button>{' '}
        <button onClick={() => setTab('connect')} disabled={tab === 'connect'}>Connect User</button>{' '}
        <button onClick={() => setTab('billing')} disabled={tab === 'billing'}>Billing</button>
      </nav>
      {tab === 'dashboard' && <Dashboard />}
      {tab === 'connect' && <ConnectUser />}
      {tab === 'billing' && <Billing />}
    </div>
  );
}
