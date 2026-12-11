# GitHub Integration Layer — Research Report

**Repository:** `/Users/wtf403/repos/wtfactory` (wtfactory 0.1.7)
**Scope:** `lib/gh.js`, `lib/app.js`, App creation/authentication, Projects V2 wiring, and the closely-coupled `lib/board.js`, `lib/setup.js`, `.github/factory/*`, `.github/workflows/factory{,-session}.md/yml`
**Mode:** read-only on source; the only file written is this report.
**Date:** 2026-12-11

---

## 1. Executive summary

The GitHub layer works end-to-end on the maintainer's machine (there is a live project, `wtf403/projects/30`, with the custom Status/Priority/Team/CI Status fields), but it is **not safe or correct for a fresh user**, and several code paths are guaranteed to fail even for the maintainer on a re-run.

The highest-impact findings:

1. **`init` always throws at the end.** `gh pr create` prints a URL, not JSON, and has no `--json` flag, but the result is parsed with `ghJson` (`lib/setup.js:88` via `lib/gh.js:27-31`). The PR is created, then the installer exits with a `SyntaxError`.
2. **Non-`main` default branches break.** `defaultBranch()` asks `gh` for a bare string via `--jq`, then `JSON.parse`s it (`lib/gh.js:41-45`). `JSON.parse("main")` throws, so the function silently returns the hard-coded fallback `main`; on a `master` repo the setup PR targets a non-existent base.
3. **The published package cannot complete the documented App flow.** `package.json` ships only `bin/`, `lib/`, `templates/`, `README.md` (`package.json:21-26`, confirmed with `npm pack --dry-run`), so `.github/agent-factory/create-app.html`, `app-manifest.json`, `chat-session.mjs` and `factory-session.yml` are absent for `npx` users. The hint to "open `.github/agent-factory/create-app.html`" (`lib/app.js:15-21`) is a dead path, and the HTML itself cannot load its manifest over `file://` (`create-app.html:15`).
4. **The default App slug is the maintainer's App.** `DEFAULT_APP_SLUG = 'wtfactory'` (`lib/app.js:3`) resolves to an App owned by `wtf403` (verified: `gh api apps/wtfactory`). There is no ownership/existence check before opening the install URL, so other users either hit a 404 or install someone else's App.
5. **The board is not actually the control plane.** `chat-session.mjs` never queries Projects V2; the phase comes from a workflow input (`factory-session.yml:37-38`), and the `PROJECT_URL` repo variable is written (`lib/setup.js:106`) but never consumed by the workflow (only embedded as prompt text, `templates/factory.md:105`).
6. **App-token permissions do not match what the compiled workflow requests.** The MCP token requests no `projects` permission (`factory.lock.yml:551-554`) although the toolset includes `projects`; the safe-outputs token requests `administration: read` (`factory.lock.yml:1407`) which the App manifest does not grant (`app-manifest.json:7-20`).

Additional security-relevant findings: the **default Pi gateway is plaintext HTTP to a hard-coded public IP** (`bin/wtfactory.js:96`), the **App manifest is heavily over-privileged** (secrets/variables/environments/actions write), and **any commenter can steer or forge a claim** because `chat-session.mjs` never checks `author_association`.

---

## 2. Architecture as built

```
npx wtfactory init OWNER/REPO
        │
        ├─ preflight()            gh + gh auth + gh aw + git         lib/setup.js:21-28
        │
        ├─ stepApp()              open github.com/apps/<slug>/installations/new
        │                         then wait for Enter (installation id ignored)
        │                                                             lib/setup.js:30-40
        │
        ├─ stepBoard()            GraphQL createProjectV2 + fields,
        │                         using the *user's* gh token (project scope)
        │                                                             lib/board.js:19-49
        │
        ├─ stepWorkflows()        clone repo, render templates/factory.md,
        │                         `gh aw compile --approve`, commit/push
        │                         factory/setup, open PR                 lib/setup.js:69-95
        │
        ├─ stepVarsSecrets()      PI_PROVIDER_BASE_URL, PI_MODEL, PROJECT_URL;
        │                         OPENAI_API_KEY; optional APP_ID/APP_PRIVATE_KEY
        │                                                             lib/setup.js:97-121
        │
        └─ stepRunner()           write arc-scaleset.yaml, print Helm      lib/setup.js:123-131
```

