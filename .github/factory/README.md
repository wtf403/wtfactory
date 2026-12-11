# factory (installed)

Installed by wtfactory. Ten files matter here:

    .github/workflows/factory.md                  the agentic workflow (source of truth)
    .github/workflows/factory.lock.yml            compiled; do not edit by hand
    .github/factory/chat-session.mjs              session controller run on the runner
    .github/workflows/factory-session.yml         dispatches one chat session per work item
    .github/factory/board-sync.mjs                delivery events -> board Status
    .github/workflows/factory-board-sync.yml      runs the board sync on PR/issue/check events
    .github/factory/verifier.mjs                  independent verification (hidden test oracle)
    .github/workflows/factory-verify.yml          runs the verifier on every pull request
    .github/factory-policy.yml                   auto-approval boundaries (only written when missing)
    .github/factory/README.md                     this file

## Credentials

The workflow has two independent authentication directions. The GitHub App
and model provider fail in different places.

1. GitHub App (runner -> GitHub). Create it from
   `.github/agent-factory/create-app.html` in the wtfactory repo, install it here,
   then set:

       gh variable set APP_ID --repo OWNER/REPO --body <client-id>
       gh secret set APP_PRIVATE_KEY --repo OWNER/REPO

2. Model credential (agent -> provider). The shipped workflow runs the Pi engine
   against your gateway:

       gh variable set PI_PROVIDER_BASE_URL --repo OWNER/REPO --body https://<gateway>
       gh secret   set OPENAI_API_KEY        --repo OWNER/REPO

Without the model credential the workflow stops at the activation check with "secret is not set" and the agent job never starts.

3. Board credential (controller / board sync -> Projects V2). `GITHUB_TOKEN`
   cannot read a Projects V2 board. The board sync accepts either the factory App
   (`APP_ID` + `APP_PRIVATE_KEY`, which already carry projects write) or a PAT:

       gh secret set GH_AW_GITHUB_TOKEN --repo OWNER/REPO   # PAT with project scope

   The session controller still needs the PAT: it dispatches workflow runs
   (`actions: write`), which the App does not have.

## Board

`PROJECT_URL` points at the Projects V2 board. Its `Status` field is the state
machine and must hold exactly:

    TODO | Analytics | InProgress | Test | Review | Completed

Check the toolchain with `npx wtfactory doctor` (gh auth, gh aw, git). The `Status`
options themselves live on the board: Project → Settings → Fields → Status.

The controller is the only scanner: it picks one open item off the board and
dispatches one session for it. On a scheduled dispatch it also admits work: every
open issue labeled `factory` that is not on the board yet is added as `TODO`
(the installer creates the label; `FACTORY_ADMIT_LABELS`
overrides the label, comma-separated). Removing the label and the item from the
board keeps an issue out; already-admitted items are never re-added.
On dispatch it writes telemetry back to the item:
`Attempt` (incremented), `PR` and `Head SHA` when a pull request exists, and
`Blocker Reason` (set on a failed dispatch, cleared on a successful one). Fields
the board does not have are skipped, never created, and a telemetry failure never
fails the dispatch.

`board-sync.mjs` (run by `factory-board-sync.yml` on pull request, issue and
check-run events) moves the card forward on delivery: PR opened/updated -> `Test`,
ready for review -> `Review`, merged or issue closed -> `Completed`, and a failed
or passing PR check writes `CI Status` (`failed` / `passed`, the board field's
own options). It never moves a card backward, never
overwrites an item labeled `blocked` or parked in `Analytics`, and leaves an
unknown Status alone. `Cost` is free-form text for a human or the harness to
fill in.

## Policy

`.github/factory-policy.yml` sets the auto-approval boundaries the board sync
enforces on pull requests:

    auto_approve:
      max_merge_risk: High      # Low | Medium | High
      max_changed_lines: 1500
    protected_paths:            # always human review
      - lib/auth/

A PR outside the boundaries moves to `Review` instead of `Test`, and the reason
is written to `Blocker Reason`. `protected_paths` also accepts the YAML flow
form on one line (`protected_paths: [lib/auth/, database/migrations/]`). A
recognized setting whose value cannot be read fails closed: the policy is
treated as unreadable and the PR is held for `Review` naming the bad line,
instead of silently keeping the wider default. The installer writes the default
only when the repo has no policy yet, so a tuned policy is never overwritten.
Defaults are autonomy-first; tighten them per repository.

## Verification

`verifier.mjs` (run by `factory-verify.yml` on every pull request) is the
independent Test-phase gate. The agent that wrote a pull request also wrote its
tests, so a green run in its own harness is a self-report. The verifier builds a
clean `git worktree` of the pull request head and runs the test suite **as it
existed on the base commit** against it:

- every file under `test/` is restored from the base commit (helpers included),
  and test files that only the pull request has are removed;
- the base `scripts` block of `package.json` is restored, so a pull request
  cannot pass by weakening the test command;
- `npm test` runs offline (the checkout's `node_modules` is linked).

It fails the check when the old suite fails, when a test file loses more
assertions than it gains, or when the repository policy above is violated. Two
explicit escape hatches are read from the pull request body and recorded in the
verdict comment: `test-removal: <reason>` excuses test weakening, and
`oracle-exception: <reason>` excuses an oracle failure caused by a deliberate
behaviour change that supersedes an old test. It
also maps the linked issue's acceptance criteria (`AC1`..`ACn` from its
`Acceptance` checklist) onto the pull request body: each is reported as
`verified`, `unverified`, `referenced` or `missing`, and a pull request that
references none of them fails (`FACTORY_VERIFY_ACCEPTANCE_GATE=0` makes that
advisory). The verdict is one sticky comment, updated in place:
`<!-- factory-verifier -->`.

`FACTORY_VERIFY_TIMEOUT_MS` caps the oracle run (default 10 minutes). The
verifier needs `GH_TOKEN` (the workflow's `github.token`) and either a
`pull_request` event payload or `PR_NUMBER`; the comment needs
`pull-requests: write`, but the check itself still gates without it.

## Working

Move a card to a phase, or dispatch `factory session`. The controller claims the
item, names a chat thread, and dispatches the agentic workflow. A scan skips an
item labeled `blocked` until a human removes the label, so a blocked delivery is
never picked twice. Steer by commenting `factory-steer: <instruction>` on the issue
or pull request.

