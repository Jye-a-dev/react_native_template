import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function quoteWinArg(arg) {
  const str = String(arg);
  if (str.length === 0) {
    return '""';
  }
  if (!/[\s"&|<>^()!]/.test(str)) {
    return str;
  }
  return `"${str.replace(/"/g, '\\"')}"`;
}

export function spawnShellAware(cmd, args = [], options = {}) {
  if (process.platform === 'win32') {
    const commandLine = [quoteWinArg(cmd), ...args.map(quoteWinArg)].join(' ');
    return spawn(commandLine, { ...options, shell: true });
  }
  return spawn(cmd, args, { ...options, shell: false });
}

export function spawnSyncShellAware(cmd, args = [], options = {}) {
  if (process.platform === 'win32') {
    const commandLine = [quoteWinArg(cmd), ...args.map(quoteWinArg)].join(' ');
    return spawnSync(commandLine, { ...options, shell: true });
  }
  return spawnSync(cmd, args, { ...options, shell: false });
}

export function getProjectRoot() {
  return path.resolve(import.meta.dirname, '..');
}

export function loadDotEnv(projectRoot = getProjectRoot()) {
  const envPath = path.join(projectRoot, '.env');
  const parsed = {};

  if (!fs.existsSync(envPath)) {
    return parsed;
  }

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    parsed[key] = value;
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }

  return parsed;
}

export function resolvePort(projectRoot = getProjectRoot()) {
  loadDotEnv(projectRoot);
  const raw = process.env.PORT ?? '8000';
  const parsed = Number.parseInt(raw, 10);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) {
    return parsed;
  }
  return 8000;
}

export function expandPortPlaceholders(args, port) {
  return args.map(arg => String(arg).replace(/\{PORT\}/g, String(port)));
}

export function getExecutableName(baseName) {
  return process.platform === 'win32' ? `${baseName}.exe` : baseName;
}

export function resolveAndroidSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
  ].filter(Boolean);

  if (process.platform === 'win32') {
    const localAppData =
      process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    candidates.push(
      path.join(localAppData, 'Android', 'Sdk'),
      'C:\\Android\\Sdk',
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      path.join(os.homedir(), 'Library', 'Android', 'sdk'),
      '/opt/homebrew/share/android-commandlinetools',
    );
  } else {
    candidates.push(
      path.join(os.homedir(), 'Android', 'Sdk'),
      '/usr/lib/android-sdk',
      '/opt/android-sdk',
    );
  }

  const adbName = getExecutableName('adb');
  for (const dir of candidates) {
    if (!dir) {
      continue;
    }
    const resolved = path.resolve(dir);
    if (
      fs.existsSync(path.join(resolved, 'platform-tools', adbName)) ||
      fs.existsSync(path.join(resolved, 'platforms'))
    ) {
      return resolved;
    }
  }

  return null;
}

export function prependToPath(currentPath, dirs) {
  const existing = (currentPath || '').split(path.delimiter).filter(Boolean);
  const validDirs = dirs
    .filter(Boolean)
    .map(dir => path.resolve(dir))
    .filter(dir => fs.existsSync(dir));

  const seen = new Set();
  const merged = [];
  for (const entry of [...validDirs, ...existing]) {
    const key = process.platform === 'win32' ? entry.toLowerCase() : entry;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(entry);
    }
  }
  return merged.join(path.delimiter);
}

export function readAndroidMinSdk(projectRoot = getProjectRoot()) {
  const buildGradlePath = path.join(projectRoot, 'android', 'build.gradle');
  if (!fs.existsSync(buildGradlePath)) {
    return 24;
  }
  const content = fs.readFileSync(buildGradlePath, 'utf8');
  const match = content.match(/minSdkVersion\s*=\s*(\d+)/);
  if (match?.[1]) {
    return Number.parseInt(match[1], 10);
  }
  return 24;
}
