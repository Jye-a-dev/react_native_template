import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  expandPortPlaceholders,
  getExecutableName,
  getProjectRoot,
  loadDotEnv,
  prependToPath,
  readAndroidMinSdk,
  resolveAndroidSdk,
  resolvePort,
  spawnShellAware,
} from './env-utils.mjs';

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getToolPaths(sdkDir) {
  return {
    adb: path.join(sdkDir, 'platform-tools', getExecutableName('adb')),
    emulator: path.join(sdkDir, 'emulator', getExecutableName('emulator')),
  };
}

function listConnectedDevices(adbPath, env) {
  const result = spawnSync(adbPath, ['devices', '-l'], {
    encoding: 'utf8',
    env,
  });
  if (result.status !== 0) {
    return [];
  }

  const devices = [];
  for (const rawLine of (result.stdout ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('List of devices')) {
      continue;
    }
    const parts = line.split(/\s+/);
    const serial = parts[0];
    const state = parts[1];
    if (serial && state) {
      devices.push({
        serial,
        state,
        isEmulator: serial.startsWith('emulator-'),
        raw: line,
      });
    }
  }
  return devices;
}

function getBootCompleted(adbPath, serial, env) {
  const result = spawnSync(
    adbPath,
    ['-s', serial, 'shell', 'getprop', 'sys.boot_completed'],
    { encoding: 'utf8', env },
  );
  return (result.stdout ?? '').trim() === '1';
}

