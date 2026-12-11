# Projects Board Layer — Research Report

Scope: `lib/board.js`, `templates/factory.md`, the board↔workflow wiring in
`lib/setup.js` / `bin/wtfactory.js`, and the in-repo session controller
(`.github/factory/chat-session.mjs`, `.github/workflows/factory-session.yml`,
`.github/workflows/factory.md`).

Method: read-only inspection of the working tree at `748a5f7` (plus uncommitted
`package.json`), read-only GraphQL queries against the live board
`https://github.com/users/wtf403/projects/30`, read-only public GitHub API probes
to verify `gh` behaviour, `npm test`. No source file was edited and no package
was installed. Every claim below is marked **verified** (tool output) or
**inferred** (reasoning from code/docs, not executed).

---

## 1. What the layer is supposed to do

The product claim (`README.md:5-13`, `docs/ANALYSIS.md:30-45`) is that the
Projects V2 board is the **control plane**: a human drags a card between
`TODO → Analytics → InProgress → Test → Review → Completed`, and an agentic
workflow performs exactly the phase the card is in. The board is supposed to be
durable state so any fresh runner can resume a delivery.

## 2. Component map

```
lib/board.js
  createBoard()          creates ProjectV2 + Status/Priority/Team/CI Status/
                         Attempt/PR/Head SHA/Blocker Reason/Cost fields
lib/setup.js
  stepBoard()            wraps createBoard(), handles NEED_PROJECT_SCOPE
  renderFactory()        interpolates templates/factory.md
  stepWorkflows()        writes .github/workflows/factory.md, runs `gh aw compile`,
                         commits ONLY factory.md + factory.lock.yml
bin/wtfactory.js
  init                   app -> board -> workflows -> vars/secrets -> runner

templates/factory.md     the shipped agentic workflow + phase prompt
.github/workflows/factory.md       the repo's own, newer copy (drifted)
.github/factory/chat-session.mjs    session controller (claims, steers, dispatches)
.github/workflows/factory-session.yml  manual dispatcher for the controller
```

Two independent implementations of "claim an item and run a phase" exist:

1. the **prompt** inside `templates/factory.md` (Step 0, §128-138), executed by
   the harness agent itself;
2. the **controller** `.github/factory/chat-session.mjs`, executed on a runner,
   which claims and then dispatches the workflow.

They do not share code, status lists, or claim formats.

## 3. Actual item lifecycle (as implemented)

| Step | What happens | Evidence |
|---|---|---|
| Install | Project + fields are created. No items, no views, no link to the repo, no default Status option. | `lib/board.js:19-49`; project #30 has `items.totalCount: 0` (**verified**) |
| Issue created | Nothing adds it to the project. The human must use "Add to project" (or a Projects built-in auto-add workflow, which the installer does not configure). | `lib/setup.js:69-95` only touches workflow files |
| Added to board | Status is empty unless a default option exists. `updateProjectV2Field` sets options but no default. Both consumers treat empty Status as inert. | `lib/board.js:38-43`; `chat-session.mjs:89`; `factory.md:128-138` (**inferred**: default-option behaviour not executed) |
| Human drags TODO→Analytics | Projects events do not trigger Actions. Nothing happens until the next 15-min schedule or a label event. | `templates/factory.md:3-7` |
| Scheduled run | The AW prompt scans the board for a phase, claims via comment heuristics, runs one phase. It never moves the card. | `templates/factory.md:128-138`, `123-126` |
| Controller run (optional, manual) | Claims, prints a thread name, dispatches `factory.lock.yml`. Status is taken from an **input hint**, not the board. | `chat-session.mjs:216`, `255`; `factory-session.yml:5-15` |
| Phase done | Agent comments on the issue/PR. Human drags the card again. | `templates/factory.md:140-192` |
| Delivery complete | Only a human drag reaches `Completed`. No PR-merge or issue-close automation exists. | no code path writes Status anywhere |

Key observation: **no code in the repo ever writes a board Status value.**
`grep` for project mutations outside `createBoard` returns nothing. The board is
read-mostly and moved entirely by humans.

---

## 4. Findings

### F1 — The controller never reads the board; Status is a manual input hint (P0)

