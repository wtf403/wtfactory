# wtfactory STATUS

Last updated: 2026-12-12 (cycle 72: T-095 the CLI rejects an unknown or misspelled option instead of running a real install)
Manager state: `.factory/state.json` · Goal: `FACTORY_GOAL.md` · Cycle brief: `node scripts/factory-manager.mjs`

## 0. Cycle 13–18 deliveries (all merged to `main`, green CI)

- **T-017** (#62) App manifest minimized; **T-018** (#64) template-substitution validation;
  **T-019** (#65) subprocess timeouts; **T-016** (#66) fail-closed AW + session preflight.
- **T-020** (#67) App-token permissions now match the manifest (lock↔manifest test).
- **T-021** (#70) App setup usable by non-maintainers: manifest inlined for `file://`,
  slug ownership checked, installation id threaded into the ARC runbook.
- **T-022** (#71) Board is the control plane: fixed `const status` reassignment that
  broke every hint-less run, wired `--scan` (scheduled) via `pickScanItem`.
- **T-023** (#72) ARC `githubConfigUrl` uses the repository URL; helm runbook no longer
  overrides the generated file with `<OWNER>` placeholders.
- **T-024** (#74) idempotent re-runs: setup branch/PR reuse, board reuse by title, scale-set overwrite guard,
  checked git statuses. **T-025** (#75) capability-based preflight (board / dry runs do not need gh-aw).
- **T-026** (#77) ARC runner hardened and pinned: no service-account token, dropped capabilities,
  seccomp/resources; runner image 2.339.0 and charts 0.15.1; namespace/runner-group/max-runners/
  container-mode wired and validated; doctor reports kubectl/helm.
- **T-030** (#80) board Status is normalized (case/space-insensitive) at read and decision time, and an
  unknown column now posts one needs-info comment and exits non-zero instead of stopping silently.
- **T-031** (#82) a cancelled prompt aborts the install (`CancelledError` → `Cancelled.`, exit 130)
  instead of storing the literal `Symbol(clack:cancel)` as a secret or id.
- **T-032** unattended installs: `--yes` never prompts (no browser either), and secrets come from
  `PI_API_KEY` / `APP_PRIVATE_KEY` / `APP_ID` / `APP_INSTALLATION_ID`; the same env vars are used
  instead of prompting even without `--yes`.
- **T-033** docs/CLI drift (I-18): `arc --help` is now a real help path, `.github/factory/README.md`
  no longer advertises the nonexistent `doctor --repo`, and the README copy-paste line is gone.
- **T-034** end-of-run summary: `init` prints a checklist (board, setup PR, runner, which secrets are
  set) and the same checklist as "Partial install" when a later step throws.
- **T-040** (#91) telemetry write-back to the board (Attempt/PR/Head SHA/Blocker Reason).
- **T-041** token-scope preflight: a real install checks `repo`, `workflow` and `project` (unless
  `--board-url`) before the App step and prints the exact `gh auth refresh -s ...` command; a token
  whose scopes cannot be read (App token, fine-grained PAT) is never blocked.
- **T-042** steering delivery: the session controller hands its parsed, trust-filtered
  `factory-steer:` text to the dispatched run as the `steer` workflow input (capped at 4000
  chars); both workflow docs declare it and tell the agent it may redirect the work, never the
  process.
- **T-043** controller entry point hardened: the work-item number must be digits before it is
  used in an API path or dispatch input (`itemNumber()`), and the session step no longer exports
  `OPENAI_API_KEY` as an unread `AGENT_API_KEY`.
- **T-044** `repoExists()` distinguishes a real 404 from an auth/network failure: only "not found"
  means "create the repository first", anything else is raised with the gh error text.
- **T-045** board admission (labeled open issues reach the board as `TODO`, never duplicated);
  **T-046** the setup commit stages the compiled `.github` tree (action lock included);
  **T-047** the scan skips an item labeled `blocked`.
- **T-048** delivery-event Status transitions: the installed `board-sync.mjs` +
  `factory-board-sync.yml` move a card forward on PR/issue events (`Test` → `Review` → `Completed`),
  write `CI Status` from PR check runs, and never overwrite a `blocked`/`Analytics` item or an
  unknown column. `Completed` is now reachable without a human drag (F6).
- **T-049** docs validation (D16): `test/docs.test.js` checks the corpus manifest/stats against the
  real files, every count claimed in `docs/README.md`/`docs/ANALYSIS.md` against the corpus, and
  every relative link in the bridge docs and corpus indexes.
- **T-050** the release workflow's installer dry run is real: it targets the existing
  `wtf403/wtfactory` repo with a token (not `octo/nope`, which exits at `repoExists`) and no
  `|| true`, and asserts the plan reached "Dry run complete". A regression test pins the step.
- **T-051** `.github/factory/README.md` now ships with the controller it documents (D5): it is in
  `FACTORY_INSTALL_FILES` and `package.json files`, and it describes the shipped Pi engine
  (`PI_PROVIDER_BASE_URL` + `OPENAI_API_KEY`) instead of the contradictory Copilot/Codex story.
- **T-052** the installer creates the `factory` admission label (idempotently, never overwriting an
  existing one), so a fresh board can actually receive work; the docs no longer tell the user to
  run `gh label create factory` by hand.
- **T-053** repo hygiene (D-series P2): `.gitignore` covers the unrelated local checkouts and build
  output (`ai-software-factory/`, `storybook/`, `www/`), so `git status` is clean and a 288 MB
  directory can never be committed by accident.
- **T-054** the App manifest code is exchanged for the App credentials (github-layer P1-5): GitHub
  already generated the private key when the App was created from the manifest, so the installer now
  takes `--manifest-code` (or `APP_MANIFEST_CODE`), validates the returned PEM and writes `APP_ID` +
  `APP_PRIVATE_KEY` without a paste prompt. The manifest page's dead `wtf403/factory` URL is fixed.
- **T-055** template drift (F10): the shipped `templates/factory.md` now carries the Chat session
  model section and the `factory` label the repo's own workflow had; a regression test renders the
  template and fails on any prose drift from `.github/workflows/factory.md`.
- **T-056** scale-set input validation (A12 remainder): `githubConfigUrl` is validated (single
  line, no quotes, http(s) URL) before it enters the YAML, and `githubConfigUrlFor` rejects a
  non-slug owner/repo, so a crafted `--org`/`--repo` can no longer inject keys into `arc-scaleset.yaml`.
- **T-057** one state machine (D11): Step 0's claim check now describes what `chat-session.mjs`
  implements (claim keyed by head+harness+phase, 2 h TTL, release on failed dispatch, live-run guard)
  instead of the old "fresh InProgress claim comment" rule, in both the template and the repo workflow.
- **T-059** merge-risk rubric (ANALYSIS roadmap Phase 2.1): the `InProgress` prompt now requires
  every PR body to carry `Merge risk: Low|Medium|High` (with why), the least-confident part, the
  production failure mode and an unverified-assumptions table. `Merge Risk` is a board field, and
  `board-sync.mjs` writes it from the PR body (labeled line only, never guessed from prose).
- **T-058** CI Status write-back actually lands: `board-sync.mjs` wrote `CI Status` as a **text**
  mutation with `passing`/`failing`, while the field is a single select with
  `pending/passed/failed/timed_out` options, so Projects V2 rejected every write. It now writes the
  option id (like `Status`) with the board's own vocabulary, `CI_STATUSES` is exported from
  `lib/board.js` and the sync test asserts every mapped value is one of its options.
- **T-060** policy gating (ANALYSIS roadmap Phase 2.2): `.github/factory-policy.yml` sets the
  auto-approval boundaries (max merge risk, max changed lines, protected paths) and
  `board-sync.mjs` enforces them on pull requests: a PR outside them moves to `Review` instead of
  `Test`, the reason is written to `Blocker Reason`, a stale policy blocker is cleared, and an
  unreadable changed-file list fails closed. The installer writes the default policy only when the
  target repo has none, so a tuned policy is never overwritten.
- Release tags: v0.1.16 … v0.1.50.
- Verification per task: `npm test` (65 → 93 tests, all passing), `init --dry-run` exit 0, `doctor` green.
- **T-061** the board-sync workflow never started: all 26 runs were 0-job startup failures. `on.workflow_run`
  had no `workflows:` list, which GitHub rejects when parsing the whole workflow. Added the upstream
  list (Release, Autonomous development process) and `workflow_dispatch`; a dispatch now creates the
  sync job. It still stops at the fail-closed preflight because this repo has no Projects-capable
  `GH_AW_GITHUB_TOKEN` secret (only NPM_TOKEN, OPENAI_API_KEY, PI_PROVIDER_API_KEY), which a human
  must provision.
- **T-062** the board sync can authenticate as the factory App: `factory-board-sync.yml` mints an
  installation token from `APP_ID` + `APP_PRIVATE_KEY` when the App is configured (it already has
  projects write) and falls back to `GH_AW_GITHUB_TOKEN`; with neither it still fails closed, now
  naming both options. The session controller keeps needing the PAT because it dispatches workflow
  runs (`actions: write`, which the App lacks).
- **T-063** (BLOCKED) npm publish has never advanced past 0.1.7: the publish step of Release run
  48839415966 got `404 PUT https://registry.npmjs.org/wtfactory` even though the package is owned by
  wtf403, and both the repo `NPM_TOKEN` and the local `~/.npmrc` token are unauthorized. Rotating the
  npm token and updating the repo secret is a human credential decision. The auto-publish loop hides
  this by tagging a new version on every push (it refuses to reuse a tagged version).
- **T-064** one document for the state machine: `docs/orchestration.md` now states who may move a
  board card (Status table with the owner of each transition), draws the state diagram, names the
  actors (controller, delivery sync, AW, installer) and tabulates every guard with what it stops
  (concurrency groups, the claim key + 2 h TTL + release marker, the live-run check, trusted authors,
  digits-only numbers, the steering cap, admission dedupe, the `blocked` label, scan phase preference,
  forward-only Status, the policy gate and the fail-closed preflights). It also records the rule that
  reconciles the AW's Step 0 with the controller: the controller owns claims and scanning, the AW
  never scans or claims. Indexed from `docs/README.md`.
- **T-065** docs truth: six rows of `docs/ANALYSIS.md` still described gaps fixed cycles ago. Rows
  8 (fail-closed App credentials), 9 (delivery-event Status moves + controller telemetry), 12
  (fail-closed + the remaining `bash: ["*"]`), 13 (merge-risk grading + policy gating), 17 (populated
  telemetry; `Cost` still unpopulated) and 18 (risk grades are recorded but not PR badges) now match
  `templates/factory.md`, `chat-session.mjs` and `board-sync.mjs`; roadmap Phase 1 item 2 is marked
  PARTIAL with what remains, and the table is stamped with the review date and release.
- **T-066** `wtfactory arc --force` actually works: the flag was documented but `cmdArc` never read
  it, so a customized `arc-scaleset.yaml` could not be overwritten from the CLI (only `init --force`
  was wired). `cmdArc` now passes `{ force }` to `writeScaleSet` and the arc usage lists `--force`;
  `test/cli.test.js` runs the real CLI in a temp dir and asserts refuse-keep-then-force. `npm test`
  157/157.
- **T-067** the npm tarball can no longer silently miss a file the installer reads: `test/setup.test.js`
  derives the required set from `FACTORY_INSTALL_FILES` plus every template the code loads
  (`factory.md`, `factory-policy.yml`, `arc-scaleset.yaml`, the App manifest assets) and asserts each
  is matched by `package.json files` and exists on disk. Proven red by removing one `files` entry,
  green after restoring it. `npm test` 157/157.
- **T-068** the CLI flag parser is strict: a valueless value flag no longer becomes boolean `true`
  (`--app` used to open `/apps/true`, `--max-runners` became 1), `--name=value` is accepted, and the
  new `value()` helper exits 1 naming the flag when the value is missing. Every value-taking option
  uses it; boolean flags are unchanged. CLI regression tests cover all three behaviours. `npm test`
  160/160.
- **T-069** hotfix for T-068, which was merged with red CI (a process error: the merge ran without
  checking the check exit code). `value()` treated an empty default as a missing value, so
  `init --dry-run` without `--pi-base` exited 1. `parseValue` now errors only when the flag is
  actually present without a value, and the parser moved to `lib/args.js` with unit tests including
  the empty-default regression. `npm test` 165/165 and the exact release dry-run step exits 0.
- **T-070** ARC/DinD agent-job staging: on a real k3d ARC runner the agent job died twice before Pi CLI started. gh-aw v0.88.7 stages a Copilot CLI the runner image lacks (`cp ""` kills the job), and `start_cli_proxy.sh` bind-mounts the TLS/MCP-log dirs with the runner path as the source, which the DinD daemon resolves to an unwritable runner-root path (`failed to write CA cert: permission denied`). The template now seeds a Copilot stub only when no real CLI exists (a real one is untouched; the stub exits 127 if Copilot is ever really invoked) and, only on the DinD tcp endpoint, rewrites those two bind sources to the daemon-visible `/tmp/gh-aw` prefix, failing closed if the proxy script changes shape. Five behavioural tests execute the shipped scripts; the compiled scratch template places the stub before Copy Copilot and the TLS fix before Start MCP Gateway / Start CLI Proxy. `npm test` 170/170. Ported from PRs #68/#69.
- **T-071** the ARC scale set is part of the install: `init` used to write `arc-scaleset.yaml` into whatever directory it was run from (polluting the installer's own source tree) while the target repo never got it. `stepWorkflows` now renders it with the same validation as `wtfactory arc`, ships it at the repo root in the setup PR, and lists it in the dry-run plan; `stepRunner` writes only when given an explicit `outDir`. The helm runbook says the file ships with the setup PR. Regression test: no cwd write, explicit `outDir` still writes, dry-run plan includes it. `npm test` 171/171. Ported from PR #63.
- **T-072** (#120) the session controller's `main()` path is tested end to end: the hermetic fake `gh` now answers the Projects V2 board query, issue comments, `pr list`, `run list` and `workflow run`, and a subprocess test runs `chat-session.mjs` with `GITHUB_REPOSITORY`/`FACTORY_NUMBER`/`PROJECT_URL` but **no** `FACTORY_STATUS` hint, asserting exit 0, no crash on stderr, the `InProgress` decision, no held claim and the trusted steering input in the dispatch plan. A second test copies the controller with the old `const status` reassignment reintroduced (T-022) and asserts it reports `Assignment to constant variable` and loses the decision, so the test is proven red; the mutation is asserted to apply so a refactor fails loudly. `npm test` 173/173.
- **T-073** (#121) the dispatch claim lifecycle is covered end to end (board-layer F4/D10): with `--dispatch` and a failing `workflow run`, the controller exits 1, posts the claim comment before the attempt, then a `factory-release` comment naming the exact key `o/r#7@no-head:codex:InProgress` and reason, then the remedy; on success it exits 0 with exactly one run, one claim and no release. `npm test` 175/175.
- **T-075** `minRunners` is no longer hardcoded: `renderScaleSet` takes it (default 0, non-negative integer, never above `maxRunners`), the template uses `__MIN_RUNNERS__`, and `--min-runners` is wired through `wtfactory arc`, `init`, `stepWorkflows` and `stepRunner` with CLI and render tests. `npm test` 177/177.
- **T-076** controller observability and portability (F16 remainder): the direct-invocation check compares the resolved, symlink-free paths of `argv[1]` and `import.meta.url` instead of matching a POSIX basename suffix (a Windows `argv[1]` never matched, and any other file named `chat-session.mjs` could trigger `main()`), and the job summary is written before the skip return so a run that decides not to act still says why (claim held, live run, TODO...). `npm test` 179/179.
- **T-077** the chat thread reaches the dispatched run (F16): `dispatchArgs` sent only `issue_number` and `steer`, so the AW prose promising "resume the same thread" had no thread to resume. It now takes `thread` and appends `-f thread=<name>` (`main()` passes `threadName(repo, number, harness)`); both workflow docs declare the `thread` input and Step 0 uses `inputs.thread` as the chat identity. `npm test` 179/179, `gh aw compile` 1 succeeded 0 warnings.
- Note: the research P0s in `docs/research/github-layer.md` (P0-1/2/3/7) were already fixed on `main`; the
  reports are stale for those items and are re-audited before a cycle trusts them.
- **T-081** the published tarball is tested as a product, not just as a file list: `test/package.test.js`
  runs `npm pack`, lays the tarball out as an installed `node_modules/wtfactory` (runtime deps symlinked
  from the checkout, so it is offline), and runs the CLI from an unrelated cwd with a fake `gh`:
  `--version` equals `package.json`, the shipped template and controller exist, a dry-run `init`
  reaches "Dry run complete", and the cwd stays empty. Proven red by dropping
  `.github/factory/chat-session.mjs` from `package.json files`. `npm test` 182/182.
- **T-082** the independent verifier (roadmap Phase 3, locally testable half): `.github/factory/verifier.mjs`
  + `factory-verify.yml` run on every pull request. It builds a clean `git worktree` of the PR head,
  restores the whole `test/` tree from the base commit and removes PR-only test files, pins the base
  `package.json` scripts, and runs `npm test` (the hidden oracle), so a PR cannot pass by editing the
  tests it is judged by or weakening the test command. It flags test weakening (net-lost
  assertions/deleted files/unreadable diff, with a `test-removal:` escape hatch), reuses the policy
  review, maps the linked issue's acceptance checklist to the PR body (`AC1..ACn` →
  verified/unverified/referenced/missing; a PR referencing none fails), and posts one sticky verdict
  comment; the check exits non-zero on failure. `oracle-exception:` is the explicit escape hatch for
  a deliberate behaviour change that supersedes an old test. `npm test` 196/196.

## 1. Verified project snapshot

- Branch `main`, HEAD after the v0.1.90 release (a merge to `main` triggers the release workflow).
  The tracked tree is clean. Untracked local directories (`ai-software-factory/`, `storybook/`,
  `www/`, `.github/workflows/pages.yml`) are unrelated checkouts sitting in the working directory
  and are never committed by the factory.
- `node --check` passes for `bin/wtfactory.js` and every `lib/*.js`.
- `npm test` **PASSES** (exit 0) and runs a behavioural suite (`node --test test/*.test.js`, 182 tests):
  setup PR step, `defaultBranch()`, `have()`, the App manifest page, board payloads, controller
  claim acquire/release/TTL and trust, ARC scale-set rendering/hardening/pinning, and the syntax checks
  (now including `.github/factory/chat-session.mjs`). Cycle 1 removed the dead
  `scripts/parse-darkfactory.mjs` check from the test script and dropped the `docs:sync` script; the
  vendored corpus is documented as read-only in `docs/README.md`. See T-001, T-004, T-005, T-006,
  T-007, T-008, T-009, T-012 and T-026 in section 6.
- `node bin/wtfactory.js --version` prints `0.1.90`, read from `package.json` (`createRequire`), so the CLI
  and package version cannot drift again. See the T-002 entry in section 6.
- `node bin/wtfactory.js doctor` → all green (node v26.7.0, gh, gh auth, gh aw, git); kubectl/helm are
  reported as informational rows because they are only needed on the ARC cluster host.
- `node bin/wtfactory.js init wtf403/wtfactory --dry-run` → exits 0 and prints the full plan. The runner
  section pins `runnerScaleSetName` to the workflow label, omits `runnerGroup` unless explicitly
  requested, and prints the `kubectl create secret arc-github-secret` step (T-007). The shipped AW now
  sets `run-name: factory #<issue>` so the controller's live-run check can match a dispatched run
  (T-008). There is no default model gateway any more: without `--pi-base`/`PI_PROVIDER_BASE_URL` the
  dry run warns and uses a `<model-gateway>` placeholder, while a real run exits 1 (T-010); plaintext
  http is refused unless it is loopback or `--insecure-http` is passed. The helm runbook no longer
  overrides the generated file: `githubConfigUrl`, `runnerScaleSetName`, `containerMode` and
  `maxRunners` live only in `arc-scaleset.yaml`, both chart installs are pinned to 0.15.1, and the
  runner image to 2.339.0 (T-023, T-026).
  Note: during the cycle-6 brief a transient GitHub API 504 made this check fail (`Repo not found`);
  re-running it minutes later passed with exit 0.

## 2. Research chat salvage

Five research chats were spawned 2026-12-11. Four produced substantial reports (1,434 lines total)
under `docs/research/`; the fifth ("factory docs") produced nothing.

| Chat | Output | State |
|---|---|---|
| installer flow | `docs/research/installer-flow.md` (313 lines) | finished, useful |
| github layer | `docs/research/github-layer.md` (302 lines) | finished, useful |
| board layer | `docs/research/board-layer.md` (399 lines) | finished, useful |
| arc runner | `docs/research/arc-runner.md` (420 lines) | finished, useful |
| factory docs | `docs/research/factory-docs.md` (438 lines) | present; used by cycle 1 (T-001) |

`docs/research/*.md` is tracked and indexed from `docs/README.md`. No commits were made by the chats.

## 3. Consolidated P0 findings (deduplicated across reports)

Installer / GitHub layer:
- `have()` in `lib/gh.js` is no longer shell-dependent → **FIXED (T-003)**: resolves executables against
  `PATH` with `fs.accessSync(X_OK)` on POSIX and `where` (no `-v`) on Windows.
- `gh pr create` prints a URL, but `lib/setup.js:88-90` parses it as JSON → `init` throws after creating the PR.
  → **FIXED (T-004)**: the PR step now uses `gh()` text output (`openSetupPr`/`prUrlFrom`) and a stubbed-gh
  regression test runs in `npm test`.
- `defaultBranch()` in `lib/gh.js` no longer JSON-parses a `--jq` string → **FIXED (T-005)**: it reads
  `defaultBranchRef.name` from the JSON object; live check `defaultBranch('cli/cli')` → `trunk`.
- `--version` was hardcoded `0.1.0` (`bin/wtfactory.js:8`) → **FIXED (T-002)**: now read from `package.json`.
- The App-creation hint now resolves the manifest page shipped inside the package
  (`templates/agent-factory/create-app.html`), and `init` checks `repoExists` before printing any App
  hint → **FIXED (T-006)**.
- Default App slug `wtfactory` is the maintainer's App; no ownership check.
- Default model gateway was plaintext HTTP to a hard-coded public IP → **FIXED (T-010)**: no default;
  `gatewayPolicy()` requires an explicit https URL, refuses non-loopback http unless `--insecure-http`,
  and warns whenever http is used.
- Session controller now ships with the installer → **FIXED (T-015)**: `stepWorkflows` writes
  `.github/factory/chat-session.mjs` and `.github/workflows/factory-session.yml` from the package into
  the setup PR. The controller reads the board, honours claim release and TTL, and filters untrusted
  commenters (T-008, T-009).

ARC runner:
- Default runner group is the scale-set name (`arc-factory`), which normally does not exist → registration fails.
  → **FIXED (T-007)**: `runnerGroup` is omitted unless explicitly passed; ARC then joins `Default`.
- `arc-github-secret` is referenced but never created. → **FIXED (T-007)**: the YAML header and the helm
  instructions now document the exact `kubectl create secret` command (chart does not create it).
- Workflow label and scale-set name can drift (`init --runner foo` writes `runs-on: foo`, scale set stays `arc-factory`).
  → **FIXED (T-007)**: `runnerScaleSetName` is pinned to `--runner`, the drifting interactive prompt is gone, and a test asserts `runs-on` equals `runnerScaleSetName`.
- Remaining: privileged dind sidecar by default (A6; the runner container is hardened, but Docker-in-Docker
  itself needs privileged and the default container mode stays `dind` because switching needs a live
  cluster to verify), NetworkPolicy (requires cluster), secrets in the engine environment (A7, design change).

Board layer:
- Controller now reads the board Status (Projects V2 GraphQL) when no phase hint is given, fails
  closed with an issue comment and non-zero exit when it cannot, claims only on `--dispatch`,
  releases the claim when dispatch fails, and uses a 2h TTL → **FIXED (T-008)**. The AW sets
  `run-name` so live-run detection can match.
- `chat-session.mjs` now filters comments by `author_association` (OWNER/MEMBER/COLLABORATOR) or a
  bot allowlist before steering or claiming → **FIXED (T-009)**.

Docs:
- `docs/ANALYSIS.md` marks subsystems "Covered" (e.g. execution environments) where the research reports
  show only a template exists. Docs do not match code.
- The fifth research report (architecture/orchestration/quality) is missing; `docs/ANALYSIS.md` covers part of it.

## 4. Can this run fully autonomously yet?

Partially. The loop can run unattended for local, verifiable work (npm test, syntax checks, unit tests,
dry-run installer, docs), which is most P0/P1 items. It must stop and ask for anything touching the live
GitHub App/board, a Kubernetes cluster, credentials, or irreversible external state. There are also no
behavioural tests yet, so the manager's first job includes building the verification it will rely on.

## 5. Next task

Cycle 72 shipped T-095: a misspelled option no longer runs the dangerous thing.
`parseFlag` returns the default for a flag it never finds, so `init --dryrun OWNER/REPO` (or
`arc --runnr x`) looked like a normal run and proceeded as a **real** install with no dry-run guard,
and `--dry-run=false` read as true because a boolean flag is `Boolean('false')`. For an installer
that opens an App page and creates a board, a typo silently doing the live thing is the worst
failure mode. `lib/args.js` gains `unknownOptions()` (skips each value-taking flag and its value, so
`--max-runners -1` is a value, not an option) and `closestOption()`; `bin/wtfactory.js` declares
every option each command reads, rejects anything else before doing any work, rejects `=value` on a
boolean, and `init --help` now prints the options instead of a bare usage error. Two new CLI tests
were proven red first (the typo reached the real gateway check; `--dry-run=false` completed a dry
run); `npm test` 227/227.
Cycle 71 shipped T-094: the repository policy gate no longer widens silently.
`.github/factory/board-sync.mjs` `parsePolicy()` only understood block-style YAML, so a valid
flow-style list (`protected_paths: [lib/auth/, database/migrations/]`) parsed as an **empty**
protected-path list, and a recognized setting whose value it could not read (`max_changed_lines:
4OO`, `max_merge_risk: extreme`) silently kept the permissive default. Both let a pull request
outside the repo's boundaries reach `Test` with no human: the only gate the factory has, silently
off. `flowSequence()` now reads `[a, "b", c]` (quoted items, commas inside quotes, an unbalanced
quote is unreadable), and a recognized key with an unreadable value (unknown grade, non-integer
line budget, scalar `protected_paths`, an `auto_approve` flow map, or the key spelled without its
colon) sets `policy.unreadable`, which `policyReview()` turns into a `Review` hold naming the bad
line. Unknown keys stay ignored and the shipped `protected_paths: []` still parses to the
dark-factory defaults. Two new tests in `test/board-sync.test.js` were proven red against the old
parser (the flow list came back `[]`, no fail-closed flag) and green after the fix; `npm test`
225/225.
Cycle 70 shipped T-093 (#134): `init` no longer reads the repository from `args[1]` blindly.
`lib/args.js` `positional()` returns the first non-flag token, skipping each value-taking flag and its
value, so `wtfactory init --dry-run OWNER/REPO` (a flag before the repo) reaches the dry-run plan and
a flag's value (a board URL, a model gateway) is never mistaken for the repository; `--repo
OWNER/REPO` is accepted as an explicit alternative and the help lists it. A hermetic CLI test
(fake gh) covers all three, proven red against the old code.
Cycle 69 shipped T-092 (#133): the board queries of both standalone scripts now read each issue's
labels and the project's fields at GitHub's per-connection maximum (100) instead of 20 and 50, the
`gh run list`/`gh pr list` calls carry an explicit limit instead of gh's 30-item default, a read that
hits its page cap is logged instead of returned as complete, and an already-existing admission label
no longer aborts the install. Cycle 68 shipped T-091 (#132): every field value of an item, every
project of an owner and every field of a project is read across pages (the nested fieldValues cursor
by item id in both standalone scripts, `followPages` in `lib/board.js`), so a Status past page one can
no longer be silently dropped. Cycle 65 shipped T-089 (#130): the verify gate no longer runs the pull
request's own `verifier.mjs`/`board-sync.mjs` (it restores them from the base commit), the
direct-invocation guards compare resolved paths, and the workflow step is executed as a test against
a PR that neuters the verifier. Cycle 62 shipped T-082 (the independent verifier: the base test suite
now runs against every pull request in a clean worktree, so a PR cannot pass by editing its own tests).
Cycle 61 shipped T-081 (the packed tarball is tested as an installed product) and cycle 60 shipped
T-080 (the init re-run path has a real end-to-end regression test).
`node scripts/factory-manager.mjs` reports no ready task (0 open; T-094 is done). The research
reports are exhausted against `main`, so each cycle now starts from a self-directed audit: this one
found the policy parser's silent widening by reading the gate's inputs, not by trusting the report.
Next cycle: audit another gate the same way (the verifier's oracle restore, the release pipeline's
tag/build ordering, or the controller's claim lifecycle were checked recently), or take roadmap
Phase 3.1, which needs a real separate runner and a live AW run to verify.
Remaining P2/P3: **P2-7** the controller duplicates `gh.js` helpers (deliberate: it ships
standalone), the live board writes of T-045/T-047/T-048/T-060 (only verifiable on a live Projects V2
board), and roadmap Phase 3.1 (an isolated verifier subsystem) which needs a real separate runner
job and a live AW run to verify.
Blocked items (recorded in `.factory/state.json`, each needs a human/cluster):
- **T-027** switch the default ARC container mode off privileged dind (live cluster + product decision).
- **T-028** NetworkPolicy for the runner namespace (live cluster, CNI-dependent).
- **T-029** stop handing raw secrets to the agent engine (proxy design decision + live run).
- **T-061** board sync startup is fixed and the sync now accepts the App credentials, but this repo has neither `APP_ID`/`APP_PRIVATE_KEY` nor a Projects-capable `GH_AW_GITHUB_TOKEN`, so the fail-closed preflight stops the job (human credential decision).
- **T-063** npm publish is unauthorized: npm serves 0.1.7 while the repo is at 0.1.66, and both the repo `NPM_TOKEN` and the local npm token are rejected (404/401). A human must rotate the npm token and update the repo secret.
- **T-074** the repo's own Autonomous development process fails every scheduled run: the model key is rejected (`401 invalid_api_key`, `sk-3e25d…f470`) and each failure files a new `[aw]` issue (30+ open). The workflow itself initializes; the `OPENAI_API_KEY` repo secret must be rotated by a human.
- **T-083** draft PR #13 (OIDC token broker + required Projects setup) is rebased green onto `main` as draft PR #123, but landing it means wiring the broker into the install flow and deploying the Cloudflare Worker, or retiring it (product decision + live deployment).

## 6. Task log

### [T-001] Restore npm test (missing scripts/parse-darkfactory.mjs)
Status: DONE
Evidence:
  $ npm test
  > wtfactory@0.1.7 test
  > node --check bin/wtfactory.js && node --check lib/gh.js && node --check lib/board.js && node --check lib/app.js && node --check lib/arc.js && node --check lib/setup.js && echo OK
  OK
  (exit 0)

  $ node scripts/factory-manager.mjs   # checks section
  - PASS npm test
Acceptance: npm test exits 0. Chosen fix branch (b) from docs/research/factory-docs.md §D1:
the corpus is vendored, so `docs:sync` was deleted, the `--check scripts/parse-darkfactory.mjs`
segment was removed from `test`, and `docs/README.md` documents `docs/darkfactory/` as a read-only
snapshot instead of advertising the sync command and its flags. `node --check
scripts/parse-darkfactory.mjs` no longer applies because the script is not referenced anywhere
(outside research reports, which are evidence and were not rewritten).
Files: package.json, docs/README.md, STATUS.md, .factory/state.json

### [T-002] Single-source the CLI version
Status: DONE
Evidence:
  $ node --check bin/wtfactory.js
  syntax OK

  $ node bin/wtfactory.js --version && node -p "require('./package.json').version"
  0.1.7
  0.1.7

  $ cd /tmp && node /Users/wtf403/repos/wtfactory/bin/wtfactory.js --version   # resolves from module dir, not cwd
  0.1.7

  $ npm test
  > wtfactory@0.1.7 test
  > node --check bin/wtfactory.js && ... && echo OK
  OK   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  └  Dry run complete — nothing changed   (exit 0)
Acceptance: `node bin/wtfactory.js --version` prints the version read from package.json (0.1.7).
Fix: replaced `const VERSION = '0.1.0'` with `createRequire(import.meta.url)('../package.json').version`;
`--help` also shows v0.1.7.
Files: bin/wtfactory.js, STATUS.md, .factory/state.json

Note (cycle 2): T-001 was completed by a concurrent factory-manager cycle at 2026-12-11T10:21Z before
this cycle acted; `npm test` was re-verified green here rather than redone.

### [T-003] Fix have() portability (Linux dead on arrival)
Status: DONE
Evidence:
  $ node --check lib/gh.js
  syntax OK

  $ node -e "import('./lib/gh.js').then(m => console.log(m.have('node'), m.have('definitely-not-a-binary')))"
  true false

  $ # simulated Linux-like PATH (a fake bin dir containing only an executable `gh`, no /usr/bin)
  $ env PATH="$FAKE" node -e "..."   # old probe: spawnSync('command', ['-v','gh'])
  old probe status: null
  $ env PATH="$FAKE" node --input-type=module -e "import { have } from '.../lib/gh.js'; ..."
  have(gh): true | have(nonexistent): false

  $ npm test
  > wtfactory@0.1.7 test
  > node --check ... && echo OK
  OK   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  (exit 0)
Acceptance: have() works on Linux and macOS without relying on /usr/bin/command; an existing binary
returns true and a missing one false. The old `command -v` probe returns status `null` (not found) when
`command` is not on PATH, while the new PATH lookup finds `gh` in the same environment.
Fix: on POSIX, split `PATH` and `fs.accessSync(join(dir, cmd), X_OK)`; on Windows, `where` without `-v`
(`where -v` was also invalid). Commands containing `/` are checked directly.
Files: lib/gh.js, STATUS.md, .factory/state.json

### [T-004] Stop parsing `gh pr create` URL as JSON
Status: DONE
Evidence:
  $ node --check lib/setup.js
  syntax OK

  $ npm test
  > wtfactory@0.1.7 test
  > node --check bin/wtfactory.js && ... && node --test "test/**/*.test.js"
  ✔ prUrlFrom reads the plain-text URL gh pr create prints (0.620334ms)
  ✔ prUrlFrom tolerates progress lines before the URL (0.141625ms)
  ✔ prUrlFrom rejects output with no PR URL (0.257208ms)
  ✔ openSetupPr treats gh output as text (regression: I-2) (0.546417ms)
  ✔ openSetupPr surfaces a gh failure with stderr (0.098541ms)
  ℹ tests 5 · pass 5 · fail 0
  (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  └  Dry run complete — nothing changed   (exit 0)
Acceptance: setup PR step treats `gh pr create` output as text and does not throw; covered by a unit test
with a stubbed gh.
Fix: added `prUrlFrom(stdout)` (picks the `.../pull/<n>` URL line, throws a clear error when absent) and
`openSetupPr({repo,branch,base,boardUrl,run=gh})` in lib/setup.js; stepWorkflows calls it instead of
`ghJson(['pr','create',...])` and logs the URL string. New `test/setup.test.js` stubs `run` (plain-text URL,
failure with stderr) and asserts `--json` is never passed. `npm test` now runs `node --test "test/**/*.test.js"`
(scoped: a bare `node --test` also discovers `storybook/test/tokens.test.mjs`, which fails on a pre-existing
unrelated design-token assertion).
Files: lib/setup.js, test/setup.test.js, package.json, STATUS.md, .factory/state.json

### [T-005] Fix defaultBranch() (always falls back to main)
Status: DONE
Evidence:
  $ node --check lib/gh.js
  node --check OK

  $ gh repo view cli/cli --json defaultBranchRef --jq '.defaultBranchRef.name'
  trunk
  $ node --input-type=module -e "import { defaultBranch } from './lib/gh.js'; ..."
  defaultBranch(cli/cli) = trunk
  defaultBranch(wtf403/wtfactory) = main

  $ npm test
  > wtfactory@0.1.7 test
  > node --check bin/wtfactory.js && ... && node --test "test/**/*.test.js"
  ✔ defaultBranch returns the real default branch, not main (regression: I-3)
  ✔ defaultBranch handles master and main repos
  ✔ defaultBranch falls back to main when gh fails
  ✔ defaultBranch falls back to main when the ref is missing
  ✔ prUrlFrom reads the plain-text URL gh pr create prints
  ✔ prUrlFrom tolerates progress lines before the URL
  ✔ prUrlFrom rejects output with no PR URL
  ✔ openSetupPr treats gh output as text (regression: I-2)
  ✔ openSetupPr surfaces a gh failure with stderr
  ℹ tests 9 · pass 9 · fail 0
  (exit 0)
Acceptance: defaultBranch() returns the repo's real default branch (verified against cli/cli → trunk)
and a unit test covers it.
Fix: request the JSON object (`--json defaultBranchRef`, no `--jq`) and return `.defaultBranchRef.name`,
falling back to main only when gh fails or the ref is absent. New `test/gh.test.js` stubs the runner and
asserts `--jq` is never passed.
Files: lib/gh.js, test/gh.test.js, STATUS.md, .factory/state.json

### [T-007] Fix ARC scale-set registration blockers (A1-A3)
Status: DONE
Evidence:
  $ node --check lib/arc.js
  node --check OK

  $ node -e "import('./lib/arc.js').then(m => console.log(m.renderScaleSet({ githubConfigUrl: 'https://github.com/o' }).split('\n').filter(l => /runnerGroup|runnerScaleSetName|githubConfigSecret/.test(l)).join('\n')))"
  # githubConfigSecret must already exist in the release namespace; the chart does
  githubConfigSecret: arc-github-secret
  runnerScaleSetName: "arc-factory"
  (no runnerGroup line: omitted unless explicitly requested)

  $ npm test
  ✔ renderScaleSet leaves no unresolved template tokens
  ✔ runnerGroup is omitted by default and only emitted when requested (regression: A1)
  ✔ runnerScaleSetName matches the workflow runs-on label (regression: A3)
  ✔ helmInstructions documents provisioning of githubConfigSecret (regression: A2)
  ... (9 pre-existing tests)
  ℹ tests 13 · pass 13 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run 2>&1 | tail -15
  │    kubectl create secret generic arc-github-secret -n arc-runners \
  │      --from-literal=github_app_id=<APP_ID> \
  │      --from-literal=github_app_installation_id=<INSTALLATION_ID> \
  │      --from-file=github_app_private_key=app.pem
  │    helm install arc-factory oci://.../gha-runner-scale-set \
  │      --namespace arc-runners --create-namespace \
  └  Dry run complete — nothing changed   (exit 0)

  $ node bin/wtfactory.js arc --org wtf403 --runner my-runner   (in a scratch dir)
  ◆  Wrote .../arc-scaleset.yaml
  grep: runnerScaleSetName: "my-runner"  ·  githubConfigUrl: "https://github.com/wtf403"  ·  no runnerGroup
Acceptance: Generated arc-scaleset.yaml uses a real runner group default, pins runnerScaleSetName to
the workflow label, and either creates or clearly documents the GitHub secret step.
Fix: template gains `runnerScaleSetName: "__SET_NAME__"` and a conditional `# __RUNNER_GROUP_LINE__`
that renders nothing unless `runnerGroup` is passed (ARC then joins `Default`); renderScaleSet throws
on any unresolved `__TOKEN__`. helmInstructions(setName) now prints the `kubectl create secret
arc-github-secret` command (chart does not create a named secret). stepRunner takes `runnerLabel`,
writes the scale set with that name, and the drifting interactive prompt is removed; `wtfactory arc`
accepts `--runner`. New test/arc.test.js asserts runs-on == runnerScaleSetName.
Note: the cycle-6 brief showed the dry-run check FAIL with `Repo not found`; `gh` returned a transient
HTTP 504 from api.github.com/graphql. The same command passed minutes later (exit 0) with no code change
to that path.
Files: lib/arc.js, lib/setup.js, bin/wtfactory.js, templates/arc-scaleset.yaml, test/arc.test.js, STATUS.md, .factory/state.json

### [T-008] Make the board the control plane (controller reads Status, claims survive)
Status: DONE
Evidence:
  $ node --check .github/factory/chat-session.mjs
  check OK

  $ npm test
  ✔ parseProjectUrl reads org and user project URLs
  ✔ statusFromProjectItems returns the Status of the matching issue only
  ✔ resolveBoardStatus queries the project and honours GraphQL errors
  ✔ a fresh claim is held
  ✔ a released claim no longer blocks (regression: F4)
  ✔ a claim older than the TTL expires (regression: F4)
  ℹ tests 25 · pass 25 · fail 0   (exit 0)

  $ gh aw compile          # after adding run-name to .github/workflows/factory.md
  ✓ .github/workflows/factory.md (138.0 KB)
  ✓ Compiled 1 workflow: 1 succeeded, 0 warnings
  $ git diff .github/workflows/factory.lock.yml | grep '^[-+]run-name'
  -run-name: "Autonomous development process"
  +run-name: "factory #${{ inputs.issue_number || '' }}"
Acceptance: Controller derives Status from the board for scheduled runs, releases claims on exit, and
has unit tests for claim acquire/release/TTL.
Fix: `main()` resolves Status from Projects V2 (`PROJECT_URL` + `parseProjectUrl`/`resolveBoardStatus`)
when no phase hint is passed, and fails closed (issue comment + non-zero exit) when it cannot; claims
are posted only inside the `--dispatch` branch and a release marker is posted when dispatch fails;
`claimState()` honours release markers and a 2h TTL (2x the 60-min AW timeout); the AW `run-name`
carries the issue number so `runBelongsToItem` can match a dispatched run.
Files: .github/factory/chat-session.mjs, .github/workflows/factory.md, .github/workflows/factory.lock.yml, templates/factory.md, test/chat-session.test.js, STATUS.md, .factory/state.json

### [T-009] Authorize who can steer or claim work
Status: DONE
Evidence:
  $ npm test
  ✔ only trusted authors may steer or claim (regression: board-layer authorization)
  ℹ tests 25 · pass 25 · fail 0   (exit 0)
Acceptance: Only trusted associations (OWNER/MEMBER/COLLABORATOR or an allowlist) can steer or claim;
untrusted comments are ignored and logged; unit test covers both.
Fix: `trustedConfig()` (defaults OWNER/MEMBER/COLLABORATOR + `github-actions[bot]`, extendable via
`FACTORY_TRUSTED_ASSOCIATIONS`/`FACTORY_TRUSTED_BOTS`) and `isTrustedComment()`; the controller filters
comments before parsing steer or claim state and logs the ignored count to stderr.
Files: .github/factory/chat-session.mjs, test/chat-session.test.js, STATUS.md, .factory/state.json

### [T-012] Build a real behavioural test harness
Status: DONE
Evidence:
  $ npm test
  ✔ have() finds real executables and rejects missing ones (regression: I-1)
  ✔ the App manifest page ships with the package
  ✔ defaultBranch returns the real default branch, not main (regression: I-3)
  ✔ openSetupPr treats gh output as text (regression: I-2)
  ✔ a released claim no longer blocks (regression: F4)
  ✔ runnerScaleSetName matches the workflow runs-on label (regression: A3)
  ℹ tests 25 · pass 25 · fail 0   (exit 0)
Acceptance: `npm test` runs node:test suites covering have(), defaultBranch(), the PR step, board
payloads and ARC YAML rendering; failures are non-zero.
Note: the new have() test caught a real edge case on first run:
  ✖ have() finds real executables and rejects missing ones (regression: I-1)
    AssertionError: true !== false
`have('')` resolved to the first PATH directory; fixed in lib/gh.js (empty command returns false).
CI on Node 20 also showed that `node --test "test/**/*.test.js"` is not portable (Node 20 does not
expand the glob: `Could not find .../test/**/*.test.js`), and Node 26 no longer expands a directory
argument, so the script uses shell expansion: `node --test test/*.test.js`.
Files: test/*.test.js, lib/gh.js, package.json, STATUS.md, .factory/state.json

### [T-006] Make the App-creation path real for npx users
Status: DONE
Evidence:
  $ npm pack --dry-run
  npm notice templates/agent-factory/app-manifest.json
  npm notice templates/agent-factory/create-app.html

  $ node bin/wtfactory.js init octo/nope --dry-run
  ■  Repo not found: octo/nope
  │  Create the repository first (or check the owner/name), then re-run.
  (exit 1: no App hint is printed for a missing repo)

  $ npm test
  ✔ the App manifest page ships with the package
  ✔ manifestInstallHint points at a real file, not a target-repo path
  ✔ installUrl is the App installation page
Acceptance: Either the App-creation assets ship in package.json files and the hint is accurate, or
the flow points at a hosted URL; the hint is not printed for a missing repo.
Fix: the manifest page + manifest JSON live in `templates/agent-factory/` (already covered by the
`templates/**/*` files glob) and `lib/app.js:manifestDir()` resolves them from the module; `init`
checks `repoExists` before the App step, so a missing repo exits before any hint.
Files: lib/app.js, templates/agent-factory/*, bin/wtfactory.js, test/app.test.js, STATUS.md, .factory/state.json

### [T-010] Remove plaintext-HTTP default model gateway
Status: DONE
Evidence:
  $ npm test
  ✔ gatewayPolicy has no default endpoint (regression: P0-7)
  ✔ gatewayPolicy refuses plaintext http to a non-loopback host
  ✔ gatewayPolicy allows loopback http but warns
  ✔ gatewayPolicy allows http only with an explicit opt-in, and still warns
  ℹ tests 31 · pass 31 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory        # no --pi-base, real run
  ■  No model gateway: pass --pi-base https://HOST or set PI_PROVIDER_BASE_URL
  (exit 1, before any GitHub call)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  ■  No model gateway: pass --pi-base https://HOST or set PI_PROVIDER_BASE_URL
  │  (dry) gh variable set PI_PROVIDER_BASE_URL --repo wtf403/wtfactory --body <model-gateway>
  (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run --pi-base http://77.110.124.102:8081
  ■  Refusing plaintext HTTP gateway http://77.110.124.102:8081: the model key would be sent in
     clear text. Use https, or pass --insecure-http for a trusted network.

  $ PI_PROVIDER_BASE_URL=https://gw.example.com node bin/wtfactory.js init wtf403/wtfactory --dry-run
  │  (dry) gh variable set PI_PROVIDER_BASE_URL --repo wtf403/wtfactory --body https://gw.example.com
Acceptance: No plaintext public-IP default; require an explicit URL or default to a documented HTTPS
endpoint, and print a warning when http is used.
Fix: `gatewayPolicy()` in lib/setup.js is the single policy: no default endpoint, https required
except loopback or an explicit `--insecure-http`, and any http use warns (the key travels there).
`cmdInit` applies it before any GitHub call (real run exits 1 on error), keeps a `<model-gateway>`
placeholder for dry runs, and `--help`/README document that there is no default.
Files: bin/wtfactory.js, lib/setup.js, test/setup.test.js, README.md, STATUS.md, .factory/state.json

### [T-015] Ship the session controller to target repos
Status: DONE
Evidence:
  $ npm pack --dry-run
  npm notice 17.9kB .github/factory/chat-session.mjs
  npm notice 1.4kB .github/workflows/factory-session.yml

  $ npm test
  ✔ the session controller is installed into target repos (regression: P0.1)
  ✔ openSetupPr names the controller files in the PR body
  ℹ tests 33 · pass 33 · fail 0   (exit 0)

  $ PI_PROVIDER_BASE_URL=https://gw.example.com node bin/wtfactory.js init wtf403/wtfactory --dry-run
  ◇  Agentic workflow (AW) + session controller
  │  (dry) install .github/factory/chat-session.mjs
  │  (dry) install .github/workflows/factory-session.yml
Acceptance: stepWorkflows copies the controller into target repos (or documents why not), and a dry
run shows the files being installed.
Fix: `FACTORY_INSTALL_FILES` + `factoryFileContents()` read the repo's own controller and session
workflow; both are shipped in the tarball through package.json `files` (single source, no template
copy to drift). stepWorkflows writes them, adds them to the setup commit and PR body, and the dry run
prints each installed file.
Files: lib/setup.js, package.json, test/setup.test.js, STATUS.md, .factory/state.json

### [T-013] Reconcile docs with code
Status: DONE
Evidence:
  $ grep -n 'Covered' docs/ANALYSIS.md
  25:Status legend: **Covered** = backed by shipped code (a file path is cited). ...
  36:| **7. Tools & project interfaces** | High | **Covered** | Backed by shipped code: `gh-proxy`
     toolset in `templates/factory.md`, Projects V2 GraphQL in `lib/board.js` and
     `resolveBoardStatus()` (`chat-session.mjs`). |

  $ node bin/wtfactory.js --help
  npx wtfactory init OWNER/REPO [options]   full setup: App → board → AW → vars/secrets → runner
  npx wtfactory board --owner LOGIN          create Projects board only
  npx wtfactory arc --org ORG [--runner label]  print ARC install + write arc-scaleset.yaml
  npx wtfactory doctor                       check toolchain (gh, gh aw, git, auth)

  $ npm test
  ℹ tests 33 · pass 33 · fail 0   (exit 0)
Acceptance: Each 'Covered' claim is backed by code or downgraded; docs/README.md indexes the research
reports; README commands match the CLI.
Fix: added the status legend; #8 (execution environments) and #10 (implementation) downgraded to
Partial with the real state (installer only writes the scale-set YAML + Helm text; privileged dind;
ignore-if-missing falls back to GITHUB_TOKEN; conventions are prompt-level); #7 kept Covered with code
citations; #9 gap updated (controller now shipped, still no board write-back). docs/README.md now
lists the five research reports and uses relative links instead of absolute file:// paths. README
command line includes --pi-base.
Files: docs/ANALYSIS.md, docs/README.md, README.md, STATUS.md, .factory/state.json

### [T-014] Recover the missing factory-docs research report
Status: DONE
Evidence:
  $ ls -la docs/research/
  -rw-r--r-- 1 wtf403 staff 30585 ... factory-docs.md
  $ head -6 docs/research/factory-docs.md
  # Architecture documentation, orchestration state & quality: research report
  - **Repository:** `/Users/wtf403/repos/wtfactory` (branch `main`, HEAD `748a5f7`, `v0.1.7`)
Acceptance: docs/research/factory-docs.md exists with real citations, or the gap is explicitly
documented as not worth recovering.
Note: the report was present in docs/research/ (438 lines, 30 KB, code-cited and cross-referencing the
other four reports); docs/README.md now indexes it so it is not lost again.
Files: docs/README.md, STATUS.md, .factory/state.json

### [T-011] Harden template workflow (fail-closed, least privilege)
Status: DONE
Evidence:
  $ node --check lib/setup.js
  syntax OK

  $ npm test
  ✔ renderFactory ships a hardened AW: fail-closed App, least-privilege egress, concurrency guard
  ℹ tests 55 · pass 55 · fail 0   (exit 0)

  $ grep -nE 'ignore-if-missing|bash:|allowed-domains|concurrency' templates/factory.md
  32:  bash: ["*"]
  42:      ignore-if-missing: false
  58:concurrency:
  59:  job-discriminator: ${{ github.event.inputs.issue_number || github.run_id }}
  65:    ignore-if-missing: false

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  (exit 0)

  $ # scratch compile of the rendered template (gh aw compile --approve)
  ✓ .github/workflows/factory.md (138.9 KB)   # was 154.5 KB with the wide egress list
  ⚠ Compiled 1 workflow: 1 succeeded, 1 warning
  $ grep -c registry.npmjs.org .github/workflows/factory.lock.yml   → 4 (node kept)
  $ grep -c pypi.org .github/workflows/factory.lock.yml             → 4 (python kept)
  $ grep -c crates.io .github/workflows/factory.lock.yml            → 0 (rust removed)
  $ grep -c proxy.golang.org .github/workflows/factory.lock.yml     → 0 (go removed)

  $ # is a narrower bash list possible on the pi engine?
  $ gh aw compile   # with bash: ["git", "gh", "node", "npm"]
  ✗ error: engine 'pi' does not support bash command allow-listing ... switch to an engine
    that supports this feature (copilot, claude, or gemini)
Acceptance: Template uses least-privilege bash/egress allowlists, fails closed when credentials are
missing, and has a concurrency guard; changes are documented.
Decisions (this is the "human decision" the earlier cycle deferred; the factory owns it now):
  - App credentials fail closed: both `tools.github.github-app` and `safe-outputs.github-app` are
    `ignore-if-missing: false`. The board is Projects V2, which GITHUB_TOKEN cannot read, so a missing
    App key must stop the run at activation instead of degrading silently mid-phase. The installer's
    key prompt now says so (skipping still only makes sense when APP_PRIVATE_KEY already exists).
  - Egress is a least-privilege baseline: `defaults, github, node, python` + the gateway host. The old
    list pre-allowed ~30 ecosystems (go, rust, java, terraform, chrome, playwright, ...). `defaults`
    already carries common package infrastructure; a target repo that needs another ecosystem adds one
    line. Verified by compiling: npm/pypi domains remain, crates.io/goproxy are gone.
  - `bash: ["*"]` stays, explicitly: the pi engine cannot enforce a command allowlist (compile error,
    above), so a shorter list would be security theatre. Containment is egress + safe-outputs.
  - The concurrency guard (job-discriminator) was already shipped in cycle 11.
Files: templates/factory.md, lib/setup.js, test/setup.test.js, README.md, STATUS.md, .factory/state.json

### [T-026] Harden and pin the ARC runner scale set
Status: DONE
Evidence:
  $ npm test
  ℹ tests 85 · pass 85 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  (exit 0; runbook shows --version 0.15.1 on both helm installs and -n arc-runners for the secret)

  $ node bin/wtfactory.js doctor
    node: v26.7.0 · gh: ok · gh auth: ok · gh aw: ok · git: ok
    kubectl: not found (needed for the ARC runner install)
    helm: not found (needed for the ARC runner install)
  └  All good   (exit 0)

  $ node -e "import('./lib/arc.js').then(m => console.log(m.renderScaleSet({ githubConfigUrl: 'https://github.com/o/r', setName: 'r' })))"
  automountServiceAccountToken: false
  image: ghcr.io/actions/actions-runner:2.339.0
  containerMode: {type: dind} · maxRunners: 8
Acceptance: The runner pod is not privileged beyond dind, carries no service-account token, has
resource governance, and the image/charts are reproducible; the CLI exposes the previously dead
parameters and validates them.
Sources: docs/research/arc-runner.md A6 (partially: dind sidecar stays privileged by design),
A8, A9, A10, A11.
Note: T-016 … T-025 (cycles 13–15) are recorded in `.factory/state.json` and section 0; their full
task-log entries were not written by those cycles.
Files: templates/arc-scaleset.yaml, lib/arc.js, lib/setup.js, bin/wtfactory.js, test/arc.test.js,
README.md, STATUS.md, .factory/state.json

### [T-030] Normalize board Status and fail loudly on an unknown column
Status: DONE
Source: docs/research/board-layer.md (F7)
Evidence:
  $ npm test
  ✔ Status is normalized, and an unknown column is a loud stop (regression: F7)
  ✔ decideClaim still refuses TODO/Completed and live runs
  ℹ tests 86 · pass 86 · fail 0   (exit 0)

  $ node --check .github/factory/chat-session.mjs
  (exit 0)

  $ gh aw compile
  ✓ .github/workflows/factory.md (137.1 KB)
  ✓ Compiled 1 workflow: 1 succeeded, 0 warnings

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: Status values are normalized before every comparison, and an unrecognized Status produces a
visible needs-info comment (deduped) plus a non-zero exit instead of a silent permanent stop.
Fix: `normalizeStatus()` trims/collapses spaces and matches case- and space-insensitively against the
canonical columns; applied in `statusFromProjectItems`, `itemsFromProjectPayload`, `pickScanItem` and
`decideClaim`. `main()` throws on an unknown Status (commenting on the issue only when dispatching).
The lifecycle docs now state that `Blocked` is a label convention, not a Status column.
Remaining (recorded, not silently deferred): adding `Blocked` as a real board option or reading the
`blocked` label, and F5/F6 (board auto-admission and delivery-event transitions) still need live board access.
Files: .github/factory/chat-session.mjs, templates/factory.md, .github/workflows/factory.md,
.github/workflows/factory.lock.yml, test/chat-session.test.js, STATUS.md, .factory/state.json

### [T-031] Abort the install when a prompt is cancelled
Status: DONE
Source: docs/research/installer-flow.md (I-17)
Evidence:
  $ npm test
  ✔ a cancelled prompt aborts instead of becoming a literal secret (regression: I-17)
  ℹ tests 87 · pass 87 · fail 0   (exit 0)

  $ node --check bin/wtfactory.js && node --check lib/setup.js
  (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: A cancelled prompt never becomes prompt text (no `Symbol(clack:cancel)` secret/id); the
install stops with a clear message.
Fix: `askPrompt()` wraps every interactive prompt (installation id, gateway key, App PEM, client id)
and throws `CancelledError` when the answer is a symbol; `isPromptCancel()` documents the rule.
The CLI prints `Cancelled.` and exits 130. Regression test covers normal answers, empty answers and
the cancel token.
Files: lib/setup.js, bin/wtfactory.js, test/setup.test.js, STATUS.md, .factory/state.json

### [T-032] Implement `--yes` for unattended installs
Status: DONE
Source: docs/research/installer-flow.md (I-11)
Evidence:
  $ npm test
  ✔ --yes resolves secrets from the environment and never prompts (regression: I-11)
  ✔ without --yes an env var wins over the prompt and the client id is only asked with a key
  ✔ installationIdFrom accepts digits only
  ℹ tests 90 · pass 90 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run --yes
  (exit 0)
  $ node bin/wtfactory.js --help | grep -- --yes
  --yes                 unattended: no prompts (secrets come from PI_API_KEY / APP_PRIVATE_KEY / APP_ID env vars)
Acceptance: `--yes` is actually read: no prompt blocks an unattended install, and secrets can be passed
without a TTY.
Fix: `resolveSecretInputs()` resolves PI_API_KEY / APP_PRIVATE_KEY / APP_ID from the environment (env wins
over a prompt even without --yes) and never prompts under --yes; `stepApp` under --yes skips both the
browser opener and the installation-id prompt, reading APP_INSTALLATION_ID instead; `installationIdFrom()`
is the single digits-only rule. README documents the unattended form. A missing value is skipped with a
warning naming the env var.
Files: bin/wtfactory.js, lib/setup.js, test/setup.test.js, README.md, STATUS.md, .factory/state.json

### [T-033] Fix docs/CLI drift
Status: DONE
Source: docs/research/installer-flow.md (I-18)
Evidence:
  $ npm test
  ✔ arc --help is a real help path (regression: I-18)
  ✔ arc without --org still fails with usage
  ℹ tests 92 · pass 92 · fail 0   (exit 0)

  $ node bin/wtfactory.js arc --help; echo $?
  Usage: npx wtfactory arc --org ORG [--repo OWNER/REPO] [--runner label] ...
  0
  $ node bin/wtfactory.js arc; echo $?
  Usage: ...   1
Acceptance: The documented CLI surface exists (or the docs stop claiming it does).
Fix: `arc --help` prints the full option list and exits 0 (without --org it is still an error, exit 1);
`.github/factory/README.md` no longer advertises `wtfactory doctor --repo OWNER/REPO` (doctor takes no
repo) and points at the board settings for the Status options; the unrelated "Excalidrop-style" line in
README.md is replaced. New test/cli.test.js spawns the CLI for both paths.
Files: bin/wtfactory.js, .github/factory/README.md, README.md, test/cli.test.js, STATUS.md, .factory/state.json

### [T-034] Print an end-of-run install summary
Status: DONE
Source: docs/research/installer-flow.md §2 ("No end-of-run summary")
Evidence:
  $ npm test
  ✔ initSummary reports what was installed and what is still missing
  ℹ tests 93 · pass 93 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  │  Repo:   wtf403/wtfactory
  │  Board:  https://github.com/users/OWNER/projects/1
  │  Setup:  branch factory/setup (dry run: no PR)
  │  Runner: arc-factory (namespace arc-runners)
  │  OPENAI_API_KEY:   NOT set
  │  APP_PRIVATE_KEY:  NOT set
  │  Dry run: nothing was changed.
  └  Dry run complete — nothing changed   (exit 0)
Acceptance: The install restates what it did and what is left, and a partial failure leaves a checklist
of what succeeded.
Fix: `initSummary()` builds the checklist (repo, board, setup PR/branch, runner + namespace, which
secrets are set, next steps). `cmdInit` prints it after the runner step and, inside a catch, prints the
same list as "Partial install" before rethrowing. `stepVarsSecrets` returns which secrets it wrote.
Files: bin/wtfactory.js, lib/setup.js, test/setup.test.js, STATUS.md, .factory/state.json

### [T-035] Make board creation resumable and surface GraphQL errors
Status: DONE
Source: docs/research/board-layer.md (F13)
Evidence:
  $ npm test
  ✔ createBoard surfaces a GraphQL error returned with HTTP 200 instead of a TypeError
  ✔ createBoard resumes a half-created board: missing fields only, existing options kept
  ℹ tests 95 · pass 95 · fail 0   (exit 0)

  $ node --check lib/board.js
  (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: A re-run on a half-created board adds only missing fields (keeping existing options), and
a GraphQL error surfaces as a readable error instead of a TypeError.
Fix: `q()` parses the payload and throws `graphql: <messages>` when `errors` is present (scope errors
still map to `NEED_PROJECT_SCOPE`); `createBoard` reads the project's existing fields and only creates
missing ones, merging desired single-select options with existing ones before `updateProjectV2Field`;
the reuse path now resumes the board instead of returning early. The fake `gh` helper gained a
`node(id:)` fields query and a GraphQL-error-on-create mode.
Files: lib/board.js, test/board.test.js, test/helpers/fake-gh.js, STATUS.md, .factory/state.json

### [T-036] Make scan selection skip closed/duplicate items and honour Priority
Status: DONE
Source: docs/research/board-layer.md (F14)
Evidence:
  $ npm test
  ✔ a scheduled scan skips closed and duplicate items and orders a phase by Priority
  ✔ itemsFromProjectPayload lists every issue with its Status, state and Priority
  ℹ tests 96 · pass 96 · fail 0   (exit 0)

  $ node --check .github/factory/chat-session.mjs
  (exit 0)

  $ gh aw compile
  ✓ Compiled 1 workflow: 1 succeeded, 0 warnings

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: Scan selection ignores closed issues and duplicate items, and within a phase picks
Priority High > Medium > Low, then the oldest issue; unit tests cover it.
Fix: `boardStatusQuery` also reads `content{... on Issue{number state}}` and every single-select value
(Status + Priority); `itemsFromProjectPayload` returns `{ number, status, state, priority }`;
`pickScanItem` filters CLOSED (missing state = open) and duplicate numbers, then sorts each phase by
priority rank and issue number; `SCAN_PHASES` is exported. Template and repo workflow prose document
the rule and the lock file was recompiled.
Files: .github/factory/chat-session.mjs, test/chat-session.test.js, templates/factory.md,
.github/workflows/factory.md, .github/workflows/factory.lock.yml, STATUS.md, .factory/state.json

### [T-037] Single-source the Status/phase lists
Status: DONE
Source: docs/research/board-layer.md (F11)
Evidence:
  $ npm test
  ✔ the controller status/phase lists match the canonical source (regression: F11)
  ✔ workflow docs list the canonical statuses and phases (regression: F11)
  ℹ tests 98 · pass 98 · fail 0   (exit 0)

  $ node --check lib/statuses.js
  (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: One canonical module feeds board creation and the rendered template, and a test fails
when the standalone controller copy or the prose drifts from it.
Fix: `lib/statuses.js` exports STATUSES, PHASES and their ` | `-joined lists; `lib/board.js` imports it
and `renderFactory` fills `__STATUS_LIST__` / `__PHASE_LIST__` in templates/factory.md.
`.github/factory/chat-session.mjs` ships standalone to target repos, so it keeps its own copy guarded
by drift tests that compare its constants and both workflow docs against the canonical lists.
Files: lib/statuses.js, lib/board.js, lib/setup.js, templates/factory.md, test/chat-session.test.js, STATUS.md, .factory/state.json

### [T-038] Serialize scheduled scans in one concurrency group
Status: DONE
Source: docs/research/board-layer.md (F9)
Evidence:
  $ npm test
  ✔ renderFactory ships a hardened AW: fail-closed App, least-privilege egress, concurrency guard
  ℹ tests 98 · pass 98 · fail 0   (exit 0)

  $ gh aw compile
  ✓ Compiled 1 workflow: 1 succeeded, 0 warnings

  $ grep -n "^concurrency" -A3 .github/workflows/factory.lock.yml
  85:concurrency:
  86-  cancel-in-progress: false
  87-  group: factory-${{ github.event.inputs.issue_number || 'factory-scan' }}

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: Scheduled scans share one concurrency group (no cancel-in-progress), dispatch runs stay
per-issue, and the rendered template is tested.
Fix: `concurrency.group` is `factory-${{ github.event.inputs.issue_number || 'factory-scan' }}` with
`cancel-in-progress: false` (was the auto-generated group keyed on `github.run_id` for scheduled runs);
`job-discriminator` uses the same key for the conclusion job. Template and repo workflow updated, the
lock recompiled, and a regression assertion added to the hardened-AW test.
Files: templates/factory.md, .github/workflows/factory.md, .github/workflows/factory.lock.yml, test/setup.test.js, STATUS.md, .factory/state.json

### [T-039] Make the session controller the only board scanner
Status: DONE
Source: docs/research/board-layer.md (F9, second half)
Evidence:
  $ npm test
  ✔ the session controller is the only board scanner (regression: F9)
  ✔ renderFactory ships a hardened AW: fail-closed App, least-privilege egress, concurrency guard
  ℹ tests 99 · pass 99 · fail 0   (exit 0)

  $ gh aw compile
  ✓ Compiled 1 workflow: 1 succeeded, 0 warnings

  $ grep -c "cron:" .github/workflows/factory.lock.yml
  0
  $ grep -n "^concurrency" -A3 .github/workflows/factory.lock.yml
  83:concurrency:
  84-  cancel-in-progress: false
  85-  group: factory-${{ github.event.inputs.issue_number || github.event.issue.number || 'factory' }}
  $ grep -n "schedule" .github/workflows/factory-session.yml
  22:  schedule:

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: One owner of the scan: the AW no longer schedules its own board scan, the controller
owns the schedule, and a test fails if the AW grows a schedule again.
Fix: removed `schedule: every 15 minutes` from `templates/factory.md` and `.github/workflows/factory.md`
(then recompiled the lock, so no cron remains); Step 0 now says scanning belongs to
`.github/factory/chat-session.mjs` and the AW never scans; `concurrency.group` (and the conclusion
job's discriminator) is `factory-${{ inputs.issue_number || github.event.issue.number || 'factory' }}`
so dispatch and label-event runs serialize per work item instead of sharing a misnamed
`factory-scan` group; the standing-rules line no longer claims scheduled scans. New regression test
asserts neither workflow has a schedule and `factory-session.yml` still does; the hardened-AW test
asserts the new group and no schedule.
Files: templates/factory.md, .github/workflows/factory.md, .github/workflows/factory.lock.yml, test/chat-session.test.js, test/setup.test.js, STATUS.md, .factory/state.json

### [T-040] Write dispatch telemetry back to the board
Status: DONE
Source: docs/research/board-layer.md (F12)
Evidence:
  $ npm test
  ✔ boardState reads the project id, field ids and item telemetry
  ✔ planTelemetry increments Attempt and records or clears the blocker (regression: F12)
  ✔ itemFieldArgs sends a Float for NUMBER and text for TEXT
  ✔ writeTelemetry updates known fields only and never throws
  ℹ tests 103 · pass 103 · fail 0   (exit 0)

  $ node --check .github/factory/chat-session.mjs
  (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: Either the controller writes the telemetry fields or they stop being created;
`Cost` is documented.
Fix: `boardStatusQuery` now also reads the project id, the project's field ids, item ids and
TEXT/NUMBER field values; new `boardState()` parses the whole board (and `itemsFromProjectPayload`
is a thin view over it). On dispatch the controller writes back `Attempt` (previous+1), `PR` and
`Head SHA` when a pull request exists, and `Blocker Reason` (the dispatch error kind on failure,
cleared on success) via `updateProjectV2ItemFieldValue`; fields the board lacks are skipped, never
created, and any telemetry error is logged and swallowed so it cannot break a dispatch. `CI Status`
stays with the workflow that runs the checks and `Cost` is documented as free-form TEXT (it cannot
be summed by the API). `.github/factory/README.md` documents the write-back.
Files: .github/factory/chat-session.mjs, lib/board.js, .github/factory/README.md, test/chat-session.test.js, STATUS.md, .factory/state.json

### [T-041] Preflight the gh token scopes a real install needs
Status: DONE
Source: docs/research/github-layer.md (P1-7)
Evidence:
  $ npm test
  ✔ authScopes reads X-OAuth-Scopes and a missing header is unknown, not empty (T-041)
  ✔ preflight checks the gh token scopes a real install needs (T-041)
  ℹ tests 105 · pass 105 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run; echo $?
  0   (dry runs check no scopes)

  $ # a gh whose token has only repo, workflow
  $ PATH="$FAKE:$PATH" node bin/wtfactory.js board --owner wtf403; echo $?
  ■  Missing: gh token scope: project (run: gh auth refresh -s project)
  1
  $ PATH="$FAKE:$PATH" node bin/wtfactory.js board --owner wtf403 --dry-run; echo $?
  0
Acceptance: A missing scope is reported before the App install (not after it, when board
creation fails), with the exact command that fixes it, and an unreadable token type is not blocked.
Fix: `authScopes(run = gh)` reads the `X-OAuth-Scopes` header from `gh api -i user` and returns
`null` when it is absent (App token / fine-grained PAT) or the call fails; `missingScopes(required,
present)` never blocks on an unknown token. `preflight({ aw, scopes })` appends
`gh token scope: ... (run: gh auth refresh -s ...)`. `init` asks for `repo`, `workflow` and
`project` (unless `--board-url`) on a real run; `board` asks for `project` unless `--dry-run`;
`doctor` and dry runs are unchanged.
Files: lib/gh.js, lib/setup.js, bin/wtfactory.js, test/gh.test.js, test/setup.test.js, test/helpers/fake-gh.js, README.md, STATUS.md, .factory/state.json

### [T-042] Deliver steering to the dispatched run
Status: DONE
Source: docs/research/board-layer.md (F8, delivery half)
Evidence:
  $ npm test
  ✔ steering reaches the dispatched run as a workflow input (regression: F8)
  ✔ both workflow docs declare the steer input and use it (regression: F8)
  ℹ tests 107 · pass 107 · fail 0   (exit 0)

  $ node -e "import('./.github/factory/chat-session.mjs').then(m => console.log(m.dispatchArgs({ repo: 'o/r', number: 7, steer: ['do X'] }).join(' ')))"
  workflow run factory.lock.yml --repo o/r -f issue_number=7 -f steer=do X

  $ grep -n "steer" .github/workflows/factory.lock.yml | head -2
  80:      steer:
  81:        description: Human steering from trusted factory-steer comments (set by the session controller)

  $ gh aw compile
  ✓ Compiled 1 workflow: 1 succeeded, 0 warnings
  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run  → exit 0
  $ node bin/wtfactory.js doctor                             → exit 0
Acceptance: A trusted `factory-steer:` instruction is an instruction the dispatched agent run
sees, not a comment it may or may not read, and it cannot change the process.
Fix: `steerText()` joins the parsed steering (newline-separated, capped at `STEER_INPUT_MAX`
= 4000 chars with a truncation marker); `dispatchArgs({ repo, number, workflow, steer })` adds
`-f steer=...` only when there is text, and `main()` passes the collected steering. Both
`templates/factory.md` and `.github/workflows/factory.md` declare the `steer` workflow input and
Step 0 item 4 says it may redirect the work but never the process or the standing rules. The lock
was recompiled.
Files: .github/factory/chat-session.mjs, templates/factory.md, .github/workflows/factory.md, .github/workflows/factory.lock.yml, test/chat-session.test.js, STATUS.md, .factory/state.json

### [T-043] Validate the work-item number and stop exporting an unread model key
Status: DONE
Source: docs/research/github-layer.md (P1-4), docs/research/board-layer.md (P2-5 remainder)
Evidence:
  $ npm test
  ✔ the work-item number is digits only before it reaches an API path (regression: P1-4)
  ✔ the session controller step is not handed the model key (regression: P2-5)
  ℹ tests 109 · pass 109 · fail 0   (exit 0)

  $ FACTORY_NUMBER='12/../x' node .github/factory/chat-session.mjs --dry-run; echo $?
  Invalid work item number "12/../x": expected digits only
  1
  $ FACTORY_NUMBER=12 node .github/factory/chat-session.mjs --dry-run | head -3
  { "repo": "", "number": "12", "harness": "codex", ...

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run  → exit 0
Acceptance: A value from a dispatch input cannot redirect an API path, and the session step
carries no secret the controller does not read.
Fix: `itemNumber()` trims and rejects anything but digits (empty stays empty); it is applied to
`FACTORY_NUMBER`/`FACTORY_ISSUE` and to the scanned item's number before any `repos/…/issues/<n>`
path or dispatch input. `AGENT_API_KEY: ${{ secrets.OPENAI_API_KEY }}` is removed from the
controller step in `factory-session.yml` (nothing read it).
Files: .github/factory/chat-session.mjs, .github/workflows/factory-session.yml, test/chat-session.test.js, STATUS.md, .factory/state.json

### [T-044] Distinguish a missing repo from an auth/network failure
Status: DONE
Source: docs/research/github-layer.md (P2-3)
Evidence:
  $ npm test
  ✔ repoExists distinguishes a missing repo from an auth/network failure (T-044)
  ℹ tests 110 · pass 110 · fail 0   (exit 0)

  $ node bin/wtfactory.js init octo/nope --dry-run
  ■  Repo not found: octo/nope
  │  Create the repository first (or check the owner/name), then re-run.
Acceptance: A 404 still means "create the repository first", while bad credentials or a network
error are reported as such instead of hiding behind the same message.
Fix: `repoExists()` runs `gh repo view` with captured stderr; only `not found`/`404`/`could not
resolve` return false, anything else throws `Could not check <slug>: <gh error>` (caught by the
CLI's top-level handler). The unused import in `lib/setup.js` is gone and the fake gh can script
the error text.
Files: lib/gh.js, lib/setup.js, test/gh.test.js, test/helpers/fake-gh.js, STATUS.md, .factory/state.json

### [T-045] Give the board an admission path for labeled open issues
Status: DONE
Source: docs/research/board-layer.md (F5)
Evidence:
  $ npm test
  ℹ tests 116 · pass 116 · fail 0   (exit 0)

  $ node --check .github/factory/chat-session.mjs
  (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  (exit 0)
Acceptance: An open issue carrying an admission label reaches the board automatically, an issue
already on the board is never re-added, and a failed admission never aborts the scan.
Fix: `chat-session.mjs` gained `planAdmission()` (open, labeled, not already on the board,
deduped by number), `listAdmissionIssues()` (one `gh issue list` per label, ORed),
`admitArgs()`/`statusArgs()` (`gh project item-add` then `item-edit --field Status --value TODO`)
and `admitBoardItems()`, which runs only on a scheduled `--dispatch` scan and is best effort: a
failed item is logged and skipped. The label is `factory` (`ADMIT_LABELS`), overridable with
`FACTORY_ADMIT_LABELS`. The installer summary, README, `.github/factory/README.md` and both
workflow docs describe the rule. Not yet verified against a live Projects V2 board.
Files: .github/factory/chat-session.mjs, test/chat-session.test.js, templates/factory.md,
.github/workflows/factory.md, .github/workflows/factory.lock.yml, .github/factory/README.md,
README.md, lib/setup.js, STATUS.md, .factory/state.json

### [T-046] Commit the compiled action lock with the setup PR
Status: DONE
Source: docs/research/github-layer.md (P2-2)
Evidence:
  $ npm test
  ℹ tests 117 · pass 117 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  (exit 0)
Acceptance: The setup commit stages every file `gh aw compile` wrote under .github (the action
lock included) plus the installed extras.
Fix: `setupCommitPaths(extra)` returns `['-A', '.github', ...extras]` and `stepWorkflows` uses it
for `git add`, so `.github/aw/actions-lock.json` (and anything else compile refreshes) is committed
instead of dying with the temp clone. The regression test runs a real `git init` in a temp dir,
creates the action lock and the workflow files, stages them through the same helper and asserts
every file is in the index.
Files: lib/setup.js, test/setup.test.js, STATUS.md, .factory/state.json

### [T-047] Skip a blocked board item in the scheduled scan
Status: DONE
Source: docs/research/board-layer.md (F7 remainder)
Evidence:
  $ npm test
  ℹ tests 117 · pass 117 · fail 0   (exit 0)

  $ node --check .github/factory/chat-session.mjs
  (exit 0)

  $ gh aw compile
  ✓ Compiled 1 workflow: 1 succeeded, 0 warnings

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  (exit 0)
Acceptance: The scan skips an item whose issue carries the `blocked` label and picks the next
eligible item.
Fix: `boardStatusQuery` reads `labels(first:20)` for each issue, `boardState` sets `blocked`
(case-insensitive label match) on every item, `itemsFromProjectPayload` exposes it and
`pickScanItem` filters blocked items exactly like closed ones. Both workflow docs and
`.github/factory/README.md` state the rule. Live board verification is still pending.
Files: .github/factory/chat-session.mjs, test/chat-session.test.js, templates/factory.md,
.github/workflows/factory.md, .github/workflows/factory.lock.yml, .github/factory/README.md,
STATUS.md, .factory/state.json

### [T-048] Move the board Status forward on delivery events
Status: DONE
Source: docs/research/board-layer.md (F6)
Evidence:
  $ npm test
  ℹ tests 131 · pass 131 · fail 0   (exit 0)

  $ node --check .github/factory/board-sync.mjs
  (exit 0)

  $ gh aw compile
  ✓ Compiled 1 workflow: 1 succeeded, 0 warnings

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  │  (dry) install .github/factory/board-sync.mjs
  │  (dry) install .github/workflows/factory-board-sync.yml
  (exit 0)
  $ node bin/wtfactory.js doctor
  └  All good   (exit 0)
Acceptance: A delivery's Status moves forward without a human drag (Review is not terminal), CI
Status is written, and a human-set Blocked/Analytics is never overwritten.
Fix: new `.github/factory/board-sync.mjs` (installed with the controller) reads the standard event
payload and plans the transition: PR opened/reopened/synchronize → Test, ready_for_review → Review,
merged or issue closed → Completed; a PR check run writes CI Status (passing/failing). `planSync`
only moves forward (`Completed` terminal, unknown Status untouched), skips an item labeled
`blocked` or parked in `Analytics`, and `prItemNumber` resolves the PR to its board item by the `PR`
telemetry the controller wrote, then a closing keyword, then the PR number. The Status write uses
the field's single-select option id (the board query now reads option ids); `syncBoard` surfaces a
GraphQL error instead of silently doing nothing. `.github/workflows/factory-board-sync.yml` runs it
on pull_request/issues/workflow_run events with the same fail-closed token preflight as the session
workflow. Tests: 14 cases in test/board-sync.test.js (forward-only, human-status protection,
CI Status gating, PR→item resolution, option-id mutation, error surfacing).
Files: .github/factory/board-sync.mjs, .github/workflows/factory-board-sync.yml, lib/setup.js,
package.json, test/board-sync.test.js, test/setup.test.js, README.md, .github/factory/README.md,
templates/factory.md, .github/workflows/factory.md, .github/workflows/factory.lock.yml,
STATUS.md, .factory/state.json

### [T-049] Validate the docs against the corpus (counts and links)
Status: DONE
Source: docs/research/factory-docs.md (D16)
Evidence:
  $ node --test test/docs.test.js
  ✔ the corpus manifest, stats and files agree (regression: D16)
  ✔ every count claimed in docs/README.md and docs/ANALYSIS.md matches the corpus (regression: D16)
  ✔ every relative link in the bridge docs and corpus indexes resolves (regression: D16)
  ℹ tests 3 · pass 3 · fail 0   (exit 0)

  $ # drift check: README changed to "426 daily newsletter editions"
  $ node --test test/docs.test.js
  ✖ every count claimed in docs/README.md and docs/ANALYSIS.md matches the corpus (regression: D16)
    AssertionError [ERR_ASSERTION]: docs/README.md: news editions claim 426 != corpus 425
  (file reverted; the suite is green again)

  $ npm test
  ℹ tests 134 · pass 134 · fail 0   (exit 0)
Acceptance: A stale corpus count or a dead relative link in the docs fails `npm test`.
Fix: new `test/docs.test.js`. It derives the corpus truth from the files and JSON (425 news
editions, 681 stories, 32 thread watches, 327 terms, 791 nodes / 2,279 edges, 21 subsystems,
9 essays), asserts manifest.json and stats.json agree with it, then extracts every
"<number> <unit>" claim from docs/README.md and docs/ANALYSIS.md and asserts it equals the corpus
count. It also resolves every relative markdown link in both bridge docs plus the factory/blog/news
INDEX files and glossary.md. Proven red on a one-number edit and green after reverting.
Files: test/docs.test.js, STATUS.md, .factory/state.json

### [T-050] Make the release installer dry run real
Status: DONE
Source: docs/research/installer-flow.md (§4 test and CI gaps)
Evidence:
  $ npm test
  ✔ the release dry run exercises a real init plan, not a hidden no-op (regression: installer-flow §4)
  ℹ tests 135 · pass 135 · fail 0   (exit 0)

  $ GH_TOKEN=$(gh auth token) bash -c 'node bin/wtfactory.js init wtf403/wtfactory --dry-run --app wtfactory | tee /tmp/init-dry.txt >/dev/null; grep -q "Dry run complete" /tmp/init-dry.txt'
  step-exit=0
Acceptance: A failing init plan fails CI, and the step actually reaches the board/workflow/vars/runner code.
Fix: the `Dry-run installer` step in `.github/workflows/release.yml` ran
`init octo/nope --dry-run ... || true`: `octo/nope` does not exist, so it exited at `repoExists`
after argument parsing, and `|| true` swallowed even that. It now runs
`init wtf403/wtfactory --dry-run --app wtfactory` with `GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`
(repoExists and defaultBranch need an authenticated gh), tees the plan and asserts it contains
"Dry run complete" so an early exit cannot pass. A regression test reads release.yml, isolates the
step and fails on `|| true`, a nonexistent target, a missing token or a missing completion check.
Files: .github/workflows/release.yml, test/setup.test.js, STATUS.md, .factory/state.json

### [T-051] Ship the factory README with the controller it documents
Status: DONE
Source: docs/research/factory-docs.md (D5, D3)
Evidence:
  $ npm test
  ✔ the session controller is installed into target repos (regression: P0.1)
  ℹ tests 135 · pass 135 · fail 0   (exit 0)

  $ npm pack --dry-run
  npm notice 3.4kB .github/factory/README.md
  npm notice total files: 19

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  │  (dry) install .github/factory/README.md
  └  Dry run complete — nothing changed   (exit 0)
Acceptance: A target repo receives the factory README, and it describes the engine the installer actually ships.
Fix: `.github/factory/README.md` is now in `FACTORY_INSTALL_FILES` and in `package.json files`, so
the controller, the board sync and the document explaining them arrive together. The README lists
all seven installed files and its credential section no longer says "the Copilot harness needs no
model secret" while asking for an OpenAI Codex key: it documents the shipped Pi engine
(`PI_PROVIDER_BASE_URL` variable, `OPENAI_API_KEY` secret). The install test asserts the README is
part of the shipped set.
Files: .github/factory/README.md, lib/setup.js, package.json, test/setup.test.js, STATUS.md,
.factory/state.json

### [T-052] Create the admission label during install
Status: DONE
Source: docs/research/board-layer.md (F5 follow-up)
Evidence:
  $ npm test
  ✔ the admission label is planned from the labels already on the repo
  ✔ the install creates the admission label once (regression: F5 follow-up)
  ℹ tests 137 · pass 137 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  ◇  Admission label: factory
  │  (dry) gh label create factory --repo wtf403/wtfactory
  └  Dry run complete — nothing changed   (exit 0)

  $ gh aw compile
  ✓ Compiled 1 workflow: 1 succeeded, 0 warnings
Acceptance: A fresh install can admit work without a manual `gh label create`.
Fix: new `stepAdmissionLabel` runs after the workflow step: it lists the repo labels
(`gh label list --json name`) and creates `factory` only when it is missing, so an existing label
(and its colour/description) is never overwritten; a dry run prints the plan and writes nothing.
`planAdmissionLabel` is the pure decision, covered by a unit test, and the step is covered with a
fake `run` for the create, the already-exists and the dry paths. The factory README, the workflow
docs and the controller comment now say the installer creates the label instead of telling the
user to run `gh label create factory`.
Files: lib/setup.js, bin/wtfactory.js, test/setup.test.js, templates/factory.md,
.github/workflows/factory.md, .github/workflows/factory.lock.yml, .github/factory/README.md,
.github/factory/chat-session.mjs, STATUS.md, .factory/state.json

### [T-053] Keep the working tree clean (repo hygiene)
Status: DONE
Source: docs/research/factory-docs.md (P2, repo hygiene)
Evidence:
  $ git status --porcelain
  M .gitignore
  (one line: only the intended change; before it listed ai-software-factory/, storybook/ and www/)

  $ npm test
  ℹ tests 137 · pass 137 · fail 0   (exit 0)
Acceptance: `git status` no longer shows unrelated local directories, and they cannot be committed by accident.
Fix: `.gitignore` now covers `ai-software-factory/`, `storybook/` (288 MB of local checkout) and
`www/` (build output) with a comment saying they are never part of the package or the factory's
commits.
Files: .gitignore, STATUS.md, .factory/state.json

### [T-054] Exchange the App manifest code for credentials
Status: DONE
Source: docs/research/github-layer.md (P1-5)
Evidence:
  $ npm test
  ✔ a manifest code becomes the App credentials without a PEM prompt (regression: P1-5)
  ✔ the manifest App credentials are written without prompting (regression: P1-5)
  ✔ an invalid App private key is never stored as a secret
  ℹ tests 143 · pass 143 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  └  Dry run complete — nothing changed   (exit 0)
  $ node bin/wtfactory.js doctor
  └  All good   (exit 0)
Acceptance: A manifest code is exchanged for the App id, slug and private key, the key is validated
before it becomes a repo secret, and no PEM has to be pasted.
Fix: `lib/app.js` gained `manifestCodeFrom()` (alphanumeric only), `exchangeManifestCode()` (POST
`app-manifests/<code>/conversions` through `gh api`) and `validateAppKey()` (`crypto.createPrivateKey`).
`stepApp` accepts `--manifest-code` / `APP_MANIFEST_CODE`, exchanges before the install page (the real
slug comes from the exchange) and returns `appSlug`/`appId`/`appKey`; `stepVarsSecrets` writes
`APP_ID` + `APP_PRIVATE_KEY` from them without prompting and refuses an invalid PEM. The manifest's
`url` no longer points at the nonexistent `wtf403/factory`; `create-app.html` and README document the
code path. The fake `gh` helper answers the App lookup and the conversion endpoint.
Files: lib/app.js, lib/setup.js, bin/wtfactory.js, templates/agent-factory/app-manifest.json,
templates/agent-factory/create-app.html, .github/agent-factory/app-manifest.json,
.github/agent-factory/create-app.html, test/app.test.js, test/setup.test.js,
test/helpers/fake-gh.js, README.md, STATUS.md, .factory/state.json

### [T-055] Stop the shipped workflow template drifting behind the repo's own
Status: DONE
Source: docs/research/board-layer.md (F10)
Evidence:
  $ npm test
  ✔ the shipped workflow template does not drift from this repo's own workflow (regression: F10)
  ℹ tests 144 · pass 144 · fail 0   (exit 0)

  $ gh aw compile
  ✓ Compiled 1 workflow: 1 succeeded, 0 warnings
Acceptance: The shared prose of the rendered template equals this repo's own workflow (config-only
lines aside), enforced by a test.
Fix: the template gained the Chat session model section (harness-neutral wording) and the `factory`
label in `on.issues.names`; the repo workflow's section was rewritten to the same neutral wording so
the two bodies match. The new regression test renders `templates/factory.md` with this repo's values
and compares everything after the frontmatter to `.github/workflows/factory.md`, dropping only the
per-install `Board project:`/`Harness:` lines and normalizing whitespace. The lock was recompiled.
Files: templates/factory.md, .github/workflows/factory.md, .github/workflows/factory.lock.yml,
test/setup.test.js, STATUS.md, .factory/state.json

### [T-056] Validate githubConfigUrl before it enters the scale set
Status: DONE
Source: docs/research/arc-runner.md (A12)
Evidence:
  $ npm test
  ✔ renderScaleSet rejects a config URL that would inject YAML (regression: A12)
  ✔ githubConfigUrlFor rejects an owner/repo that is not a GitHub slug (regression: A12)
  ℹ tests 146 · pass 146 · fail 0   (exit 0)

  $ node bin/wtfactory.js arc --org wtf403 --repo wtf403/wtfactory --runner t-runner
  ◆  Wrote .../arc-scaleset.yaml (githubConfigUrl: https://github.com/wtf403/wtfactory)
  githubConfigUrl: "https://github.com/wtf403/wtfactory"
Acceptance: A config URL containing a quote/newline (or not being an http(s) URL) is rejected, and
owner/repo must be a GitHub slug.
Fix: `configUrlValue()` applies the existing `tokenValue` guard plus a URL/protocol check before
`__GITHUB_CONFIG_URL__` is substituted; `githubConfigUrlFor()` validates the owner login and
OWNER/REPO shape (single slash, repo charset) before building the URL.
Files: lib/arc.js, test/arc.test.js, STATUS.md, .factory/state.json

### [T-057] Make Step 0's claim check match the controller
Status: DONE
Source: docs/research/factory-docs.md (D11)
Evidence:
  $ npm test
  ✔ the shipped workflow template does not drift from this repo's own workflow (regression: F10)
  ℹ tests 146 · pass 146 · fail 0   (exit 0)

  $ gh aw compile
  ✓ Compiled 1 workflow: 1 succeeded, 0 warnings
Acceptance: The Step 0 claim text describes the controller's actual guard, and the same prose ships
in the template.
Fix: Step 0 item 2 now says the controller owns claims: stop on a live run or a held claim for the
same head/harness/phase; a claim expires after 2 hours or is released when dispatch fails. Both
`templates/factory.md` and `.github/workflows/factory.md` carry the identical paragraph (the F10
drift test enforces it); the lock was recompiled.
Files: templates/factory.md, .github/workflows/factory.md, .github/workflows/factory.lock.yml,
STATUS.md, .factory/state.json

### [T-058] Write CI Status back as the board's single-select option
Status: DONE
Source: backlog audit (docs/ANALYSIS.md roadmap Phase 1 telemetry; board-layer F12 follow-up)
Evidence:
  $ npm test
  ✔ ciStatus only maps a real check outcome to a board option
  ✔ planSync writes CI Status for pull-request check runs only
  ✔ syncBoard writes the forward Status and the CI Status as single selects
  ℹ tests 146 · pass 146 · fail 0   (exit 0)

  $ node --check .github/factory/board-sync.mjs && node --check lib/board.js
  (no output, exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  └  Dry run complete — nothing changed   (exit 0)
Acceptance: The CI Status write uses the field's real type and an option that exists on the board.
Why it was broken: `board-sync.mjs` planned `CI Status=passing|failing` and wrote it through
`textArgs` (`value: {text: $v}`), but `lib/board.js` creates `CI Status` as a SINGLE_SELECT with
options `pending/passed/failed/timed_out`. Projects V2 rejects a text value on a single select and
rejects an unknown option, so every CI Status write failed (the old test passed only because the
mutation runner was a stub that never validated the field type).
Fix: `ciStatus()` returns the board's own vocabulary (`passed`/`failed`); `syncBoard` writes both
`Status` and `CI Status` through `singleSelectArgs` with the option id; `CI_STATUSES` is exported
from `lib/board.js` and the tests assert every mapped conclusion is one of its options.
Files: .github/factory/board-sync.mjs, lib/board.js, .github/factory/README.md,
test/board-sync.test.js, test/board.test.js, STATUS.md, .factory/state.json

### [T-059] Ship the merge-risk rubric and record it on the board
Status: DONE
Source: docs/ANALYSIS.md roadmap Phase 2 item 1
Evidence:
  $ npm test
  ✔ mergeRiskFrom reads a labeled grade and ignores prose
  ✔ planSync records the Merge Risk grade from a pull request body
  ✔ syncBoard writes the forward Status and the CI Status as single selects
  ℹ tests 148 · pass 148 · fail 0   (exit 0)

  $ gh aw compile
  ✓ Compiled 1 workflow: 1 succeeded, 0 warnings

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  └  Dry run complete — nothing changed   (exit 0)
Acceptance: The InProgress prompt requires the merge-risk grade, the two interrogations and the
unverified-assumptions table; the board has a Merge Risk field that the delivery sync populates.
Fix: `templates/factory.md` (and this repo's `.github/workflows/factory.md`, kept identical by the
F10 drift test) step 4 of InProgress now specifies the PR body contents. `lib/board.js` creates a
`Merge Risk` single select (`Low/Medium/High`, exported as `MERGE_RISKS`); `board-sync.mjs`
parses only a labeled line (`Merge risk: High`, `**Merge-Risk Score:** medium`) via `mergeRiskFrom`,
reads the field, and writes it through the option id on pull-request events.
Files: templates/factory.md, .github/workflows/factory.md, .github/workflows/factory.lock.yml,
lib/board.js, .github/factory/board-sync.mjs, docs/ANALYSIS.md, test/board.test.js,
test/board-sync.test.js, STATUS.md, .factory/state.json

### [T-060] Gate delivery pull requests on a repository policy file
Status: DONE
Source: docs/ANALYSIS.md roadmap Phase 2 item 2
Evidence:
  $ npm test
  ℹ tests 155 · pass 155 · fail 0   (exit 0)

  $ node --check .github/factory/board-sync.mjs && node --check lib/setup.js
  (no output, exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  │  (dry) install .github/factory-policy.yml (only when missing)
  └  Dry run complete — nothing changed   (exit 0)
  $ node bin/wtfactory.js doctor
  └  All good   (exit 0)
Acceptance: A PR outside the repo policy's auto-approval boundaries moves to Review with the reason
recorded, and a repo with no policy file keeps working with documented defaults.
Fix: `board-sync.mjs` gained `DEFAULT_POLICY`, `parsePolicy` (the documented YAML subset; junk keeps
the default), `loadPolicy`, `matchesPath` (directory prefix, exact file, `*`/`**` globs),
`policyReview` (merge risk, changed lines, protected paths, fail-closed on an unreadable file list)
and `listChangedFiles`. `planSync` sends a violating PR to `Review`, writes the reason to
`Blocker Reason` (a policy blocker is cleared once the PR fits again), and `parseBoard` reads that
field. The installer writes `templates/factory-policy.yml` to `.github/factory-policy.yml` only
when the target repo has none; the repo's own policy keeps the dark-factory defaults.
Files: .github/factory/board-sync.mjs, lib/setup.js, templates/factory-policy.yml,
.github/factory-policy.yml, .github/factory/README.md, docs/ANALYSIS.md, test/board-sync.test.js,
test/setup.test.js, STATUS.md, .factory/state.json

### [T-061] Make the board-sync workflow start at all
Status: BLOCKED (startup bug fixed; a credential is missing)
Source: live run failure on every trigger since the workflow was installed
Evidence:
  $ gh run list --workflow factory-board-sync.yml --limit 20
  20/20 runs: conclusion failure, event push, 0s, 0 jobs ("workflow file issue")

  $ gh workflow run factory-board-sync.yml
  HTTP 422: failed to parse workflow: `on.workflow_run` does not reference any workflows.

  # after adding workflows: [Release, Autonomous development process] and workflow_dispatch
  $ gh workflow run factory-board-sync.yml
  https://github.com/wtf403/wtfactory/actions/runs/48836577608
  $ gh run view 48836577608
  X sync in 10s
    ✓ Run actions/checkout@v4
    X preflight (fail closed: the board needs a Projects-capable token)

  $ gh secret list
  NPM_TOKEN · OPENAI_API_KEY · PI_PROVIDER_API_KEY   (no GH_AW_GITHUB_TOKEN)
  $ gh variable list
  PROJECT_URL  https://github.com/users/wtf403/projects/30
Acceptance: The board sync starts a job on its events and completes a sync against the live board.
Fix: `on.workflow_run` gained an explicit `workflows:` list (GitHub rejects the whole workflow at
startup without one, which also killed the pull_request/issues triggers) and `workflow_dispatch` for
manual runs. Verified: the dispatch run creates the sync job where every previous run had none.
Blocked: the repo has no `GH_AW_GITHUB_TOKEN` (a Projects-capable token), so the fail-closed
preflight stops the job. Provisioning that secret is a human credential decision.
Files: .github/workflows/factory-board-sync.yml, STATUS.md, .factory/state.json

### [T-062] Let the board sync authenticate as the factory App, not only a PAT
Status: DONE
Source: T-061 follow-up (the board sync is stopped by a missing `GH_AW_GITHUB_TOKEN`)
Evidence:
  $ npm test
  ✔ the board sync can authenticate as the factory App instead of a PAT (T-062)
  ℹ tests 156 · pass 156 · fail 0 (exit 0)

  $ actionlint .github/workflows/factory-board-sync.yml
  (no output, exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: `factory-board-sync.yml` mints an App installation token from `APP_ID` + `APP_PRIVATE_KEY`
when present, falls back to `GH_AW_GITHUB_TOKEN`, and still fails closed with a message naming both
when neither exists.
Fix: the sync job gained an optional `actions/create-github-app-token@v2` step (`if: vars.APP_ID != ''`,
`continue-on-error: true`) and both the preflight and the sync step take
`GH_TOKEN: ${{ secrets.GH_AW_GITHUB_TOKEN || steps.app-token.outputs.token }}`; the preflight error now
names both credentials. The factory App's manifest already carries
`organization_projects`/`repository_projects` write, so no new permission is needed. The session
controller keeps requiring the PAT: it runs `gh workflow run` (`actions: write`), which the App does
not have. `.github/factory/README.md` documents the board credential. A regression test pins the mint
step, the fallback expression (twice), the optional mint and the session PAT.
Note: this repo still has neither credential, so T-061 stays blocked here; an installed repo that got
`APP_ID`/`APP_PRIVATE_KEY` from the installer no longer needs a second token for the board sync.
Files: .github/workflows/factory-board-sync.yml, .github/factory/README.md, test/setup.test.js,
STATUS.md, .factory/state.json

### [T-063] npm publish has never advanced past 0.1.7
Status: BLOCKED (the npm credential is unauthorized)
Source: failed Release run 48839415966 (workflow_dispatch for v0.1.66)
Evidence:
  $ npm view wtfactory versions maintainers
  versions = ['0.1.1', '0.1.2', '0.1.3', '0.1.4', '0.1.5', '0.1.6', '0.1.7']
  maintainers = 'wtf403 <max@wtf403.xyz>'
  $ npm view wtfactory version
  0.1.7

  $ gh run view --job 150175197248 --log   # Release run 48839415966, "Publish to NPM" step
  npm notice Publishing to https://registry.npmjs.org/ with tag latest and public access
  npm notice publish Signed provenance statement ...
  npm error code E404
  npm error 404 Not Found - PUT https://registry.npmjs.org/wtfactory - Not found
  npm error 404  'wtfactory@0.1.66' is not in this registry.
  ##[error]Process completed with exit code 1.

  $ npm whoami      # local token, same failure
  npm error 401 Unauthorized - GET https://registry.npmjs.org/-/whoami
Acceptance: `npm view wtfactory version` equals the latest release tag (a Release run publishes).
Why it is blocked: the package exists and is owned by wtf403, so the 404 is npm hiding it from a
token that cannot publish: both the repo `NPM_TOKEN` secret and the local `~/.npmrc` token are
rejected. Rotating the npm token and updating the repo secret is a human credential decision.
Note: the auto-publish job hides this by tagging a new version on every push (it refuses to reuse a
version that is already tagged), so each release creates a tag whose npm publish then fails.
Files: STATUS.md, .factory/state.json

### [T-070] Harden the AW agent job for ARC/DinD staging
Status: DONE
Source: PRs #68/#69 (live k3d ARC e2e investigation), gh-aw v0.88.7
Evidence:
  $ npm test
  ℹ tests 170 · pass 170 · fail 0   (exit 0)

  $ # rendered template compiled in a scratch repo
  $ gh aw compile
  ⚠ Compiled 1 workflow: 1 succeeded, 1 warning
  $ grep -n "Seed Copilot\|Copy Copilot\|Fix CLI proxy\|Start MCP Gateway\|Start CLI Proxy" .github/workflows/factory.lock.yml
  528:  - name: Seed Copilot CLI stub for ARC/DinD staging
  571:  - name: Copy Copilot CLI to daemon-visible path
  618:  - name: Fix CLI proxy TLS mount for ARC/DinD
  937:  - name: Start MCP Gateway
  1063: - name: Start CLI Proxy

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: The agent job survives ARC/DinD staging without a Copilot CLI and the CLI proxy
can write its CA cert under DinD, without shadowing a real Copilot CLI or touching non-DinD hosts.
Fix: `templates/factory.md` frontmatter gains a `steps:` hook that seeds a stub Copilot on PATH only
when `command -v copilot` finds nothing (the stub exits 127 with a clear message if invoked), and a
`pre-agent-steps:` hook that, only when `DOCKER_HOST` is the ARC/DinD tcp endpoint, rewrites
start_cli_proxy.sh's TLS/MCP-log bind sources to the daemon-visible `/tmp/gh-aw` prefix and fails
closed unless both rewrites landed. Five tests in test/setup.test.js execute the scripts extracted
from the rendered template (staging succeeds with the stub, stub fails loudly, real CLI untouched,
DinD patch applied / no-op off DinD / idempotent, fail-closed on a changed proxy script).
Live ARC verification is still needed: no cluster in this environment.
Files: templates/factory.md, test/setup.test.js, STATUS.md, .factory/state.json

### [T-071] Ship the ARC scale set in the setup PR instead of the cwd
Status: DONE
Source: PR #63 (e2e install against throwaway repos)
Evidence:
  $ npm test
  ℹ tests 171 · pass 171 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  │  (dry) ship arc-scaleset.yaml (ARC runner config) in the setup PR
  └  Dry run complete — nothing changed   (exit 0)
  $ ls arc-scaleset.yaml
  ls: arc-scaleset.yaml: No such file or directory

  $ node bin/wtfactory.js doctor   → All good (exit 0)
Acceptance: A real init delivers arc-scaleset.yaml to the target repo through the setup PR, and
running init from any directory leaves that directory untouched.
Fix: `stepWorkflows` accepts the runner options, renders the scale set through `renderScaleSet`
(the same validation as `wtfactory arc`), writes it at the repo root of the setup clone, stages it
with the setup commit and names it in the setup PR; the dry run prints it in the plan. `stepRunner`
writes the file only when given an explicit `outDir` (no more `process.cwd()` fallback), and the
helm runbook says the file ships with the setup PR. New test: stepRunner writes nothing into the
cwd, an explicit outDir still writes a valid file, and the dry-run plan lists it.
Files: bin/wtfactory.js, lib/setup.js, lib/arc.js, test/setup.test.js, STATUS.md, .factory/state.json

### [T-072] Integration-test the session controller against a fake board
Status: DONE (PR #120)
Source: PR #61 (closed: fix already landed as T-022, test idea kept)
Evidence:
  $ npm test
  ℹ tests 173 · pass 173 · fail 0   (exit 0)

  $ node --test test/chat-session-main.test.js
  ✔ main() reads the board, decides from it and plans the dispatch (no phase hint)
  ✔ red proof: the const-status regression makes the same run crash

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: A subprocess test drives chat-session.mjs through board read -> claim decision ->
dispatch plan with a fake gh, asserts exit 0, no crash on stderr and the expected decision, and is
proven red against the reintroduced const reassignment.
Fix: test/helpers/fake-gh.js answers the controller's real calls (board GraphQL query, issue
comments, pr list, run list, workflow run). test/chat-session-main.test.js spawns the controller
with GITHUB_REPOSITORY/FACTORY_NUMBER/PROJECT_URL and no FACTORY_STATUS hint and asserts the
InProgress decision, no held claim, thread name and the steering workflow input; a second test
mutates a copy back to `const status` and asserts the same run reports the crash and loses the
decision. The mutation is asserted to apply so a refactor of that line fails loudly.
Files: test/helpers/fake-gh.js, test/chat-session-main.test.js, STATUS.md, .factory/state.json

### [T-073] Integration-test the dispatch claim lifecycle
Status: DONE (PR #121)
Source: docs/research/board-layer.md F4/D10 (claim lifecycle)
Evidence:
  $ npm test
  ℹ tests 175 · pass 175 · fail 0   (exit 0)

  $ node --test test/chat-session-main.test.js
  ✔ --dispatch claims only when it dispatches, and a failed dispatch releases the claim (regression: F4)
  ✔ --dispatch on success posts the claim and runs the workflow once

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
Acceptance: With --dispatch, a failed dispatch leaves a release comment (not a blocking claim) and a
successful one leaves exactly one claim; both verified as real subprocesses.
Fix: the fake gh scripts a failing `workflow run`. The failure test asserts exit 1, the
not-on-default-branch classification, exactly three issue comments (claim, release with the exact
key and reason, remedy) and that the claim is posted before the dispatch attempt. The success test
asserts exit 0, one workflow run, one claim and no release.
Files: test/chat-session-main.test.js, STATUS.md, .factory/state.json

### [T-075] Wire minRunners into the ARC scale set
Status: DONE
Source: docs/research/arc-runner.md (A11)
Evidence:
  $ npm test
  ℹ tests 177 · pass 177 · fail 0   (exit 0)
  ✔ minRunners is configurable, defaults to 0 and cannot exceed maxRunners (regression: A11)
  ✔ arc wires minRunners into the scale set (regression: A11)

  $ node bin/wtfactory.js arc --org wtf403 --repo wtf403/wtfactory --min-runners 2 --max-runners 4   (scratch dir)
  minRunners: 2
  maxRunners: 4

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: minRunners is a real, validated option instead of a hardcoded 0 that a regenerate
silently resets, and it can never exceed maxRunners.
Fix: `renderScaleSet({ minRunners = 0 })` validates a non-negative integer and `min <= max`; the
template uses `__MIN_RUNNERS__`; `--min-runners` is read in `cmdArc` and `cmdInit` (strict `value()`,
so a valueless flag exits 1 naming it) and flows into `stepWorkflows` and `stepRunner`; the helm
runbook comment lists it. Tests: default/custom render, negative/fractional/non-numeric/min>max
rejections, the CLI render and the missing-value error. README and `--help` document the flag.
Files: lib/arc.js, templates/arc-scaleset.yaml, bin/wtfactory.js, lib/setup.js, test/arc.test.js,
test/cli.test.js, README.md, STATUS.md, .factory/state.json

### [T-076] Make the controller's direct-invocation check portable and summarize skips
Status: DONE
Source: docs/research/installer-flow.md (P2 dead code/API), docs/research/board-layer.md (F16)
Evidence:
  $ npm test
  ℹ tests 179 · pass 179 · fail 0   (exit 0)
  ✔ isDirectInvocation compares resolved paths, not basenames
  ✔ a skip decision still writes the job summary (why nothing ran)

  $ node --test test/chat-session-main.test.js
  ✔ main() reads the board, decides from it and plans the dispatch (no phase hint)
  ✔ red proof: the const-status regression makes the same run crash
  ✔ a skip decision still writes the job summary (why nothing ran)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: The controller runs `main()` exactly when it is the program that was started (on every
platform), and every decision, including a skip, leaves a job summary explaining it.
Fix: `isDirectInvocation(argv1, moduleUrl)` compares `realpath(resolve(...))` of `argv[1]` with
`fileURLToPath(import.meta.url)`; the old suffix match never worked for a Windows backslash path
and could fire for an unrelated file with the same basename. The summary is now written before
`if (!decision.act) return;`, so "claim already held"/"live run"/"TODO" runs are explained on the
run page instead of being silent. Tests: the pure helper (POSIX, same-basename, missing argv,
Windows path) and a subprocess skip with `GITHUB_STEP_SUMMARY` asserting the summary content.
Files: .github/factory/chat-session.mjs, test/chat-session.test.js, test/chat-session-main.test.js,
STATUS.md, .factory/state.json

### [T-077] Pass the chat thread name to the dispatched run
Status: DONE
Source: docs/research/board-layer.md (F16)
Evidence:
  $ npm test
  ℹ pass 179 · fail 0   (exit 0)
  ✔ steering reaches the dispatched run as a workflow input (regression: F8)
  ✔ both workflow docs declare the steer input and use it (regression: F8)
  ✔ main() reads the board, decides from it and plans the dispatch (no phase hint)

  $ node -e "import('./.github/factory/chat-session.mjs').then(m => console.log(m.dispatchArgs({ repo: 'o/r', number: 7, thread: 'factory-o-r-7-codex', steer: ['do X'] }).join(' ')))"
  workflow run factory.lock.yml --repo o/r -f issue_number=7 -f thread=factory-o-r-7-codex -f steer=do X

  $ grep -n "thread" .github/workflows/factory.lock.yml | head -2
  84:      thread:
  85:        description: Deterministic chat thread name (set by the session controller)

  $ gh aw compile
  ✓ Compiled 1 workflow: 1 succeeded, 0 warnings
  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: The deterministic thread name reaches the dispatched workflow as an input, and the AW
uses it as the chat identity instead of only promising to resume it.
Fix: `dispatchArgs({ ..., thread })` appends `-f thread=<name>` when the name is non-empty, and
`main()` passes `threadName(repo, number, harness)`. `templates/factory.md` and
`.github/workflows/factory.md` declare the `thread` workflow input; the Chat session model bullet
and Step 0 item 4 tell the agent to use `inputs.thread` and never invent a second chat. Tests assert
the dispatch plan carries `thread=factory-o-r-7-codex` (absent when empty), the subprocess plan line
includes it, and both docs declare and use the input. The lock was recompiled.
Files: .github/factory/chat-session.mjs, templates/factory.md, .github/workflows/factory.md,
.github/workflows/factory.lock.yml, test/chat-session.test.js, test/chat-session-main.test.js,
STATUS.md, .factory/state.json

### [T-078] Fix the setup commit and verify the whole non-dry init end to end
Status: DONE
Source: FACTORY_GOAL.md acceptance #2 (non-dry path), docs/research/installer-flow.md (§4 test gaps)
Evidence:
  $ npm test
  ℹ tests 180 · pass 180 · fail 0   (exit 0)

  $ node --test test/init-e2e.test.js
  ✔ init runs end to end against a fake gh and ships the setup PR

  $ (proven red: the same test against HEAD's lib/setup.js)
  ✖ init runs end to end against a fake gh and ships the setup PR
    AssertionError: init failed: ... ■ git add failed: fatal: pathspec 'undefined' did not match any files

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                             → All good (exit 0)
Acceptance: A non-dry init runs end to end against a fake gh and a real local remote, and the setup
branch carries the workflow, the scale set, the controller, the policy and the compiled lock.
Fix: `stepWorkflows` passed plain path strings to `setupCommitPaths`, which mapped `f.to` →
`undefined`, so every real `init` died at `git add` after the clone and before any PR. The helper
now accepts strings (the real caller) or `{ to }` objects, dedupes, and drops paths already covered
by `-A .github`; the unit test now uses the real caller's shape. New `test/init-e2e.test.js` spawns
`init --yes --no-app --board-url ... --pi-base ...` with a fake `gh` on PATH and a bare git remote,
then asserts exit 0, the setup PR URL, the committed files (factory.md with the gateway host and the
board URL, arc-scaleset.yaml, chat-session/board-sync/factory README, factory-policy.yml, the
compiled lock), the gh calls (PR against `main`, gateway/board variables, OPENAI_API_KEY secret,
factory label) and that the working directory stays empty.
Files: lib/setup.js, test/setup.test.js, test/init-e2e.test.js, test/helpers/fake-install-gh.js, STATUS.md, .factory/state.json

### [T-079] Pin the ARC runner image by digest
Status: DONE
Source: docs/research/arc-runner.md A8 (the execution environment is not reproducible)
Evidence:
  $ curl -fsSI ... ghcr.io/v2/actions/actions-runner/manifests/2.339.0
  content-type: application/vnd.oci.image.index.v1+json
  docker-content-digest: sha256:10b27a808cadac719f97ba54e0aad3f97de2809fae33a9d7c0e7173147952359

  $ node -e "import('./lib/arc.js').then(m => console.log(m.renderScaleSet({githubConfigUrl:'https://github.com/wtf403/wtfactory'}).split('\n').filter(l => l.includes('image:')).join('\n')))"
          image: ghcr.io/actions/actions-runner:2.339.0@sha256:10b27a808cadac719f97ba54e0aad3f97de2809fae33a9d7c0e7173147952359

  $ npm test
  ℹ tests 180 · pass 180 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
Acceptance: The rendered scale set references the runner image by tag@sha256 digest, the digest is a
valid sha256, and a test fails if the digest is dropped.
Fix: The image was pinned only by tag; a re-pushed tag silently changes what executes a job, so two
installs months apart do not run the same runner. `RUNNER_IMAGE_DIGEST` is now the ghcr.io
multi-arch index digest for `RUNNER_IMAGE_TAG`, and the template renders `tag@digest` in the runner
container image (and in the header comment). test/arc.test.js asserts the digest format and the
tag@digest image line. Bump tag and digest together.
Files: lib/arc.js, templates/arc-scaleset.yaml, test/arc.test.js, STATUS.md, .factory/state.json

### [T-080] Regression-test the init re-run path
Status: DONE
Source: docs/research/installer-flow.md I-6 (re-runs are not idempotent)
Evidence:
  $ node --test test/init-e2e.test.js
  ✔ init runs end to end against a fake gh and ships the setup PR
  ✔ a second init updates the setup PR instead of failing or duplicating it (regression: I-6)

  $ (proven red: the same test with findOpenPr stubbed to return no PR)
  ✖ a second init updates the setup PR instead of failing or duplicating it (regression: I-6)
    AssertionError: The input did not match the regular expression /Setup PR updated: .../

  $ npm test
  ℹ tests 181 · pass 181 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
Acceptance: A second non-dry init against the same fake gh and remote exits 0, reports the existing PR
as updated, runs `pr create` exactly once, and replaces the setup branch.
Fix: The fake `gh` now remembers the created PR in `FAKE_GH_STATE`, so a second run sees it exactly as
GitHub would. The new test drives init twice and asserts exit 0, "Setup PR updated", exactly one
`pr create`, a replaced `factory/setup` branch and a clean cwd. Proven red by stubbing `findOpenPr`.
### [T-081] Verify the packed tarball actually runs the installer
Status: DONE
Source: FACTORY_GOAL.md acceptance #2 (the npx path), docs/research/github-layer.md P0-3/P0-4 (package contents)
Evidence:
  $ node --test test/package.test.js
  ✔ the packed tarball runs the installer from an unrelated cwd (836ms)

  $ # proven red: .github/factory/chat-session.mjs removed from package.json files
  ✖ the packed tarball runs the installer from an unrelated cwd
    AssertionError [ERR_ASSERTION]: controller ships in the tarball

  $ npm test
  ℹ tests 182 · pass 182 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                            → All good (exit 0)
Acceptance: The tarball npm would publish is installed into a temp node_modules and the CLI runs from
an unrelated cwd: --version equals package.json, a dry-run init completes, and the cwd is not written to.
Fix: `test/package.test.js` runs `npm pack`, extracts the tarball as `node_modules/wtfactory`, symlinks
the runtime deps from the checkout (offline, same tree), puts the fake installer `gh` on PATH, and runs
`--version` plus `init acme/demo --dry-run --app wtfactory` from an empty temp cwd. It also asserts the
shipped template and controller exist inside the install, so a `files` regression fails here as well
as in the manifest test. Skipped on Windows (symlink/tar).
Files: test/package.test.js, STATUS.md, .factory/state.json

### [T-082] Independent verifier: hidden test oracle + verdict artifact
Status: DONE
Source: docs/ANALYSIS.md roadmap Phase 3 (isolated verifier), section 11 (no independent verifier /
no hidden test execution), docs/research/factory-docs.md P2.1
Evidence:
  $ node --test test/verifier.test.js
  ℹ tests 14 · pass 14 · fail 0   (exit 0)

  $ # the real oracle on this repo's own history: base ff0d0ff, head f27145b (T-081)
  restored 15 test files · removed test/package.test.js (PR-only) · base test command pinned
  $ npm test   # inside the oracle worktree
  ℹ tests 181 · pass 181 · fail 0   (exit 0)

  $ npm test
  ℹ tests 196 · pass 196 · fail 0   (exit 0)

  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → Dry run complete (exit 0)
  $ node bin/wtfactory.js doctor                            → All good (exit 0)
Acceptance: The verifier runs the base test suite against the PR head in a clean worktree, detects
test weakening, maps issue acceptance criteria to the PR body, posts one sticky verdict comment, and
exits non-zero on failure.
Fix: `prepareOracle` creates a detached `git worktree` of the PR head, restores every base file under
the test paths (`git show base:path`), removes PR-only test files, pins the base `package.json`
scripts and links the checkout's `node_modules`; `runOracle` runs `npm test` there (stripping an
inherited `NODE_TEST_CONTEXT`, which would make node --test skip every file and turn the oracle into
a green no-op). `testFileDiff` counts added/removed assertion and test lines per test file;
`renderArtifact` builds the sticky comment; `upsertComment` PATCHes the marker comment instead of
duplicating it. The fixture-repo tests prove the oracle red against a PR that edits its tests to match
broken code and weakens the test command, and green on an additive PR.
Files: .github/factory/verifier.mjs, .github/workflows/factory-verify.yml, test/verifier.test.js,
test/setup.test.js, .github/factory/README.md, package.json, lib/setup.js, STATUS.md, .factory/state.json

### [T-083] Land or retire PR #13 (shared OIDC token broker + required Projects setup)
Status: BLOCKED (product decision + broker deployment)
Source: open draft PR #13 (`codex/factory-broker-installer`, authored 2026-10-06), evaluated in cycle 63
Evidence:
  $ git fetch origin codex/factory-broker-installer && git merge-tree --write-tree --name-only main FETCH_HEAD
  8 conflicted files (.gitignore README.md bin/wtfactory.js lib/board.js lib/gh.js package.json
  test/board.test.js test/package.test.js), 14 hunks
  $ # rebased in a scratch worktree: main's CLI/board/tests kept, the branch's additive modules taken
  $ npm ci && npm test
  ℹ tests 212 · pass 212 · fail 0   (exit 0; main alone is 196)
  $ npm --prefix broker ci && npm --prefix broker test
  ℹ tests 20 · pass 20 · fail 0   (exit 0)
  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → Dry run complete (exit 0)
  $ node bin/wtfactory.js doctor                            → All good (exit 0)
  $ gh pr list --state open --json number,isDraft,headRefName
  #13 codex/factory-broker-installer (draft, untouched) · #123 factory/pr13-rebase (draft, new)
Acceptance: the broker step is wired into the shipped install flow (or the broker is retired), the
Worker is deployed with an enrolled repository, and the installer's required-Projects/profile/
device-auth changes are either ported onto main's CLI or explicitly dropped.
Why blocked: #123 as-is ships library modules the shipped CLI never calls and a broker that is not
deployed. Choosing between "wire the broker + deploy the Worker" and "retire it" changes the
installer's public behaviour and needs a Cloudflare deployment plus a live AW run. #13 stays open
and untouched until that decision.
Files: STATUS.md, .factory/state.json (the rebase itself is on branch `factory/pr13-rebase` → PR #123)



### [T-084] Board creation sends valid GraphQL field/option variables
Status: DONE
Source: self-directed audit of lib/board.js (no ready backlog task; board-layer P2 hardening)
Evidence:
  $ npm test
  ℹ tests 199 · pass 199 · fail 0   (exit 0)
  $ node --test test/board.test.js
  ℹ tests 13 · pass 13 · fail 0   (exit 0)
  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run
  └  Dry run complete — nothing changed   (exit 0)
Fix: `createProjectV2Field` declared `$type:ProjectV2FieldType!` although the input takes
`dataType:ProjectV2CustomFieldType!` (every custom field creation would be rejected), and a
SINGLE_SELECT field was created with no options (GitHub requires at least one). `setopts` sent the
option list with `--raw-field`, so gh serialized it as a JSON *string* for a
`[ProjectV2SingleSelectFieldOptionInput!]!` variable, and each option carried only `name` while the
input requires `color` and `description`. Options are now sent as real typed variables
(`-F 'opts[][name]=...'` etc.), single-select fields are created with their full option set, and a
merge preserves an existing option's colour/description. The owner lookup also no longer reports a
401/network error as "owner not found".
Acceptance: every GraphQL mutation createBoard sends is schema-valid (enum type names, variable
types, required option fields), covered by behavioural tests against the fake gh.
Files: lib/board.js, test/board.test.js, STATUS.md, .factory/state.json

### [T-085] Hidden oracle covers every test layout, not just test/
Status: DONE
Source: self-directed audit of .github/factory/verifier.mjs (no ready backlog task)
Evidence:
  $ npm test
  ℹ tests 200 · pass 200 · fail 0   (exit 0)
  $ node --test test/verifier.test.js
  ℹ tests 15 · pass 15 · fail 0   (exit 0)
  $ node --check .github/factory/verifier.mjs
  (exit 0)
Fix: `oraclePlan` defaulted to `testPaths = ['test']`, so a repository whose tests live in
`tests/`, `__tests__/` or next to the source (`*.test.js`) got `restore: []`/`remove: []` and the
"hidden" oracle simply ran the pull request's own tests against its own code. The plan now selects
harness files with `isTestFile` (the same predicate the rest of the module uses), with `testPaths`
kept as an additive override.
Acceptance: `oraclePlan` restores base test files and drops PR-only ones in every layout
`isTestFile` recognises; covered by a unit regression test.
Files: .github/factory/verifier.mjs, test/verifier.test.js, STATUS.md, .factory/state.json

### [T-086] Policy gate trusts the pull request's own policy file
Status: DONE (PR #127, merged)
Source: self-directed audit of .github/factory/verifier.mjs:462 and board-sync.mjs:440
Evidence:
  $ npm test
  ℹ tests 202 · pass 202 · fail 0   (exit 0)
  $ node --test test/board-sync.test.js
  ℹ tests 23 · pass 23 · fail 0   (exit 0)
  $ node --test test/verifier.test.js
  ℹ tests 16 · pass 16 · fail 0   (exit 0)
  PR #127: verify pass, Install & Test (18/20/22) pass
Fix: `loadPolicy(repoPath)` / `loadPolicy('.')` read `.github/factory-policy.yml` from the PR
checkout (or merge ref), so a delivery PR that edits the policy could widen its own
`max_merge_risk` / `max_changed_lines` or empty `protected_paths` and pass the gate it is judged by.
`loadPolicyFromRef(ref)` now reads the file as of the base commit via `git show`: a file absent there
means the defaults, an unreadable ref is marked `unreadable` and `policyReview` fails closed, and
only an event without a PR falls back to the working tree. The board-sync workflow checks out with
`fetch-depth: 0` so the base object is present.
Acceptance: the verifier and board-sync read the policy from the base commit (the PR cannot change
the rules it is checked against), with a regression test where the PR edits the policy.
Files: .github/factory/board-sync.mjs, .github/factory/verifier.mjs,
.github/workflows/factory-board-sync.yml, test/board-sync.test.js, test/verifier.test.js

### [T-087] One busy board item starves the scheduled scan
Status: DONE (PR #128, merged)
Source: self-directed audit of .github/factory/chat-session.mjs:236-253, 644-651
Evidence:
  $ npm test
  ℹ tests 204 · pass 204 · fail 0   (exit 0)
  $ node --test test/chat-session.test.js
  ℹ tests 31 · pass 31 · fail 0   (exit 0)
  $ node --test test/chat-session-main.test.js
  ℹ tests 6 · pass 6 · fail 0   (exit 0)
  PR #128: verify pass, Install & Test (18/20/22) pass
Fix: the scan picked one item, checked live run/claim for it only and returned on a skip, so while
one item ran (or held a claim for up to the 2 h TTL) every scan dispatched nothing even when other
items were idle. `scanQueue` now returns every candidate in phase/priority order and the scan tries
them in turn (resetting per-item state between candidates), dispatching the first one
`decideClaim` accepts; the job summary is written for the final attempt or the one that acted.
Acceptance: the scan tries the next candidate when one item is skipped, with a regression test that
dispatches an idle item while another is running.
Files: .github/factory/chat-session.mjs, test/chat-session.test.js, test/chat-session-main.test.js

### [T-088] Re-running init after merging the setup PR aborts with a raw git error
Status: DONE (PR #129, merged)
Source: self-directed audit of lib/setup.js:397
Evidence:
  $ npm test
  ℹ tests 206 · pass 206 · fail 0   (exit 0)
  $ node --test test/init-e2e.test.js
  ℹ tests 3 · pass 3 · fail 0   (exit 0)
  $ node --test test/setup.test.js
  ℹ tests 47 · pass 47 · fail 0   (exit 0)
  PR #129: verify pass, Install & Test (18/20/22) pass
Fix: once the setup PR was merged, a second `init` found every file already written, `git commit`
exited non-zero ("nothing to commit") and the whole install died, even though the desired state was
already reached. `stepWorkflows` now checks the staged diff: nothing staged means already installed,
so it returns `{ installed: true }` without a commit, push or PR and the run continues to the
label/vars/runner steps. The summary also stops misreporting: a real run with no PR is no longer
labeled a dry run (`initSummary`), and `stepVarsSecrets` fills the caller's result object as each
secret is set, so a partial-install summary still reports `OPENAI_API_KEY: set` when a later step
throws.
Acceptance: a re-run after the setup PR is merged exits 0 (idempotent), and the partial summary
reflects what actually succeeded; covered by an end-to-end test with the fake gh.
Files: lib/setup.js, bin/wtfactory.js, test/init-e2e.test.js, test/setup.test.js

### [T-089] The verify gate ran the pull request's own verifier
Status: DONE (PR #130, merged)
Source: self-directed audit of .github/workflows/factory-verify.yml:47
Evidence:
  $ npm test
  ℹ tests 211 · pass 211 · fail 0   (exit 0)
  $ node --test test/verify-workflow.test.js
  ✔ the verify workflow runs the base verifier, never the pull request copy
  ✔ a PR that neuters the verifier cannot pass its own check (base sha from the event)
  ✔ a dispatched run resolves the base commit through gh before verifying
  ✔ a base commit without a verifier fails closed instead of running the PR copy
  ℹ tests 4 · pass 4 · fail 0   (exit 0)
  $ # the same 4 tests against the old workflow (git checkout -- factory-verify.yml)
  ℹ tests 4 · pass 0 · fail 4   (exit 1; the workflow step then ran the PR copy)
  PR #130: verify pass, Install & Test (18/20/22) pass
Fix: the verify job checks out the pull request and ran `node .github/factory/verifier.mjs` from
that checkout, so a PR could weaken the check that judges it (the same class as T-086, where the
policy came from the PR). The step now restores `verifier.mjs` and `board-sync.mjs` (the only
module the verifier imports) from the base commit into `.factory-verify/` and runs that copy. The
base sha comes from `github.event.pull_request.base.sha`, or `gh api repos/$REPO/pulls/$PR --jq
.base.sha` for a dispatched run; a base commit without the files fails closed with a clear
message instead of falling back to the PR copy. `isDirectInvocation()` (exported by board-sync.mjs
and reused by verifier.mjs) now compares resolved, symlink-free paths instead of matching
basenames: the old suffix match never fires on Windows, and any other file sharing the basename
could trigger `main()`.
Acceptance: a pull request cannot decide its own verification. The new
`test/verify-workflow.test.js` extracts the workflow's own `run:` script and executes it against a
git fixture whose PR replaces the verifier with an always-green one: the base verifier still
decides the outcome, the gh fallback resolves the base sha, and a base without a verifier fails
closed without ever running the PR copy.
Remaining (recorded, not silently deferred): the workflow file itself is still taken from the
pull request, so a PR that keeps the job name and empties the step could still pass. Closing that
needs a `pull_request_target` or `workflow_run` design (a separate product decision), not a local
edit.
Files: .github/workflows/factory-verify.yml, .github/factory/verifier.mjs,
.github/factory/board-sync.mjs, test/verify-workflow.test.js, test/board-sync.test.js

### [T-090] One GraphQL page of board items was read as the whole board
Status: DONE (PR #131, merged)
Source: self-directed audit of .github/factory/chat-session.mjs items(first:100), .github/factory/board-sync.mjs boardQuery
Evidence:
  $ npm test
  ℹ tests 213 · pass 213 · fail 0   (exit 0; was 211)
  $ node --test test/chat-session.test.js
  ℹ tests 32 · pass 32 · fail 0   (exit 0)
  $ node --test test/board-sync.test.js
  ℹ tests 25 · pass 25 · fail 0   (exit 0)
  $ # the same two new tests against the old single-page read
  ✖ the board read follows every page, so an item past the first page is not dropped
    actual: [ 1, 2 ] · expected: [ 1, 2, 101 ]
  ✖ syncBoard reads every board page before deciding, so an item past the first page is still synced
    actual: null · expected: 6
  PR #131: verify pass, Install & Test (18/20/22) pass (sync still fails on the board credential, T-061)
Fix: both controllers read `items(first:100)` exactly once, so every board item past
the first page was invisible with no warning: a scheduled scan never saw them, admission
compared against the truncated board and could re-add an issue as a duplicate item,
dispatch telemetry skipped them, and a delivery event for such an item logged
"nothing to sync" and never moved the card. The queries now select
`pageInfo { hasNextPage endCursor }` and take an `$after` cursor; `readBoard`
(chat-session, also used by the scan, admission and telemetry write-back) and `syncBoard`
(board-sync) follow it while `hasNextPage` is true and merge the pages before deciding.
A page that claims another page but has no usable cursor (missing or repeated
`endCursor`) stops the walk instead of looping forever.
Acceptance: an item on a later board page is seen by the scan, the admission check,
telemetry and the delivery sync, with a regression test that fails on the single-page read.
Files: .github/factory/chat-session.mjs, .github/factory/board-sync.mjs,
test/chat-session.test.js, test/board-sync.test.js

### [T-091] Field values, the project list and the field list were each read once
Status: DONE (PR #132)
Source: self-directed audit of fieldValues(first:20), projectsV2(first:50), fields(first:50/100)
Evidence:
  $ npm test
  ℹ tests 218 · pass 218 · fail 0   (exit 0; was 213)
  $ node --test test/board.test.js     → 16 pass
  $ node --test test/chat-session.test.js → 33 pass
  $ node --test test/board-sync.test.js   → 26 pass
  $ # each new test against a forced one-page read
  ✖ followPages reads every page …  ✖ createBoard follows every page of the project list …
  ✖ createBoard follows every page of the field list …
  ✖ the board read follows every field-value page …
  ✖ syncBoard reads every field-value page …
  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                           → All good (exit 0)
Fix: the item pages were followed, but each item's `fieldValues(first:20)`, the owner's
`projectsV2(first:50)` and the project's `fields(first:100)` were still single reads. An item
carries one field value per field set on it (ten custom fields plus GitHub's built-ins), so
Status, CI Status or Merge Risk could fall past page one with no warning: the controller
decided on a missing column and the delivery sync skipped the item. A board on project page
two could be missed and duplicated, and a field on field page two recreated. Both standalone
scripts now follow the nested fieldValues cursor by item id (`node(id:)` while
`hasNextPage`), and `lib/board.js` has `followPages`, used for projectsV2 (with an early
stop) and fields. A page that claims another page but has no usable cursor ends the walk.
Acceptance: every field value of an item, every project of an owner and every field of a
project is read across pages, with a regression test that fails on a single-page read.
Files: lib/board.js, .github/factory/chat-session.mjs, .github/factory/board-sync.mjs,
test/board.test.js, test/chat-session.test.js, test/board-sync.test.js, test/helpers/fake-gh.js

### [T-092] Capped reads decided board actions: labels, fields and gh's list defaults
Status: DONE (PR #133)
Source: self-directed audit (the T-091 remainder: labels(first:20), fields(first:50), run/pr list default 30)
Evidence:
  $ npm test
  ℹ tests 222 · pass 222 · fail 0   (exit 0; was 218)
  $ node --test test/chat-session.test.js → 35 pass
  $ node --test test/board-sync.test.js  → 28 pass
  $ # the new assertions against the previous sources (git stash of the three source files)
  ✖ the board query asks for every label and field GitHub will serve (T-092)
  ✖ a board read that hits its page cap says so instead of returning half a board (T-092)
  ✖ the sync board query asks for every label and field GitHub will serve (T-092)
  ✖ a sync board read that hits its page cap says so (T-092)
  ✖ main() reads the board, decides from it and plans the dispatch (no phase hint)
  ✖ the install creates the admission label once (regression: F5 follow-up)
  ℹ tests 116 · pass 110 · fail 6   (sources restored: 222 pass)
  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                           → All good (exit 0)
Fix: the item and field-value connections were followed (T-091), but each issue's
`labels(first:20)` and the project's `fields(first:50)` were still single reads, and both
`gh run list` and `gh pr list` took gh's 30-item default page. A `blocked` label past the cap is
invisible, so the scan could dispatch an item a human parked and the sync could overwrite a human
decision; a field id past the cap was skipped by the telemetry write; a live run missing from a
truncated list lets a second agent dispatch onto the same branch, and a missing PR hides the head
SHA the claim key is built from. Both standalone scripts now read labels and fields at GitHub's
per-connection maximum (100), the run/pr list calls pass an explicit `--limit` (200 / 100, also
the setup PR lookup), `readBoardPages`/`readItemFieldValues` log when the page cap is hit with
another page pending instead of returning a partial read as complete, and `gh label create`
failing with "already exists" (a label past the capped listing) no longer aborts the install.
Acceptance: nested label/field reads use the per-connection maximum, gh list calls pass an
explicit limit, a capped read is never silent, and the admission label tolerates an existing label
- with regression tests that fail on the old code.
Remaining (recorded, not hidden): a project with more than 100 fields or an issue with more than
100 labels is still unhandled (GitHub's per-request maximum), and `lib/board.js`'s `followPages`
(installer board creation) still returns silently on its page cap, where the caps are unreachable
in practice.
Files: .github/factory/chat-session.mjs, .github/factory/board-sync.mjs, lib/setup.js,
test/chat-session.test.js, test/board-sync.test.js, test/chat-session-main.test.js,
test/setup.test.js

### [T-094] The policy parser silently ignored a flow-style protected_paths list and a malformed stricter value
Status: DONE (PR #135)
Source: self-directed audit (`.github/factory/board-sync.mjs` `parsePolicy`)
Evidence:
  $ node --test test/board-sync.test.js      # against the old parser
  ✖ a well-formed flow-style protected_paths list is honoured, never dropped
    AssertionError: expected [] to deeply equal [ 'lib/auth/', 'database/migrations/' ]
  ✖ a policy value the parser cannot read fails closed instead of widening the gate
    AssertionError: The "string" argument must be of type string. Received type undefined
  ℹ tests 30 · pass 28 · fail 2

  $ node --test test/board-sync.test.js      # after the fix
  ℹ tests 30 · pass 30 · fail 0

  $ node --input-type=module -e "parsePolicy(...) demo"
  flow: {"maxMergeRisk":"Low","maxChangedLines":1500,"protectedPaths":["lib/auth/","db/migrations/"]}
  review: {"required":true,"reasons":["protected path lib/auth/token.js"]}
  bad: {"maxMergeRisk":"High","maxChangedLines":1500,"protectedPaths":[],
        "unreadable":"max_changed_lines \"lots\" is not a non-negative integer"}

  $ npm test
  ℹ tests 225 · pass 225 · fail 0   (exit 0; was 223)
  $ node bin/wtfactory.js init wtf403/wtfactory --dry-run   → exit 0
  $ node bin/wtfactory.js doctor                            → All good (exit 0)
Fix: `parsePolicy` treated any non-empty value for `protected_paths` as a section header it could
not use, so a valid YAML flow list (`protected_paths: [lib/auth/, database/migrations/]`) parsed as
`[]`; and a recognized setting it could not parse kept the permissive default, so a typo
(`max_changed_lines: 4OO`) silently widened the gate. The policy file is the only human-review
boundary the factory has. `flowSequence()` now parses `[a, "b", c]` (quotes stripped, commas inside
quotes kept, an unbalanced quote returns null so the policy is unreadable instead of partial), and a
recognized key with an unreadable value (unknown grade, non-integer line budget, scalar
`protected_paths`, an `auto_approve` flow map, or a recognized key spelled without its colon) sets
`out.unreadable`, which `policyReview()` already turns into a Review hold naming it in
`Blocker Reason` (and the verifier into a hard fail). Unknown keys stay ignored and the shipped
`protected_paths: []` still parses to the dark-factory defaults.
Acceptance: a flow-style protected_paths list holds the pull request it protects; a policy value the
parser cannot read fails closed instead of widening the gate; the shipped policy files still parse to
the defaults — all asserted by the new tests, proven red against the old parser.
Files: .github/factory/board-sync.mjs, .github/factory/README.md, test/board-sync.test.js,
STATUS.md, .factory/state.json
