import React, { useState } from 'react';
import Dashboard from './pages/Dashboard';
import ConnectUser from './pages/ConnectUser';

export default function App() {
  const [tab, setTab] = useState<'dashboard' | 'connect'>('dashboard');
  return (
    <div style={{ padding: 24, fontFamily: 'sans-serif' }}>
      <h1>AtlasAI — MCP Bridge</h1>
      <nav style={{ marginBottom: 24 }}>
        <button onClick={() => setTab('dashboard')} disabled={tab === 'dashboard'}>Dashboard</button>{' '}
        <button onClick={() => setTab('connect')} disabled={tab === 'connect'}>Connect User</button>
      </nav>
      {tab === 'dashboard' ? <Dashboard /> : <ConnectUser />}
    </div>
  );
}