At runtime there are **three independent identities**, and they are easy to conflate:

| Identity | Used by | Where configured | Permission source |
|---|---|---|---|
| User's `gh` OAuth token | installer: board creation, PR, vars/secrets | local `gh` login (keyring) | `project`, `repo`, `workflow` scopes |
| `GITHUB_TOKEN` | workflow/job plumbing, chat-session dispatch | Actions default | `permissions:` blocks |
| GitHub App installation token | gh-aw MCP tools and safe outputs (Projects, issues, PRs) | `APP_ID` var + `APP_PRIVATE_KEY` secret | App manifest permissions, narrowed by `actions/create-github-app-token` |

The App is created **manually** through a manifest HTML form; the installer only opens the install page. Authentication material is entered by hand in `stepVarsSecrets` (`lib/setup.js:113-120`).

---

## 3. Token and auth handling (what actually happens)

- **Secrets are passed via stdin**, not argv: `gh secret set ...` receives the value through `spawnSync`'s `input` (`lib/setup.js:99-102`, `lib/gh.js:18-25`). This is good and should be kept.
- **`gh` invocations use argv arrays**, so repo slugs, branch names and issue numbers are not shell-interpolated (`lib/gh.js:18-25`). This is good.
- **`ghToken()` is dead code** (`lib/gh.js:12-16`; no caller anywhere) and uses `execSync('gh auth token')`, which would put the token in JS memory and make it easy to log later. Delete it.
- **No timeout, no prompt suppression** on `gh`/`git` calls (`lib/gh.js:18-25`). A network stall or an auth prompt can hang the installer indefinitely. `GH_PROMPT_DISABLED=1`, `GH_NO_UPDATE_NOTIFIER=1` and `timeout` are missing.
- **`ghAuthOk()` only checks the exit status** (`lib/gh.js:8-10`). It does not verify the `project`, `repo` or `workflow` scopes, so `preflight()` passes and the failure surfaces later, after the App step (`lib/setup.js:21-28`).
- **`have()` is not portable.** It calls `command -v` on Unix and `where -v` on Windows (`lib/gh.js:3-6`). `command` is a shell builtin on Linux (no executable), and `where` does not accept `-v`. It happens to work on this macOS host because `/usr/bin/command` exists (verified). On Linux and Windows `preflight()` will report `gh`/`git` as missing even when installed.
- **The App private key is handled well at the workflow level**: the compiled lock narrows the MCP token to read-only and the safe-outputs token to contents/issues/PR write (`factory.lock.yml:551-554`, `1402-1408`), and the agent step does not receive `APP_PRIVATE_KEY` (checked `factory.lock.yml:1133-1160`). The weakness is the manifest's *granted* permission set, not these two steps.

---

## 4. Findings

Severity: **P0** = breaks the core install/factory flow or is a direct secret-exposure risk; **P1** = security boundary or major correctness; **P2** = correctness, UX, maintainability.

### P0

#### P0-1. `gh pr create` output is parsed as JSON → `init` always throws
**Evidence:** `lib/setup.js:88-90`, `lib/gh.js:27-31`.
`ghJson(['pr','create', ...])` runs `gh pr create`, which prints the PR URL as plain text and has no `--json` flag (verified with `gh pr create --help`). `JSON.parse("https://github.com/...")` throws. The branch has already been pushed and the PR already created, so the user sees a failure after a successful side effect, and a retry then hits the branch/push collision in P2-1.
**Fix:** use `gh(['pr','create', ...])` and read `r.stdout.trim()` as the URL (or `gh pr view --json url` afterwards). Same class of bug applies to any future `gh` command whose output is not JSON.

