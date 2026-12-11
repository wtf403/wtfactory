import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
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
