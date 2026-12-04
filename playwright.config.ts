import { defineConfig, devices } from '@playwright/test';

const EMULATOR_PROJECT_ID =
  process.env.VITE_FIREBASE_PROJECT_ID ?? 'demo-projectflow';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
    headless: true,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      VITE_FIREBASE_API_KEY:
        process.env.VITE_FIREBASE_API_KEY ?? 'demo-api-key',
      VITE_FIREBASE_AUTH_DOMAIN:
        process.env.VITE_FIREBASE_AUTH_DOMAIN ??
        `${EMULATOR_PROJECT_ID}.firebaseapp.com`,
      VITE_FIREBASE_PROJECT_ID: EMULATOR_PROJECT_ID,
      VITE_FIREBASE_APP_ID:
        process.env.VITE_FIREBASE_APP_ID ?? '1:1234567890:web:demoappid',
      VITE_USE_EMULATORS: 'true',
    },
  },
});