#### P0-2. `defaultBranch()` always falls back to `main`
**Evidence:** `lib/gh.js:41-45`.
`gh repo view ... --json defaultBranchRef --jq '.defaultBranchRef.name'` prints `main` unquoted. `ghJson` then does `JSON.parse('main')`, which throws (verified: `Unexpected token 'm'`), and the `catch` returns `'main'`. On a repo whose default branch is `master`/`develop`, the setup PR is opened against a non-existent base (`lib/setup.js:82,88`).
**Fix:** `ghJson(['repo','view', slug, '--json','defaultBranchRef'])` and return `.defaultBranchRef.name`, or don't use `--jq` with `ghJson`.

#### P0-3. The installer never ships the session controller
**Evidence:** `lib/setup.js:78-91` writes only `factory.md`, compiles, and `git add`s `factory.md` + `factory.lock.yml`; `package.json:21-26` excludes `.github/**` (confirmed: `npm pack --dry-run` lists 10 files, none from `.github`).
`.github/factory/chat-session.mjs` and `.github/workflows/factory-session.yml` exist in this repo but are never installed into a target repo. Yet `docs/ANALYSIS.md:33-35,89-95` describes the session controller as the durable-state core and lists shipping it as P0. Without it, a target repo gets the phase workflow but no dispatcher/claim/steering controller.
**Fix:** move both files to `templates/factory/` (or add `.github/factory/**` and `.github/workflows/factory-session.yml` to the package `files` and copy them in `stepWorkflows`), render the repo-specific bits, and add them to the setup commit.

#### P0-4. App creation is broken/unverifiable for anyone but the maintainer
**Evidence:** `lib/app.js:3,5-13,15-21`; `lib/setup.js:30-40`; `create-app.html:8-17`; `app-manifest.json:3`.
- `DEFAULT_APP_SLUG='wtfactory'` belongs to `wtf403` (verified `gh api apps/wtfactory` returned owner `wtf403`). A different user has no guarantee the slug is theirs; the installer opens the install page blindly.
- `manifestInstallHint()` points at `.github/agent-factory/create-app.html`, which is not in the npm package and is not in the target repo.
- `create-app.html` loads `app-manifest.json` with `fetch()`; opened as a local file (`file://`) this is blocked by browser CORS, so the documented "open it in your browser" flow fails.
- `stepApp()` prompts for an installation id and throws the answer away (`lib/setup.js:38`).
**Fix:** ship the manifest assets under `templates/`, inline the manifest JSON into the HTML (or serve it), verify `gh api apps/<slug>` exists and is owned by the authenticated user/org before opening, capture and use the installation id, and add a `redirect_url` so the manifest code can be exchanged automatically (see P1-5).

#### P0-5. The board is not read by the controller; the phase is an input hint
**Evidence:** `.github/factory/chat-session.mjs:208-256` (no GraphQL/Projects call at all; verified with `grep graphql|projectV2|projects`), `.github/workflows/factory-session.yml:37-38`, `templates/factory.md:104-107`, `lib/setup.js:106`.
`FACTORY_STATUS` is `github.event.inputs.phase`, not the board Status. `PROJECT_URL` is set as a repo variable but the workflow never references `vars.PROJECT_URL`; the URL is only pasted into the prompt. `pickScanItem()` and `phasePrompt()` are exported but never called from `main()` (`chat-session.mjs:103,153`). So "the board is the control plane" is aspirational: a human must pass the phase manually, and scheduled scans are not wired (the session workflow is `workflow_dispatch` only, `factory-session.yml:5-15`).
**Fix:** query `projectV2` by `PROJECT_URL` in the controller, map the item to its issue/PR, and derive `status` from the board. Use `pickScanItem()` for a scheduled run, and either pass `phasePrompt()` to the dispatch or drop it.

#### P0-6. App-token permissions mismatch the compiled workflow
**Evidence:** `app-manifest.json:7-20`; `factory.lock.yml:551-554` (MCP token: actions/contents/issues/PR read, **no projects**), `factory.lock.yml:1402-1408` (safe outputs: `permission-administration: read`, contents/issues/PR write), `templates/factory.md:25-34` (`toolsets: [default, projects]`).
Two likely runtime failures:
- The `projects` toolset uses the App token, but that token is minted without any projects permission, so Projects reads should 403.
- `create-github-app-token` requests `administration: read`, which the manifest does not grant; GitHub normally rejects un-granted permission requests.
*These need a live run to confirm the exact error, but the static mismatch is unambiguous.*
**Fix:** make the manifest the single source of truth and add a test/lint that every `permission-*` requested in the compiled lock is present in the manifest (and vice versa, if intended). Add `organization_projects`/`repository_projects` read to the MCP token if the agent must read the board.

