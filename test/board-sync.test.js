import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STATUSES,
  normalizeStatus,
  targetStatus,
  ciStatus,
  mergeRiskFrom,
  MERGE_RISKS,
  DEFAULT_POLICY,
  parsePolicy,
  loadPolicy,
  loadPolicyFromRef,
  matchesPath,
  policyReview,
  listChangedFiles,
  linkedNumbers,
  isDirectInvocation,
  prNumberFromUrl,
  prItemNumber,
  planSync,
  eventInfo,
  parseProjectUrl,
  boardQuery,
  parseBoard,
  readBoardPages,
  readItemFieldValues,
  singleSelectArgs,
  textArgs,
  syncBoard,
} from '../.github/factory/board-sync.mjs';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { CI_STATUSES as CI_STATUS_OPTIONS } from '../lib/board.js';

test('normalizeStatus matches board columns case- and space-insensitively', () => {
  assert.equal(normalizeStatus('in progress'), 'InProgress');
  assert.equal(normalizeStatus('IN PROGRESS'), 'InProgress');
  assert.equal(normalizeStatus(' Review '), 'Review');
  assert.equal(normalizeStatus(''), '');
  assert.equal(normalizeStatus('Blocked'), 'Blocked', 'unknown values are kept, never coerced');
});

test('targetStatus maps delivery events forward', () => {
  assert.equal(targetStatus({ event: 'pull_request', action: 'opened' }), 'Test');
  assert.equal(targetStatus({ event: 'pull_request', action: 'synchronize' }), 'Test');
  assert.equal(targetStatus({ event: 'pull_request', action: 'ready_for_review' }), 'Review');
  assert.equal(targetStatus({ event: 'pull_request', action: 'closed', merged: true }), 'Completed');
  assert.equal(targetStatus({ event: 'pull_request', action: 'closed', merged: false }), null);
  assert.equal(targetStatus({ event: 'issues', action: 'closed' }), 'Completed');
  assert.equal(targetStatus({ event: 'workflow_run', action: 'completed' }), null);
});

test('ciStatus only maps a real check outcome to a board option', () => {
  assert.equal(ciStatus('success'), 'passed');
  assert.equal(ciStatus('failure'), 'failed');
  assert.equal(ciStatus('timed_out'), 'failed');
  assert.equal(ciStatus('cancelled'), null);
  assert.equal(ciStatus('skipped'), null);
  // The values must be options of the CI Status field (lib/board.js), or the
  // single-select write is rejected by Projects V2.
  for (const c of ['success', 'failure', 'timed_out', 'startup_failure']) {
    assert.ok(CI_STATUS_OPTIONS.includes(ciStatus(c)), `${ciStatus(c)} is not a CI Status option`);
  }
});

test('mergeRiskFrom reads a labeled grade and ignores prose', () => {
  assert.equal(mergeRiskFrom('Merge risk: High'), 'High');
  assert.equal(mergeRiskFrom('**Merge-Risk Score:** medium'), 'Medium');
  assert.equal(mergeRiskFrom('- merge risk = low'), 'Low');
  assert.equal(mergeRiskFrom('This change has a merge risk that is high'), null, 'prose is not a grade');
  assert.equal(mergeRiskFrom('Merge risk: none'), null, 'an unknown grade is not guessed');
  assert.equal(mergeRiskFrom(''), null);
  for (const body of ['Merge risk: High', 'Merge risk: Medium', 'Merge risk: Low']) {
    assert.ok(MERGE_RISKS.includes(mergeRiskFrom(body)), `${body} maps to a Merge Risk option`);
  }
});

test('planSync records the Merge Risk grade from a pull request body', () => {
  const item = { id: 'i', number: 1, status: 'Test', mergeRisk: null };
  assert.deepEqual(planSync({ item, event: 'pull_request', action: 'opened', mergeRisk: 'High' }).updates, [{ field: 'Merge Risk', value: 'High' }]);
  assert.deepEqual(planSync({ item: { ...item, mergeRisk: 'High' }, event: 'pull_request', action: 'opened', mergeRisk: 'High' }).updates, [], 'no rewrite of the same grade');
  assert.deepEqual(planSync({ item, event: 'issues', action: 'closed', mergeRisk: 'High' }).updates.filter((u) => u.field === 'Merge Risk'), [], 'only a pull request carries a grade');
  assert.deepEqual(planSync({ item, event: 'pull_request', action: 'opened' }).updates, [], 'an ungraded body writes nothing');
});

