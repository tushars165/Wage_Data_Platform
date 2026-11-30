import { defineConfig } from '@playwright/test';

/**
 * Browser tests against the production build, with the API on a fresh in-memory database (sample records,
 * demo password). Tests share that database, so they run one at a time.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  workers: 1,
  use: { baseURL: 'http://localhost:4173', browserName: 'chromium' },
  webServer: {
    command: 'npm run build && npx next start -p 4173',
    url: 'http://localhost:4173/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: { PGLITE_DIR: 'memory://', COOKIE_SECURE: 'false', SEED_DEMO_PASSWORDS: 'true', ALLOW_DEMO_RESET: 'true', DATABASE_URL: '' },
  },
});
