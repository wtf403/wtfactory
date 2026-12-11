# Installer CLI & Setup Flow: Research Report

- Repo: `/Users/wtf403/repos/wtfactory` (branch `main`, HEAD `748a5f7`, release v0.1.7)
- Scope: `bin/wtfactory.js`, `lib/setup.js`, `lib/app.js` (plus the modules they call: `lib/gh.js`, `lib/board.js`, `lib/arc.js`, `templates/`, `.github/`)
- Method: full read of the source and docs, end-to-end trace of every command, plus read-only execution (`node --check`, `--help`, `--version`, `doctor`, `init … --dry-run`, `npm test`, direct imports of exported helpers). No source edits, no commits, no installs.
- Confidence labels: **Proven** = reproduced by execution in this session; **Inferred** = code/CLI semantics only, not executed end-to-end (no repo writes or real App/board were exercised).

---

## 0. TL;DR

The installer is a small, readable 5-module CLI, but the happy path has several defects that make it fail or misconfigure silently outside the author's Mac:

1. **`have()` is broken on Linux** (`lib/gh.js:3-6`): it runs the *shell builtin* `command` as an executable. macOS happens to ship `/usr/bin/command`; Linux does not. On Linux every `preflight()` reports `gh` missing, so `init`, `board`, and `doctor` are dead on arrival. **Proven** on the Linux host `us2`.
2. **The setup PR step parses plain text as JSON** (`lib/setup.js:88-90` → `lib/gh.js:27-31`): `gh pr create` has no `--json` output; it prints the PR URL. `JSON.parse(url)` throws *after* the PR is created. **Proven** that `gh pr create --help` has no JSON output.
3. **`defaultBranch()` always returns `main`** (`lib/gh.js:41-44`): `--jq` prints a raw string, then `JSON.parse` throws and the `catch` returns `'main'`. For a repo whose default is `trunk`/`master`, the setup PR is opened against the wrong base and `gh pr create` fails. **Proven**: `defaultBranch('cli/cli')` returned `"main"` while cli/cli's real default is `trunk`.
4. **`--version` lies**: `bin/wtfactory.js:8` hardcodes `0.1.0` while `package.json:3` is `0.1.7`. **Proven**.
5. **The App creation hint points at a file the npm package does not ship**: `lib/app.js:15-22` tells users to open `.github/agent-factory/create-app.html`, but `package.json:21-26` ships only `bin/`, `lib/`, `templates/`, `README.md`. **Proven** by the `files` list; the hint is also printed when the *repo* is not found (`bin/wtfactory.js:103-107`), which is misleading.

Everything else is in sections 2-6: non-idempotent re-runs, a runner-label/scale-set mismatch that can leave jobs queued forever, plaintext-HTTP defaults for the model gateway, fail-open template settings, and a test suite that only checks syntax.

---

## 1. What the installer actually does

### 1.1 Entry point and dispatch

`bin/wtfactory.js` is a hand-rolled argv parser (`bin/wtfactory.js:33-44`) dispatching four commands (`:131-136`):

| Command | Function | Requires `preflight()` | Side effects |
| --- | --- | --- | --- |
| `doctor` | `doctor()` `:46-59` | yes | none |
| `board --owner` | `cmdBoard()` `:61-75` | yes (incl. `gh aw`, which board does not need) | creates a Project V2 |
| `arc --org` | `cmdArc()` `:77-86` | **no** | writes `arc-scaleset.yaml` to `cwd` |
| `init OWNER/REPO` | `cmdInit()` `:88-129` | yes | App page, board, clone+PR, vars/secrets, scale-set file |

`flag()` (`:38-44`) supports only `--name value` (not `--name=value`) and returns boolean `true` when a flag has no value.

### 1.2 `init` flow, step by step

`cmdInit` (`bin/wtfactory.js:88-129`):

