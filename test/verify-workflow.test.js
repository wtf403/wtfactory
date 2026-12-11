// The verifier is a gate, so the gate itself must not be supplied by the pull
// request it judges: factory-verify.yml bootstraps verifier.mjs (and the
// board-sync.mjs helpers it imports) from the base commit. These tests execute
// the workflow's own run script against a git fixture whose "pull request"
// replaces the verifier with an always-green one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

const WORKFLOW = new URL('../.github/workflows/factory-verify.yml', import.meta.url);

/** The shell script of the verification step in factory-verify.yml, dedented. */
export function verifyStepScript() {
  const lines = readFileSync(WORKFLOW, 'utf8').split('\n');
  const at = lines.findIndex((l) => /- name: independent verification/.test(l));
  assert.ok(at >= 0, 'factory-verify.yml must keep its independent verification step');
  let i = at + 1;
  while (i < lines.length && !/^\s+run: \|\s*$/.test(lines[i])) i++;
  assert.ok(i < lines.length, 'the verification step must run a script');
  const body = [];
  for (i += 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') { body.push(''); continue; }
    if (line.match(/^ */)[0].length < 10) break;
    body.push(line);
  }
  const indent = Math.min(...body.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length));
  return body.map((l) => l.slice(indent)).join('\n');
}

/**
 * A throwaway git repository. The base commit optionally carries the verifier;
 * the second commit is the pull request, which replaces it with one that always
 * exits 0 (a PR that neuters the check that judges it).
 */
function fixture(t, { baseHasVerifier = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'verify-workflow-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: 'fixture', GIT_AUTHOR_EMAIL: 'fixture@example.com',
    GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'fixture@example.com',
  };
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env }).trim();
  const write = (rel, content) => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), content);
  };
  git('init', '-q', '-b', 'main');
  if (baseHasVerifier) write('.github/factory/verifier.mjs', "console.log('BASE VERIFIER');\nprocess.exit(1);\n");
  write('.github/factory/board-sync.mjs', 'export const marker = "base";\n');
  git('add', '-A');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  write('.github/factory/verifier.mjs', "console.log('PR VERIFIER');\nprocess.exit(0);\n");
  git('add', '-A');
  git('commit', '-qm', 'neutered verifier');
  return { dir, base, env };
}

/** Run the workflow's step script in the fixture with a scripted fake gh. */
function runStep(f, { baseSha = '', ghOut = '' } = {}) {
  const bin = join(f.dir, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\necho '${ghOut}'\n`);
  chmodSync(join(bin, 'gh'), 0o755);
  return spawnSync('bash', ['-c', verifyStepScript()], {
    cwd: f.dir,
    encoding: 'utf8',
    env: {
      ...f.env,
      PATH: `${bin}${delimiter}${process.env.PATH}`,
      BASE_SHA: baseSha,
      PR_NUMBER: '7',
      REPO: 'acme/demo',
    },
  });
}

test('the verify workflow runs the base verifier, never the pull request copy', () => {
  const script = verifyStepScript();
  assert.match(script, /git show "\$base:\.github\/factory\/\$f"/, 'the base commit is the source');
  assert.match(script, /node \.factory-verify\/verifier\.mjs/, 'the restored copy is what runs');
  assert.doesNotMatch(script, /node \.github\/factory\/verifier\.mjs/, 'the checkout copy must never run');
});

test('a PR that neuters the verifier cannot pass its own check (base sha from the event)', (t) => {
  const f = fixture(t);
  const r = runStep(f, { baseSha: f.base });
  assert.equal(r.status, 1, `the base verifier must decide the outcome:\n${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /BASE VERIFIER/);
  assert.doesNotMatch(r.stdout, /PR VERIFIER/);
  assert.equal(readFileSync(join(f.dir, '.factory-verify/verifier.mjs'), 'utf8'), "console.log('BASE VERIFIER');\nprocess.exit(1);\n");
});

test('a dispatched run resolves the base commit through gh before verifying', (t) => {
  const f = fixture(t);
  const r = runStep(f, { baseSha: '', ghOut: f.base });
  assert.equal(r.status, 1, `the base verifier must decide the outcome:\n${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /BASE VERIFIER/);
  assert.doesNotMatch(r.stdout, /PR VERIFIER/);
});

test('a base commit without a verifier fails closed instead of running the PR copy', (t) => {
  const f = fixture(t, { baseHasVerifier: false });
  const r = runStep(f, { baseSha: f.base });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /cannot verify independently/);
  assert.doesNotMatch(r.stdout, /PR VERIFIER/);
});
