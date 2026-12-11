import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, delimiter } from 'node:path';
import { defaultBranch, have, gh, ghJson, ghAuthOk, ghToken, ghAwExtOk, repoExists, timedOut, authScopes, missingScopes } from '../lib/gh.js';
import { installFakeGh } from './helpers/fake-gh.js';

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

test('gh() forwards env and stdin to the real gh process', (t) => {
  const fake = installFakeGh();
  t.after(() => fake.restore());

  const env = gh(['echoenv', 'WT_FAKE_VAR'], { env: { WT_FAKE_VAR: 'hello' } });
  assert.equal(env.status, 0);
  assert.equal(env.stdout.trim(), 'hello');

  const piped = gh(['stdin'], { input: 'piped-input' });
  assert.equal(piped.status, 0);
  assert.equal(piped.stdout, 'piped-input');

  assert.deepEqual(fake.calls(), [['echoenv', 'WT_FAKE_VAR'], ['stdin']]);
});

test('ghJson parses stdout and throws the stderr text on failure', (t) => {
  const fake = installFakeGh({ graphqlJson: { data: { ok: true } } });
  t.after(() => fake.restore());

  assert.deepEqual(ghJson(['api', 'graphql']), { data: { ok: true } });

  fake.setConfig({ graphqlFail: true, graphqlError: 'boom from gh' });
  assert.throws(() => ghJson(['api', 'graphql']), /boom from gh/);
});

test('ghJson parses empty stdout as null, matching JSON.parse("null")', (t) => {
  const fake = installFakeGh();
  t.after(() => fake.restore());
  assert.equal(ghJson(['empty']), null);
});

test('ghAuthOk, ghAwExtOk and repoExists follow the gh exit status', (t) => {
  const fake = installFakeGh({ authStatus: 0, awStatus: 0 });
  t.after(() => fake.restore());

  assert.equal(ghAuthOk(), true);
  assert.equal(ghAwExtOk(), true);
  assert.equal(repoExists('o/r'), true);

  fake.setConfig({ authStatus: 1, awStatus: 1, repoViewFail: true });
  assert.equal(ghAuthOk(), false);
  assert.equal(ghAwExtOk(), false);
  assert.equal(repoExists('o/r'), false);
});

test('ghToken trims the token and returns "" when gh fails', (t) => {
  const fake = installFakeGh({ token: '  tok-abc  ' });
  t.after(() => fake.restore());

  assert.equal(ghToken(), 'tok-abc');

  fake.setConfig({ tokenFail: true });
  assert.equal(ghToken(), '');
});

test('defaultBranch reads the branch through the real gh JSON call', (t) => {
  const fake = installFakeGh({ defaultBranch: 'trunk' });
  t.after(() => fake.restore());

  assert.equal(defaultBranch('o/r'), 'trunk');
  assert.deepEqual(fake.calls()[0], ['repo', 'view', 'o/r', '--json', 'defaultBranchRef']);
});

test('authScopes reads X-OAuth-Scopes and a missing header is unknown, not empty (T-041)', (t) => {
  const fake = installFakeGh({ oauthScopes: 'repo, workflow, project' });
  t.after(() => fake.restore());

  assert.deepEqual(authScopes(), ['repo', 'workflow', 'project']);
  assert.deepEqual(fake.calls()[0], ['api', '-i', 'user']);
  assert.deepEqual(missingScopes(['repo', 'project'], authScopes()), []);
  assert.deepEqual(missingScopes(['repo', 'gist'], authScopes()), ['gist']);

  // App token / fine-grained PAT: no header means "cannot tell", never "none".
  fake.setConfig({ oauthScopes: null });
  assert.equal(authScopes(), null);
  assert.deepEqual(missingScopes(['project'], authScopes()), []);

  // A failed call is also unknown, not an empty scope list.
  fake.setConfig({ apiHeadersFail: true });
  assert.equal(authScopes(), null);
});

test('repoExists distinguishes a missing repo from an auth/network failure (T-044)', (t) => {
  const fake = installFakeGh();
  t.after(() => fake.restore());

  assert.equal(repoExists('o/r'), true);

  // A real 404 is the only case that means "create the repository first".
  fake.setConfig({ repoViewFail: true, repoViewError: 'HTTP 404: Not Found (repository)' });
  assert.equal(repoExists('o/r'), false);

  // Bad credentials, a timeout or a network error must not masquerade as 404.
  fake.setConfig({ repoViewFail: true, repoViewError: 'HTTP 401: Bad credentials (gh auth login)' });
  assert.throws(() => repoExists('o/r'), /Could not check o\/r: HTTP 401/);
});

// A hung gh (unresponsive GitHub, credential prompt on a non-TTY) must be
// killed at the deadline and surface a readable error, not block forever.
function withFakeGhScript(script, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-gh-'));
  const oldPath = process.env.PATH;
  try {
    writeFileSync(join(dir, 'gh'), script);
    chmodSync(join(dir, 'gh'), 0o755);
    process.env.PATH = `${dir}${delimiter}${oldPath}`;
    return fn();
  } finally {
    process.env.PATH = oldPath;
    rmSync(dir, { recursive: true, force: true });
  }
}

test('gh() kills a hung process and reports a clear timeout (T-019)', () => {
  withFakeGhScript('#!/bin/sh\nsleep 5\n', () => {
    const started = Date.now();
    const r = gh(['api', 'user'], { timeout: 300 });
    assert.ok(Date.now() - started < 3000, 'returns at the deadline, not when gh finishes');
    assert.equal(timedOut(r), true);
    assert.match(r.stderr, /gh api user timed out after 300 ms/);
  });
});

test('gh() disables interactive prompts and update checks (T-019)', () => {
  withFakeGhScript('#!/bin/sh\nprintf "%s %s" "$GH_PROMPT_DISABLED" "$GH_NO_UPDATE_NOTIFIER"\n', () => {
    const r = gh(['version']);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '1 1');
  });
});
