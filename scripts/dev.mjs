import { spawnSync } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import {
  getProjectRoot,
  loadDotEnv,
  resolvePort,
  spawnShellAware,
  spawnSyncShellAware,
} from './env-utils.mjs';
import {
  ensureAndroidEmulator,
  killEmulatorInstance,
} from './launch-emulator.mjs';

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function checkMetroStatus(port) {
  return new Promise(resolve => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port,
        path: '/status',
        timeout: 1500,
      },
      res => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', chunk => {
          body += chunk;
        });
        res.on('end', () => {
          resolve(body.includes('packager-status:running'));
        });
      },
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForMetro(port, isMetroAlive, timeoutMs = 45_000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (!isMetroAlive()) {
      throw new Error('Metro bundler exited before becoming ready.');
    }
    if (await checkMetroStatus(port)) {
      return;
    }
    await sleep(500);
  }
  throw new Error(
    `Timed out waiting ${Math.round(timeoutMs / 1000)}s for Metro on port ${port}.`,
  );
}

function killProcessTree(child) {
  if (!child || !child.pid || child.killed) {
    return;
  }
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
    });
    return;
  }
  try {
    child.kill('SIGTERM');
  } catch {
    // Ignore already exited child.
  }
}

function runProcessAsync(cmd, args, options) {
  return new Promise(resolve => {
    const child = spawnShellAware(cmd, args, options);
    child.on('error', () => resolve({ code: 1, child }));
    child.on('exit', code => resolve({ code: code ?? 0, child }));
  });
}

function canConnect(host, port) {
  return new Promise(resolve => {
    const socket = net.connect({ host, port });
    const done = connected => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(connected);
    };
    socket.setTimeout(300);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

function getListeningPids(port) {
  const pids = new Set();
  if (process.platform === 'win32') {
    const res = spawnSync('netstat', ['-ano', '-p', 'TCP'], {
      encoding: 'utf8',
      windowsHide: true,
    });
    for (const line of (res.stdout || '').split(/\r?\n/)) {
      const m = line.match(
        /^\s*TCP\s+\S+:(\d+)\s+\S+\s+LISTENING\s+(\d+)\s*$/i,
      );
      if (!m) continue;
      const linePort = Number.parseInt(m[1], 10);
      const pid = Number.parseInt(m[2], 10);
      if (
        linePort === port &&
        pid > 4 &&
        pid !== process.pid &&
        pid !== process.ppid
      ) {
        pids.add(pid);
      }
    }
  } else {
    const res = spawnSync('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], {
      encoding: 'utf8',
    });
    if (res.status === 0) {
      for (const raw of (res.stdout || '').split(/\r?\n/)) {
        const pid = Number.parseInt(raw.trim(), 10);
        if (pid > 1 && pid !== process.pid && pid !== process.ppid) {
          pids.add(pid);
        }
      }
    }
  }
  return [...pids];
}

async function freePort(port) {
  const pids = getListeningPids(port);
  for (const pid of pids) {
    console.log(
      `[dev] Killing existing process PID ${pid} on mobile port ${port}...`,
    );
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
      });
    } else {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // Ignore already exited.
      }
    }
  }

  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const inUseV4 = await canConnect('127.0.0.1', port);
    const inUseV6 = await canConnect('::1', port);
    if (!inUseV4 && !inUseV6) {
      return;
    }
    await sleep(150);
  }
  throw new Error(
    `Port ${port} is still in use after cleanup. Run with another port (e.g. PORT=8002 npm run dev).`,
  );
}

async function main() {
  const projectRoot = getProjectRoot();
  loadDotEnv(projectRoot);
  const targetPort = resolvePort(projectRoot);
  await freePort(targetPort);
  if (targetPort !== 8081) {
    await freePort(8081).catch(() => {});
  }

  const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const gradlewCmd =
    process.platform === 'win32'
      ? path.join('android', 'gradlew.bat')
      : path.join('android', 'gradlew');

  const emu = await ensureAndroidEmulator({ projectRoot });
  const devEnv = {
    ...emu.sdkEnv,
    ANDROID_SERIAL: emu.serial,
    RCT_METRO_PORT: String(emu.port),
  };

  let metroChild = null;
  let metroExited = false;
  let cleaned = false;

  const cleanup = () => {
    if (cleaned) {
      return;
    }
    cleaned = true;
    console.log('\n[dev] Cleaning up Metro, adb reverse, and Gradle daemon...');

    killProcessTree(metroChild);

    spawnSync(
      emu.adb,
      ['-s', emu.serial, 'reverse', '--remove', `tcp:${emu.port}`],
      { stdio: 'ignore', env: emu.sdkEnv },
    );

    spawnSyncShellAware(
      'node',
      ['scripts/jdk-env.mjs', '--', gradlewCmd, '-p', 'android', '--stop'],
      { cwd: projectRoot, stdio: 'ignore', env: devEnv },
    );

    if (emu.didSpawn) {
      console.log(`[dev] Stopping spawned emulator ${emu.serial}...`);
      killEmulatorInstance(emu.adb, emu.serial, emu.spawnedChild, emu.sdkEnv);
    } else {
      console.log(
        `[dev] Preserving pre-existing emulator ${emu.serial} (not spawned by dev).`,
      );
    }
  };

  const handleSignal = signalCode => {
    cleanup();
    process.exit(signalCode);
  };

  process.on('SIGINT', () => handleSignal(0));
  process.on('SIGTERM', () => handleSignal(0));

  console.log(`[dev] Starting Metro bundler on port ${emu.port}...`);
  metroChild = spawnShellAware(
    npxCmd,
    ['react-native', 'start', '--port', String(emu.port)],
    {
      cwd: projectRoot,
      stdio: 'inherit',
      env: devEnv,
    },
  );

  metroChild.on('exit', code => {
    metroExited = true;
    if (!cleaned) {
      cleanup();
      process.exit(code ?? 0);
    }
  });

  try {
    await waitForMetro(emu.port, () => !metroExited);
    console.log(
      `[dev] Metro ready at http://127.0.0.1:${emu.port}. Installing Android app on ${emu.serial}...`,
    );

    // Clear any stale DevSupport debug_http_host preference (e.g. from a prior custom PORT run)
    spawnSync(
      emu.adb,
      [
        '-s',
        emu.serial,
        'shell',
        'run-as',
        'com.template.reactnative',
        'rm',
        '-f',
        'shared_prefs/com.template.reactnative_preferences.xml',
      ],
      { stdio: 'ignore', env: emu.sdkEnv },
    );

    const { code } = await runProcessAsync(
      'node',
      [
        'scripts/jdk-env.mjs',
        '--',
        npxCmd,
        'react-native',
        'run-android',
        '--no-packager',
        '--port',
        String(emu.port),
      ],
      {
        cwd: projectRoot,
        stdio: 'inherit',
        env: devEnv,
      },
    );

    if (code !== 0) {
      console.error(`[dev] run-android exited with code ${code}.`);
      cleanup();
      process.exit(code);
    }

    console.log(
      `[dev] Android app running on ${emu.serial} (Metro port ${emu.port}). Press Ctrl+C to stop.`,
    );
  } catch (error) {
    console.error(`[dev] ERROR: ${error.message}`);
    cleanup();
    process.exit(1);
  }
}

main().catch(error => {
  console.error(`[dev] ERROR: ${error.message}`);
  process.exit(1);
});
