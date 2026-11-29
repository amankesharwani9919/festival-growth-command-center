import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { WorkspaceProvider, IS_ARTIFACT } from './store.jsx';
import App from './App.jsx';

async function boot() {
  let bundled = null;
  if (IS_ARTIFACT) bundled = (await import('../../data/source.json')).default;
  createRoot(document.getElementById('root')).render(
    <WorkspaceProvider bundledSource={bundled}>
      <App />
    </WorkspaceProvider>,
  );
}
boot();
