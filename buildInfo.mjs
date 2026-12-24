import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseSemver(ver) {
  const parts = String(ver || '')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => Number.parseInt(n, 10));
  if (parts.length < 3 || parts.slice(0, 3).some((n) => !Number.isFinite(n))) {
    return null;
  }
  return parts.slice(0, 3);
}

function pickHigherVersion(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa) return String(b || '0.0.0').replace(/^v/i, '');
  if (!pb) return String(a || '0.0.0').replace(/^v/i, '');
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? pa.join('.') : pb.join('.');
  }
  return pa.join('.');
}

function safeExec(cmd) {
  try {
    return execSync(cmd, { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

export function getBuildInfo(isSingleFile = false) {
  let pkgVersion = '0.0.0';
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
    if (typeof pkg.version === 'string' && pkg.version.trim()) {
      pkgVersion = pkg.version.trim().replace(/^v/i, '');
    }
  } catch {
    // keep default
  }

  const rawTag = safeExec('git describe --tags --abbrev=0');
  const tagVersion = rawTag ? rawTag.replace(/^v/i, '') : '';
  const version = tagVersion ? pickHigherVersion(pkgVersion, tagVersion) : pkgVersion;
  const commit = safeExec('git rev-parse --short HEAD') || 'dev';

  return {
    version,
    commit,
    builtAt: new Date().toISOString(),
    mode: isSingleFile ? 'single-file' : 'web',
  };
}
