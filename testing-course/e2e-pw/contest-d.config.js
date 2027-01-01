import { defineConfig, devices } from '@playwright/test';

const port = 5196;

// Optional contest D (every notation, storage failures, two tabs, huge diagrams, Unicode): run by hand or by the workflow contest-d.yml; not part of the required checks.
export default defineConfig({
  testDir: './contest-d',
  outputDir: '../../reports/contest-d/artifacts',
  timeout: 90_000,
  workers: 2,
  use: { baseURL: `http://localhost:${port}`, serviceWorkers: 'block', acceptDownloads: true },
  webServer: { command: `node tools/serve.js site ${port}`, cwd: '../..', url: `http://localhost:${port}/`, reuseExistingServer: false },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