#### P0-7. Default model gateway is plaintext HTTP to a hard-coded public IP
**Evidence:** `bin/wtfactory.js:96` defaults `piBase` to `http://77.110.124.102:8081`; `lib/setup.js:104` stores it as a repo variable; `templates/factory.md:23-24` sends `OPENAI_API_KEY` there.
A user who accepts the default sends their model key over cleartext HTTP to an IP they do not control. This is the most direct secret-exposure path in the tool.
**Fix:** remove the default; require `--pi-base` or `PI_PROVIDER_BASE_URL`, require `https://` (or explicit `--insecure-http`), and never print the key.

### P1

#### P1-1. Any commenter can steer the agent or forge a claim
**Evidence:** `chat-session.mjs:50-61` (`parseSteer`), `76-85` (`readClaims`), `231-233` (collects all comments), `255-259` (decision + claim comment).
There is no `author_association`/collaborator check. On a public repo, a drive-by commenter can inject `factory-steer: ...` instructions into the prompt, or post a matching claim marker to suppress runs (`decideClaim`, `chat-session.mjs:88-100`).
**Fix:** filter comments to `OWNER | MEMBER | COLLABORATOR` (and optionally a bot allowlist) before parsing steering or claims; ignore claims from other authors.

#### P1-2. Over-privileged App manifest + fail-open `ignore-if-missing`
**Evidence:** `app-manifest.json:7-20` grants `contents/issues/pull_requests/actions/secrets/variables/environments: write`, `organization_projects/repository_projects: write`, `members: read`; `templates/factory.md:31-34,77-81` set `ignore-if-missing: true`.
The workflow only needs contents/issues/PR write, projects read/write, actions read, checks read. `secrets: write` and `variables: write` mean a leaked `APP_PRIVATE_KEY` can read/modify repo secrets and variables (and the key is a long-lived repo secret readable by any workflow in the repo). `ignore-if-missing: true` means a missing key silently degrades to `GITHUB_TOKEN` instead of failing fast.
**Fix:** reduce the manifest to the minimum, set `ignore-if-missing: false` (or add an explicit preflight step that fails with a clear message), and scope `APP_PRIVATE_KEY` to a protected environment if possible.

#### P1-3. Template/YAML injection through CLI flags
**Evidence:** `lib/setup.js:60-67` (`replaceAll` of `projectUrl`, `runnerLabel`, `piModel`, `gatewayHost`), `71-72`, `14-19` (`gatewayHost` fallback splits on `/`/`:` and can retain newlines), `templates/factory.md:21,72,73`.
`--runner`, `--pi-model` and `--pi-base` are interpolated raw into YAML frontmatter. A value containing a newline can inject arbitrary keys/steps into the generated workflow.
**Fix:** validate `runnerLabel` `/^[A-Za-z0-9._-]+$/`, `piModel` `/^[A-Za-z0-9._:\/-]+$/`, host `/^[A-Za-z0-9.-]+$/`; reject anything else, or emit via a YAML serializer instead of string replacement.

#### P1-4. Unvalidated inputs in URLs and API paths
**Evidence:** `lib/app.js:5-7` (app slug into URL), `chat-session.mjs:231` (`repos/${repo}/issues/${number}/comments` before any numeric check; `runBelongsToItem` validates later at `119-127`).
App slug is user-controlled (`--app`), and the issue number is a workflow-dispatch input. Neither can inject a shell, but they can redirect the request path/URL.
**Fix:** `/^[A-Za-z0-9-]+$/` for the slug; `/^\d+$/` for the issue number at the top of `main()`.