1. Validate `OWNER/REPO` contains `/` (`:90`). No further validation of owner/repo shape.
2. Parse options (`:91-99`): defaults are `--app wtfactory`, `--runner arc-factory`, `--board-title "Agent Factory"`, `--pi-base $PI_PROVIDER_BASE_URL || http://77.110.124.102:8081`, `--pi-model $PI_MODEL || claude-sonnet-4.5`.
3. `preflight()` (`lib/setup.js:21-28`): requires `gh`, `gh auth`, `gh aw`, `git`. This runs even when `--board-url` reuses a board or `--no-app` skips the App.
4. `repoExists(repo)` (`lib/gh.js:37-39`); if false, prints the App-creation hint and exits (`bin/wtfactory.js:103-107`).
5. `stepApp` (`lib/setup.js:30-40`): prints the install URL, races `open()` against an 8 s timer, then waits for Enter. The value the user types (installation id) is **discarded**.
6. `stepBoard` (`lib/setup.js:42-58`) unless `--board-url`: `createBoard()` (`lib/board.js:19-49`) resolves the owner id (user, then org), creates a Project V2, then creates fields `Status`, `Priority`, `Team`, `CI Status` (single-select) and `Attempt`, `PR`, `Head SHA`, `Blocker Reason`, `Cost` (number/text). It always creates a **new** project.
7. `stepWorkflows` (`lib/setup.js:69-95`): render `templates/factory.md` (`renderFactory`, `:60-67`), clone the target repo shallow into a temp dir, write `.github/workflows/factory.md`, run `gh aw compile --approve`, create branch `factory/setup`, `git add` the md + lock file, commit, push, `gh pr create`.
8. `stepVarsSecrets` (`lib/setup.js:97-121`): set repo variables `PI_PROVIDER_BASE_URL`, `PI_MODEL`, `PROJECT_URL`; prompt for the Pi key into secret `OPENAI_API_KEY`; optionally prompt for an App PEM + "client ID" into `APP_PRIVATE_KEY` / `APP_ID`.
9. `stepRunner` (`lib/setup.js:123-130`): write `arc-scaleset.yaml` into `process.cwd()`, print Helm instructions, prompt for the runner label, return it.
10. Warn if the prompted label differs from `--runner` (`bin/wtfactory.js:125-126`) and print the outro.

### 1.3 What gets installed vs what the docs describe

`.github/factory/README.md:3-8` says four files matter in the target repo:

```
.github/workflows/factory.md
.github/workflows/factory.lock.yml
.github/factory/chat-session.mjs
.github/workflows/factory-session.yml
```

The installer (`lib/setup.js:78-90`) only installs the **first two**. `chat-session.mjs` and `factory-session.yml` exist in this repo (`.github/factory/chat-session.mjs`, `.github/workflows/factory-session.yml`) but are not in `templates/` and never copied. `docs/ANALYSIS.md:89-94` already lists this as P0.1. So the board-driven session controller described in the docs is not part of the product users get.

Also note `templates/factory.md` differs from this repo's own `.github/workflows/factory.md`: the template uses `engine: pi` and has **no `concurrency` block**, while the repo version uses `engine: codex` and has `concurrency.job-discriminator` (`.github/workflows/factory.md:39-40`). The repo's workflow is not the one users install.

---

## 2. Findings

Severity: **P0** = blocks the installer or corrupts the primary flow; **P1** = silent misconfiguration, data loss, or security exposure; **P2** = polish, docs, maintainability.

### P0

#### I-1. `have()` fails on Linux → every command aborts

- Evidence: `lib/gh.js:3-6`
  ```js
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'command',
    ['-v', cmd], { stdio: 'ignore', shell: process.platform === 'win32' });
  ```
  On POSIX `command` is a **shell builtin**. There is no `/usr/bin/command` on Linux.
- Proof: on the Linux host `us2`, `test -e /usr/bin/command` → `no-/usr/bin/command`, and `spawnSync('command',['-v','node']).status` → `null`, even though `gh` and `node` are installed. On this Mac `/usr/bin/command` exists, so it passes locally.
- Impact: `preflight()` (`lib/setup.js:21-28`) reports `gh CLI` missing, so `init`, `board`, and `doctor` exit 1 on Linux (including the Ubuntu release CI, where the failure is masked by `|| true`, see I-22).
- Fix: probe the executable directly, e.g. `spawnSync(cmd, ['--version'])` with fallback to `which`, or use `shell: true` with a quoted command on POSIX. Add a unit test that stubs `process.platform`.

