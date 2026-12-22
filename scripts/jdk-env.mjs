import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  expandPortPlaceholders,
  getExecutableName,
  getProjectRoot,
  loadDotEnv,
  prependToPath,
  resolveAndroidSdk,
  resolvePort,
  spawnShellAware,
} from './env-utils.mjs';

function listSubdirs(dirPath) {
  if (!dirPath || !fs.existsSync(dirPath)) {
    return [];
  }
  try {
    return fs
      .readdirSync(dirPath, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => path.join(dirPath, entry.name));
  } catch {
    return [];
  }
}

function readGradleVersion(projectRoot) {
  const wrapperPropsPath = path.join(
    projectRoot,
    'android',
    'gradle',
    'wrapper',
    'gradle-wrapper.properties',
  );
  if (!fs.existsSync(wrapperPropsPath)) {
    return { version: '9.4.1', major: 9, minor: 4 };
  }

  const content = fs.readFileSync(wrapperPropsPath, 'utf8');
  const match = content.match(/gradle-(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!match) {
    return { version: '9.4.1', major: 9, minor: 4 };
  }

  const major = Number.parseInt(match[1] ?? '9', 10);
  const minor = Number.parseInt(match[2] ?? '0', 10);
  const patch = match[3] ?? '0';
  return {
    version: `${major}.${minor}.${patch}`,
    major,
    minor,
  };
}

function readAgpVersion(projectRoot) {
  const tomlPath = path.join(
    projectRoot,
    'node_modules',
    '@react-native',
    'gradle-plugin',
    'gradle',
    'libs.versions.toml',
  );
  if (!fs.existsSync(tomlPath)) {
    return null;
  }
  const content = fs.readFileSync(tomlPath, 'utf8');
  const match = content.match(/agp\s*=\s*"([^"]+)"/);
  return match?.[1] ?? null;
}

function parseJavaMajor(versionString) {
  const parts = versionString.replace(/^"|"$/g, '').split(/[._+-]/);
  const first = Number.parseInt(parts[0] ?? '', 10);
  if (first === 1 && parts[1]) {
    const second = Number.parseInt(parts[1], 10);
    return Number.isNaN(second) ? null : second;
  }
  return Number.isNaN(first) ? null : first;
}

function inspectJdk(jdkDir, { isJbr = false, fromOverride = false } = {}) {
  const resolvedDir = path.resolve(jdkDir);
  const javaBin = path.join(resolvedDir, 'bin', getExecutableName('java'));
  if (!fs.existsSync(javaBin)) {
    return null;
  }

  let major = null;
  let version = 'unknown';
  let implementor = '';

  const releasePath = path.join(resolvedDir, 'release');
  if (fs.existsSync(releasePath)) {
    const releaseText = fs.readFileSync(releasePath, 'utf8');
    const versionMatch = releaseText.match(/JAVA_VERSION="([^"]+)"/);
    if (versionMatch?.[1]) {
      version = versionMatch[1];
      major = parseJavaMajor(version);
    }
    const implMatch = releaseText.match(/IMPLEMENTOR="([^"]+)"/);
    if (implMatch?.[1]) {
      implementor = implMatch[1];
    }
  }

  if (major === null) {
    const probe = spawnSync(javaBin, ['-version'], { encoding: 'utf8' });
    const output = `${probe.stdout ?? ''}\n${probe.stderr ?? ''}`;
    const match = output.match(/version\s+"([^"]+)"/);
    if (match?.[1]) {
      version = match[1];
      major = parseJavaMajor(version);
    }
  }

  if (major === null) {
    return null;
  }

  const lowerPath = resolvedDir.toLowerCase();
  const detectedJbr =
    isJbr ||
    lowerPath.includes(`${path.sep}jbr`) ||
    implementor.toLowerCase().includes('jetbrains');

  return {
    path: resolvedDir,
    major,
    version,
    implementor: implementor || 'Unknown',
    isJbr: detectedJbr,
    fromOverride,
  };
}

function getMaxJdkForGradle(gradleInfo) {
  if (gradleInfo.major >= 9) {
    return 27;
  }
  if (gradleInfo.major === 8) {
    if (gradleInfo.minor >= 10) {
      return 23;
    }
    if (gradleInfo.minor >= 5) {
      return 21;
    }
    return 21;
  }
  return 17;
}