#### P1-5. Manual App credential exchange
**Evidence:** `lib/setup.js:113-120`; `app-manifest.json` has no `redirect_url`.
The manifest flow can return a code that is exchanged at `POST /app-manifests/{code}/conversions`, yielding id, slug, PEM, webhook secret and client id. Instead the user must paste a PEM into a terminal prompt and type a client id by hand, with no validation.
**Fix:** add `redirect_url` to the manifest, capture the code, exchange it via `gh api`, write the PEM/secret automatically, and validate the key (`crypto.createPrivateKey`) and that the client id matches.

#### P1-6. `gh` calls can hang; dead token helper
**Evidence:** `lib/gh.js:12-25`.
No `timeout`, no `GH_PROMPT_DISABLED`, no `GH_NO_UPDATE_NOTIFIER`; `ghToken()` is unused and uses `execSync`.
**Fix:** add `timeout: 60_000`, set the two env vars in `gh()`, delete `ghToken()`, and surface a clear timeout error.

#### P1-7. `preflight()` doesn't check the scopes it will need
**Evidence:** `lib/setup.js:21-28`; `lib/board.js:9-13`.
`project` scope is only discovered when board creation fails, after the user has been sent through the App install. `repo`/`workflow` scope failures surface even later (push/PR/vars).
**Fix:** parse `gh auth status` or call `gh api -i user` and check `X-OAuth-Scopes` for `repo`, `workflow`, `project`; fail with the exact `gh auth refresh -s ...` command.

### P2

#### P2-1. `init` is not idempotent
**Evidence:** `lib/setup.js:74-94`, `lib/board.js:19-49`.
- Every run creates a new Project V2 (no lookup by title/owner).
- `factory/setup` is hard-coded (`lib/setup.js:83`); `git checkout -b`, `git add` and `git commit` ignore their exit statuses (`83-85`), so a failed checkout can commit/push the default branch to `factory/setup`, and a pre-existing remote branch makes `push` fail.
- `gh pr create` fails if a PR already exists.
**Fix:** check `git checkout -B`, check every spawnSync status, reuse an existing `factory/setup` branch/PR (`gh pr list --head factory/setup`), and either reuse an existing board (`--board-url`) or detect one by title.

#### P2-2. Compiled action lock is not committed
**Evidence:** `lib/setup.js:84` adds only `factory.md` and `factory.lock.yml`; the repo also contains `.github/aw/actions-lock.json`.
If `gh aw compile` updates `actions-lock.json`, it is left behind in the temp clone that is deleted (`lib/setup.js:92-94`).
**Fix:** `git add -A .github` or explicitly add `.github/aw/actions-lock.json`.

#### P2-3. `repoExists()` hides auth/network errors
**Evidence:** `lib/gh.js:37-39`.
`stdio: 'ignore'` collapses "not found", "bad token" and "network down" into `false`, and the caller prints "Repo not found" plus the App hint (`bin/wtfactory.js:103-107`).
**Fix:** run `gh repo view` with captured stderr and distinguish 404 from auth/network errors.

#### P2-4. Stale version, unused flags, wrong docs
**Evidence:** `bin/wtfactory.js:8` (`VERSION='0.1.0'` while `package.json` is `0.1.7`), `bin/wtfactory.js:29` (`--yes` advertised but unused), `.github/factory/README.md:36` (`npx wtfactory doctor --repo OWNER/REPO` but `doctor` accepts no `--repo`), `app-manifest.json:3` (url points at `wtf403/factory`, not `wtf403/wtfactory`).
**Fix:** read the version from `package.json`, remove or implement `--yes`, fix the docs and manifest URL.

#### P2-5. `PROJECT_URL` variable is dead; unused env leaks the model key
**Evidence:** `lib/setup.js:106`; `templates/factory.md:105`; `factory-session.yml:40` (`AGENT_API_KEY` is never read by `chat-session.mjs`).
**Fix:** reference `${{ vars.PROJECT_URL }}` in the prompt or drop the variable; remove `AGENT_API_KEY` from the controller step.

