import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90000,
  expect: { timeout: 15000 },
  workers: 1,
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: { executablePath: process.env.TODO_CHROME_PATH },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    env: { VITE_USE_EMULATORS: 'true' },
    url: 'http://localhost:4173',
    timeout: 120000,
  },
});
