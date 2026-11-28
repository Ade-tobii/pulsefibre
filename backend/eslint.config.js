import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/**', 'coverage/**'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node } },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
      eqeqeq: ['error', 'smart'],
      'no-console': ['warn', { allow: ['error'] }],
    },
  },
  { files: ['**/*.test.js', 'tests/**'], languageOptions: { globals: { ...globals.vitest } } },
  { files: ['src/db/cli.js'], rules: { 'no-console': 'off' } },
];