#### I-2. `gh pr create` output is parsed as JSON → throws after the PR exists

- Evidence: `lib/setup.js:88-90` calls `ghJson(['pr', 'create', …])`; `ghJson` does `JSON.parse(r.stdout)` (`lib/gh.js:27-31`).
- Proof: `gh pr create --help` (gh 2.106.0) has **no** `--json` flag; `gh pr create` prints the PR URL as plain text.
- Impact: the branch is pushed and the PR is created, then `JSON.parse("https://github.com/…")` throws. The user sees an error and may re-run, hitting the duplicate-branch/PR failures in I-6. The `finally` cleanup (`lib/setup.js:92-94`) removes the temp clone, so no state is left to inspect.
- Fix: use `gh()` and read `r.stdout.trim()` as the URL; or `gh pr create` then `gh pr view --json url`. Add a regression test with a stubbed `gh`.

#### I-3. `defaultBranch()` always returns `main`

- Evidence: `lib/gh.js:41-44` runs `gh repo view … --json defaultBranchRef --jq .defaultBranchRef.name` and feeds the result to `ghJson`. `--jq` emits a **raw** string (`trunk`), so `JSON.parse('trunk')` throws and the `catch` returns `'main'`.
- Proof: `defaultBranch('cli/cli')` returned `"main"`; cli/cli's real default is `trunk` (`gh repo view cli/cli --json defaultBranchRef --jq .defaultBranchRef.name` → `trunk`; the public API reports `"default_branch": "trunk"`).
- Impact: for any repo whose default is not `main`, the setup PR uses `--base main` and `gh pr create` fails. This affects most older repos (`master`) and many modern ones (`trunk`, `develop`).
- Fix: return `gh([...]).stdout.trim()` (no `--jq` + JSON.parse), or drop `--jq` and parse the JSON object.

#### I-4. `--version` reports a stale hardcoded version

- Evidence: `bin/wtfactory.js:8` `const VERSION = '0.1.0';` vs `package.json:3` `"version": "0.1.7"`.
- Proof: `node bin/wtfactory.js --version` → `0.1.0`; `node -p "require('./package.json').version"` → `0.1.7`.
- Impact: support/debug confusion; the release workflow only bumps `package.json` (`release.yml:96-107`), so the CLI will always say 0.1.0.
- Fix: read the version from `package.json` at runtime (`createRequire(import.meta.url)('../package.json').version`) or inject it during release.

#### I-5. App-creation guidance is unusable for npx users and shown in the wrong situation

- Evidence: `lib/app.js:15-22` instructs users to open `.github/agent-factory/create-app.html`; `package.json:21-26` ships only `bin/`, `lib/`, `templates/`, `README.md`, so `.github/` is absent from the npm tarball. The hint is printed from the **repo-not-found** branch (`bin/wtfactory.js:103-107`), e.g. for a typo'd repo name.
- Proof: `node bin/wtfactory.js init octo/nope --dry-run` printed "No App yet? Create it once from this repo…" after "Repo not found: octo/nope".
- Impact: first-run users of `npx wtfactory` cannot follow the instructions; users with a typo get sent to App creation instead of fixing the repo name.
- Fix: move the manifest + HTML into `templates/app/` so it is published, and print it from the App step (or a dedicated `wtfactory app` command), not from the repo-existence check. For repo-not-found, print "check the OWNER/REPO spelling and `gh auth status`".

### P1

#### I-6. Re-runs are not idempotent (branch, PR, board, scale-set file)

