const path = require('node:path');
const dotenv = require('dotenv');

const PUBLIC_ENV_KEYS = new Set(['PORT', 'APP_URL', 'API_BASE_URL']);

function inlinePublicEnvPlugin({ types: t }) {
  return {
    name: 'inline-public-env',
    visitor: {
      MemberExpression(memberPath) {
        if (
          memberPath.get('object').matchesPattern('process.env') &&
          !memberPath.node.computed &&
          t.isIdentifier(memberPath.node.property) &&
          PUBLIC_ENV_KEYS.has(memberPath.node.property.name)
        ) {
          const envValue = process.env[memberPath.node.property.name];
          if (envValue !== undefined) {
            memberPath.replaceWith(t.stringLiteral(envValue));
          }
        }
      },
    },
  };
}

module.exports = function (api) {
  dotenv.config({ path: path.resolve(__dirname, '.env'), quiet: true });

  api.cache.using(
    () =>
      `${process.env.PORT ?? ''}|${process.env.APP_URL ?? ''}|${process.env.API_BASE_URL ?? ''}`,
  );

  return {
    presets: ['module:@react-native/babel-preset'],
    plugins: [
      '@babel/plugin-transform-export-namespace-from',
      inlinePublicEnvPlugin,
      [
        'module-resolver',
        {
          root: ['./'],
          alias: {
            '@': './src',
          },
          extensions: [
            '.ios.ts',
            '.android.ts',
            '.ios.tsx',
            '.android.tsx',
            '.ts',
            '.tsx',
            '.ios.js',
            '.android.js',
            '.js',
            '.jsx',
            '.json',
          ],
        },
      ],
    ],
  };
};
