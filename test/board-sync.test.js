import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STATUSES,
  normalizeStatus,
  targetStatus,
  ciStatus,
  mergeRiskFrom,
  MERGE_RISKS,
  linkedNumbers,
  prNumberFromUrl,
  prItemNumber,
  planSync,
  eventInfo,
  parseProjectUrl,
  parseBoard,
  singleSelectArgs,
  textArgs,
  syncBoard,
} from '../.github/factory/board-sync.mjs';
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
    pull_request: { number: 4, merged: true, html_url: 'https://github.com/o/r/pull/4', title: 't', body: 'Merge risk: Medium' },
  }, 'pull_request');
  assert.equal(pr.mergeRisk, 'Medium');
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
  assert.deepEqual(board.items[0], { id: 'I1', number: 5, status: 'Test', blocked: true, pr: 'https://github.com/o/r/pull/4', ciStatus: 'failing', mergeRisk: null });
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
        { id: 'F1', name: 'Status', options: [{ id: 'O1', name: 'Test' }, { id: 'O2', name: 'Completed' }] },
        { id: 'F2', name: 'CI Status', options: [{ id: 'O3', name: 'passed' }, { id: 'O4', name: 'failed' }] },
        { id: 'F3', name: 'PR' },
        { id: 'F4', name: 'Merge Risk', options: [{ id: 'O5', name: 'High' }] },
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
});

test('syncBoard surfaces a GraphQL error instead of writing nothing silently', () => {
  const run = () => ({ errors: [{ message: 'Could not resolve to a ProjectV2' }] });
  assert.throws(() => syncBoard({ projectUrl: 'https://github.com/orgs/o/projects/2', info: { event: 'issues', issueNumber: 3 }, run, log: () => {} }), /Could not resolve/);
  assert.equal(parseProjectUrl('https://github.com/orgs/o/projects/2').kind, 'organization');
  assert.equal(parseProjectUrl('https://github.com/users/o/projects/2').kind, 'user');
  assert.equal(parseProjectUrl('nope'), null);
  assert.equal(STATUSES.at(-1), 'Completed');
});
