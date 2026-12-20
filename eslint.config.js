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
    // Advisory limits of size and complexity: warnings only, they do not fail the lint.
    files: ['site/js/**/*.js', 'tools/**/*.js', 'ci/**/*.mjs'],
    ignores: ['**/*.test.js'],
    rules: {
      complexity: ['warn', 15],
      'max-depth': ['warn', 4],
      'max-params': ['warn', 5],
      'max-lines-per-function': ['warn', { max: 100, skipBlankLines: true, skipComments: true }],
      'max-lines': ['warn', { max: 600, skipBlankLines: true, skipComments: true }],
    },
  },
  { files: ['**/*.cjs'], languageOptions: { sourceType: 'commonjs' } },
];
