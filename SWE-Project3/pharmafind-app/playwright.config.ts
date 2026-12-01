import { defineConfig, devices } from '@playwright/test';

const port = 3100;

export default defineConfig({
  testDir: 'tests',
  testMatch: ['e2e/**/*.spec.ts', 'a11y/**/*.spec.ts'],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
  webServer: {
    command: `npm run build && npm run start -- -p ${port}`,
    url: `http://localhost:${port}/api/auth/session`,
    reuseExistingServer: !process.env.CI,
    timeout: 240000,
    env: {
      DEMO_MODE: 'true',
      ADAPTER_MODE: 'mock',
      SESSION_SECRET: 'e2e-session-secret-not-for-production-0123456789',
      CODE_PEPPER: 'e2e-code-pepper-not-for-production-0123456789',
      CRON_SECRET: 'e2e-cron-secret-not-for-production',
      FEED_SECRET: 'e2e-feed-secret-not-for-production-0123456789',
      DEMO_SEED_PASSWORD: 'Demo-Pass1!',
      // The end-to-end and axe runs make many searches from one address; the real limits are tested in Vitest.
      PUBLIC_RATE_SEARCH: '100000',
      PUBLIC_RATE_OTHER: '100000',
      PUBLIC_RATE_DIRECTIONS: '100000',
      NODE_ENV: 'production',
    },
  },
});
