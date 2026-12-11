// End-to-end test of the session controller's main() path (T-072).
//
// The pure helpers are unit-tested in chat-session.test.js; this spawns the
// real script as a subprocess with a fake `gh` on PATH, so the board read ->
// claim decision -> dispatch plan wiring is exercised as one program. The
// historical bug it guards is the `const status` reassignment (T-022): every
// hint-less run crashed, so the red proof runs a mutated copy and expects it
// to fail exactly the way the old code did.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installFakeGh } from './helpers/fake-gh.js';

const CONTROLLER = '.github/factory/chat-session.mjs';

const BOARD = {
  data: {
    organization: {
      projectV2: {
        id: 'P1',
        fields: { nodes: [{ id: 'F1', name: 'Status' }] },
        items: {
          nodes: [{
            id: 'I7',
            content: { number: 7, state: 'OPEN', labels: { nodes: [] } },
            fieldValues: { nodes: [{ name: 'InProgress', field: { name: 'Status' } }] },
          }],
        },
      },
    },
  },
};

const COMMENTS = [{
  body: 'factory-steer: prefer the smaller fix',
  author_association: 'OWNER',
  user: { login: 'maintainer' },
  created_at: '2026-12-11T11:00:00Z',
}];

function controllerEnv(extra = {}) {
  const env = {
    ...process.env,
    GITHUB_REPOSITORY: 'o/r',
    FACTORY_NUMBER: '7',
    PROJECT_URL: 'https://github.com/orgs/o/projects/3',
    FACTORY_HARNESS: 'codex',
    ...extra,
  };
  for (const key of ['GITHUB_STEP_SUMMARY', 'FACTORY_STATUS', 'FACTORY_HEAD_SHA', 'FACTORY_PROJECT_URL']) {
    if (!(key in extra)) delete env[key];
  }
  return env;
}

function runController(script, env, args = []) {
  return spawnSync(process.execPath, [script, ...args], { env, encoding: 'utf8' });
}

/** The controller prints its decision as a pretty JSON object, then a plan line. */
function decisionOf(stdout) {
  const match = /\{[\s\S]*?\n\}/.exec(stdout);
  assert.ok(match, `no decision JSON in stdout:\n${stdout}`);
  return JSON.parse(match[0]);
}

test('main() reads the board, decides from it and plans the dispatch (no phase hint)', () => {
  const fake = installFakeGh({ boardJson: BOARD, issueComments: COMMENTS, runList: [], prList: [] });
  try {
    const r = runController(CONTROLLER, controllerEnv());
    assert.equal(r.status, 0, `exit 0 expected, got ${r.status}\nstderr:\n${r.stderr}`);
    assert.doesNotMatch(r.stderr, /TypeError|Assignment to constant|at file:|Uncaught/);
    const decision = decisionOf(r.stdout);
    assert.equal(decision.thread, 'factory-o-r-7-codex');
    assert.equal(decision.decision.act, true);
    assert.equal(decision.decision.reason, 'run InProgress');
    assert.equal(decision.claim.held, false);
    assert.equal(decision.steerCount, 1);
    // The thread and the steering comment reached the dispatch plan as workflow inputs.
    assert.match(r.stdout, /workflow run factory\.lock\.yml --repo o\/r -f issue_number=7 -f thread=factory-o-r-7-codex -f steer=prefer the smaller fix/);

    const calls = fake.calls().map((c) => c.join(' '));
    assert.ok(calls.some((c) => /^api repos\/o\/r\/issues\/7\/comments --paginate$/.test(c)), calls.join('\n'));
    assert.ok(calls.some((c) => c.startsWith('api graphql')), 'board queried');
    const runList = calls.find((c) => c.startsWith('run list'));
    assert.ok(runList, 'live runs queried');
    // gh pages at 30 by default: a truncated list could hide this item's live
    // run and let a second agent dispatch onto the same branch.
    assert.match(runList, /--limit \d+/);
    assert.match(calls.find((c) => c.startsWith('pr list')), /--limit \d+/);
  } finally {
    fake.restore();
  }
});

