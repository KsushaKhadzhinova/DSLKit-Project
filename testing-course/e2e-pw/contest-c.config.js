import { defineConfig, devices } from '@playwright/test';

const port = 5193;

// Optional contest C suite, run by hand or by the workflow contest-c.yml; not part of the required checks.
export default defineConfig({
  testDir: './contest-c',
  outputDir: '../../reports/contest-c/artifacts',
  timeout: 60_000,
  use: { baseURL: `http://localhost:${port}`, serviceWorkers: 'block' },
  webServer: { command: `node tools/serve.js site ${port}`, cwd: '../..', url: `http://localhost:${port}/`, reuseExistingServer: false },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