function evaluateCandidate(candidate, gradleInfo) {
  const minJdk = 17;
  const maxJdk = getMaxJdkForGradle(gradleInfo);

  if (candidate.major < minJdk) {
    return {
      compatible: false,
      reason: `JDK ${candidate.major} is below minimum JDK ${minJdk} required by AGP/React Native`,
      rank: Number.POSITIVE_INFINITY,
    };
  }

  if (candidate.major > maxJdk) {
    return {
      compatible: false,
      reason: `JDK ${candidate.major} exceeds supported max JDK ${maxJdk} for Gradle ${gradleInfo.version}`,
      rank: Number.POSITIVE_INFINITY,
    };
  }

  // Priority for Gradle 9+: 17 -> 21 -> JBR -> 22..27
  let rank = 1000;
  if (candidate.major === 17 && !candidate.isJbr) {
    rank = 1;
  } else if (candidate.major === 21 && !candidate.isJbr) {
    rank = 2;
  } else if (candidate.isJbr) {
    rank = 3;
  } else if (candidate.major >= 22 && candidate.major <= 27) {
    rank = 4 + (candidate.major - 22);
  } else if (candidate.major >= 18 && candidate.major <= 20) {
    rank = 50 + candidate.major;
  }

  return {
    compatible: true,
    reason: 'compatible',
    rank,
  };
}

function collectCandidatePaths() {
  const entries = [];

  if (process.env.ANDROID_JDK_DIR) {
    entries.push({
      dir: process.env.ANDROID_JDK_DIR,
      fromOverride: true,
    });
  }

  if (process.env.JAVA_HOME) {
    entries.push({ dir: process.env.JAVA_HOME });
  }

  const home = os.homedir();
  if (process.platform === 'win32') {
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    for (const base of [
      path.join(home, '.jdks'),
      path.join(programFiles, 'Java'),
      path.join(programFiles, 'Eclipse Adoptium'),
      path.join(programFiles, 'Microsoft'),
      path.join(programFiles, 'Zulu'),
      path.join(programFiles, 'BellSoft'),
      path.join(programFiles, 'Amazon Corretto'),
    ]) {
      for (const dir of listSubdirs(base)) {
        entries.push({ dir });
      }
    }

    const scoopApps = path.join(home, 'scoop', 'apps');
    for (const dir of listSubdirs(scoopApps)) {
      if (path.basename(dir).toLowerCase().includes('jdk')) {
        entries.push({ dir: path.join(dir, 'current') });
      }
    }

    entries.push({
      dir: path.join(programFiles, 'Android', 'Android Studio', 'jbr'),
      isJbr: true,
    });
  } else if (process.platform === 'darwin') {
    const javaHomeCmd = spawnSync('/usr/libexec/java_home', ['-V'], {
      encoding: 'utf8',
    });
    const output = `${javaHomeCmd.stdout ?? ''}\n${javaHomeCmd.stderr ?? ''}`;
    for (const line of output.split(/\r?\n/)) {
      const match = line.match(/^\s+[\d._]+.*?"[^"]+"\s+-\s+(.+)$/);
      if (match?.[1]) {
        entries.push({ dir: match[1].trim() });
      }
    }

    for (const base of [
      '/Library/Java/JavaVirtualMachines',
      path.join(home, 'Library', 'Java', 'JavaVirtualMachines'),
    ]) {
      for (const dir of listSubdirs(base)) {
        entries.push({ dir: path.join(dir, 'Contents', 'Home') });
      }
    }

    for (const dir of listSubdirs('/opt/homebrew/opt')) {
      if (path.basename(dir).startsWith('openjdk')) {
        entries.push({
          dir: path.join(dir, 'libexec', 'openjdk.jdk', 'Contents', 'Home'),
        });
      }
    }

    entries.push({
      dir: '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
      isJbr: true,
    });
  } else {
    for (const base of ['/usr/lib/jvm', path.join(home, '.jdks')]) {
      for (const dir of listSubdirs(base)) {
        entries.push({ dir });
      }
    }
    entries.push({ dir: '/opt/android-studio/jbr', isJbr: true });
  }

  return entries;
}

export function resolveJdkEnvironment(projectRoot = getProjectRoot()) {
  loadDotEnv(projectRoot);
  const gradleInfo = readGradleVersion(projectRoot);
  const agpVersion = readAgpVersion(projectRoot);
  const androidSdk = resolveAndroidSdk();
  const port = resolvePort(projectRoot);

  const rawEntries = collectCandidatePaths();
  const seen = new Map();

  for (const entry of rawEntries) {
    if (!entry.dir || !fs.existsSync(entry.dir)) {
      continue;
    }
    let realPath;
    try {
      realPath = fs.realpathSync(entry.dir);
    } catch {
      continue;
    }
    const key =
      process.platform === 'win32' ? realPath.toLowerCase() : realPath;
    const inspected = inspectJdk(realPath, entry);
    if (!inspected) {
      continue;
    }

    const evaluation = evaluateCandidate(inspected, gradleInfo);
    const merged = { ...inspected, ...evaluation };

    const existing = seen.get(key);
    if (!existing || merged.fromOverride || (merged.isJbr && !existing.isJbr)) {
      seen.set(key, merged);
    }
  }

  const candidates = Array.from(seen.values());
  const overrideCandidate = candidates.find(item => item.fromOverride);
  const compatibleCandidates = candidates
    .filter(item => item.compatible)
    .sort((a, b) => a.rank - b.rank || a.major - b.major);

  let selected = null;
  let overrideError = null;

  if (process.env.ANDROID_JDK_DIR) {
    if (!overrideCandidate) {
      overrideError = `ANDROID_JDK_DIR="${process.env.ANDROID_JDK_DIR}" does not contain a valid JDK binary.`;
    } else if (!overrideCandidate.compatible) {
      overrideError = `ANDROID_JDK_DIR="${overrideCandidate.path}" is incompatible: ${overrideCandidate.reason}`;
    } else {
      selected = overrideCandidate;
    }
  } else {
    selected = compatibleCandidates[0] ?? null;
  }

  return {
    gradleInfo,
    agpVersion,
    androidSdk,
    port,
    candidates,
    selected,
    overrideError,
  };
}

