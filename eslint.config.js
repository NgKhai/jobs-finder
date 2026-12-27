import js from '@eslint/js';
import ts from 'typescript-eslint';
import globals from 'globals';
export default [
  {
    ignores: [
      '**/dist/**',
      '**/.*/**',
      '**/node_modules/**',
      'data/**',
      '**/target/**',
      '**/gen/**',
      'apps/desktop/src-tauri/runtime/**',
      '**/test-results/**',
      '**/playwright-report/**',
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_' }] },
  },
];
