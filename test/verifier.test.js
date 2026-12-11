// The independent verifier: the hidden oracle is the part that matters, so it
// is tested against a real git fixture (a pull request that edits the tests it
// is judged by, and weakens the test command), not only as pure functions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  VERDICT_MARKER,
  isTestFile,
  parseAcceptanceCriteria,
  acceptanceReport,
  testFileDiff,
  oraclePlan,
  prepareOracle,
  cleanupOracle,
  runOracle,
  verdict,
  renderArtifact,
  prInfoFromPayload,
  loadPr,
  listPrFiles,
  linkedIssue,
  upsertComment,
  main,
} from '../.github/factory/verifier.mjs';

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'fixture',
  GIT_AUTHOR_EMAIL: 'fixture@example.com',
  GIT_COMMITTER_NAME: 'fixture',
  GIT_COMMITTER_EMAIL: 'fixture@example.com',
};

/** A throwaway git repository with a base commit. */
function fixtureRepo(t) {
  const dir = mkdtempSync(join(tmpdir(), 'verifier-fixture-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env: GIT_ENV });
  const write = (rel, content) => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), content);
  };
  git('init', '-q', '-b', 'main');
  // type: module matters: Node 18 has no ESM syntax detection, so an ESM test
  // file in a CommonJS package fails there for a reason unrelated to the oracle.
  write('package.json', `${JSON.stringify({ name: 'fixture', private: true, type: 'module', scripts: { test: 'node --test test/*.test.js' } }, null, 2)}\n`);
  write('lib/math.js', 'export const add = (a, b) => a + b;\n');
  write('test/math.test.js', "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { add } from '../lib/math.js';\ntest('adds', () => assert.equal(add(1, 2), 3));\n");
  git('add', '-A');
  git('commit', '-qm', 'base');
  return { dir, git, write };
}

/** A temp workspace path (the worktree must not pre-exist as a non-empty dir). */
function workspace(t) {
  const parent = mkdtempSync(join(tmpdir(), 'verifier-oracle-'));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  return join(parent, 'wt');
}

test('isTestFile recognizes the test harness and not production code', () => {
  assert.equal(isTestFile('test/math.test.js'), true);
  assert.equal(isTestFile('test/helpers/fake-gh.js'), true);
  assert.equal(isTestFile('src/__tests__/app.tsx'), true);
  assert.equal(isTestFile('lib/math.test.mjs'), true);
  assert.equal(isTestFile('lib/math.js'), false);
  assert.equal(isTestFile('docs/testing.md'), false);
});

test('parseAcceptanceCriteria reads the Acceptance section only', () => {
  const body = [
    '## Why',
    '- [ ] not acceptance',
    '## Acceptance',
    '- [ ] the CLI prints the version',
    '- [x] doctor is green',
    '### Notes',
    '- [ ] never picked up',
  ].join('\n');
  assert.deepEqual(parseAcceptanceCriteria(body), [
    { text: 'the CLI prints the version', checked: false },
    { text: 'doctor is green', checked: true },
  ]);
  assert.deepEqual(parseAcceptanceCriteria('- [ ] fallback when no section'), [{ text: 'fallback when no section', checked: false }]);
  assert.deepEqual(parseAcceptanceCriteria('prose only'), []);
});

test('acceptanceReport maps AC references, verified and unverified', () => {
  const criteria = parseAcceptanceCriteria('## Acceptance\n- [ ] alpha works\n- [ ] beta works\n- [ ] gamma works');
  const report = acceptanceReport(criteria, ['AC1: verified (npm test)', 'AC2: unverified, needs a live board', 'gamma works'].join('\n'));
  assert.deepEqual(report.items.map((i) => i.status), ['verified', 'unverified', 'referenced']);
  assert.deepEqual(report.verified.map((i) => i.index), [1]);
  assert.deepEqual(report.unverified.map((i) => i.index), [2]);
  assert.deepEqual(report.missing, []);
  assert.equal(acceptanceReport(criteria, '').missing.length, 3);
});

