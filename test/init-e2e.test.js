// End-to-end test of the non-dry `wtfactory init` path (FACTORY_GOAL acceptance
// #2: "the non-dry path is verified as far as is possible without live
// credentials"). A fake `gh` on PATH answers the installer's API calls and a
// real bare git repository stands in for the remote, so the whole install runs
// as one program: preflight -> setup branch/commit/push -> setup PR -> admission
// label -> vars/secrets -> runner runbook.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installFakeGh } from './helpers/fake-install-gh.js';

// Node 18 has no import.meta.dirname; resolve from the module URL.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'bin', 'wtfactory.js');
const BOARD = 'https://github.com/users/acme/projects/1';
const GW = 'https://gateway.example.com';

function git(args, cwd) {
  return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8' });
}

// A bare remote with one commit on main, so cloning and pushing behave like GitHub.
function makeRemote(dir) {
  const bare = join(dir, 'remote.git');
  const seed = join(dir, 'seed');
  execFileSync('git', ['init', '--bare', '-b', 'main', bare], { stdio: 'ignore' });
  mkdirSync(seed);
  git(['init', '-b', 'main'], seed);
  execFileSync('git', ['remote', 'add', 'origin', bare], { cwd: seed });
  execFileSync('sh', ['-c', 'printf "# demo\\n" > README.md && git add -A && git -c user.name=t -c user.email=t@example.com commit -m init && git push -u origin main'], { cwd: seed, stdio: 'ignore' });
  return bare;
}

