import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { manifestDir, manifestInstallHint, installUrl, checkAppSlug, exchangeManifestCode, manifestCodeFrom, validateAppKey } from '../lib/app.js';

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

// The manifest code is the App's whole credential: exchanging it is what
// removes the manual PEM paste (github-layer P1-5).
test('exchangeManifestCode posts the code and returns the App credentials', () => {
  const calls = [];
  const run = (args) => {
    calls.push(args);
    return { id: 123, slug: 'my-app', pem: 'PEM', webhook_secret: 'whsec', client_id: 'Iv1.abc' };
  };
  const conv = exchangeManifestCode('abc123', run);
  assert.deepEqual(calls[0], ['api', '--method', 'POST', 'app-manifests/abc123/conversions']);
  assert.deepEqual(conv, { id: '123', slug: 'my-app', pem: 'PEM', webhookSecret: 'whsec', clientId: 'Iv1.abc' });
});

test('exchangeManifestCode rejects an invalid code without calling gh', () => {
  let called = false;
  assert.throws(() => exchangeManifestCode("x'; rm -rf /", () => { called = true; }), /Invalid manifest code/);
  assert.equal(called, false);
  assert.equal(manifestCodeFrom('  abc123 '), 'abc123');
  assert.equal(manifestCodeFrom('a/b'), undefined);
});

test('validateAppKey accepts a real RSA key and rejects anything else', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  assert.equal(validateAppKey(privateKey.export({ type: 'pkcs1', format: 'pem' })), true);
  assert.equal(validateAppKey('not a key'), false);
  assert.equal(validateAppKey(''), false);
});

test('the manifest page inlines the manifest so it works from file://', () => {
  const html = readFileSync(join(manifestDir(), 'create-app.html'), 'utf8');
  assert.ok(!/fetch\s*\(/.test(html), 'must not fetch(): file:// blocks it');
  const m = html.match(/<script type="application\/json" id="app-manifest">([\s\S]*?)<\/script>/);
  assert.ok(m, 'inline manifest script block must exist');
  assert.deepEqual(JSON.parse(m[1]), JSON.parse(readFileSync(join(manifestDir(), 'app-manifest.json'), 'utf8')));
});

// The default slug belongs to the maintainer. Opening its install page as
// another user would install someone else's App, so the slug is checked first.
function fakeGh(run) {
  return (args) => run(args);
}

test('checkAppSlug accepts a slug owned by the authenticated user', () => {
  const run = fakeGh((args) => {
    if (args[1] === 'user') return { login: 'alice' };
    if (args[1] === 'apps/alice-factory') return { owner: { login: 'alice' } };
    throw new Error('unexpected ' + args.join(' '));
  });
  assert.deepEqual(checkAppSlug('alice-factory', run), { ok: true, owner: 'alice', user: 'alice' });
});

test('checkAppSlug refuses a slug owned by someone else', () => {
  const run = fakeGh((args) => {
    if (args[1] === 'user') return { login: 'alice' };
    return { owner: { login: 'wtf403' } };
  });
  const res = checkAppSlug('wtfactory', run);
  assert.equal(res.ok, false);
  assert.match(res.error, /belongs to wtf403, not alice/);
});

test('checkAppSlug explains a missing App slug', () => {
  const run = fakeGh(() => { throw new Error('HTTP 404: Not Found'); });
  const res = checkAppSlug('nope', run);
  assert.equal(res.ok, false);
  assert.match(res.error, /does not exist/);
});

test('checkAppSlug refuses when gh is not signed in', () => {
  const run = fakeGh((args) => {
    if (args[1] === 'user') throw new Error('not logged in');
    return { owner: { login: 'alice' } };
  });
  const res = checkAppSlug('alice-factory', run);
  assert.equal(res.ok, false);
  assert.match(res.error, /gh user/);
});

test('checkAppSlug rejects an invalid slug without calling gh', () => {
  let called = false;
  const res = checkAppSlug("x'; rm -rf /", () => { called = true; });
  assert.equal(res.ok, false);
  assert.equal(called, false);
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
