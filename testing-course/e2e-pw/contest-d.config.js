import { defineConfig, devices } from '@playwright/test';

const port = 5195;

// Optional contest D (slow network, print sheet, export on a phone): run by hand or by the workflow contest-d.yml; not part of the required checks.
export default defineConfig({
  testDir: './contest-d',
  outputDir: '../../reports/contest-d/artifacts',
  timeout: 60_000,
  use: { baseURL: `http://localhost:${port}`, serviceWorkers: 'block' },
  webServer: { command: `node tools/serve.js site ${port}`, cwd: '../..', url: `http://localhost:${port}/`, reuseExistingServer: false },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