- Branch/PR: `lib/setup.js:82-89` hardcodes branch `factory/setup`. A second run after the first PR exists pushes to the same branch (non-fast-forward once merged/updated) and `gh pr create` fails with "a pull request for this branch already exists". No detection, no `--force`, no reuse of the existing PR.
- Board: `createBoard` always creates a new Project V2 (`lib/board.js:19-31`). Re-running `init` without `--board-url` produces duplicate boards and duplicate field sets; there is no lookup for an existing project with the same title.
- Scale-set file: `writeScaleSet` (`lib/arc.js:17-22`) does `writeFileSync` into `process.cwd()` (`lib/setup.js:126`) with no existence check or prompt. A user with a customized `arc-scaleset.yaml` loses it silently.
- Impact: the documented recovery path ("re-run") is the path most likely to fail, and it can duplicate or destroy state.
- Fix: detect the existing PR (`gh pr list --head factory/setup --state open`), reuse or update it; accept `--board-url` automatically from a prior run or store state (e.g. `.wtfactory.json`); refuse to overwrite `arc-scaleset.yaml` unless `--force`/confirmed.

#### I-7. Runner label and ARC scale-set name can disagree → jobs queue forever

- Evidence: `lib/setup.js:123-130` `stepRunner` ignores the `--runner` value and always writes/prints `arc-factory` (`helmInstructions('arc-factory')`, `writeScaleSet` default `setName = 'arc-factory'`). The workflow template is rendered with `opts.runnerLabel` (`lib/setup.js:72`, `templates/factory.md:73`). `bin/wtfactory.js:125-126` only warns *after* everything is installed.
- Impact: with `--runner my-label`, the workflow's `runs-on: my-label` never matches the installed scale set `arc-factory`; runs stay queued with no obvious error.
- Fix: pass `runnerLabel` into `stepRunner`, use it for the scale-set name and Helm release name, and ask for it **before** rendering the workflow. Remove the post-hoc warning.

#### I-8. `githubConfigUrl` is wrong for user-owned repos

- Evidence: `lib/setup.js:125` passes `org: owner` (the repo owner, which may be a user), and `lib/arc.js:8-14` writes `githubConfigUrl: https://github.com/<owner>`.
- ARC accepts a repository, organization, or enterprise URL; a bare user URL is not a valid registration target.
- Impact: for `wtf403/wtfactory`, the scale set is configured against `https://github.com/wtf403` rather than `https://github.com/wtf403/wtfactory`; runner registration can fail or attach to the wrong scope.
- Confidence: **Inferred** (no cluster to test). Fix: use the repo URL when the owner is a user, org URL when it is an organization (`gh api users/<owner> --jq .type`).

#### I-9. Helm instructions override the generated file with a placeholder

- Evidence: `lib/arc.js:32-42` prints `--set githubConfigUrl="https://github.com/<OWNER>"` **and** `-f arc-scaleset.yaml`. Helm `--set` wins over `-f`, so the file's real `githubConfigUrl` is ignored and the user installs with a literal `<OWNER>`.
- Also: `cmdArc --org ORG` writes the real org into the file but the printed command still says `<OWNER>` (`bin/wtfactory.js:77-86`).
- Fix: interpolate the actual URL in the Helm command, or drop `--set githubConfigUrl` when `-f` is used.

#### I-10. `preflight()` requires `gh aw` for commands that do not use it

- Evidence: `cmdBoard` calls `preflight()` (`bin/wtfactory.js:65-66`), and `cmdInit` calls it even with `--board-url`/`--no-app` (`:101-102`). `preflight` always requires the `gh-aw` extension (`lib/setup.js:25`).
- Impact: `wtfactory board --owner X` fails on a machine without `gh-aw`, even though board creation only needs `gh` + the `project` scope. Same for a board-only re-run of `init`.
- Fix: make preflight take the required capabilities (`preflight({ aw: true })`), and only require `gh-aw` for the workflow step.

#### I-11. `--yes` is documented but never implemented

- Evidence: `bin/wtfactory.js:29` lists `--yes`, but no code reads it. All prompts in `stepApp`, `stepVarsSecrets`, `stepRunner` (`lib/setup.js:38,108,113,115,129`) still run.
- Impact: automation/CI cannot use the installer unattended; it also blocks the `--pi-key`-style non-interactive use case.
- Fix: implement `--yes` (skip prompts with documented defaults) and add `--pi-key`/`PI_API_KEY` + `--app-key` env inputs so secrets never need a TTY.