test('init runs end to end against a fake gh and ships the setup PR', { timeout: 120000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-init-'));
  const remote = makeRemote(dir);
  const binDir = join(dir, 'bin');
  mkdirSync(binDir);
  installFakeGh(binDir);
  const log = join(dir, 'gh.log');
  const cwd = join(dir, 'cwd');
  mkdirSync(cwd);

  const r = spawnSync(process.execPath, [CLI, 'init', 'acme/demo', '--yes', '--no-app',
    '--board-url', BOARD, '--pi-base', GW], {
    cwd,
    encoding: 'utf8',
    timeout: 110000,
    env: {
      ...process.env,
      PATH: `${binDir}${delimiter}${process.env.PATH}`,
      FAKE_GH_LOG: log,
      FAKE_REMOTE: remote,
      PI_API_KEY: 'sk-test-not-a-real-key',
      // Keep git from reading the developer's global config.
      HOME: dir,
      GIT_CONFIG_NOSYSTEM: '1',
    },
  });

  assert.equal(r.status, 0, `init failed:\n${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /Setup PR: https:\/\/github\.com\/acme\/demo\/pull\/1/);
  // The scale set is shipped in the setup PR, never written into the cwd.
  assert.equal(existsSync(join(cwd, 'arc-scaleset.yaml')), false);

  // Inspect what the setup branch actually committed.
  const inspect = join(dir, 'inspect');
  execFileSync('git', ['clone', '-b', 'factory/setup', remote, inspect], { stdio: 'ignore' });
  const read = (p) => readFileSync(join(inspect, p), 'utf8');
  const workflow = read('.github/workflows/factory.md');
  // The egress allowlist carries the bare gateway host, the board URL is verbatim.
  assert.ok(workflow.includes('gateway.example.com'), 'gateway host in the egress allowlist');
  assert.ok(workflow.includes(BOARD), 'board URL in the workflow');
  assert.match(read('arc-scaleset.yaml'), /githubConfigUrl: "https:\/\/github\.com\/acme\/demo"/);
  assert.ok(existsSync(join(inspect, '.github/factory/chat-session.mjs')));
  assert.ok(existsSync(join(inspect, '.github/factory/board-sync.mjs')));
  assert.ok(existsSync(join(inspect, '.github/factory-policy.yml')));
  // The compiled action lock is staged with the setup commit (regression: P2-2).
  assert.ok(existsSync(join(inspect, '.github/workflows/factory.lock.yml')));

  // Every gh call the install depends on was made, with the right values.
  const calls = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const has = (...prefix) => calls.some((c) => prefix.every((p, i) => c[i] === p));
  assert.ok(has('pr', 'create', '--repo', 'acme/demo', '--head', 'factory/setup', '--base', 'main'), 'setup PR targets the default branch');
  assert.ok(calls.some((c) => c[0] === 'variable' && c[1] === 'set' && c[2] === 'PI_PROVIDER_BASE_URL' && c.includes(GW)), 'gateway variable set');
  assert.ok(calls.some((c) => c[0] === 'variable' && c[1] === 'set' && c[2] === 'PROJECT_URL' && c.includes(BOARD)), 'board variable set');
  assert.ok(has('secret', 'set', 'OPENAI_API_KEY', '--repo', 'acme/demo'), 'model key stored as a secret');
  assert.ok(has('label', 'create', 'factory', '--repo', 'acme/demo'), 'admission label created');
  // No file was left behind in the working directory.
  assert.deepEqual(readdirSync(cwd), []);
});

test('a re-run after the setup PR was merged is a no-op, not a git error (T-088)', { timeout: 120000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-merged-'));
  const remote = makeRemote(dir);
  const binDir = join(dir, 'bin');
  mkdirSync(binDir);
  installFakeGh(binDir);
  const log = join(dir, 'gh.log');
  const cwd = join(dir, 'cwd');
  mkdirSync(cwd);
  const env = {
    ...process.env,
    PATH: `${binDir}${delimiter}${process.env.PATH}`,
    FAKE_GH_LOG: log,
    FAKE_REMOTE: remote,
    PI_API_KEY: '«redacted:sk-…»',
    HOME: dir,
    GIT_CONFIG_NOSYSTEM: '1',
  };
  const run = () => spawnSync(process.execPath, [CLI, 'init', 'acme/demo', '--yes', '--no-app',
    '--board-url', BOARD, '--pi-base', GW], { cwd, encoding: 'utf8', timeout: 110000, env });

  const first = run();
  assert.equal(first.status, 0, `first init failed:\n${first.stdout}\n${first.stderr}`);

  // Merge the setup PR into main, as a maintainer would.
  const work = join(dir, 'work');
  execFileSync('git', ['clone', remote, work], { stdio: 'ignore' });
  git(['merge', '--no-edit', 'origin/factory/setup'], work);
  git(['push', 'origin', 'main'], work);

  const second = run();
  assert.equal(second.status, 0, `re-run after the merge must succeed:\n${second.stdout}\n${second.stderr}`);
  assert.match(second.stdout, /Already installed: acme\/demo has the factory files/);
  assert.doesNotMatch(second.stderr + second.stdout, /nothing to commit/);
  assert.match(second.stdout, /Setup:\s+already installed \(no PR needed\)/);
  const calls = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(calls.filter((c) => c[0] === 'pr' && c[1] === 'create').length, 1, 'the merged PR is not re-created');
  assert.deepEqual(readdirSync(cwd), []);
});

test('a second init updates the setup PR instead of failing or duplicating it (regression: I-6)', { timeout: 120000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-rerun-'));
  const remote = makeRemote(dir);
  const binDir = join(dir, 'bin');
  mkdirSync(binDir);
  installFakeGh(binDir);
  const log = join(dir, 'gh.log');
  const prState = join(dir, 'gh.pr');
  const cwd = join(dir, 'cwd');
  mkdirSync(cwd);
  // Fixed, distinct commit dates so the two runs' commits differ by
  // construction instead of by wall-clock luck.
  const run = (date) => spawnSync(process.execPath, [CLI, 'init', 'acme/demo', '--yes', '--no-app',
    '--board-url', BOARD, '--pi-base', GW], {
    cwd,
    encoding: 'utf8',
    timeout: 110000,
    env: {
      ...process.env,
      PATH: `${binDir}${delimiter}${process.env.PATH}`,
      FAKE_GH_LOG: log,
      FAKE_GH_STATE: prState,
      FAKE_REMOTE: remote,
      PI_API_KEY: '«redacted:sk-…»',
      HOME: dir,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
    },
  });

  const first = run('2026-01-01T00:00:00Z');
  assert.equal(first.status, 0, `first init failed:\n${first.stdout}\n${first.stderr}`);
  assert.match(first.stdout, /Setup PR: https:\/\/github\.com\/acme\/demo\/pull\/1/);
  const branchAfterFirst = git(['ls-remote', remote, 'refs/heads/factory/setup'], dir).trim();

  const second = run('2026-01-02T00:00:00Z');
  assert.equal(second.status, 0, `second init failed:\n${second.stdout}\n${second.stderr}`);
  // The existing PR is reused, not re-created.
  assert.match(second.stdout, /Setup PR updated: https:\/\/github\.com\/acme\/demo\/pull\/1/);
  const calls = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(calls.filter((c) => c[0] === 'pr' && c[1] === 'create').length, 1, 'pr create ran exactly once');
  // The generated setup branch is replaced by the second run.
  const branchAfterSecond = git(['ls-remote', remote, 'refs/heads/factory/setup'], dir).trim();
  assert.notEqual(branchAfterSecond, branchAfterFirst, 'setup branch replaced');
  assert.notEqual(branchAfterSecond, '', 'setup branch still exists');
  // Neither run left a file behind in the working directory.
  assert.deepEqual(readdirSync(cwd), []);
});

