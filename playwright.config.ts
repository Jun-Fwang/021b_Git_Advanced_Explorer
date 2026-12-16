import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests against the web build (`pnpm dev`), which uses the in-memory
 * demo folder instead of the disk. Locally they drive the installed Microsoft
 * Edge (same engine as the app's WebView2), so no browser download is needed.
 *
 *   pnpm e2e            # all specs
 *   pnpm e2e perf       # only the performance spec
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:1430',
    channel: process.env.CI ? undefined : 'msedge',
    viewport: { width: 1280, height: 800 },
    locale: 'ko-KR',
  },
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:1430',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