#### I-12. Default model gateway is plaintext HTTP and a hardcoded public IP

- Evidence: `bin/wtfactory.js:96` defaults to `http://77.110.124.102:8081`; `templates/factory.md:23-24` sends `OPENAI_API_KEY` to `OPENAI_BASE_URL` over that transport.
- Impact: the provider API key travels in cleartext over the network on the default path; the IP is a single point of failure and not a stable endpoint. `gatewayHost()` also strips the port (`lib/setup.js:14-19`), so the egress allowlist contains `77.110.124.102` while the client connects to port 8081.
- Proof of the port stripping: `gatewayHost('http://77.110.124.102:8081')` → `77.110.124.102`.
- Fix: no default URL (require `--pi-base` or `PI_PROVIDER_BASE_URL`), require `https://` (warn/refuse on `http` except localhost), and keep the port in the allowlist if gh-aw supports it.

#### I-13. Installed workflow has no concurrency guard

- Evidence: `templates/factory.md:1-12` has no `concurrency:` block, while this repo's own workflow does (`.github/workflows/factory.md:39-40`). The template runs every 15 minutes and on label events.
- Impact: overlapping runs for the same issue can double-implement or race on the same branch/PR. The prompt-level claim check (`Step 0`) is advisory, not a lock.
- Fix: add `concurrency: group: factory-${{ github.event.inputs.issue_number || github.run_id }}, cancel-in-progress: false` to the template.

#### I-14. Template security posture is broad and partly fail-open

- Evidence: `templates/factory.md:25-34` grants `bash: ["*"]` and a huge egress allowlist (all language ecosystems, chrome, playwright); `:77-81` uses `github-app … ignore-if-missing: true` for both the agent and safe outputs.
- Impact: any prompt-injected instruction has a wide tool and network surface; if App credentials are missing, the workflow silently continues instead of failing closed. This directly contradicts the corpus conclusion in `docs/ANALYSIS.md:74` ("All factory hooks must fail closed").
- Fix: default to a minimal allowlist and let users opt into ecosystems; set `ignore-if-missing: false` (or validate `APP_ID`/`APP_PRIVATE_KEY` up front); consider a `bash` allowlist instead of `*`.

#### I-15. App creation UX is fragile and over-permissioned

- `create-app.html:15-17` does `fetch('app-manifest.json')`. Opened as a local `file://` page (which the hint tells users to do), browsers block that fetch by CORS.
- `app-manifest.json:3` sets `"url": "https://github.com/wtf403/factory"` while this repo is `wtfactory`.
- `app-manifest.json:7-20` requests `secrets: write`, `variables: write`, `environments: write`, `actions: write`, `members: read` — far more than the runtime needs for Projects access. A compromised or misused App token has repo-admin-adjacent power.
- `stepApp` (`lib/setup.js:38`) invites the user to "type the installation id" but ignores the answer.
- Fix: ship a static page with the manifest inlined (no fetch), correct the URL, trim permissions to `contents/issues/pull_requests` read + `projects` write as needed, and capture/validate the installation id (or drop the prompt text).

#### I-16. Board creation can hide the real error and may collide with the default Status field

- `lib/board.js:21-28` swallows every error from the owner lookup (`catch { /* try next kind */ }`), so a scope/auth failure ends as `owner not found: X` instead of `NEED_PROJECT_SCOPE`.
- A Project V2 created through the API may already have a default `Status` field; `createBoard` unconditionally creates another `Status` (`lib/board.js:43`) and sets options on the new one. If the UI/automation reads the default field, the board state machine silently diverges.
- Confidence on the default-field part: **Inferred** (no project was created). Fix: query existing fields first (`projectV2(number){fields}`), reuse `Status` if present, and rethrow scope errors from the owner lookup.

### P2

