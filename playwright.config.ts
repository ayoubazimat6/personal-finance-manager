import { defineConfig, devices } from '@playwright/test';

/** Exige une pile Supabase LOCALE (voir docs/DEVELOPPEMENT.md). Ne jamais viser le projet de production. */
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: { launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}, baseURL: 'http://127.0.0.1:4173', locale: 'fr-FR', timezoneId: 'Africa/Casablanca', trace: 'retain-on-failure', ...devices['Pixel 7'] },
  webServer: { command: 'npm run build && npm run preview -- --host 127.0.0.1', url: 'http://127.0.0.1:4173', reuseExistingServer: true, timeout: 120_000 },
});
