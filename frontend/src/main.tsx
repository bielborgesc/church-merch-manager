import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './index.css';
import { App } from './App';

async function start() {
  // The mocked API only exists in `npm run dev:mock`; production builds drop this branch.
  if (import.meta.env.VITE_API_MOCK === 'true') {
    const { startMockApi } = await import('./mocks/browser');
    await startMockApi();
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void start();