- **Flag parser**: no `--name=value`, and a valueless flag becomes boolean `true` (`bin/wtfactory.js:38-44`). `--app` with no value yields `https://github.com/apps/true/installations/new`.
- **I-17 Prompt cancellation is unhandled**: clack returns a cancel symbol; `isCancel`/`cancel` are exported (`node_modules/@clack/prompts`), but the installer never checks. `String(symbol)` is non-empty, so cancelling the Pi-key prompt can set `OPENAI_API_KEY` to the literal string `Symbol(clack:cancel)` (`lib/setup.js:108-112`), and cancelling the runner-label prompt returns that as the label (`:129-130`).
- **I-18 Docs/CLI mismatch**: `.github/factory/README.md:36` advertises `wtfactory doctor --repo OWNER/REPO`, but `doctor()` accepts no repo (`bin/wtfactory.js:46-59`). `templates/arc-scaleset.yaml:2` says "see `npx wtfactory arc --help`", but `arc` has no help path (`bin/wtfactory.js:77-86`).
- **Broken doc links**: `docs/README.md:48-52` uses `file:///Users/wtf403/...` absolute links, invalid for anyone else.
- **Copy-paste smell**: `README.md:9` says "Excalidrop-style", unrelated to this project.
- **Dead code / unused API**: `ghToken` (`lib/gh.js:12-16`) is unused; `kubectlOk`/`helmOk` (`lib/arc.js:24-30`) are unused; `renderScaleSet`'s `namespace`/`setName` substitutions (`lib/arc.js:8-15`) target placeholders that do not exist in `templates/arc-scaleset.yaml` (only `__GITHUB_CONFIG_URL__` and `__RUNNER_GROUP__` are present).
- **No timeouts**: `spawnSync` calls in `lib/gh.js` can hang indefinitely on a network stall; add `timeout`.
- **No end-of-run summary**: `cmdInit` prints only an outro (`bin/wtfactory.js:128`); it does not restate the board URL, PR URL, vars set, or next steps. Partial failures also leave no checklist of what succeeded.
- **No App slug validation**: `stepApp` opens `github.com/apps/<slug>/installations/new` without checking the App exists; a typo wastes the 8 s wait and leaves the user on a 404.
- **Session controller (adjacent)**: `chat-session.mjs:259` ignores the claim-comment result before dispatching; `:278` detects direct invocation by filename suffix, which breaks on Windows paths. Not installed by the CLI today, so lower priority.

---

## 3. Risk register

| ID | Severity | Likelihood | Impact | Evidence | Confidence |
| --- | --- | --- | --- | --- | --- |
| I-1 `have()` Linux | P0 | Certain on Linux | Installer unusable | `lib/gh.js:3-6`; us2 probe | Proven |
| I-2 `gh pr create` JSON | P0 | Certain | Error after PR created; confusing re-run | `lib/setup.js:88-90`; gh help | Proven (no json flag) / Inferred (throw) |
| I-3 default branch | P0 | High (non-`main` repos) | PR against wrong base, create fails | `lib/gh.js:41-44`; cli/cli → main | Proven |
| I-4 version drift | P0 | Certain | Wrong `--version` | `bin/wtfactory.js:8` vs `package.json:3` | Proven |
| I-5 App hint | P0 | Certain for npx users | First-run dead end | `lib/app.js:15-22`; `package.json:21-26` | Proven |
| I-6 non-idempotent | P1 | High | Duplicate boards, failed re-runs, lost file | `lib/setup.js:82-89`; `lib/board.js:19-31`; `lib/arc.js:17-22` | Inferred (code) |
| I-7 runner mismatch | P1 | Medium | Jobs queue forever | `lib/setup.js:123-130`; `bin:125-126` | Inferred |
| I-8 config URL | P1 | Medium | Runner fails to register | `lib/setup.js:125`; `lib/arc.js:8-14` | Inferred |
| I-9 helm override | P1 | High | Install with `<OWNER>` | `lib/arc.js:32-42` | Inferred (Helm precedence) |
| I-10 preflight overreach | P1 | Medium | `board` fails unnecessarily | `bin:65-66,101-102`; `lib/setup.js:25` | Inferred |
| I-11 `--yes` | P1 | Medium | No unattended use | `bin:29` | Proven (unused) |
| I-12 plaintext gateway | P1 | High | API key exposure | `bin:96`; `templates/factory.md:23-24` | Inferred |
| I-13 no concurrency | P1 | Medium | Duplicate agent runs | `templates/factory.md:1-12` | Inferred |
| I-14 broad/fail-open | P1 | Medium | Injection blast radius | `templates/factory.md:25-34,77-81` | Inferred |
| I-15 App UX/perms | P1 | Medium | Broken setup, excess authority | `create-app.html:15-17`; `app-manifest.json:3,7-20` | Inferred |
| I-16 board error/field | P1 | Low-Med | Misleading error, divergent status | `lib/board.js:21-28,43` | Inferred |
| I-17 cancel symbol | P2 | Medium | Bogus secret/label | `lib/setup.js:108-120,129-130` | Inferred (clack API) |
| I-18 docs/CLI drift | P2 | Certain | Confusing docs | `.github/factory/README.md:36`; `templates/arc-scaleset.yaml:2` | Proven |

