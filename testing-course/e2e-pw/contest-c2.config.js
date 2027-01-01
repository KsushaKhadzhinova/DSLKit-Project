import { defineConfig, devices } from '@playwright/test';

const port = 5194;

// Optional contest C, round 2 (phone widths, offline, keyboard): run by hand or by the workflow contest-c2.yml; not part of the required checks.
export default defineConfig({
  testDir: './contest-c2',
  outputDir: '../../reports/contest-c2/artifacts',
  timeout: 60_000,
  use: { baseURL: `http://localhost:${port}`, serviceWorkers: 'block' },
  webServer: { command: `node tools/serve.js site ${port}`, cwd: '../..', url: `http://localhost:${port}/`, reuseExistingServer: false },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
