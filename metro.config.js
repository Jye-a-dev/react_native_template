const path = require('node:path');
const dotenv = require('dotenv');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

dotenv.config({ path: path.resolve(__dirname, '.env'), quiet: true });

const parsedPort = Number.parseInt(process.env.PORT ?? '8000', 10);
const port =
  Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
    ? parsedPort
    : 8000;

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  server: {
    port,
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