test('testFileDiff flags weakening, not strengthening', () => {
  const files = [
    { filename: 'test/a.test.js', status: 'modified', patch: ['@@ -1,3 +1,2 @@', '-assert.equal(a, 1);', '-assert.equal(b, 2);', '+assert.equal(a + b, 3);'].join('\n') },
    { filename: 'test/b.test.js', status: 'modified', patch: ['@@ -1,1 +1,3 @@', '+test("x", () => {});', '+assert.ok(true);', '-assert.ok(false);'].join('\n') },
    { filename: 'test/c.test.js', status: 'removed' },
    { filename: 'test/d.test.js', status: 'modified' },
    { filename: 'lib/app.js', status: 'modified', patch: '@@ -1 +1 @@\n-let x;\n+const x = 1;' },
  ];
  const diff = testFileDiff(files);
  assert.deepEqual(diff.weakened.map((w) => w.file), ['test/a.test.js', 'test/c.test.js', 'test/d.test.js']);
  assert.match(diff.weakened[0].reason, /-2 checks \+1/);
  assert.equal(diff.weakened[1].reason, 'test file deleted');
  assert.equal(diff.weakened[2].reason, 'diff unavailable', 'an unreadable diff fails closed');
  assert.deepEqual(diff.codeFiles, ['lib/app.js']);
  assert.equal(diff.addedTests, 1);
  assert.equal(diff.testFiles.length, 4);
});

test('oraclePlan restores the base harness and drops PR-only test files', () => {
  const plan = oraclePlan({
    base: ['test/a.test.js', 'test/helpers/h.js', 'lib/math.js'],
    head: ['test/a.test.js', 'test/new.test.js', 'lib/math.js'],
  });
  assert.deepEqual(plan.restore, ['test/a.test.js', 'test/helpers/h.js']);
  assert.deepEqual(plan.remove, ['test/new.test.js']);
  assert.deepEqual(oraclePlan({ base: ['tests/x.js'], head: [], testPaths: ['tests'] }).restore, ['tests/x.js']);
});

test('oraclePlan finds the harness in every layout isTestFile knows, not just test/', () => {
  // Regression: the default was ['test'], so a repo using tests/, __tests__/ or
  // co-located *.test.js got restore: [] and the oracle ran the PR's own tests.
  const plan = oraclePlan({
    base: ['tests/a.test.js', '__tests__/b.js', 'src/c.test.js', 'src/c.js', 'test/d.test.js'],
    head: ['tests/a.test.js', 'tests/new.test.js', 'src/c.test.js', 'src/c.js'],
  });
  assert.deepEqual(plan.restore, ['__tests__/b.js', 'src/c.test.js', 'test/d.test.js', 'tests/a.test.js']);
  assert.deepEqual(plan.remove, ['tests/new.test.js']);
});

test('the oracle runs the base suite against the PR code, even when the PR edits both the code and its tests', (t) => {
  const repo = fixtureRepo(t);
  repo.git('checkout', '-q', '-b', 'pr');
  repo.write('lib/math.js', 'export const add = (a, b) => a - b;\n');
  // The PR "fixes" the test to match its broken code and weakens the command.
  repo.write('test/math.test.js', "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { add } from '../lib/math.js';\ntest('adds', () => assert.equal(add(1, 2), -1));\n");
  repo.write('package.json', `${JSON.stringify({ name: 'fixture', private: true, type: 'module', scripts: { test: 'true' } }, null, 2)}\n`);
  repo.git('commit', '-qam', 'pr');
  const base = repo.git('rev-parse', 'main').trim();
  const dir = workspace(t);
  const prep = prepareOracle({ repo: repo.dir, base, head: 'HEAD', dir });
  t.after(() => cleanupOracle({ repo: repo.dir, dir }));
  assert.equal(prep.scripts.test, 'node --test test/*.test.js', 'the base test command is pinned, not the PR one');
  const oracle = runOracle({ dir });
  assert.notEqual(oracle.status, 0, `the base suite must fail against the changed code:\n${oracle.output}`);
  assert.match(oracle.output, /-1|3/);
});

test('the oracle passes an additive PR and removes its new tests from the oracle run', (t) => {
  const repo = fixtureRepo(t);
  repo.git('checkout', '-q', '-b', 'pr');
  repo.write('test/extra.test.js', "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('extra', () => assert.ok(true));\n");
  repo.git('add', '-A');
  repo.git('commit', '-qm', 'add a test');
  const base = repo.git('rev-parse', 'main').trim();
  const dir = workspace(t);
  const prep = prepareOracle({ repo: repo.dir, base, head: 'HEAD', dir });
  t.after(() => cleanupOracle({ repo: repo.dir, dir }));
  assert.deepEqual(prep.removed, ['test/extra.test.js']);
  assert.equal(runOracle({ dir }).status, 0);
});

