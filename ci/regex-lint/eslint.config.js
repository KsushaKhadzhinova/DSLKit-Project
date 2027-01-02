// Static ReDoS check of the product code: regular expressions whose running time can grow faster than the input.
// Only these rules run here; the style of the code is checked by the ESLint configs of the site and the server.
import regexp from 'eslint-plugin-regexp';

export default [
  { ignores: ['**/node_modules/**', '**/dist/**'] },
  {
    files: ['site/**/*.js', 'server/src/**/*.js', 'server/migrations/**/*.js', 'cli/**/*.js', 'tools/**/*.{js,mjs,cjs}'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    plugins: { regexp },
    rules: {
      'regexp/no-super-linear-backtracking': 'error',
      'regexp/no-super-linear-move': 'error',
    },
  },
  { files: ['server/**/*.js'], languageOptions: { sourceType: 'commonjs' } },
];