---

## 4. Test and CI gaps

- `npm test` is only `node --check` on six files (`package.json:10`). There are **no unit tests, no fixtures, no integration tests**. The pure, testable logic (`gatewayHost`, `claimKey`, `parseSteer`, `decideClaim`, `pickScanItem`, `runBelongsToItem`, `classifyDispatchError`) has no coverage.
- The release workflow runs that syntax check on Node 18/20/22 (`release.yml:48`), then a "Dry-run installer" step (`release.yml:58-59`):
  ```sh
  node bin/wtfactory.js init octo/nope --dry-run --app wtfactory || true
  ```
  Because `octo/nope` does not exist and the command exits at `repoExists`, this exercises only argument parsing + the misleading hint. `|| true` hides even that failure. It never reaches board/workflow/vars/runner code.
- Working-tree caveat: `package.json` is modified but uncommitted to add `node --check scripts/parse-darkfactory.mjs`, and `scripts/` does not exist. `npm test` currently exits 1 (`MODULE_NOT_FOUND`). The committed version passes. This is local state, not a released defect, but it means "npm test is green" is not true in this checkout.

Recommended minimum test set:

1. `have()` on a simulated Linux platform / missing `command` binary.
2. `defaultBranch()` for `main`, `master`, `trunk` (stub `gh`).
3. `ghJson` vs plain-text `gh pr create` output.
4. `gatewayHost()` with scheme/port/path/IPv6.
5. `renderFactory()` substitution completeness (assert no `__PLACEHOLDER__` remains).
6. `renderScaleSet()` against the template (same assertion).
7. `flag()` parsing: `--x=y`, missing value, repeated flags.
8. A fake-`gh` integration test for the full `init --dry-run` path with a temp repo.

---

## 5. Prioritized patch plan

### Phase 0 — blockers (small, high value)

1. **Fix `have()`** (`lib/gh.js:3-6`): probe with `spawnSync(cmd, ['--version'])` (fallback `which`), keep `where` on Windows. Add the Linux test.
2. **Fix PR creation** (`lib/setup.js:88-90`): use `gh()` and take `stdout.trim()` as the URL; keep `ghJson` for commands that actually output JSON.
3. **Fix `defaultBranch()`** (`lib/gh.js:41-44`): return `gh([...]).stdout.trim()` or parse the JSON object without `--jq`.
4. **Fix version** (`bin/wtfactory.js:8`): read from `package.json`.
5. **Fix the App hint** (`lib/app.js:15-22`, `bin/wtfactory.js:103-107`): ship the manifest page under `templates/app/`, print it from the App step, and print a repo/auth hint for repo-not-found.

Acceptance: `wtfactory --version` matches `package.json`; `init` reaches the workflow step on Linux; a `trunk`-default repo gets a PR against `trunk`; the PR URL is printed without an exception.