test('verdict: the oracle and policy gate, weakening can be excused, acceptance is reported', () => {
  const ok = { status: 0, command: 'npm test', output: '' };
  const bad = { status: 1, command: 'npm test', output: 'boom' };
  const weakened = { testFiles: [{ file: 'test/a.test.js' }], weakened: [{ file: 'test/a.test.js', reason: '-2 checks +1' }], addedTests: 0, codeFiles: ['lib/a.js'] };
  const clean = { testFiles: [], weakened: [], addedTests: 0, codeFiles: [] };
  const acceptance = acceptanceReport(parseAcceptanceCriteria('## Acceptance\n- [ ] one\n- [ ] two'), 'AC1: verified');

  assert.equal(verdict({ oracle: ok, testDiff: clean, acceptance, policy: { required: false } }).pass, true);
  assert.equal(verdict({ oracle: bad, testDiff: clean, acceptance, policy: { required: false } }).pass, false);
  assert.equal(verdict({ oracle: ok, testDiff: weakened, acceptance, policy: { required: false } }).pass, false);
  const excusedOracle = verdict({ oracle: bad, testDiff: clean, acceptance: acceptanceReport([], ''), policy: { required: false }, body: 'oracle-exception: test/setup.test.js pins the old shipped file count' });
  assert.equal(excusedOracle.pass, true, 'a deliberate behaviour change can accept the oracle failure explicitly');
  assert.match(excusedOracle.warnings.join('\n'), /accepted: test\/setup\.test\.js/);
  const excused = verdict({ oracle: ok, testDiff: weakened, acceptance, policy: { required: false }, body: 'test-removal: table-driven rewrite' });
  assert.equal(excused.pass, true);
  assert.match(excused.warnings.join('\n'), /tests weakened.*accepted/);
  assert.equal(verdict({ oracle: ok, testDiff: clean, acceptance, policy: { required: true, reasons: ['protected path lib/auth/'] } }).pass, false);
  const noTrace = acceptanceReport(acceptance.criteria.map((text) => ({ text })), '');
  assert.equal(verdict({ oracle: ok, testDiff: clean, acceptance: noTrace, policy: { required: false } }).pass, false);
  assert.equal(verdict({ oracle: ok, testDiff: clean, acceptance: noTrace, policy: { required: false }, acceptanceGate: false }).pass, true);
  assert.match(verdict({ oracle: ok, testDiff: { ...clean, codeFiles: ['lib/a.js'] }, acceptance, policy: { required: false } }).warnings.join('\n'), /without a test change/);
});

