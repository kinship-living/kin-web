// The vouch form in real browsers against a stand-in for the API (test/stub.mjs): Chromium, and WebKit as an iPhone,
// which is what the in-app browsers of Messages and WhatsApp on iOS are.
import { defineConfig, devices } from '@playwright/test';

const env = { ...process.env, KIN_ENV: 'stub' } as Record<string, string>;

export default defineConfig({
  testDir: 'test',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'iphone', use: { ...devices['iPhone 13'] } },
  ],
  // Playwright starts these one after another, so the two builds never write vouch/dist at once.
  webServer: [
    { command: 'node test/stub.mjs 54540', url: 'http://127.0.0.1:54540/', reuseExistingServer: false },
    // The vouch form as the WordPress host serves its folder: under /friend-vouch/, with no headers.
    { command: 'node wordpress.mjs && node test/serve.mjs _wordpress/friend-vouch 54530 /friend-vouch/', url: 'http://127.0.0.1:54530/friend-vouch/',
      env, reuseExistingServer: false },
    // The GitHub Pages layout: a base path and no headers.
    { command: 'node pages.mjs && node test/serve.mjs _pages 54532 /kin-web/ --pages', url: 'http://127.0.0.1:54532/kin-web/',
      env, reuseExistingServer: false },
  ],
});
