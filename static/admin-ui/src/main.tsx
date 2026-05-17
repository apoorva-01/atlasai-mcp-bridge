import '@atlaskit/css-reset';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { setGlobalTheme } from '@atlaskit/tokens';
import App from './App';

setGlobalTheme({
  light: 'light',
  dark: 'dark',
  colorMode: 'auto',
  spacing: 'spacing',
  typography: 'typography',
  shape: 'shape',
}).catch(err => console.error('Failed to set Atlaskit theme:', err));

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