function shouldSkipJdkForCommand(commandArgs) {
  if (commandArgs.length === 0) {
    return false;
  }
  const joined = commandArgs.join(' ').toLowerCase();
  return (
    joined.includes('run-ios') ||
    joined.includes('react-native ios') ||
    /\bios\b/.test(joined) ||
    /\bweb\b/.test(joined)
  );
}

function printCheckReport(report) {
  console.log(
    `[jdk-env] Gradle: ${report.gradleInfo.version}` +
      (report.agpVersion ? ` | AGP: ${report.agpVersion}` : ''),
  );
  console.log(
    `[jdk-env] Android SDK: ${report.androidSdk ?? 'NOT FOUND (set ANDROID_HOME)'}`,
  );
  console.log(`[jdk-env] Metro/App PORT: ${report.port}`);
  console.log('[jdk-env] Discovered JDKs:');

  if (report.candidates.length === 0) {
    console.log('  (none found)');
  } else {
    for (const candidate of report.candidates) {
      const marker =
        report.selected?.path === candidate.path ? '* [SELECTED]' : '  ';
      const tags = [
        `JDK ${candidate.major} (${candidate.version})`,
        candidate.isJbr ? 'JBR' : candidate.implementor,
        candidate.compatible
          ? `rank=${candidate.rank}`
          : `REJECTED: ${candidate.reason}`,
      ].join(' | ');
      console.log(`  ${marker} ${candidate.path} -> ${tags}`);
    }
  }

  if (report.overrideError) {
    console.error(`[jdk-env] ERROR: ${report.overrideError}`);
  } else if (!report.selected) {
    console.error(
      '[jdk-env] ERROR: No compatible JDK (17-27) found. Install JDK 17 or 21, or set ANDROID_JDK_DIR in .env.',
    );
  }
}

function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const skipJdkFlag = args.includes('--skip-jdk');

  const sepIndex = args.indexOf('--');
  const commandArgs =
    sepIndex >= 0
      ? args.slice(sepIndex + 1)
      : args.filter(arg => arg !== '--check' && arg !== '--skip-jdk');

  const projectRoot = getProjectRoot();
  const report = resolveJdkEnvironment(projectRoot);

  if (checkOnly) {
    printCheckReport(report);
    process.exit(report.selected && !report.overrideError ? 0 : 1);
  }

  const skipJdk = skipJdkFlag || shouldSkipJdkForCommand(commandArgs);
  const childEnv = {
    ...process.env,
    RCT_METRO_PORT: process.env.RCT_METRO_PORT ?? String(report.port),
  };

  const pathAdditions = [];
  if (report.androidSdk) {
    childEnv.ANDROID_HOME = report.androidSdk;
    childEnv.ANDROID_SDK_ROOT = report.androidSdk;
    pathAdditions.push(
      path.join(report.androidSdk, 'platform-tools'),
      path.join(report.androidSdk, 'emulator'),
      path.join(report.androidSdk, 'cmdline-tools', 'latest', 'bin'),
    );
  }

  if (!skipJdk) {
    if (report.overrideError || !report.selected) {
      printCheckReport(report);
      process.exit(1);
    }
    childEnv.JAVA_HOME = report.selected.path;
    pathAdditions.unshift(path.join(report.selected.path, 'bin'));
    console.log(
      `[jdk-env] Using JDK ${report.selected.major} (${report.selected.path})`,
    );
  } else {
    console.log('[jdk-env] Skipping JDK override for non-Android command.');
  }

  childEnv.PATH = prependToPath(childEnv.PATH, pathAdditions);

  if (commandArgs.length === 0) {
    printCheckReport(report);
    process.exit(0);
  }

  const resolvedArgs = expandPortPlaceholders(commandArgs, report.port);
  const [cmd, ...cmdArgs] = resolvedArgs;
  const child = spawnShellAware(cmd, cmdArgs, {
    stdio: 'inherit',
    env: childEnv,
  });

  child.on('exit', (code, signal) => {
    if (signal) {
      process.exit(1);
    }
    process.exit(code ?? 0);
  });
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (isEntrypoint) {
  main();
}
