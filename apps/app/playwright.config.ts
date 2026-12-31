/**
 * @file Playwright end-to-end configuration. The tests drive the real app against the real API
 * and the seeded `Adeh Labs` tenant (see apps/api/scripts/seed-staff.ts), so they need Postgres
 * running and the staff seed applied. See e2e/README.md.
 */
import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:5173';
const apiURL = process.env.E2E_API_URL ?? 'http://localhost:3000';
// Reuse an installed Chrome by default so no browser download is needed; set E2E_CHANNEL= to
// use Playwright's own Chromium after `pnpm exec playwright install chromium`.
const channel =
  process.env.E2E_CHANNEL === undefined ? 'chrome' : process.env.E2E_CHANNEL || undefined;

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.results',
  // The specs share one tenant and one shift per department, so they run one at a time.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL,
    channel,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    { name: 'data', testMatch: /data\.setup\.ts/, dependencies: ['setup'] },
    {
      name: 'workspaces',
      testMatch: /(reception|production|dispatch|manager)\/.*\.spec\.ts/,
      dependencies: ['data'],
      use: { ...devices['Desktop Chrome'], channel },
    },
    {
      name: 'admin',
      testMatch: /admin\/.*\.spec\.ts/,
      dependencies: ['data'],
      use: { ...devices['Desktop Chrome'], channel },
    },
  ],
  webServer: [
    {
      // NODE_ENV must be one of development, test or production for the API to boot.
      command: 'NODE_ENV=development pnpm --filter @repo/api start:dev',
      url: `${apiURL}/health/live`,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: 'pnpm dev --host localhost --port 5173 --strictPort',
      url: baseURL,
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
});
