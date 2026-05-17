import React, { useState } from 'react';
import Tabs, { Tab, TabList, TabPanel } from '@atlaskit/tabs';
import Dashboard from './pages/Dashboard';
import ConnectUser from './pages/ConnectUser';
import Billing from './pages/Billing';

export default function App() {
  const [index, setIndex] = useState(0);
  return (
    <div style={{ padding: '24px 32px', maxWidth: 1100, margin: '0 auto' }}>
      <Tabs id="atlasai-admin" selected={index} onChange={setIndex}>
        <TabList>
          <Tab>Dashboard</Tab>
          <Tab>Connect User</Tab>
          <Tab>Billing</Tab>
        </TabList>
        <TabPanel><div style={{ paddingTop: 16, width: '100%' }}><Dashboard /></div></TabPanel>
        <TabPanel><div style={{ paddingTop: 16, width: '100%' }}><ConnectUser /></div></TabPanel>
        <TabPanel><div style={{ paddingTop: 16, width: '100%' }}><Billing /></div></TabPanel>
      </Tabs>
    </div>
  );
}
