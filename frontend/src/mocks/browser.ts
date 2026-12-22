import { setupWorker } from 'msw/browser';
import { handlers } from './handlers';
import { selfOrderHandlers } from './selfOrder';
import { userHandlers } from './users';

/** Starts the mocked API. Only loaded when VITE_API_MOCK=true (npm run dev:mock). */
export async function startMockApi() {
  const scenario = new URLSearchParams(window.location.search).get('cenario');
  if (scenario) sessionStorage.setItem('mock-scenario', scenario);
  await setupWorker(...handlers, ...selfOrderHandlers, ...userHandlers).start({ onUnhandledFrame: 'bypass', quiet: true });
}