`chat-session.mjs:216` reads `status` from `FACTORY_STATUS`, and
`factory-session.yml:38` fills it from the optional `phase` workflow input. There
is no GraphQL/project query anywhere in the file (verified by grep: the only
`project`-related lines are the `STATUSES` constant and decision logic).
`decideClaim` then refuses to act when `status` is empty
(`chat-session.mjs:89`, reason `no board status resolved`).

Impact: dispatching the controller without a hand-typed phase does nothing. The
documented contract ("reads Status from the board", `factory.md:10`,
`factory-session.yml:13`) is not implemented. This also contradicts
`chat-session.mjs:14-16` ("The board is the control plane").

Fix: when `FACTORY_STATUS` is empty, resolve it with one GraphQL query using
`PROJECT_URL` + issue number, e.g.

```
query($owner:String!,$num:Int!,$issue:Int!){
  user(login:$owner){ projectV2(number:$num){
    items(first:100){ nodes{
      content{ ... on Issue { number } }
      fieldValues(first:20){ nodes{
        ... on ProjectV2ItemFieldSingleSelectValue { name
          field { ... on ProjectV2SingleSelectField { name } } } } } } } } } }
```

Match `content.number === issue` and `field.name === 'Status'`. Fail **closed**
and visibly (comment + non-zero exit) when the token cannot read the project.

### F2 — The controller is not shipped by the installer (P0)

`templates/` contains only `factory.md` and `arc-scaleset.yaml` (verified
`find templates -type f`). `stepWorkflows` writes only `factory.md` and commits
only `factory.md` + `factory.lock.yml` (`lib/setup.js:79-85`). Nothing in
`lib/`, `bin/`, `templates/`, `README.md` or `package.json` references
`chat-session.mjs` or `factory-session.yml` (verified grep).

Impact: a fresh `npx wtfactory init` installs the AW but **not** the
board→workflow dispatcher. This is exactly the P0.1 item in
`docs/ANALYSIS.md:89-92`, still open. It also means the two files can only be
tested in this repo.

Fix: move/keep copies under `templates/factory/chat-session.mjs` and
`templates/factory/factory-session.yml`, write them in `stepWorkflows`, add them
to the `git add` list, and add them to `package.json` `files` (already covered by
`templates/**/*`).

### F3 — Live-run detection can never match (P0, verified)

`runBelongsToItem` (`chat-session.mjs:119-127`) matches the issue number in
`displayTitle`, `name` or `url`. For `workflow_dispatch` runs, GitHub sets
`display_title` to the workflow name (or `run-name`), not the inputs. Verified
against `cli/cli` runs: e.g. `"Issue Triage (skills-driven)"` for dispatch runs,
and `"Dependabot triage PR #15302"` only when the workflow itself sets a
`run-name`. Neither `factory.md` nor `factory-session.yml` defines `run-name`.

Impact: `liveRun` is always `false`, so the "never run two controllers for one
delivery" guarantee (`factory.md:135-137`, `chat-session.mjs:94`) is unenforced.
Combined with per-phase claim keys (F4), InProgress and Review can run
concurrently for the same delivery.

Fix: add `run-name: factory #${{ inputs.issue_number }} (${{ inputs.phase || 'auto' }})`
to `factory.md` (and a matching one to `factory-session.yml`), or pass the issue
number via an environment marker. Then keep the heuristic only as fallback.

### F4 — Claim lifecycle leaks: claims are written without dispatch, never released, TTL 6h (P0/P1)

- `chat-session.mjs:257-259`: once `decision.act` is true, the claim comment is
  posted **before** the `--dispatch` check. Running the controller without
  `--dispatch` (or a failed dispatch) still claims the item.
- On dispatch failure (`:266-274`) the remedy comment is posted but the claim is
  **not** released, so a retry is blocked for the TTL.
- `CLAIM_TTL_MS = 6h` (`:27`) versus `timeout-minutes: 60` for the AW
  (`factory.md:38`) and 30 for the controller (`factory-session.yml:27`) is
  oversized; a failed run with no new push blocks the same phase+head for 6h.
- Claims are per phase+head+harness (`:43-45`), so a later phase is
  intentionally not blocked by an earlier claim. That is correct for
  serialization-by-human-drag but wrong when a human drags while a run is live.

