import js from '@eslint/js';
import globals from 'globals';

// Strict on real mistakes (recommended rules are errors), quiet about style: Prettier owns the formatting.
export default [
  {
    ignores: [
      'node_modules/**',
      'part-2/**',
      'server/**',
      'course-project/**',
      'react-app/**',
      'ci/regex-lint/**',
      'site/dist/**',
      'dist/**',
      '**/generated/**',
      '.claude/**',
      'testing-course/**',
      'coverage/**',
      'docs/**',
    ],
  },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.browser, ...globals.node } },
    rules: {
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-unused-vars': ['error', { args: 'none', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-shadow-restricted-names': 'error',
      'no-throw-literal': 'error',
      'no-implicit-globals': 'error',
      // The sanitizers strip control characters on purpose.
      'no-control-regex': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-constant-condition': ['error', { checkLoops: false }],
      'no-return-await': 'error',
    },
  },
  {
    // Limits of size and complexity: errors, but the violations that existed are recorded in eslint-suppressions.json and only go down.
    files: ['site/js/**/*.js', 'tools/**/*.js', 'ci/**/*.mjs'],
    ignores: ['**/*.test.js'],
    rules: {
      complexity: ['error', 15],
      'max-depth': ['error', 4],
      'max-params': ['error', 5],
      'max-lines-per-function': ['error', { max: 100, skipBlankLines: true, skipComments: true }],
      'max-lines': ['error', { max: 600, skipBlankLines: true, skipComments: true }],
    },
  },
  { files: ['**/*.cjs'], languageOptions: { sourceType: 'commonjs' } },
];
