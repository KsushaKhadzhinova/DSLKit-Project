import { defineConfig, devices } from '@playwright/test';

// Separate from playwright.config.js on purpose: this matrix is large and runs daily or by hand, plus a small smoke set on pull requests.
// MATRIX=smoke : quick local run (chromium, firefox, webkit, 3 sizes).   MATRIX=full (default): everything; CI runs it on every pull request in shards.
const smoke = process.env.MATRIX === 'smoke';
const port = 5189;

const full = [
  { name: 'chromium', testMatch: /(scenarios|conditions|layout|i18n|pointer|responsive)\.spec/, use: { ...devices['Desktop Chrome'] } },
  { name: 'edge', testMatch: /(scenarios|conditions|layout|i18n|pointer)\.spec/, use: { ...devices['Desktop Edge'], channel: 'msedge' } },
  { name: 'firefox', testMatch: /(scenarios|conditions|i18n)\.spec/, use: { ...devices['Desktop Firefox'] } },
  { name: 'webkit', testMatch: /(scenarios|conditions|i18n|pointer)\.spec/, use: { ...devices['Desktop Safari'] } },
  ...['Pixel 7', 'iPhone 13', 'iPhone SE', 'iPad (gen 7)', 'Galaxy S9+', 'Galaxy Tab S4'].map((d) => ({
    name: `device-${d.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`,
    testMatch: /scenarios\.spec/,
    use: { ...devices[d] },
  })),
  { name: 'layout-firefox', testMatch: /layout\.spec/, use: { ...devices['Desktop Firefox'] } },
  { name: 'layout-webkit', testMatch: /layout\.spec/, use: { ...devices['Desktop Safari'] } },
];

const smokeProjects = ['chromium', 'firefox', 'webkit'].map((b) => ({
  name: `smoke-${b}`,
  testMatch: /smoke\.spec/,
  use: { ...devices[{ chromium: 'Desktop Chrome', firefox: 'Desktop Firefox', webkit: 'Desktop Safari' }[b]] },
}));

export default defineConfig({
  testDir: './matrix',
  outputDir: '../../reports/device-matrix/artifacts',
  reporter: [['list'], ['json', { outputFile: '../../reports/device-matrix/results.json' }]],
  timeout: 90_000,
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: `http://localhost:${port}`, screenshot: 'only-on-failure', actionTimeout: 10_000, serviceWorkers: 'block' },
  webServer: { command: `node tools/serve.js site ${port}`, cwd: '../..', url: `http://localhost:${port}/`, reuseExistingServer: false },
  projects: smoke ? smokeProjects : full,
});
