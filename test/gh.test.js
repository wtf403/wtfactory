import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultBranch, have } from '../lib/gh.js';

test('have() finds real executables and rejects missing ones (regression: I-1)', () => {
  // PATH-based lookup, no shell builtin: works on Linux and macOS.
  assert.equal(have('node'), true);
  assert.equal(have(process.execPath), true);
  assert.equal(have('definitely-not-a-binary-xyz'), false);
  assert.equal(have(''), false);
});

test('defaultBranch returns the real default branch, not main (regression: I-3)', () => {
  const calls = [];
  const run = (args) => {
    calls.push(args);
    // Exactly what `gh repo view --json defaultBranchRef` prints (parsed).
    return { defaultBranchRef: { name: 'trunk' } };
  };
  assert.equal(defaultBranch('cli/cli', run), 'trunk');
  assert.deepEqual(calls[0], ['repo', 'view', 'cli/cli', '--json', 'defaultBranchRef']);
  assert.ok(!calls[0].includes('--jq'), '--jq output is not JSON and must not be fed to ghJson');
});

test('defaultBranch handles master and main repos', () => {
  const run = (name) => () => ({ defaultBranchRef: { name } });
  assert.equal(defaultBranch('o/r', run('master')), 'master');
  assert.equal(defaultBranch('o/r', run('main')), 'main');
});

test('defaultBranch falls back to main when gh fails', () => {
  const run = () => { throw new Error('gh: not authenticated'); };
  assert.equal(defaultBranch('o/r', run), 'main');
});

test('defaultBranch falls back to main when the ref is missing', () => {
  assert.equal(defaultBranch('o/r', () => ({ defaultBranchRef: null })), 'main');
  assert.equal(defaultBranch('o/r', () => null), 'main');
});
