import { defineConfig } from '@playwright/test';

// The app's automated checks (`npm test`): each test opens the app in a fresh browser profile,
// so its worlds start empty, and works it as Caleb would, looking inside through the
// development hook (`window.__wb`) where the screen cannot say enough.
const PORT = 5179;

export default defineConfig({
  testDir: 'tests',
  // Map generation and drawing take a few seconds on a slow machine.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    browserName: 'chromium',
    // Chrome on a computer is the target (no phone layout).
    viewport: { width: 1600, height: 950 },
    trace: 'off',
  },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
