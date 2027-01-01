import { defineConfig, devices } from '@playwright/test';

const port = 5195;

// Optional contest C, round 3 (user paths after the new features: 320/375/768/1280 px, axe, Tab order, contrast, overlaps): run by hand or by the workflow contest-c3.yml; not part of the required checks.
export default defineConfig({
  testDir: './contest-c3',
  outputDir: '../../reports/contest-c3/artifacts',
  timeout: 90_000,
  workers: 4,
  use: { baseURL: `http://localhost:${port}`, serviceWorkers: 'block' },
  webServer: { command: `node tools/serve.js site ${port}`, cwd: '../..', url: `http://localhost:${port}/`, reuseExistingServer: false },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
