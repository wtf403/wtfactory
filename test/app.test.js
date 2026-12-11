import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { manifestDir, manifestInstallHint, installUrl } from '../lib/app.js';

test('the App manifest page ships with the package', () => {
  const dir = manifestDir();
  assert.ok(existsSync(join(dir, 'create-app.html')), 'create-app.html must exist next to the manifest');
  assert.ok(existsSync(join(dir, 'app-manifest.json')), 'app-manifest.json must exist next to the page');
});

test('manifestInstallHint points at a real file, not a target-repo path', () => {
  const hint = manifestInstallHint();
  const page = join(manifestDir(), 'create-app.html');
  assert.ok(hint.includes(page), 'hint must print the resolved shipped path');
  assert.ok(!/\.github\/agent-factory/.test(hint), 'hint must not point into the target repo');
});

test('installUrl is the App installation page', () => {
  assert.equal(installUrl('wtfactory'), 'https://github.com/apps/wtfactory/installations/new');
});

// The App manifest is a security boundary: APP_PRIVATE_KEY is a long-lived repo
// secret and every installation token inherits this grant set. Pin the exact
// permission map so a future edit cannot silently re-broaden it.
const MINIMAL_APP_PERMISSIONS = {
  actions: 'read',
  checks: 'read',
  contents: 'write',
  issues: 'write',
  metadata: 'read',
  organization_projects: 'write',
  pull_requests: 'write',
  repository_projects: 'write',
};

function readManifest() {
  return JSON.parse(readFileSync(join(manifestDir(), 'app-manifest.json'), 'utf8'));
}

test('the App manifest grants only the minimal permission set', () => {
  assert.deepEqual(readManifest().default_permissions, MINIMAL_APP_PERMISSIONS);
});

test('the App manifest never grants secrets, variables or environments write', () => {
  const perms = readManifest().default_permissions;
  for (const p of ['secrets', 'variables', 'environments']) {
    assert.equal(perms[p], undefined, `${p} must not be granted`);
  }
});

test('the repo copy of the App manifest matches the shipped template', () => {
  const repoCopy = join(manifestDir(), '..', '..', '.github', 'agent-factory', 'app-manifest.json');
  assert.equal(readFileSync(repoCopy, 'utf8'), readFileSync(join(manifestDir(), 'app-manifest.json'), 'utf8'));
});

// create-github-app-token scopes the minted token to exactly the permission-*
// inputs it is given. A permission the workflow requests but the App does not
// grant makes token minting fail (or silently narrows the token), so the
// compiled lock and the manifest must not drift.
function readLockAppTokenPermissions() {
  const lockPath = join(manifestDir(), '..', '..', '.github', 'workflows', 'factory.lock.yml');
  const lock = readFileSync(lockPath, 'utf8');
  const requested = new Map();
  for (const match of lock.matchAll(/^\s+permission-([a-z-]+):\s*(read|write)\s*$/gm)) {
    const scope = match[1].replaceAll('-', '_');
    // A scope can be requested by both token steps; write wins over read.
    if (requested.get(scope) !== 'write') requested.set(scope, match[2]);
  }
  return requested;
}

test('every App-token permission in the compiled workflow is granted by the manifest', () => {
  const granted = readManifest().default_permissions;
  const requested = readLockAppTokenPermissions();
  assert.ok(requested.size > 0, 'expected permission-* inputs on create-github-app-token in the lock');
  for (const [scope, level] of requested) {
    const grant = granted[scope];
    assert.ok(grant, `lock requests permission-${scope} but the App manifest does not grant "${scope}"`);
    if (level === 'write') {
      assert.equal(grant, 'write', `lock requests ${scope}: write but the manifest grants only ${grant}`);
    }
  }
});