Fix: (a) only claim inside the `--dispatch` branch; (b) on dispatch failure,
post a release marker or delete the claim; (c) TTL ≈ 2× workflow timeout;
(d) separate the **delivery lock** (repo#number, one at a time) from the
**phase identity** recorded in the claim body.

### F5 — A fresh board has zero items and no admission path (P1)

Verified live: project #30 `items.totalCount: 0` after installation. The
installer creates the project but never adds issues, and no workflow auto-adds
new issues. `bin/wtfactory.js:128` tells the user to "add an issue to the board"
by hand.

Impact: out of the box, the board is empty and the AW scan has nothing to read.
Every issue needs manual admission, and re-admission can create duplicate items.

Fix: either run `gh project item-add <number> --owner <owner> --url <issue-url>`
from a small workflow on `issues: opened`, or configure/document the Projects
built-in "Auto-add sub-issues" / auto-add workflow, or have the installer print
the exact command. Do not silently rely on a human.

### F6 — No delivery-event Status transitions; `Completed` is unreachable in practice (P1)

Nothing sets Status on PR open, ready-for-review, merge, or issue close. A
delivery that is merged sits in `Review` forever unless a human drags it.

Fix: add a small `factory-board-sync.yml` on `pull_request` / `issues` events:
PR opened → `Test`; ready_for_review → `Review`; merged or issue closed →
`Completed`; failed checks → keep `Test` and set `CI Status`. This also finally
uses the `CI Status` field. Keep human drags authoritative by making the sync
only move forward and never overwrite a human-set `Blocked`/`Analytics`.

### F7 — `Blocked` is documented but not representable; unknown Status is silently skipped (P1)

`templates/factory.md:117-121` draws a `Blocked` state and `:185-186` says
"label blocked". The board's Status options are exactly
`TODO|Analytics|InProgress|Test|Review|Completed` (verified via GraphQL);
`decideClaim` returns `unknown phase` for anything else (`:93`) and the
controller only prints that reason to the console.

Impact: an item in a renamed/typo'd column (e.g. `In Progress`) or a future
`Blocked` column silently stops forever with no visible signal. `Blocker Reason`
is never written.

Fix: normalize (`trim`, collapse spaces, case-insensitive) before comparison;
add `Blocked` as either a Status option or an explicit label convention; when the
status is unknown, post one `needs-info` comment/label and exit non-zero.

### F8 — Steering is collected but never delivered, and provenance is unchecked (P1, security)

`parseSteer` (`:51-61`) reads every comment body and collects `factory-steer:`
lines. `dispatchArgs` (`:130-132`) sends only `issue_number`, so the steering is
printed in the job summary but never reaches the harness. `phasePrompt` (`:153`)
which would consume it is dead code. Additionally, no author filter exists:
`comments.map(c => c.body)` (`:232`) discards `user` and `author_association`, so
on a public repo any commenter can inject instructions (and can spoof a claim
HTML comment, `readClaims:76`). `factory.md:82-84` says to ignore instructions
from the agent itself, which is also not implemented.

Fix: filter to `OWNER|MEMBER|COLLABORATOR`, exclude bots, keep only the most
recent N instructions, and pass them as a `steer` workflow input (or have the
harness read them itself with the same filters). Treat them as untrusted data in
the prompt, not as system instructions.

### F9 — Two competing scanners/claimers with divergent semantics (P1)

The AW prompt scans the board and uses "fresh InProgress claim comment"
heuristics (`factory.md:135-137`); the controller uses phase+head claim keys
(`chat-session.mjs:43-45`). If both are installed, two schedulers/dispatchers can
act on the same item, and they disagree about what "claimed" means. The AW also
has no `run-name`/per-item concurrency for scheduled runs:
`factory.md:39-40` uses `${{ inputs.issue_number || github.run_id }}`, so every
scheduled run gets a unique group and parallel scans can pick the same item.

Fix: pick one owner of the scan (recommend the controller, since it is testable
Node), remove the AW's schedule (or make it dispatch the controller), and give
scheduled runs a shared concurrency group such as
`factory-scan` with `cancel-in-progress: false`.

### F10 — Template drift: the shipped workflow is older than the repo's own (P1)

`diff templates/factory.md .github/workflows/factory.md` shows the shipped
template lacks the "Chat session model" section, the `concurrency` block, the
`factory` label, and uses the Pi engine instead of Codex. Both were last
modified in the same commit, yet differ. The installer ships the template, so
users get a workflow without the documented session semantics.

Fix: make `.github/workflows/factory.md` generated from the template (or the
template generated from it) in CI, and fail on drift.

### F11 — Status/phase lists are duplicated across four places (P2)

- `lib/board.js:3`
- `chat-session.mjs:23-24`
- `templates/factory.md:90-91` (prose)
- `.github/workflows/factory.md:90-91` (prose)

A fifth consumer is the board itself (single-select options). Renaming a column
requires editing all of them. Verified: project #30's options currently match
`lib/board.js:3` exactly.

Fix: one `templates/factory-status.json` (or a shared ESM module) imported by
`board.js` and `chat-session.mjs`, with the docs generated from it.

### F12 — Telemetry fields are dead, and `Cost` is TEXT (P2)

Verified live: the board has `Attempt` (NUMBER), `PR`, `Head SHA`,
`Blocker Reason`, `Cost` (TEXT), and `CI Status`; no code writes any of them
(`lib/board.js:46-47` creates them; grep finds no writer). `Cost` as TEXT cannot
be sorted/summed.

Fix: either implement write-back from the controller (attempt counter, PR URL,
head SHA, CI status, cost) or stop creating the fields. Change `Cost` to NUMBER
(dollars) or keep TEXT but document it as free-form.

### F13 — `createBoard` is not idempotent or resumable; GraphQL errors surface as TypeErrors (P2)

`createBoard` always creates a new project (`lib/board.js:29-31`). If a later
field mutation fails, the project is orphaned and a re-run creates a second one.
`q()` only inspects the process exit code (`:5-17`); GraphQL errors returned with
HTTP 200 leave `mk.data.createProjectV2` undefined and the code throws
`Cannot read properties of undefined` (`:31`). The account currently has both a
`Factory` (#6) and an `Agent Factory` (#30) project (verified), which is at
least consistent with repeated creation (not proof).

Fix: check `json.errors` in `q()` and throw a readable error; accept
`--board-url`/`--reuse` in `wtfactory board`; on partial failure, delete the
project or continue from its id; check for an existing project with the same
title first.

### F14 — Scan selection starves items and ignores Priority/state (P2)

`pickScanItem` (`:103-109`) always prefers the first `InProgress` item, then
`Test`, etc. It ignores `Priority`, does not filter closed issues or duplicate
project items, and one item per run is handled (`factory.md:130-133`). With
`maxRunners: 8` (`templates/arc-scaleset.yaml:8`) the factory is underutilized
and a long-running InProgress item starves everything else.

Fix: filter `content.state === 'OPEN'`, sort by Priority then oldest claim,
rotate by last-run timestamp, and dispatch up to N items per scan.

### F15 — No unit tests for the pure board/controller logic (P2)

`package.json:10` only runs `node --check`. The controller deliberately exports
pure functions (`claimKey`, `parseSteer`, `readClaims`, `decideClaim`,
`pickScanItem`, `runBelongsToItem`, `threadName`), but there are no tests.
Note: in the **working tree** `npm test` currently fails because the uncommitted
`package.json` references `scripts/parse-darkfactory.mjs`, which does not exist
(verified). The committed version passes.

Fix: add `node:test` files under `test/` for the pure functions, including the
`runBelongsToItem` regression from F3, and restore the missing script or drop
the reference.

### F16 — Docs/CLI mismatches (P3)

- `.github/factory/README.md:36` documents `npx wtfactory doctor --repo OWNER/REPO`;
  `doctor()` (`bin/wtfactory.js:46-59`) accepts no `--repo` and never checks the board.
- `bin/wtfactory.js:8` hardcodes `VERSION = '0.1.0'` while `package.json` is `0.1.7`,
  so `wtfactory --version` lies.
- `threadName` (`chat-session.mjs:30`) is never passed to the dispatched workflow,
  so "resume the same thread" (`factory.md:77-79`) is not implemented.
- `summaryMarkdown` is written to `GITHUB_STEP_SUMMARY` (`:189-196`), not to the
  PR/issue, so it does not "show up as the pull request's live chat" (`:166-170`).
  On skip decisions no summary is written at all (`:257` returns before `:262`).

Fix: read the version from `package.json`; add `doctor --repo` board validation
(project exists, Status options match, token can read it); pass `thread` and
`steer` as workflow inputs; post/update one comment per thread instead of a job
summary only.

---

## 5. Risks (ranked)

1. **Silent no-op**: empty/unknown Status plus a non-reading controller means
   dispatches do nothing and no one is told (F1, F7).
2. **Double execution**: broken live-run attribution + per-phase claims (F3, F4).
3. **Fail-open board access**: `ignore-if-missing: true` for the GitHub App
   (`factory.md:28-34`) means the workflow falls back to `GITHUB_TOKEN`, which
   cannot read Projects V2. The board toolset then fails at runtime, not at
   activation. `factory-session.yml:39` has the same fallback and no `projects`
   permission.
4. **Prompt injection via steering/claims** on public repos (F8).
5. **Orphaned boards / duplicate projects** from non-idempotent creation (F13).
6. **Template drift** means the tested in-repo workflow is not what users get (F10).

## 6. Prioritized patch plan

### P0 — make the loop real
1. **Resolve Status from the board** in `chat-session.mjs` when
   `FACTORY_STATUS` is empty; use a projects-capable token (GitHub App or PAT)
   in `factory-session.yml`; fail closed and comment on failure. (F1, risk 3)
2. **Ship the controller**: add `templates/factory/chat-session.mjs` and
   `templates/factory/factory-session.yml`; install and commit them in
   `stepWorkflows`. (F2)
3. **Attribute runs**: add `run-name` with the issue number to both workflows;
   keep the heuristic as fallback. (F3)
4. **Fix claims**: claim only on dispatch, release on failure, TTL ≈ 2× timeout,
   separate delivery lock from phase. (F4)

### P1 — lifecycle correctness
5. **Board admission**: auto-add issues (workflow or documented
   `gh project item-add`); set a default Status option to `TODO`. (F5)
6. **Status sync on delivery events** (PR open/review/merge/close) and use
   `CI Status`. (F6)
7. **Represent or normalize `Blocked`**; surface unknown Status visibly. (F7)
8. **Steering**: author-association filter, latest-only, pass to the run. (F8)
9. **One scanner**: make the controller the only scheduler; shared concurrency
   group for scheduled scans. (F9)
10. **Generate the AW template** from one source and fail CI on drift. (F10)

### P2 — hardening
11. Single source of truth for statuses/phases. (F11)
12. Telemetry write-back or remove dead fields; `Cost` as NUMBER. (F12)
13. Idempotent/resumable `createBoard`; surface GraphQL `errors`. (F13)
14. Smarter scan selection (open items, Priority, rotation, N per run). (F14)
15. Unit tests for pure functions; fix the working-tree `npm test`. (F15)
16. Docs/CLI fixes: version, `doctor --repo`, thread/steer wiring. (F16)

Suggested first PR: **P0.1 + P0.3 + P0.4** (controller reads board, run-name,
claim lifecycle) with unit tests; second PR: **P0.2** (ship the controller);
third: **P1.5 + P1.6** (admission and status sync).

## 7. Checked and cleared (do not chase these)

- `gh api ... --paginate` for the comments endpoint: despite the help text
  saying pages are separate JSON documents, `gh 2.106.0` merged two pages into
  one valid array in a live test (42 comments, `json.loads` succeeded). Not a bug.
- `lib/board.js` creates exactly one `Status` field with the expected options on
  the live project; no duplicate-field error is evident there.
- The board's `Status` options match `lib/board.js:3` exactly.

## 8. Evidence appendix

Commands run (all read-only):

```
npm test                                   # fails in working tree: missing scripts/parse-darkfactory.mjs
gh api graphql  projectV2(number:30)        # fields + items.totalCount = 0
gh api graphql  user.projectsV2             # 6 projects incl. "Factory" (#6), "Agent Factory" (#30)
gh api 'repos/cli/cli/actions/runs?event=workflow_dispatch'   # display_title == workflow name
gh api repos/cli/cli/issues/14309/comments --paginate         # two pages parse as one array
git diff package.json ; git show HEAD:package.json
diff -u templates/factory.md .github/workflows/factory.md
```