test('parsePolicy reads the documented subset and keeps defaults for junk', () => {
  const p = parsePolicy(`
# comment
auto_approve:
  max_merge_risk: medium
  max_changed_lines: 40
protected_paths:
  - lib/auth/
  - "database/migrations/"
`);
  assert.equal(p.maxMergeRisk, 'Medium');
  assert.equal(p.maxChangedLines, 40);
  assert.deepEqual(p.protectedPaths, ['lib/auth/', 'database/migrations/']);

  const junk = parsePolicy('auto_approve:\n  max_merge_risk: extreme\n  max_changed_lines: lots\nprotected_paths: nope');
  assert.equal(junk.maxMergeRisk, DEFAULT_POLICY.maxMergeRisk, 'an unknown grade never widens the policy');
  assert.equal(junk.maxChangedLines, DEFAULT_POLICY.maxChangedLines);
  assert.deepEqual(junk.protectedPaths, []);
  assert.deepEqual(parsePolicy(''), { ...DEFAULT_POLICY, protectedPaths: [] });
});

test('a well-formed flow-style protected_paths list is honoured, never dropped', () => {
  const p = parsePolicy('protected_paths: [lib/auth/, "database/migrations/"]\n');
  assert.equal(p.unreadable, undefined, 'a well-formed YAML list is understood');
  assert.deepEqual(p.protectedPaths, ['lib/auth/', 'database/migrations/']);
  // ...and it actually holds the pull request for review instead of passing it.
  const review = policyReview({ policy: p, files: ['lib/auth/token.js'] });
  assert.equal(review.required, true);
  assert.match(review.reasons.join('; '), /protected path lib\/auth\/token\.js/);
  // The shipped `protected_paths: []` is the empty default, not an error.
  assert.deepEqual(parsePolicy('protected_paths: []\n'), { ...DEFAULT_POLICY, protectedPaths: [] });
});

test('a policy value the parser cannot read fails closed instead of widening the gate', () => {
  const p = parsePolicy('auto_approve:\n  max_merge_risk: extreme\n  max_changed_lines: lots\nprotected_paths: nope\n');
  // The defaults are still what the object carries (never a wider value)...
  assert.equal(p.maxMergeRisk, DEFAULT_POLICY.maxMergeRisk);
  assert.equal(p.maxChangedLines, DEFAULT_POLICY.maxChangedLines);
  assert.deepEqual(p.protectedPaths, []);
  // ...but the file is marked unreadable, so the gate holds instead of guessing.
  assert.match(p.unreadable, /max_merge_risk "extreme"/);
  assert.match(p.unreadable, /max_changed_lines "lots"/);
  assert.match(p.unreadable, /protected_paths/);
  assert.match(parsePolicy('auto_approve: {max_changed_lines: 5}\n').unreadable, /auto_approve/);
  assert.match(parsePolicy('max_changed_lines 40\n').unreadable, /unparsable policy line/);

  const { updates } = planSync({
    item: { id: 'i', number: 7, status: 'TODO' },
    event: 'pull_request',
    action: 'opened',
    policy: p,
    changedLines: 1,
    files: [],
  });
  assert.equal(updates.find((u) => u.field === 'Status')?.value, 'Review');
  assert.match(updates.find((u) => u.field === 'Blocker Reason')?.value || '', /policy: human review required/);
});

test('the shipped policy files parse to the dark-factory defaults', () => {
  assert.deepEqual(loadPolicy('.'), { maxMergeRisk: 'High', maxChangedLines: 1500, protectedPaths: [] });
  const tpl = parsePolicy(readFileSync('templates/factory-policy.yml', 'utf8'));
  assert.deepEqual(tpl, { maxMergeRisk: 'High', maxChangedLines: 1500, protectedPaths: [] });
});

test('matchesPath handles directory prefixes, exact files and globs', () => {
  assert.ok(matchesPath('lib/auth/token.js', 'lib/auth/'));
  assert.ok(!matchesPath('lib/author/x.js', 'lib/auth/'), 'a prefix is a path segment, not a string prefix');
  assert.ok(matchesPath('lib/auth', 'lib/auth/'));
  assert.ok(matchesPath('package.json', 'package.json'));
  assert.ok(matchesPath('a/b/c.md', 'a/**/*.md'));
  assert.ok(matchesPath('a/c.md', 'a/**/*.md'), '**/ matches zero directories');
  assert.ok(matchesPath('a/b/x.js', 'a/*/x.js'));
  assert.ok(!matchesPath('a/b/c/x.js', 'a/*/x.js'));
  assert.ok(!matchesPath('', 'lib/auth/'));
});

