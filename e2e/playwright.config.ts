import { defineConfig, devices } from '@playwright/test';
import { E2E_API_URL, E2E_DATABASE_URL, E2E_WEB_URL } from './helpers';

export default defineConfig({
  testDir: './tests',
  // Every test resets the shared database, so tests must run one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: E2E_WEB_URL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm run start:e2e -w @mc/api',
      cwd: '..',
      url: `${E2E_API_URL}/api/health`,
      env: {
        PORT: '3001',
        DATABASE_URL: E2E_DATABASE_URL,
        CORS_ORIGINS: E2E_WEB_URL,
        LOG_LEVEL: 'warn',
        // The suite logs in many times a minute from one address; the real limit is 10.
        LOGIN_ATTEMPTS_PER_MINUTE: '1000',
      },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'npm run dev -w @mc/web -- --port 5174 --strictPort',
      cwd: '..',
      url: E2E_WEB_URL,
      env: { VITE_API_BASE_URL: E2E_API_URL },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