### Phase 1 — idempotency and correct wiring

6. **Idempotent setup PR** (`lib/setup.js:74-94`): reuse an existing `factory/setup` PR (update the branch, or skip with a clear message), handle push rejection, and allow `--branch`.
7. **Idempotent board** (`lib/board.js:19-31`): look up an existing project by title/`--board-url`; reuse `Status` if present; rethrow `NEED_PROJECT_SCOPE` from owner lookup.
8. **Safe scale-set write** (`lib/arc.js:17-22`, `lib/setup.js:126`): refuse to overwrite unless `--force`; write next to the repo (or a `--out` dir), never silently into `cwd`.
9. **Runner label end to end** (`lib/setup.js:123-130`, `bin/wtfactory.js:125-126`, `lib/arc.js:32-42`): ask first, use it for the workflow, scale-set name, Helm release, and instructions; interpolate the real `githubConfigUrl`.
10. **Preflight capabilities** (`lib/setup.js:21-28`, `bin/wtfactory.js:65-66,101-102`): only require `gh-aw` for the workflow step.
11. **Implement `--yes` + non-interactive secrets** (`bin/wtfactory.js:29`, `lib/setup.js:97-130`): env/flag inputs for the Pi key and App key, skip prompts.
12. **Handle clack cancel** (`lib/setup.js:38,108-120,129-130`): check `isCancel` and exit cleanly.

Acceptance: running `init` twice on the same repo is safe; `--runner custom` produces a matching workflow and scale set; `init --yes --pi-key …` runs unattended.

### Phase 2 — security and template hardening

13. **Require HTTPS / no default gateway** (`bin/wtfactory.js:96`, `lib/setup.js:14-19`): refuse plaintext non-localhost; keep the port in the allowlist if supported.
14. **Template defaults** (`templates/factory.md`): add `concurrency`, narrow `network.allowed`, narrow `bash`, set `ignore-if-missing: false`, remove unused `copilot-requests: write`.
15. **App manifest/page** (`app-manifest.json`, `create-app.html`): inline the manifest, correct the URL, trim permissions.
16. **Capture installation id** (`lib/setup.js:38`) or remove the prompt text; validate the App slug before opening.

### Phase 3 — tests, docs, polish

17. Add the unit/integration tests from section 4; make CI's dry-run meaningful (use a real public repo or a fixture; don't `|| true`).
18. Fix docs: `doctor --repo`, `arc --help`, absolute `file://` links, "Excalidrop", and document what is actually installed (2 files vs 4).
19. Flag parser: support `--x=y`, reject valueless flags that require values.
20. Add spawn timeouts and an end-of-run summary (board URL, PR URL, vars, next steps).

---

## 6. Evidence appendix

Commands run (read-only, no repo writes):

```
git status / git log --oneline
node --check bin/wtfactory.js lib/*.js            # all OK
npm test                                         # exit 1: scripts/parse-darkfactory.mjs missing (uncommitted pkg change)
node bin/wtfactory.js --version                   # 0.1.0 (package 0.1.7)
node bin/wtfactory.js doctor                      # All good on this Mac
node bin/wtfactory.js init octo/nope --dry-run    # exits at repoExists with App hint
node bin/wtfactory.js init cli/cli --dry-run      # full dry-run; prints HTTP gateway + <OWNER> helm cmd
node --input-type=module -e "import {defaultBranch} … defaultBranch('cli/cli')"  # "main" (real: trunk)
node --input-type=module -e "import {have} … have('gh')"                          # true on macOS
ssh us2 'test -e /usr/bin/command …'              # no /usr/bin/command; spawn status null on Linux
gh pr create --help | grep json                  # no matches (no --json)
gh repo view cli/cli --json defaultBranchRef --jq .defaultBranchRef.name          # trunk (raw)
```

Not exercised (would write to GitHub or the filesystem): real board creation, App installation, workflow compile/push/PR, vars/secrets, ARC install. Findings that depend on those are labeled **Inferred** with the code path that implies them.