test('loadPolicyFromRef reads the base commit, never the pull request checkout', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'policy-ref-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, GIT_AUTHOR_NAME: 'f', GIT_AUTHOR_EMAIL: 'f@e', GIT_COMMITTER_NAME: 'f', GIT_COMMITTER_EMAIL: 'f@e' };
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env });
  const write = (rel, content) => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), content);
  };
  git('init', '-q', '-b', 'main');
  write('.github/factory-policy.yml', 'auto_approve:\n  max_merge_risk: Low\n  max_changed_lines: 10\nprotected_paths:\n  - lib/\n');
  git('add', '-A');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD').trim();
  // The pull request widens the policy it is judged by.
  write('.github/factory-policy.yml', 'auto_approve:\n  max_merge_risk: High\n  max_changed_lines: 100000\n');
  git('commit', '-qam', 'pr');

  const policy = loadPolicyFromRef(base, { root: dir });
  assert.equal(policy.maxMergeRisk, 'Low');
  assert.equal(policy.maxChangedLines, 10);
  assert.deepEqual(policy.protectedPaths, ['lib/']);
  assert.equal(loadPolicy(dir).maxMergeRisk, 'High', 'the working tree holds the widened policy');

  // No policy at that ref: the defaults, not an error.
  const bare = mkdtempSync(join(tmpdir(), 'policy-empty-'));
  t.after(() => rmSync(bare, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: bare });
  execFileSync('git', ['commit', '-qm', 'init', '--allow-empty'], { cwd: bare, env });
  assert.deepEqual(loadPolicyFromRef('HEAD', { root: bare }), { ...DEFAULT_POLICY, protectedPaths: [] });

  // A ref that cannot be read fails closed instead of falling back to the checkout.
  const unreadable = loadPolicyFromRef('deadbeef', { root: dir });
  assert.match(unreadable.unreadable, /could not be read/);
  assert.equal(policyReview({ policy: unreadable }).required, true);
  assert.equal(loadPolicyFromRef('', { root: dir }).maxMergeRisk, 'High', 'no ref means no base: the working tree is the only policy');
});

test('policyReview flags risk, size, protected paths and an unreadable file list', () => {
  const policy = { maxMergeRisk: 'Medium', maxChangedLines: 100, protectedPaths: ['lib/auth/'] };
  assert.equal(policyReview({ policy, mergeRisk: 'Low', changedLines: 10, files: ['src/a.js'] }).required, false);
  assert.match(policyReview({ policy, mergeRisk: 'High' }).reasons.join(' '), /merge risk High exceeds Medium/);
  assert.match(policyReview({ policy, changedLines: 101 }).reasons.join(' '), /101 changed lines exceeds 100/);
  assert.match(policyReview({ policy, files: ['lib/auth/token.js'] }).reasons.join(' '), /protected path lib\/auth\/token\.js/);
  assert.match(policyReview({ policy, filesError: 'gh failed' }).reasons.join(' '), /could not be read: gh failed/);
});

test('planSync sends a pull request outside the policy to Review', () => {
  const policy = { maxMergeRisk: 'Low', maxChangedLines: 100, protectedPaths: [] };
  const item = { id: 'i', number: 1, status: 'TODO', blockerReason: null };
  const out = planSync({ item, event: 'pull_request', action: 'opened', mergeRisk: 'High', policy });
  assert.deepEqual(out.updates, [
    { field: 'Merge Risk', value: 'High' },
    { field: 'Blocker Reason', value: 'policy: human review required (merge risk High exceeds Low)' },
    { field: 'Status', value: 'Review' },
  ]);
  assert.match(out.notes.join(' '), /human review required/);

  const ok = planSync({ item: { ...item, blockerReason: 'policy: old' }, event: 'pull_request', action: 'opened', mergeRisk: 'Low', policy });
  assert.deepEqual(ok.updates, [
    { field: 'Merge Risk', value: 'Low' },
    { field: 'Blocker Reason', value: '' },
    { field: 'Status', value: 'Test' },
  ]);
});