test('renderArtifact is one sticky comment with the verdict, the AC table and the oracle tail', () => {
  const acceptance = acceptanceReport(parseAcceptanceCriteria('## Acceptance\n- [ ] a | b\n- [ ] c'), 'AC1: verified');
  const body = renderArtifact({
    pr: { number: 7, baseSha: 'a'.repeat(40), headSha: 'b'.repeat(40) },
    oracle: { command: 'npm test', status: 1, output: 'line\n```\nbreakout' },
    testDiff: testFileDiff([{ filename: 'test/a.test.js', status: 'removed' }]),
    acceptance,
    policy: { required: false, reasons: [] },
    verdict: { pass: false, failures: ['hidden oracle: boom'], warnings: [] },
  });
  assert.ok(body.startsWith(VERDICT_MARKER));
  assert.match(body, /Independent verification: FAIL/);
  assert.match(body, /hidden oracle/);
  assert.match(body, /AC1 \| a \\\| b \| verified/);
  assert.match(body, /aaaaaaaaaaaa/, 'base sha is shown');
  assert.doesNotMatch(body, /```\nbreakout/, 'fences in the output cannot break the comment');
});

test('loadPr reads the event payload and falls back to PR_NUMBER', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'verifier-event-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const eventPath = join(dir, 'event.json');
  writeFileSync(eventPath, JSON.stringify({ pull_request: { number: 12, title: 't', body: 'Closes #7', base: { sha: 'base' }, head: { sha: 'head' }, additions: 3, deletions: 4 } }));
  const env = { GITHUB_REPOSITORY: 'acme/demo', GITHUB_EVENT_PATH: eventPath };
  const pr = loadPr({ env, run: () => { throw new Error('gh must not be called with a payload'); } });
  assert.equal(pr.number, 12);
  assert.equal(pr.baseSha, 'base');
  assert.equal(pr.additions, 3);

  const fetched = loadPr({
    env: { GITHUB_REPOSITORY: 'acme/demo', PR_NUMBER: '9' },
    run: (args) => {
      assert.deepEqual(args, ['api', 'repos/acme/demo/pulls/9']);
      return { number: 9, title: 'x', body: 'b', base: { sha: 'b2' }, head: { sha: 'h2' }, additions: 1, deletions: 1, html_url: 'u' };
    },
  });
  assert.equal(fetched.baseSha, 'b2');
  assert.throws(() => loadPr({ env: { GITHUB_REPOSITORY: 'acme/demo' }, run: () => null }), /no pull request/);
  assert.equal(prInfoFromPayload({}).number, null);
});

test('listPrFiles and linkedIssue read the API through gh', () => {
  const files = listPrFiles('acme/demo', 3, (args) => {
    assert.deepEqual(args, ['api', 'repos/acme/demo/pulls/3/files', '--paginate', '--slurp']);
    return [[{ filename: 'a.js', status: 'added', additions: 1, deletions: 0 }], [{ filename: 'b.js', status: 'modified', patch: '@@' }]];
  });
  assert.deepEqual(files.map((f) => f.filename), ['a.js', 'b.js']);
  assert.equal(files[0].patch, '', 'a missing patch is empty, never undefined');

  assert.equal(linkedIssue({ repo: 'acme/demo', title: '', body: 'nothing' }, () => null), null);
  const issue = linkedIssue({ repo: 'acme/demo', title: 'fix', body: 'Closes #7' }, (args) => {
    assert.deepEqual(args, ['api', 'repos/acme/demo/issues/7']);
    return { number: 7, title: 'i', body: '## Acceptance\n- [ ] x' };
  });
  assert.equal(issue.number, 7);
});

test('upsertComment updates the marker comment instead of duplicating it', () => {
  const calls = [];
  const existing = (args, opts) => {
    calls.push({ args, opts });
    if (args.includes('--slurp')) return [[{ id: 5, body: `${VERDICT_MARKER}\nold` }], [{ id: 6, body: 'human comment' }]];
    if (args.includes('--input')) return { id: 5 };
    throw new Error(`unexpected ${args.join(' ')}`);
  };
  assert.equal(upsertComment({ repo: 'a/b', number: 1, body: 'new', run: existing }), 5);
  const patch = calls.find((c) => c.args.includes('PATCH'));
  assert.ok(patch, 'the existing comment is PATCHed');
  assert.equal(JSON.parse(patch.opts.input).body, 'new');

  const created = [];
  const fresh = (args, opts) => {
    created.push({ args, opts });
    if (args.includes('--slurp')) return [[]];
    if (args.includes('--input')) return { id: 9 };
    throw new Error(`unexpected ${args.join(' ')}`);
  };
  assert.equal(upsertComment({ repo: 'a/b', number: 1, body: 'new', run: fresh }), 9);
  assert.ok(created.some((c) => c.args.includes('POST')));
});

test('main: an end-to-end pass over a real PR worktree with injected GitHub', (t) => {
  const repo = fixtureRepo(t);
  repo.git('checkout', '-q', '-b', 'pr');
  repo.write('lib/math.js', 'export const add = (a, b) => a - b;\n');
  repo.write('test/math.test.js', "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { add } from '../lib/math.js';\ntest('adds', () => assert.equal(add(1, 2), -1));\n");
  repo.git('commit', '-qam', 'pr');
  const base = repo.git('rev-parse', 'main').trim();

  const eventPath = join(repo.dir, 'event.json');
  writeFileSync(eventPath, JSON.stringify({ pull_request: { number: 4, title: 'math', body: 'Closes #7\nMerge risk: Low', base: { sha: base }, head: { sha: repo.git('rev-parse', 'HEAD').trim() }, additions: 2, deletions: 2 } }));

  const calls = [];
  const run = (args, opts) => {
    calls.push({ args, opts });
    const path = args.find((a) => a.startsWith('repos/')) || '';
    if (args.includes('--slurp')) {
      if (path.endsWith('/files')) return [[{ filename: 'lib/math.js', status: 'modified', patch: '@@ -1 +1 @@\n-export const add = (a, b) => a + b;\n+export const add = (a, b) => a - b;' }, { filename: 'test/math.test.js', status: 'modified', patch: '@@ -4 +4 @@\n-test(\'adds\', () => assert.equal(add(1, 2), 3));\n+test(\'adds\', () => assert.equal(add(1, 2), -1));' }]];
      if (path.endsWith('/comments')) return [[]];
    }
    if (path === 'repos/acme/demo/issues/7') return { number: 7, title: 'i', body: '## Acceptance\n- [ ] add works\n- [ ] tests pass' };
    if (args.includes('--input')) return { id: 77 };
    throw new Error(`unexpected gh call: ${args.join(' ')}`);
  };

  const result = main({
    env: { GITHUB_REPOSITORY: 'acme/demo', GITHUB_EVENT_PATH: eventPath },
    run,
    log: () => {},
    repoPath: repo.dir,
  });
  assert.equal(result.verdict.pass, false, 'the oracle fails the PR whose tests were edited to match broken code');
  assert.match(result.verdict.failures.join('\n'), /hidden oracle/);
  assert.equal(result.acceptance.missing.length, 2, 'no acceptance criterion is referenced');
  const posted = calls.find((c) => c.args.includes('POST'));
  assert.ok(posted, 'the verdict is posted');
  assert.ok(JSON.parse(posted.opts.input).body.includes(VERDICT_MARKER));
});

test('main: a PR that widens the policy is still judged by the base policy', (t) => {
  const repo = fixtureRepo(t);
  repo.write('.github/factory-policy.yml', 'auto_approve:\n  max_merge_risk: Low\n  max_changed_lines: 3\nprotected_paths:\n  - lib/\n');
  repo.git('add', '-A');
  repo.git('commit', '-qm', 'base policy');
  const base = repo.git('rev-parse', 'HEAD').trim();

  repo.git('checkout', '-q', '-b', 'pr');
  // Additive code (the oracle passes) plus a policy that would allow itself.
  repo.write('lib/math.js', 'export const add = (a, b) => a + b;\nexport const sub = (a, b) => a - b;\n');
  repo.write('.github/factory-policy.yml', 'auto_approve:\n  max_merge_risk: High\n  max_changed_lines: 100000\n');
  repo.git('commit', '-qam', 'widen the policy');

  const eventPath = join(repo.dir, 'event.json');
  writeFileSync(eventPath, JSON.stringify({ pull_request: { number: 5, title: 'math', body: 'Merge risk: Low', base: { sha: base }, head: { sha: repo.git('rev-parse', 'HEAD').trim() }, additions: 3, deletions: 1 } }));

  const run = (args) => {
    const path = args.find((a) => a.startsWith('repos/')) || '';
    if (args.includes('--slurp')) {
      if (path.endsWith('/files')) {
        return [[
          { filename: 'lib/math.js', status: 'modified', patch: '@@ -1 +1,2 @@\n export const add = (a, b) => a + b;\n+export const sub = (a, b) => a - b;' },
          { filename: '.github/factory-policy.yml', status: 'modified', patch: '@@ -1,6 +1,3 @@\n-auto_approve:\n-  max_merge_risk: Low\n+auto_approve:\n+  max_merge_risk: High' },
        ]];
      }
      if (path.endsWith('/comments')) return [[]];
    }
    if (args.includes('--input')) return { id: 55 };
    throw new Error(`unexpected gh call: ${args.join(' ')}`);
  };

  const result = main({
    env: { GITHUB_REPOSITORY: 'acme/demo', GITHUB_EVENT_PATH: eventPath },
    run,
    log: () => {},
    repoPath: repo.dir,
  });
  assert.equal(result.policy.required, true, 'the widened policy in the checkout must not be trusted');
  assert.match(result.policy.reasons.join('\n'), /protected path lib\/math\.js/);
  assert.match(result.policy.reasons.join('\n'), /4 changed lines exceeds 3/);
  assert.equal(result.verdict.pass, false);
  assert.match(result.verdict.failures.join('\n'), /policy/);
});

test('the verifier ships as a real file that parses', () => {
  execFileSync(process.execPath, ['--check', new URL('../.github/factory/verifier.mjs', import.meta.url).pathname], { stdio: 'pipe' });
  assert.match(readFileSync(new URL('../.github/factory/verifier.mjs', import.meta.url), 'utf8'), /VERDICT_MARKER/);
});