function listAvds(emulatorPath, env) {
  const result = spawnSync(emulatorPath, ['-list-avds'], {
    encoding: 'utf8',
    env,
  });
  if (result.status !== 0) {
    return [];
  }
  return (result.stdout ?? '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
}

function readAvdMetadata(avdName) {
  const avdRoot = path.join(os.homedir(), '.android', 'avd');
  const configPath = path.join(avdRoot, `${avdName}.avd`, 'config.ini');
  const iniPath = path.join(avdRoot, `${avdName}.ini`);

  let abi = '';
  let arch = '';
  let apiLevel = 0;

  if (fs.existsSync(configPath)) {
    const content = fs.readFileSync(configPath, 'utf8');
    const abiMatch = content.match(/^abi\.type\s*=\s*(.+)$/m);
    if (abiMatch?.[1]) {
      abi = abiMatch[1].trim();
    }
    const archMatch = content.match(/^hw\.cpu\.arch\s*=\s*(.+)$/m);
    if (archMatch?.[1]) {
      arch = archMatch[1].trim();
    }
    const sysdirMatch = content.match(/android-(\d+)/);
    if (sysdirMatch?.[1]) {
      apiLevel = Number.parseInt(sysdirMatch[1], 10);
    }
  }

  if (apiLevel === 0 && fs.existsSync(iniPath)) {
    const content = fs.readFileSync(iniPath, 'utf8');
    const targetMatch = content.match(/android-(\d+)/);
    if (targetMatch?.[1]) {
      apiLevel = Number.parseInt(targetMatch[1], 10);
    }
  }

  return { name: avdName, abi, arch, apiLevel };
}

function selectAvd(avds, minSdk) {
  const preferredAbi = process.arch === 'arm64' ? 'arm64-v8a' : 'x86_64';
  const requestedAvd = process.env.ANDROID_AVD?.trim();

  if (requestedAvd) {
    if (!avds.includes(requestedAvd)) {
      throw new Error(
        `ANDROID_AVD="${requestedAvd}" not found. Available AVDs: ${avds.join(', ') || '(none)'}`,
      );
    }
    return readAvdMetadata(requestedAvd);
  }

  const metadataList = avds.map(readAvdMetadata);
  const scored = metadataList
    .map(meta => {
      const archMatches =
        meta.abi === preferredAbi ||
        meta.arch === preferredAbi ||
        (preferredAbi === 'x86_64' && meta.arch === 'x86_64');
      const sdkMatches = meta.apiLevel === 0 || meta.apiLevel >= minSdk;
      const score =
        (archMatches ? 1000 : 0) + (sdkMatches ? 500 : 0) + meta.apiLevel;
      return { meta, score };
    })
    .sort((a, b) => b.score - a.score);

  return scored[0]?.meta ?? null;
}

function checkAcceleration(emulatorPath, env) {
  const result = spawnSync(emulatorPath, ['-accel-check'], {
    encoding: 'utf8',
    env,
  });
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  const lower = output.toLowerCase();
  const available =
    result.status === 0 &&
    !lower.includes('not installed') &&
    !lower.includes('not usable') &&
    !lower.includes('is not enabled');
  return { available, output: output.trim() };
}

function setupAdbReverse(adbPath, serial, port, env) {
  const result = spawnSync(
    adbPath,
    ['-s', serial, 'reverse', `tcp:${port}`, `tcp:${port}`],
    { encoding: 'utf8', env },
  );
  if (result.status !== 0) {
    console.warn(
      `[emulator] Warning: adb reverse tcp:${port} failed: ${(result.stderr ?? '').trim()}`,
    );
  } else {
    console.log(`[emulator] adb reverse tcp:${port} -> tcp:${port} ready.`);
  }
}

async function waitForBootedEmulator(
  adbPath,
  knownSerials,
  env,
  timeoutMs = 180_000,
) {
  const startTime = Date.now();
  let targetSerial = null;

  while (Date.now() - startTime < timeoutMs) {
    const devices = listConnectedDevices(adbPath, env);
    const candidate =
      devices.find(
        dev =>
          dev.isEmulator &&
          dev.state === 'device' &&
          (!knownSerials.has(dev.serial) || dev.serial === targetSerial),
      ) ?? devices.find(dev => dev.isEmulator && dev.state === 'device');

    if (candidate) {
      targetSerial = candidate.serial;
      if (getBootCompleted(adbPath, targetSerial, env)) {
        return targetSerial;
      }
    }
    await sleep(2000);
  }

  throw new Error(
    `Timed out waiting ${Math.round(timeoutMs / 1000)}s for Android emulator boot.`,
  );
}

export function killEmulatorInstance(adbPath, serial, childProcess, env) {
  if (serial) {
    spawnSync(adbPath, ['-s', serial, 'emu', 'kill'], {
      encoding: 'utf8',
      env,
    });
  }
  if (childProcess && !childProcess.killed) {
    try {
      childProcess.kill('SIGTERM');
    } catch {
      // Ignore already exited child.
    }
  }
}

function handleIosSimulator(checkOnly) {
  if (process.platform !== 'darwin') {
    console.log(
      `[emulator] iOS Simulator (xcrun simctl) is macOS-only; skipping on ${process.platform}.`,
    );
    return;
  }

  const listResult = spawnSync(
    'xcrun',
    ['simctl', 'list', 'devices', 'available', '-j'],
    { encoding: 'utf8' },
  );
  if (listResult.status !== 0) {
    throw new Error(`xcrun simctl failed: ${(listResult.stderr ?? '').trim()}`);
  }

  const parsed = JSON.parse(listResult.stdout || '{}');
  const devicesByRuntime = Object.values(parsed.devices ?? {}).flat();
  const booted = devicesByRuntime.find(dev => dev.state === 'Booted');

  if (checkOnly) {
    console.log(
      `[emulator] iOS booted simulator: ${booted ? `${booted.name} (${booted.udid})` : 'none'}`,
    );
    return;
  }

  if (booted) {
    console.log(`[emulator] Reusing iOS simulator ${booted.name}.`);
    return;
  }

  const candidate = devicesByRuntime.find(dev =>
    String(dev.name).includes('iPhone'),
  );
  if (!candidate) {
    throw new Error('No available iPhone simulator found via xcrun simctl.');
  }

  spawnSync('xcrun', ['simctl', 'boot', candidate.udid], { stdio: 'inherit' });
  spawnSync('open', ['-a', 'Simulator'], { stdio: 'inherit' });
  console.log(`[emulator] Booted iOS simulator ${candidate.name}.`);
}

export async function ensureAndroidEmulator({
  headless = false,
  killSpawned = false,
  projectRoot = getProjectRoot(),
} = {}) {
  loadDotEnv(projectRoot);
  const port = resolvePort(projectRoot);
  const sdkDir = resolveAndroidSdk();

  if (!sdkDir) {
    throw new Error(
      'Android SDK not found. Set ANDROID_HOME or ANDROID_SDK_ROOT.',
    );
  }

  const { adb, emulator } = getToolPaths(sdkDir);
  if (!fs.existsSync(adb) || !fs.existsSync(emulator)) {
    throw new Error(`Missing adb or emulator binary inside ${sdkDir}.`);
  }

  const sdkEnv = {
    ...process.env,
    ANDROID_HOME: sdkDir,
    ANDROID_SDK_ROOT: sdkDir,
    PATH: prependToPath(process.env.PATH, [
      path.join(sdkDir, 'platform-tools'),
      path.join(sdkDir, 'emulator'),
    ]),
  };

  spawnSync(adb, ['start-server'], { encoding: 'utf8', env: sdkEnv });

  const devices = listConnectedDevices(adb, sdkEnv);
  const avds = listAvds(emulator, sdkEnv);
  const minSdk = readAndroidMinSdk(projectRoot);

  let activeSerial = null;
  let spawnedChild = null;
  let didSpawn = false;

  const readyDevice =
    devices.find(d => d.isEmulator && d.state === 'device') ??
    devices.find(d => d.state === 'device');

  if (readyDevice && getBootCompleted(adb, readyDevice.serial, sdkEnv)) {
    activeSerial = readyDevice.serial;
    console.log(`[emulator] Reusing ready device ${activeSerial}.`);
  } else {
    const selectedAvd = selectAvd(avds, minSdk);
    if (!selectedAvd) {
      throw new Error(
        'No Android AVD found. Create an AVD in Android Studio Device Manager.',
      );
    }

    const accel = checkAcceleration(emulator, sdkEnv);
    const isHeadless = headless || process.env.EMULATOR_HEADLESS === '1';

    const emulatorArgs = ['-avd', selectedAvd.name];
    if (!accel.available) {
      console.warn(
        '[emulator] Hardware acceleration unavailable; using -gpu swiftshader_indirect.',
      );
      emulatorArgs.push('-gpu', 'swiftshader_indirect');
    }
    if (isHeadless) {
      emulatorArgs.push('-no-window', '-no-audio', '-no-boot-anim');
    }

    console.log(
      `[emulator] Launching AVD "${selectedAvd.name}" (${emulatorArgs.join(' ')})...`,
    );

    const knownSerials = new Set(devices.map(d => d.serial));
    spawnedChild = spawn(emulator, emulatorArgs, {
      detached: !killSpawned,
      stdio: 'ignore',
      env: sdkEnv,
    });
    if (!killSpawned) {
      spawnedChild.unref();
    }
    didSpawn = true;

    activeSerial = await waitForBootedEmulator(adb, knownSerials, sdkEnv);
    console.log(`[emulator] Emulator ${activeSerial} booted.`);
  }

  setupAdbReverse(adb, activeSerial, port, sdkEnv);

  return {
    serial: activeSerial,
    didSpawn,
    port,
    adb,
    sdkDir,
    sdkEnv,
    spawnedChild,
  };
}

function runCheckMode(projectRoot) {
  loadDotEnv(projectRoot);
  const sdkDir = resolveAndroidSdk();
  if (!sdkDir) {
    console.error(
      '[emulator] ERROR: Android SDK not found. Set ANDROID_HOME or ANDROID_SDK_ROOT.',
    );
    process.exit(1);
  }

  const { adb, emulator } = getToolPaths(sdkDir);
  if (!fs.existsSync(adb) || !fs.existsSync(emulator)) {
    console.error(
      `[emulator] ERROR: Missing adb or emulator binary inside ${sdkDir}.`,
    );
    process.exit(1);
  }

  const sdkEnv = {
    ...process.env,
    ANDROID_HOME: sdkDir,
    ANDROID_SDK_ROOT: sdkDir,
    PATH: prependToPath(process.env.PATH, [
      path.join(sdkDir, 'platform-tools'),
      path.join(sdkDir, 'emulator'),
    ]),
  };

  spawnSync(adb, ['start-server'], { encoding: 'utf8', env: sdkEnv });

  const devices = listConnectedDevices(adb, sdkEnv);
  const avds = listAvds(emulator, sdkEnv);
  const minSdk = readAndroidMinSdk(projectRoot);

  console.log(`[emulator] Android SDK: ${sdkDir}`);
  console.log(`[emulator] minSdkVersion: ${minSdk}`);
  console.log(
    `[emulator] Connected devices: ${devices.map(d => `${d.serial}(${d.state})`).join(', ') || '(none)'}`,
  );
  console.log(`[emulator] Available AVDs: ${avds.join(', ') || '(none)'}`);
  const accel = checkAcceleration(emulator, sdkEnv);
  console.log(
    `[emulator] Acceleration: ${accel.available ? 'OK' : 'Fallback (swiftshader_indirect)'}`,
  );
  process.exit(0);
}

function runCleanupOnly(projectRoot) {
  loadDotEnv(projectRoot);
  const port = resolvePort(projectRoot);
  const sdkDir = resolveAndroidSdk();
  if (!sdkDir) {
    console.log('[emulator] Android SDK not found; nothing to clean.');
    return;
  }

  const { adb } = getToolPaths(sdkDir);
  if (!fs.existsSync(adb)) {
    return;
  }

  const sdkEnv = {
    ...process.env,
    ANDROID_HOME: sdkDir,
    ANDROID_SDK_ROOT: sdkDir,
  };

  const devices = listConnectedDevices(adb, sdkEnv);
  for (const dev of devices.filter(d => d.state === 'device')) {
    spawnSync(adb, ['-s', dev.serial, 'reverse', '--remove', `tcp:${port}`], {
      stdio: 'ignore',
      env: sdkEnv,
    });
  }
  console.log(
    `[emulator] Cleaned adb reverse tcp:${port} across connected devices (pre-existing emulators preserved).`,
  );
}

async function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const killSpawned = args.includes('--kill-spawned');
  const headlessFlag = args.includes('--headless');

  const platformIndex = args.indexOf('--platform');
  const platform =
    platformIndex >= 0 ? (args[platformIndex + 1] ?? 'android') : 'android';

  const sepIndex = args.indexOf('--');
  const commandArgs = sepIndex >= 0 ? args.slice(sepIndex + 1) : [];

  const projectRoot = getProjectRoot();
  loadDotEnv(projectRoot);
  const port = resolvePort(projectRoot);

  if (platform === 'ios') {
    handleIosSimulator(checkOnly);
    if (commandArgs.length > 0 && !checkOnly) {
      const resolvedArgs = expandPortPlaceholders(commandArgs, port);
      const [cmd, ...cmdArgs] = resolvedArgs;
      const child = spawnShellAware(cmd, cmdArgs, {
        stdio: 'inherit',
      });
      child.on('exit', code => process.exit(code ?? 0));
    }
    return;
  }

  if (checkOnly) {
    runCheckMode(projectRoot);
  }

  // When invoked via `npm run clean` (`--kill-spawned` without a wrapped command),
  // clean stale adb reverse rules without booting an emulator.
  if (killSpawned && commandArgs.length === 0) {
    runCleanupOnly(projectRoot);
    process.exit(0);
  }

  const emu = await ensureAndroidEmulator({
    headless: headlessFlag,
    killSpawned,
    projectRoot,
  });

  if (commandArgs.length === 0) {
    process.exit(0);
  }

  const cleanup = () => {
    if (killSpawned && emu.didSpawn) {
      console.log(`[emulator] Stopping spawned emulator ${emu.serial}...`);
      killEmulatorInstance(emu.adb, emu.serial, emu.spawnedChild, emu.sdkEnv);
    }
  };

  process.on('SIGINT', () => {
    cleanup();
    process.exit(130);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(143);
  });

  const childEnv = {
    ...emu.sdkEnv,
    ANDROID_SERIAL: emu.serial,
    RCT_METRO_PORT: process.env.RCT_METRO_PORT ?? String(emu.port),
  };

  const resolvedArgs = expandPortPlaceholders(commandArgs, emu.port);
  const [cmd, ...cmdArgs] = resolvedArgs;
  const child = spawnShellAware(cmd, cmdArgs, {
    stdio: 'inherit',
    env: childEnv,
  });

  child.on('exit', code => {
    cleanup();
    process.exit(code ?? 0);
  });
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isEntrypoint) {
  main().catch(error => {
    console.error(`[emulator] ERROR: ${error.message}`);
    process.exit(1);
  });
}
