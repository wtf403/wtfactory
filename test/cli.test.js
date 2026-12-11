import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const bin = fileURLToPath(new URL('../bin/wtfactory.js', import.meta.url));

function run(args) {
  return spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8' });
}

test('arc --help is a real help path (regression: I-18)', () => {
  const r = run(['arc', '--help']);
  assert.equal(r.status, 0);
  assert.match(r.stderr, /--org ORG/);
  assert.match(r.stderr, /--container-mode/);
});

test('arc without --org still fails with usage', () => {
  const r = run(['arc']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Usage/);
});
