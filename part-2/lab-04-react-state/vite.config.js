import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5301, strictPort: true },
  preview: { port: 5302, strictPort: true },
  test: {
    environment: 'jsdom',
    setupFiles: './src/setupTests.js',
    globals: true,
    // A loaded machine (several test runs at once) made axe and userEvent tests exceed 5 s: wider limit and one retry.
    testTimeout: 30000,
    retry: 1,
    // report.test.mjs uses node:test, it runs with the second command of npm test.
    exclude: ['**/node_modules/**', 'report.test.mjs', 'report.test.js'],
    coverage: {
      include: ['src/**'],
      exclude: ['src/**/*.test.*', 'src/setupTests.js'],
      // The owner's rule: full coverage, the threshold is never lowered.
      thresholds: { lines: 100, branches: 100, functions: 100, statements: 100 },
    },
  },
});