test('listChangedFiles reads one file per line', () => {
  const calls = [];
  const files = listChangedFiles('o/r', 12, (args) => { calls.push(args.join(' ')); return 'a.js\nb/c.md\n\n'; });
  assert.deepEqual(files, ['a.js', 'b/c.md']);
  assert.match(calls[0], /repos\/o\/r\/pulls\/12\/files/);
});

test('planSync only moves forward (regression: F6)', () => {
  const at = (status) => ({ id: 'i1', number: 5, status });
  assert.deepEqual(planSync({ item: at('TODO'), event: 'pull_request', action: 'opened' }).updates, [{ field: 'Status', value: 'Test' }]);
  assert.deepEqual(planSync({ item: at('Test'), event: 'pull_request', action: 'opened' }).updates, [], 'no backward move Test -> Test');
  assert.deepEqual(planSync({ item: at('Review'), event: 'pull_request', action: 'opened' }).updates, [], 'no backward move Review -> Test');
  assert.deepEqual(planSync({ item: at('Review'), event: 'pull_request', action: 'closed', merged: true }).updates, [{ field: 'Status', value: 'Completed' }]);
  assert.deepEqual(planSync({ item: at('Completed'), event: 'issues', action: 'closed' }).updates, [], 'Completed is terminal');
  assert.deepEqual(planSync({ item: at('') , event: 'pull_request', action: 'opened' }).updates, [{ field: 'Status', value: 'Test' }], 'an unset Status is filled in');
});

test('planSync never overwrites a human decision', () => {
  const blocked = planSync({ item: { id: 'i', number: 1, status: 'Test', blocked: true }, event: 'pull_request', action: 'closed', merged: true });
  assert.deepEqual(blocked.updates, []);
  assert.match(blocked.notes.join(' '), /blocked/);
  const triage = planSync({ item: { id: 'i', number: 1, status: 'Analytics' }, event: 'pull_request', action: 'opened' });
  assert.deepEqual(triage.updates, []);
  const unknown = planSync({ item: { id: 'i', number: 1, status: 'Blocked' }, event: 'pull_request', action: 'opened' });
  assert.deepEqual(unknown.updates, [], 'an unknown column is not guessed at');
});

test('planSync writes CI Status for pull-request check runs only', () => {
  const item = { id: 'i', number: 1, status: 'Test', ciStatus: null };
  assert.deepEqual(planSync({ item, event: 'workflow_run', runEvent: 'pull_request', conclusion: 'failure' }).updates, [{ field: 'CI Status', value: 'failed' }]);
  assert.deepEqual(planSync({ item, event: 'workflow_run', runEvent: 'pull_request', conclusion: 'success' }).updates, [{ field: 'CI Status', value: 'passed' }]);
  assert.deepEqual(planSync({ item, event: 'workflow_run', runEvent: 'push', conclusion: 'failure' }).updates, [], 'a push run is not a PR check');
  assert.deepEqual(planSync({ item: { ...item, ciStatus: 'failed' }, event: 'workflow_run', runEvent: 'pull_request', conclusion: 'failure' }).updates, [], 'no rewrite of the same value');
});

test('prItemNumber prefers the PR telemetry the controller wrote', () => {
  const items = [
    { number: 7, pr: 'https://github.com/o/r/pull/41' },
    { number: 9, pr: null },
  ];
  assert.equal(prItemNumber(items, { prNumber: 41, title: 'x', body: 'Closes #9' }), 7, 'telemetry wins over a body reference');
  assert.equal(prItemNumber(items, { prNumber: 42, title: '', body: 'Closes #9' }), 9, 'closing keyword fallback');
  assert.equal(prItemNumber([{ number: 42, pr: null }], { prNumber: 42 }), 42, 'same-number fallback');
  assert.equal(prItemNumber(items, { prNumber: 99 }), null);
});

test('linkedNumbers reads closing keywords only', () => {
  assert.deepEqual(linkedNumbers({ body: 'This closes #12 and fixes: #7' }), [12, 7]);
  assert.deepEqual(linkedNumbers({ title: 'Resolve #3', body: 'see #8 for context' }), [3]);
  assert.deepEqual(linkedNumbers({ body: 'no references' }), []);
});

test('prNumberFromUrl reads the PR number', () => {
  assert.equal(prNumberFromUrl('https://github.com/o/r/pull/41'), 41);
  assert.equal(prNumberFromUrl(''), null);
});