#### P2-6. Repository verification command is broken in this working tree
**Evidence:** `package.json:10` (uncommitted change) references `scripts/parse-darkfactory.mjs`, which does not exist; `npm test` fails with `MODULE_NOT_FOUND`. Per-file `node --check` on all six shipped JS files passes.
**Fix:** restore the committed test script or add the missing script; keep `docs:sync` separate from `test`.

#### P2-7. `chat-session.mjs` duplicates `gh.js` helpers
**Evidence:** `chat-session.mjs:198-206` reimplements `ghJson`/`ghRun`.
**Fix:** ship one shared module (once P0-3 moves the controller into `templates/`).

---

## 5. Risk summary

| Risk | Severity | Evidence | Consequence |
|---|---|---|---|
| Model key sent to hard-coded HTTP IP | High | `bin/wtfactory.js:96`, `templates/factory.md:23-24` | Key disclosure |
| Over-broad App manifest (`secrets: write`, `variables: write`) | High | `app-manifest.json:7-20` | Leaked PEM can read/modify repo secrets |
| Unauthenticated steering/claim comments | High | `chat-session.mjs:50-85,231-233` | Prompt injection / run suppression |
| YAML injection via `--pi-base`/`--runner`/`--pi-model` | Medium | `lib/setup.js:14-19,60-72` | Arbitrary workflow content |
| `ignore-if-missing` fail-open | Medium | `templates/factory.md:31-34,77-81` | Silent degradation to read-only token |
| Default App slug owned by maintainer | Medium | `lib/app.js:3`, verified via API | Wrong/foreign App install |
| No `gh` timeout | Low/Medium | `lib/gh.js:18-25` | Installer hangs |
| Unvalidated issue number in API path | Low | `chat-session.mjs:231` | Path manipulation by a dispatcher |

**What is done well:** secrets go through stdin, not argv (`lib/setup.js:99-102`); all external commands use argv arrays, so there is no shell injection; the temp clone is cleaned in a `finally` (`lib/setup.js:92-94`); the compiled MCP token is read-only and the agent step does not receive the App private key; the GraphQL board variables are parameterized (`lib/board.js:29-40`).

---

## 6. Prioritized patch plan

### Phase 0 — make the happy path actually work (small, high confidence)
1. **Fix `gh pr create` handling** (`lib/setup.js:88`): use `gh()` and take `stdout.trim()` as the URL. Add a `ghText()` helper next to `ghJson()`.
2. **Fix `defaultBranch()`** (`lib/gh.js:41-45`): drop `--jq`, parse the JSON object, keep `main` only as a last-resort fallback.
3. **Fix `have()`** (`lib/gh.js:3-6`): `spawnSync(cmd, ['--version'], {stdio:'ignore'})` or `which`/`where` without `-v`.
4. **Validate CLI values** before rendering (`lib/setup.js:60-72`): runner label, model, host; reject newlines.
5. **Remove the hard-coded gateway default** (`bin/wtfactory.js:96`): require explicit `--pi-base`/env and `https://`.
6. **Read the version from `package.json`** (`bin/wtfactory.js:8`).

### Phase 1 — close the security boundary
7. **Filter steering/claims by `author_association`** (`chat-session.mjs:76-85,231-233`) and validate the issue number `/^\d+$/`.
8. **Minimize the App manifest** (`app-manifest.json:7-20`) to contents/issues/PR write, projects read/write, actions/checks read; set `ignore-if-missing: false` or add an explicit preflight job step.
9. **Fix token permission requests** (`templates/factory.md`): add projects read to the MCP token path if needed, remove `administration: read` or grant it; add a manifest-vs-lock permission check to CI.
10. **Add `gh` timeouts and prompt suppression** (`lib/gh.js:18-25`); delete `ghToken()`.
11. **Check scopes in `preflight()`** (`lib/setup.js:21-28`) and print the exact `gh auth refresh -s ...` remedy.
12. **Scope `APP_PRIVATE_KEY`** to a protected environment if the workflow supports it.

