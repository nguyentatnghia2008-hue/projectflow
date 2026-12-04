import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

const FORBIDDEN_FIRESTORE_CACHE_IMPORTS = [
  'persistentLocalCache',
  'enableIndexedDbPersistence',
  'enableMultiTabIndexedDbPersistence',
];

export default tseslint.config(
  {
    ignores: ['dist', 'node_modules', '.playwright-cli'],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/data/**', 'src/domain/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'firebase/firestore',
              message:
                'Direct imports from firebase/firestore are restricted to src/data/**.',
            },
          ],
          patterns: [
            {
              group: ['firebase/firestore/*'],
              message:
                'Direct imports from firebase/firestore are restricted to src/data/**.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/domain/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'firebase/firestore',
              message:
                'src/domain/** must remain pure TypeScript with no Firebase imports.',
            },
            {
              name: 'firebase/auth',
              message:
                'src/domain/** must remain pure TypeScript with no Firebase imports.',
            },
            {
              name: 'firebase/app',
              message:
                'src/domain/** must remain pure TypeScript with no Firebase imports.',
            },
          ],
          patterns: [
            {
              group: ['firebase/firestore/*', 'firebase/auth/*', 'firebase/app/*'],
              message:
                'src/domain/** must remain pure TypeScript with no Firebase imports.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/data/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'firebase/firestore',
              importNames: FORBIDDEN_FIRESTORE_CACHE_IMPORTS,
              message:
                'IndexedDB persistent cache is disabled in ProjectFlow V1.0. Use memoryLocalCache() instead.',
            },
          ],
        },
      ],
    },
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['tests/**/*.ts', 'scripts/**/*.ts', 'vitest.config.ts'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.node,
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
);
