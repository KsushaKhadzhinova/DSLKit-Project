// Report only: no assertions, results are written to reports/lighthouse.
module.exports = {
  ci: {
    collect: {
      startServerCommand: 'node tools/serve.js site 5189',
      startServerReadyPattern: 'localhost',
      url: ['/', '/en/', '/app/editor.html', '/app/login.html', '/app/register.html', '/app/welcome.html', '/app/docs.html'].map(
        (p) => `http://localhost:5189${p}`,
      ),
      numberOfRuns: 1,
    },
    upload: { target: 'filesystem', outputDir: 'reports/lighthouse' },
  },
};
