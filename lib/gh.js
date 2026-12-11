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
  return spawnSync('gh', ['auth', 'status'], { stdio: 'ignore', timeout: PROBE_TIMEOUT_MS }).status === 0;
}

export function ghToken() {
  try {
    return execSync('gh auth token', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: PROBE_TIMEOUT_MS }).trim();
  } catch { return ''; }
}

// A gh call that never returns (unresponsive GitHub, a credential prompt on a
// non-TTY stdin) must not hang the installer forever. spawnSync kills the child
// and sets result.error.code = 'ETIMEDOUT'; turn that into a readable stderr.
export const GH_TIMEOUT_MS = 60_000;
const PROBE_TIMEOUT_MS = 30_000;

export function timedOut(r) {
  return Boolean(r?.error && r.error.code === 'ETIMEDOUT');
}

export function gh(args, { input, env, timeout = GH_TIMEOUT_MS } = {}) {
  const r = spawnSync('gh', args, {
    encoding: 'utf8',
    input,
    timeout,
    // Never wait on interactive prompts or update checks in a CLI subprocess.
    env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', ...env },
  });
  if (timedOut(r)) {
    r.stderr = `gh ${args.slice(0, 2).join(' ')} timed out after ${timeout} ms `
      + '(GitHub or a credential prompt did not respond)\n' + (r.stderr || '');
  }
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
  const r = gh(['repo', 'view', slug, '--json', 'name']);
  if (r.status === 0) return true;
  const text = `${r.stderr || ''}${r.stdout || ''}`.trim();
  // Only a real "not found" answers false: an auth or network failure must
  // surface as an error, not as "create the repository first".
  if (/not found|404|could not resolve/i.test(text)) return false;
  throw new Error(`Could not check ${slug}: ${text.slice(0, 500) || `gh exited ${r.status}`}`);
}

/**
 * Scopes carried by the current gh token, read from the X-OAuth-Scopes header
 * (`gh api -i user`). Returns null when the header is absent (a GitHub App
 * token or a fine-grained PAT), which means "unknown", never "no scopes":
 * callers must not block on a token type whose scopes cannot be read.
 */
export function authScopes(run = gh) {
  const r = run(['api', '-i', 'user']);
  if (!r || r.status !== 0) return null;
  const line = String(r.stdout || '').split(/\r?\n/).find((l) => /^x-oauth-scopes:/i.test(l));
  if (!line) return null;
  return line.slice(line.indexOf(':') + 1).split(',').map((scope) => scope.trim()).filter(Boolean);
}

/** Required scopes the token does not carry. Unknown scopes never block. */
export function missingScopes(required, present) {
  if (!present) return [];
  const have = new Set(present);
  return required.filter((scope) => !have.has(scope));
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
