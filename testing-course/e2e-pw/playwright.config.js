import { defineConfig, devices } from '@playwright/test';

const port = 5188;

export default defineConfig({
  testDir: './tests',
  outputDir: '../../reports/e2e-pw/artifacts',
  reporter: [['list'], ['json', { outputFile: '../../reports/e2e-pw/results.json' }]],
  timeout: 60_000,
  workers: 2,
  use: { baseURL: `http://localhost:${port}`, screenshot: 'only-on-failure', actionTimeout: 10_000, serviceWorkers: 'block' },
  webServer: { command: `node tools/serve.js site ${port}`, cwd: '../..', url: `http://localhost:${port}/`, reuseExistingServer: false },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', testIgnore: /a11y/, use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', testIgnore: /a11y/, use: { ...devices['Desktop Safari'] } },
    { name: 'phone-android', testIgnore: /a11y/, use: { ...devices['Pixel 7'] } },
    { name: 'phone-iphone', testIgnore: /a11y/, use: { ...devices['iPhone 13'] } },
  ],
});
