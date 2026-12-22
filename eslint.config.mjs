import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const reactNativeFlatConfig = require('@react-native/eslint-config/flat');

export default [
  {
    ignores: [
      'node_modules/**',
      'android/**',
      'ios/**',
      'coverage/**',
      '.bundle/**',
      'build/**',
    ],
  },
  ...reactNativeFlatConfig,
  {
    files: ['**/*.{ts,tsx,js,jsx}'],
    rules: {
      'react/react-in-jsx-scope': 'off',
      'no-restricted-properties': [
        'error',
        {
          object: 'StyleSheet',
          property: 'absoluteFillObject',
          message:
            'Use StyleSheet.absoluteFill instead of legacy StyleSheet.absoluteFillObject.',
        },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs', 'eslint.config.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        console: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        URL: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
      },
    },
    rules: {
      'no-console': 'off',
    },
  },
  {
    files: ['jest.setup.js', '*.config.{js,cjs}', '.commitlintrc.cjs'],
    languageOptions: {
      globals: {
        jest: 'readonly',
        module: 'writable',
        require: 'readonly',
        __dirname: 'readonly',
        process: 'readonly',
      },
    },
  },
];