### Phase 2 — ship the full factory, idempotently
13. **Ship the session controller** (P0-3): move `chat-session.mjs` and `factory-session.yml` into `templates/`, copy them in `stepWorkflows`, and commit them.
14. **Wire the board into the controller** (P0-5): GraphQL lookup by `PROJECT_URL`, derive status, use `pickScanItem()` for scheduled runs.
15. **Automate the App manifest exchange** (P1-5): add `redirect_url`, exchange the code, validate the PEM, write `APP_ID`/`APP_PRIVATE_KEY`.
16. **Make `init` idempotent** (P2-1): check every `spawnSync` status, reuse branch/PR/board, `git checkout -B`.
17. **Ship manifest assets** (`templates/agent-factory/`), inline the manifest in the HTML, verify App ownership before opening the install URL.
18. **Commit the action lock** (P2-2) and fix the stale docs/version references (P2-4).
19. **Restore `npm test`** (P2-6) and add unit tests for the pure helpers (`defaultBranch` fallback, claim/steer parsing, `decideClaim`, `runBelongsToItem`).

### Acceptance checks for the patch
- `npm test` passes on a clean checkout.
- `npx wtfactory init OWNER/REPO --dry-run` prints a plan with no `gh` write calls.
- Against a test repo whose default branch is `master`, the setup PR targets `master`.
- `npm pack --dry-run` includes the manifest HTML, `chat-session.mjs` and `factory-session.yml`.
- A run with `APP_ID`/`APP_PRIVATE_KEY` unset fails fast with a clear message instead of degrading.
- A comment from a non-collaborator containing `factory-steer:` is ignored.

---

## 7. Verification appendix

Commands run (read-only) and observed results:

```
$ npm test
Error: Cannot find module '.../scripts/parse-darkfactory.mjs'   # uncommitted package.json change

$ for f in bin/wtfactory.js lib/*.js; do node --check "$f"; done
ok ... (all six)

$ node bin/wtfactory.js --version
0.1.0                                        # package.json says 0.1.7

$ node -e "JSON.parse('main')"
Unexpected token 'm', "main" is not valid JSON   # proves defaultBranch() falls back

$ gh repo view wtf403/wtfactory --json defaultBranchRef --jq .defaultBranchRef.name
main                                          # bare string, not JSON

$ gh pr create --help | grep json
(no --json flag)

$ gh api apps/wtfactory
{ "slug": "wtfactory", "owner": { "login": "wtf403" }, ... }

$ gh api graphql -f query='...projectV2(number:30)...'
Status options: TODO, Analytics, InProgress, Test, Review, Completed
Priority: Low/Medium/High; Team: Platform/Docs/Product; CI Status: pending/passed/failed/timed_out
# one Status field only; the custom fields were created by this tool

$ npm pack --dry-run
10 files: README.md, bin/wtfactory.js, lib/*.js (5), package.json,
templates/arc-scaleset.yaml, templates/factory.md
# no .github/**, so create-app.html, app-manifest.json,
# chat-session.mjs and factory-session.yml are not published

$ grep -n "graphql|projectV2|projects" .github/factory/chat-session.mjs
(no matches)                                  # controller never reads the board
```

Not verified live (would require writes or a fresh install): the exact GitHub error for the missing `projects`/`administration` permissions, the duplicate-Status behavior on a brand-new Project V2, and the `file://` fetch failure in a specific browser (standard CORS behavior).

---

## 8. Assumptions and open questions

- The duplicate-Status concern was **not** reproduced: `wtf403/projects/30` has exactly one `Status` field with the custom options, so `createProjectV2Field` on an existing built-in name either returns the existing field or GitHub tolerates it. This behavior is undocumented and should not be relied on; a defensive lookup of existing fields is still recommended.
- `gh pr create` was not executed (it writes), but the absence of `--json` plus the documented URL output makes the JSON parse failure high-confidence.
- The permission mismatches (P0-6) are static-analysis findings; a live run with a real App is needed to confirm whether `create-github-app-token` fails or silently narrows.
- The App slug risk depends on the App's visibility: it is currently private (`app-manifest.json:5`), so other users likely get a 404 rather than installing the maintainer's App. The default is still wrong for everyone but the maintainer, and the check should be added regardless.
