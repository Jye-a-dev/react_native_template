import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getProjectRoot, spawnSyncShellAware } from './env-utils.mjs';

const projectRoot = getProjectRoot();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rn-bundle-check-'));
const bundleOutput = path.join(tempDir, 'index.android.bundle');

try {
  const cliCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const result = spawnSyncShellAware(
    cliCmd,
    [
      'react-native',
      'bundle',
      '--platform',
      'android',
      '--dev',
      'false',
      '--entry-file',
      'index.js',
      '--bundle-output',
      bundleOutput,
      '--assets-dest',
      tempDir,
    ],
    {
      cwd: projectRoot,
      stdio: 'inherit',
    },
  );

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }

  if (!fs.existsSync(bundleOutput)) {
    console.error('[verify-bundle] Bundle output was not generated.');
    process.exit(1);
  }

  const sizeKb = (fs.statSync(bundleOutput).size / 1024).toFixed(1);
  console.log(`[verify-bundle] Android JS bundle verified (${sizeKb} KB).`);
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
