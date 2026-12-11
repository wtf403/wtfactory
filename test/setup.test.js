import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prUrlFrom, openSetupPr } from '../lib/setup.js';

const PR_URL = 'https://github.com/o/r/pull/42';

test('prUrlFrom reads the plain-text URL gh pr create prints', () => {
  assert.equal(prUrlFrom(`${PR_URL}\n`), PR_URL);
});

test('prUrlFrom tolerates progress lines before the URL', () => {
  assert.equal(prUrlFrom(`Warning: 3 uncommitted changes\n${PR_URL}\n`), PR_URL);
});

test('prUrlFrom rejects output with no PR URL', () => {
  assert.throws(() => prUrlFrom('not a url'), /did not print a PR URL/);
});

test('openSetupPr treats gh output as text (regression: I-2)', () => {
  const calls = [];
  const run = (args) => {
    calls.push(args);
    // Exactly what `gh pr create` does: plain text, no --json.
    return { status: 0, stdout: `${PR_URL}\n`, stderr: '' };
  };
  const url = openSetupPr({ repo: 'o/r', branch: 'factory/setup', base: 'main', boardUrl: 'https://b', run });
  assert.equal(url, PR_URL);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(0, 3), ['pr', 'create', '--repo']);
  assert.ok(!calls[0].includes('--json'), 'gh pr create has no --json flag');
});

test('openSetupPr surfaces a gh failure with stderr', () => {
  const run = () => ({ status: 1, stdout: '', stderr: 'a pull request for branch already exists' });
  assert.throws(
    () => openSetupPr({ repo: 'o/r', branch: 'b', base: 'main', boardUrl: 'https://b', run }),
    /already exists/,
  );
});