test('a scan dispatches an idle item while another item is running (T-087)', () => {
  const twoItems = {
    data: {
      organization: {
        projectV2: {
          id: 'P1',
          fields: { nodes: [{ id: 'F1', name: 'Status' }] },
          items: {
            nodes: [
              {
                id: 'I7',
                content: { number: 7, state: 'OPEN', labels: { nodes: [] } },
                fieldValues: { nodes: [{ name: 'InProgress', field: { name: 'Status' } }] },
              },
              {
                id: 'I8',
                content: { number: 8, state: 'OPEN', labels: { nodes: [] } },
                fieldValues: { nodes: [{ name: 'Test', field: { name: 'Status' } }] },
              },
            ],
          },
        },
      },
    },
  };
  const fake = installFakeGh({
    boardJson: twoItems,
    issueComments: COMMENTS,
    // #7 already has a live run; it must not starve #8.
    runList: [{ databaseId: 1, name: 'factory', displayTitle: 'factory o/r #7 codex', url: 'https://github.com/o/r/actions/runs/1' }],
    prList: [],
  });
  try {
    const r = runController(CONTROLLER, controllerEnv({ FACTORY_NUMBER: '', PROJECT_URL: 'https://github.com/orgs/o/projects/3' }), ['--scan', '--dispatch']);
    assert.equal(r.status, 0, `exit 0 expected, got ${r.status}\nstderr:\n${r.stderr}`);
    const calls = fake.calls().map((c) => c.join(' '));
    const dispatched = calls.filter((c) => c.startsWith('workflow run'));
    assert.equal(dispatched.length, 1, `exactly one dispatch expected:\n${dispatched.join('\n')}`);
    assert.match(dispatched[0], /issue_number=8/, 'the idle item is dispatched, not the busy one');
    assert.match(r.stdout, /scan: trying #7/, 'the busy item is tried first');
    assert.match(r.stdout, /scan: trying #8/);
  } finally {
    fake.restore();
  }
});

test('red proof: the const-status regression makes the same run crash', () => {
  const fake = installFakeGh({ boardJson: BOARD, issueComments: COMMENTS, runList: [], prList: [] });
  try {
    const dir = mkdtempSync(join(tmpdir(), 'session-mutant-'));
    const mutant = join(dir, 'chat-session.mjs');
    const source = readFileSync(CONTROLLER, 'utf8');
    const buggy = source.replace(
      "let status = env.FACTORY_STATUS || '';",
      "const status = env.FACTORY_STATUS || '';",
    );
    assert.notEqual(buggy, source, 'the mutation must apply: main() no longer declares `let status` as expected');
    writeFileSync(mutant, buggy);

    const r = runController(mutant, controllerEnv());
    // The old code did not exit non-zero (the TypeError was caught and reported),
    // so the proof is the reported crash and the lost decision, not the code.
    assert.equal(r.status, 0);
    assert.match(r.stderr, /Assignment to constant variable/);
    assert.equal(decisionOf(r.stdout).decision.act, false);
  } finally {
    fake.restore();
  }
});

test('a skip decision still writes the job summary (why nothing ran)', () => {
  const fake = installFakeGh({ boardJson: BOARD, issueComments: COMMENTS, runList: [], prList: [] });
  const dir = mkdtempSync(join(tmpdir(), 'session-summary-'));
  const summary = join(dir, 'summary.md');
  try {
    // TODO is refused by decideClaim, so this run skips without dispatching.
    const r = runController(CONTROLLER, controllerEnv({ FACTORY_STATUS: 'TODO', GITHUB_STEP_SUMMARY: summary }));
    assert.equal(r.status, 0, `exit 0 expected\nstderr:\n${r.stderr}`);
    assert.equal(decisionOf(r.stdout).decision.act, false);
    const text = readFileSync(summary, 'utf8');
    assert.match(text, /Decision: skip/);
    assert.match(text, /Board phase: `TODO`/);
    assert.match(text, /Chat thread: `factory-o-r-7-codex`/);
  } finally {
    fake.restore();
  }
});

test('--dispatch claims only when it dispatches, and a failed dispatch releases the claim (regression: F4)', () => {
  const fake = installFakeGh({
    boardJson: BOARD,
    issueComments: COMMENTS,
    runList: [],
    prList: [],
    dispatchFail: true,
    dispatchError: 'workflow factory.lock.yml not found on the default branch',
  });
  try {
    const r = runController(CONTROLLER, controllerEnv(), ['--dispatch']);
    assert.equal(r.status, 1, 'a failed dispatch is a failed session');
    assert.match(r.stderr, /not-on-default-branch/);
    const bodies = fake.calls()
      .filter((c) => c[0] === 'issue' && c[1] === 'comment')
      .map((c) => c[c.indexOf('--body') + 1]);
    assert.equal(bodies.length, 3, `claim, release and remedy expected, got:\n${bodies.join('\n')}`);
    assert.match(bodies[0], /^<!-- factory-session:o\/r#7@no-head:codex:InProgress -->/);
    assert.match(bodies[1], /^<!-- factory-release:o\/r#7@no-head:codex:InProgress -->/);
    assert.match(bodies[1], /not-on-default-branch/);
    assert.match(bodies[2], /not on the default branch yet/);
    // The claim was written before the dispatch attempt, never after a decision to skip.
    const order = fake.calls().map((c) => c.join(' '));
    assert.ok(order.findIndex((c) => c.startsWith('workflow run')) > order.findIndex((c) => c.startsWith('issue comment')));
  } finally {
    fake.restore();
  }
});

test('--dispatch on success posts the claim and runs the workflow once', () => {
  const fake = installFakeGh({ boardJson: BOARD, issueComments: COMMENTS, runList: [], prList: [] });
  try {
    const r = runController(CONTROLLER, controllerEnv(), ['--dispatch']);
    assert.equal(r.status, 0, `exit 0 expected\nstderr:\n${r.stderr}`);
    const calls = fake.calls().map((c) => c.join(' '));
    assert.equal(calls.filter((c) => c.startsWith('workflow run')).length, 1);
    const claim = fake.calls().find((c) => c[0] === 'issue' && c[1] === 'comment');
    assert.match(claim[claim.indexOf('--body') + 1], /^<!-- factory-session:o\/r#7@no-head:codex:InProgress -->/);
    assert.equal(calls.some((c) => c.includes('factory-release:')), false);
  } finally {
    fake.restore();
  }
});