test('eventInfo normalizes the GitHub event payload', () => {
  const pr = eventInfo({
    action: 'closed',
    pull_request: { number: 4, merged: true, additions: 12, deletions: 3, changed_files: 2, html_url: 'https://github.com/o/r/pull/4', title: 't', body: 'Merge risk: Medium' },
  }, 'pull_request');
  assert.equal(pr.mergeRisk, 'Medium');
  assert.equal(pr.changedLines, 15);
  assert.equal(pr.changedFiles, 2);
  assert.equal(pr.event, 'pull_request');
  assert.equal(pr.action, 'closed');
  assert.equal(pr.merged, true);
  assert.equal(pr.prNumber, 4);
  const run = eventInfo({ action: 'completed', workflow_run: { conclusion: 'failure', event: 'pull_request', pull_requests: [{ number: 4, url: 'https://api.github.com/repos/o/r/pulls/4' }] } }, 'workflow_run');
  assert.equal(run.conclusion, 'failure');
  assert.equal(run.runEvent, 'pull_request');
  assert.equal(run.prNumber, 4);
  assert.equal(run.prUrl, 'https://api.github.com/repos/o/r/pull/4');
  const issue = eventInfo({ action: 'closed', issue: { number: 11 } }, 'issues');
  assert.equal(issue.issueNumber, 11);
});

test('parseBoard reads field option ids and item telemetry', () => {
  const board = parseBoard({
    data: {
      organization: {
        projectV2: {
          id: 'P1',
          fields: { nodes: [
            { id: 'F1', name: 'Status', options: [{ id: 'O1', name: 'Test' }, { id: 'O2', name: 'Completed' }] },
            { id: 'F2', name: 'CI Status' },
            { id: 'F3', name: 'PR' },
          ] },
          items: { nodes: [
            { id: 'I1', content: { number: 5, labels: { nodes: [{ name: 'Blocked' }] } }, fieldValues: { nodes: [
              { name: 'Test', field: { name: 'Status' } },
              { text: 'https://github.com/o/r/pull/4', field: { name: 'PR' } },
              { text: 'failing', field: { name: 'CI Status' } },
            ] } },
          ] },
        },
      },
    },
  });
  assert.equal(board.projectId, 'P1');
  assert.equal(board.fields.Status.options.Test, 'O1');
  assert.equal(board.fields['CI Status'].id, 'F2');
  assert.deepEqual(board.items[0], { id: 'I1', number: 5, status: 'Test', blocked: true, pr: 'https://github.com/o/r/pull/4', ciStatus: 'failing', mergeRisk: null, blockerReason: null });
});

test('field mutations use the option id for a single select and text for a text field', () => {
  const select = singleSelectArgs({ projectId: 'P', itemId: 'I', fieldId: 'F', optionId: 'O' });
  assert.match(select.join(' '), /singleSelectOptionId/);
  assert.ok(select.includes('v=O'));
  const text = textArgs({ projectId: 'P', itemId: 'I', fieldId: 'F', value: 'https://github.com/o/r/pull/4' });
  assert.match(text.join(' '), /value:\{text:\$v\}/);
  assert.ok(text.includes('v=https://github.com/o/r/pull/4'));
});

