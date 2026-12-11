import { spawnSync, execSync } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { delimiter, join } from 'node:path';

// Portable executable lookup. `command` is a shell builtin on POSIX (no
// executable on Linux) and `where` does not accept `-v`, so probing those via
// spawnSync reports every tool as missing outside the author's Mac. Resolve
// against PATH ourselves instead.
export function have(cmd) {
  // An empty command would resolve to the first PATH directory itself.
  if (!String(cmd || '').trim()) return false;
  if (process.platform === 'win32') {
    return spawnSync('where', [cmd], { stdio: 'ignore' }).status === 0;
  }
  const candidates = cmd.includes('/')
    ? [cmd]
    : (process.env.PATH || '').split(delimiter).filter(Boolean).map((dir) => join(dir, cmd));
  for (const candidate of candidates) {
    try {
      accessSync(candidate, constants.X_OK);
      return true;
    } catch { /* not here, keep looking */ }
  }
  return false;
}

export function ghAuthOk() {
  return spawnSync('gh', ['auth', 'status'], { stdio: 'ignore' }).status === 0;
}

export function ghToken() {
  try {
    return execSync('gh auth token', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return ''; }
}

export function gh(args, { input, env } = {}) {
  const r = spawnSync('gh', args, {
    encoding: 'utf8',
    input,
    env: { ...process.env, ...env },
  });
  return r;
}

export function ghJson(args) {
  const r = gh(args);
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || 'gh failed').trim().slice(0, 2000));
  return JSON.parse(r.stdout || 'null');
}

export function ghAwExtOk() {
  return spawnSync('gh', ['aw', '--version'], { stdio: 'ignore' }).status === 0;
}

export function repoExists(slug) {
  return spawnSync('gh', ['repo', 'view', slug, '--json', 'name'], { stdio: 'ignore' }).status === 0;
}

// Ask gh for the JSON object, not --jq: --jq prints a bare string ("trunk")
// which JSON.parse rejects, so the old code silently fell back to 'main' and
// opened setup PRs against a non-existent base on master/trunk repos.
export function defaultBranch(slug, run = ghJson) {
  try {
    const ref = run(['repo', 'view', slug, '--json', 'defaultBranchRef'])?.defaultBranchRef;
    return ref?.name || 'main';
  } catch { return 'main'; }
}