test('syncBoard writes the forward Status and the CI Status as single selects', () => {
  const payload = {
    data: { user: { projectV2: {
      id: 'P1',
      fields: { nodes: [
        { id: 'F1', name: 'Status', options: [{ id: 'O1', name: 'Test' }, { id: 'O2', name: 'Completed' }, { id: 'O6', name: 'Review' }] },
        { id: 'F2', name: 'CI Status', options: [{ id: 'O3', name: 'passed' }, { id: 'O4', name: 'failed' }] },
        { id: 'F3', name: 'PR' },
        { id: 'F4', name: 'Merge Risk', options: [{ id: 'O5', name: 'High' }] },
        { id: 'F5', name: 'Blocker Reason' },
      ] },
      items: { nodes: [{ id: 'I1', content: { number: 5, labels: { nodes: [] } }, fieldValues: { nodes: [
        { name: 'Test', field: { name: 'Status' } },
        { text: 'https://github.com/o/r/pull/41', field: { name: 'PR' } },
      ] } }] },
    } } },
  };
  const calls = [];
  const run = (args) => {
    calls.push(args.join(' '));
    if (args[0] === 'api' && args[1] === 'graphql' && args.some((a) => String(a).startsWith('query='))) return payload;
    return {};
  };
  const merged = syncBoard({ projectUrl: 'https://github.com/users/o/projects/2', info: { event: 'pull_request', action: 'closed', merged: true, prNumber: 41 }, run, log: () => {} });
  assert.equal(merged.number, 5);
  assert.deepEqual(merged.written, ['Status=Completed']);
  assert.match(calls.at(-1), /singleSelectOptionId/);
  assert.match(calls.at(-1), /v=O2/);

  const ci = syncBoard({ projectUrl: 'https://github.com/users/o/projects/2', info: { event: 'workflow_run', runEvent: 'pull_request', conclusion: 'failure', prNumber: 41 }, run, log: () => {} });
  assert.deepEqual(ci.written, ['CI Status=failed']);
  // A single-select field rejects a text mutation: the write must carry the option id.
  assert.match(calls.at(-1), /singleSelectOptionId/);
  assert.match(calls.at(-1), /v=O4/);
  assert.doesNotMatch(calls.at(-1), /value:\{text:/);

  const risk = syncBoard({ projectUrl: 'https://github.com/users/o/projects/2', info: { event: 'pull_request', action: 'opened', prNumber: 41, mergeRisk: 'High' }, run, log: () => {} });
  assert.deepEqual(risk.written, ['Merge Risk=High']);
  assert.match(calls.at(-1), /singleSelectOptionId/);
  assert.match(calls.at(-1), /v=O5/);

  // Outside the policy: Status goes to Review, and the reason is text telemetry.
  const policed = syncBoard({
    projectUrl: 'https://github.com/users/o/projects/2',
    info: { event: 'pull_request', action: 'opened', prNumber: 41, mergeRisk: 'High' },
    policy: { maxMergeRisk: 'Low', maxChangedLines: 1000, protectedPaths: [] },
    run,
    log: () => {},
  });
  assert.deepEqual(policed.written, [
    'Merge Risk=High',
    'Blocker Reason=policy: human review required (merge risk High exceeds Low)',
    'Status=Review',
  ]);
  assert.match(calls.at(-1), /v=O6/);
});

test('syncBoard reads every board page before deciding, so an item past the first page is still synced', () => {
  const fields = { nodes: [{ id: 'F1', name: 'Status', options: [{ id: 'O2', name: 'Completed' }] }] };
  const item = (number, id, pr) => ({ id, content: { number, labels: { nodes: [] } }, fieldValues: { nodes: [
    { name: 'Test', field: { name: 'Status' } },
    { text: pr, field: { name: 'PR' } },
  ] } });
  const page = (nodes, pageInfo) => ({ data: { user: { projectV2: { id: 'P1', fields, items: { pageInfo, nodes } } } } });
  const calls = [];
  const run = (args) => {
    calls.push(args.join(' '));
    if (args[0] === 'api' && args[1] === 'graphql') {
      const after = (args.find((a) => a.startsWith('after=')) || '').slice('after='.length);
      if (!after) return page([item(5, 'I1', 'https://github.com/o/r/pull/41')], { hasNextPage: true, endCursor: 'c1' });
      return page([item(6, 'I2', 'https://github.com/o/r/pull/42')], { hasNextPage: false, endCursor: 'c2' });
    }
    return {};
  };
  assert.match(boardQuery('user'), /items\(first:100, after:\$after\)/);
  const out = syncBoard({
    projectUrl: 'https://github.com/users/o/projects/2',
    info: { event: 'pull_request', action: 'closed', merged: true, prNumber: 42 },
    run,
    log: () => {},
  });
  assert.equal(out.number, 6, 'the item linked to PR #42 lives on the second page');
  assert.deepEqual(out.written, ['Status=Completed']);
  assert.equal(calls.filter((c) => c.includes('after=')).length, 1);
});

test('syncBoard surfaces a GraphQL error instead of writing nothing silently', () => {
  const run = () => ({ errors: [{ message: 'Could not resolve to a ProjectV2' }] });
  assert.throws(() => syncBoard({ projectUrl: 'https://github.com/orgs/o/projects/2', info: { event: 'issues', issueNumber: 3 }, run, log: () => {} }), /Could not resolve/);
  assert.equal(parseProjectUrl('https://github.com/orgs/o/projects/2').kind, 'organization');
  assert.equal(parseProjectUrl('https://github.com/users/o/projects/2').kind, 'user');
  assert.equal(parseProjectUrl('nope'), null);
  assert.equal(STATUSES.at(-1), 'Completed');
});

test('isDirectInvocation compares resolved paths, not basenames (T-089)', () => {
  const here = new URL('../.github/factory/board-sync.mjs', import.meta.url);
  assert.equal(isDirectInvocation(fileURLToPath(here), here.href), true);
  // A different file with the same basename must not trigger main().
  assert.equal(isDirectInvocation(fileURLToPath(new URL('./other/board-sync.mjs', here)), here.href), false);
  // A Windows-style argv must not crash (and never matches a POSIX module path).
  assert.equal(isDirectInvocation('C:\\repo\\board-sync.mjs', here.href), false);
  assert.equal(isDirectInvocation('', here.href), false);
  assert.equal(isDirectInvocation(fileURLToPath(here), 'not a url'), false);
});

test('syncBoard reads every field-value page, so Status past the first page is still synced', () => {
  const fields = { nodes: [{ id: 'F1', name: 'Status', options: [{ id: 'O2', name: 'Completed' }] }] };
  const boardPage = { data: { user: { projectV2: { id: 'P1', fields, items: {
    pageInfo: { hasNextPage: false, endCursor: 'c1' },
    nodes: [{ id: 'I1', content: { number: 5, labels: { nodes: [] } }, fieldValues: {
      pageInfo: { hasNextPage: true, endCursor: 'f1' },
      nodes: [{ text: 'https://github.com/o/r/pull/41', field: { name: 'PR' } }],
    } }],
  } } } } };
  const fieldPage = { data: { node: { fieldValues: {
    pageInfo: { hasNextPage: false, endCursor: 'f2' },
    nodes: [{ name: 'Test', field: { name: 'Status' } }],
  } } } };
  const calls = [];
  const run = (args) => {
    calls.push(args.join(' '));
    return args.includes('after=f1') ? fieldPage : boardPage;
  };
  assert.match(boardQuery('user'), /fieldValues\(first:100\)\{pageInfo\{hasNextPage endCursor\}/);
  const out = syncBoard({
    projectUrl: 'https://github.com/users/o/projects/2',
    info: { event: 'pull_request', action: 'closed', merged: true, prNumber: 41 },
    run,
    log: () => {},
  });
  assert.equal(out.number, 5);
  assert.deepEqual(out.written, ['Status=Completed']);
  assert.equal(calls.filter((c) => c.includes('id=I1')).length, 1);
});

test('the sync board query asks for every label and field GitHub will serve (T-092)', () => {
  for (const kind of ['organization', 'user']) {
    const q = boardQuery(kind);
    assert.match(q, /fields\(first:100\)/, 'field ids and option ids are read at the maximum');
    assert.match(q, /labels\(first:100\)/, 'the blocked label cannot fall past the first page');
    assert.doesNotMatch(q, /labels\(first:20\)/);
  }
});

test('a sync board read that hits its page cap says so (T-092)', () => {
  const url = 'https://github.com/orgs/o/projects/9';
  let n = 0;
  const endless = () => ({
    data: { organization: { projectV2: { id: 'P1', fields: { nodes: [] }, items: {
      pageInfo: { hasNextPage: true, endCursor: `c${++n}` },
      nodes: [{ id: `I${n}`, content: { number: n }, fieldValues: { pageInfo: { hasNextPage: false }, nodes: [] } }],
    } } } },
  });
  const warnings = [];
  const pages = readBoardPages({ projectUrl: url, run: endless, maxPages: 2, log: (m) => warnings.push(m) });
  assert.equal(pages.length, 2);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /2-page cap/);

  // The nested field-value walk reports its own cap the same way.
  const item = { id: 'I1', fieldValues: { pageInfo: { hasNextPage: true, endCursor: 'f1' }, nodes: [] } };
  let f = 0;
  const fieldRun = () => ({ data: { node: { fieldValues: { pageInfo: { hasNextPage: true, endCursor: `f${++f + 1}` }, nodes: [] } } } });
  const fieldWarnings = [];
  readItemFieldValues(item, { run: fieldRun, maxPages: 2, log: (m) => fieldWarnings.push(m) });
  assert.equal(fieldWarnings.length, 1);
  assert.match(fieldWarnings[0], /field values stopped at the 2-page cap/);
});
