# Architecture documentation, orchestration state & quality: research report

- **Repository:** `/Users/wtf403/repos/wtfactory` (branch `main`, HEAD `748a5f7`, `v0.1.7`)
- **Mode:** read-only on the codebase. The only file written is this report.
- **Focus:** `docs/ANALYSIS.md`, `docs/darkfactory/factory/*.md`, `README.md`, `templates/factory.md`, `scripts/parse-darkfactory.mjs`, `npm test` (plus the controller and installer code those documents describe).
- **Local runtime:** Node `v26.7.0`, macOS `26.4`.
- **Companion reports already in this directory:** `installer-flow.md`, `board-layer.md`, `github-layer.md`, `arc-runner.md`. This report cross-references them instead of repeating their code-level detail; the cross-report index is in §8.

---

## 1. Executive summary

The **corpus is healthy**; the **bridge documents and the generator are not**. Every number `docs/ANALYSIS.md` and `docs/README.md` claim about the Dark Factory corpus matches the files and the manifest exactly (425 news editions, 681 stories, 32 thread watches, 327 glossary terms, 791 nodes / 2,279 edges, 21 factory subsystems, 9 essays), and all 30 relative links inside the factory/essay indexes resolve. The problems start where the corpus is supposed to meet this codebase:

1. **P0 — the documented docs pipeline does not exist.** `docs/README.md:32-44` documents `npm run docs:sync` with `--concurrency`, `--only`, `--force`, `--limit`; `package.json:11` points it at `scripts/parse-darkfactory.mjs`, and `package.json:10` adds that file to `npm test`. `scripts/` exists but contains only `factory-manager.mjs` and `factory-manager.md`; there is no `parse-darkfactory.mjs`. Both commands exit 1 with `MODULE_NOT_FOUND`. The `package.json` change is uncommitted, so the committed test passes while this checkout is red.
2. **P0 — the board is not the control plane, despite what the controller says.** `.github/factory/chat-session.mjs:11-16` states "The board is the control plane", but `main()` reads the phase from the `FACTORY_STATUS` environment variable (`:216`), supplied as a workflow input (`factory-session.yml:38`), and never queries Projects V2.
3. **P0/P1 — a claim is written before dispatch and never released.** `chat-session.mjs:259` posts the claim, then `:266-274` dispatches. If dispatch fails, the claim remains and `decideClaim` (`:95-98`) blocks the same delivery for `CLAIM_TTL_MS` = 6 hours (`:27`).
4. **P1 — three incompatible harness stories.** `README.md:15` and `templates/factory.md:19-24` say Pi; `.github/workflows/factory.md:19-21` and `factory-session.yml:35-36` say OpenAI Codex; `.github/factory/README.md:13-27` mentions Copilot, Codex, and `OPENAI_API_KEY` in the same breath.
5. **P1 — `ANALYSIS.md` is a roadmap presented as an assessment.** Several coverage ratings overstate reality (security egress, FinOps, execution environments, data lifecycle), the board telemetry gap it correctly identifies is still open, and none of its five roadmap nodes is implemented. There is no status column or evidence link.
6. **P0 for quality — the test gate is syntax-only.** `package.json:10` runs `node --check` on five `lib/` files and `bin/`, but not on the most logic-dense file, `chat-session.mjs`; there are no assertions anywhere. I exercised 12 assertions against the exported controller helpers without touching the repo and all 12 pass, so a real suite is both cheap and currently green.

---

## 2. Documentation map: who owns what

| Document | Role today | Matches code? |
|---|---|---|
| `README.md` (28 lines) | Product one-pager + CLI list | Partly. Omits most flags; says Pi while the repo runs Codex (§D3, §D6). |
| `docs/README.md` | Corpus inventory + sync instructions | Inventory is accurate; sync instructions are not executable (§D1, §D7). |
| `docs/ANALYSIS.md` | Gap analysis of 21 subsystems + roadmap | Corpus counts verified; coverage ratings and roadmap status are stale (§D4). |
| `docs/darkfactory/**` | Vendored upstream corpus (manifest, glossary, graph, 21 factory pages, 9 essays, 425 news editions) | Internally consistent and complete (§3). It describes the industry, not `wtfactory`. |
| `templates/factory.md` | The workflow the installer renders and ships | Pi engine, ARC runner, broad egress. The repo's own workflow differs (§D3). |
| `.github/workflows/factory.md` | This repo's installed workflow | Codex, `ubuntu-latest`, hard-coded personal board URL (`:69`). |
| `.github/factory/README.md` | Operator guide for the installed controller | Describes four installed files; the installer ships two (§D5). |
| `.github/factory/chat-session.mjs` | Session controller (claim / steer / dispatch) | Logic is sound and testable; the board claim is not implemented (§D9-D11). |
| `.github/workflows/factory-session.yml` | Dispatches one session per work item | Passes `codex` / `gpt-5.2-codex`, phase hint (§D3, §D9). |
| `package.json` scripts | `test`, `docs:sync` | Both reference a missing file in this checkout (§D1). |

---

## 3. Corpus integrity (verified, positive)

Commands: file counts, `manifest.json` / `stats.json` comparison, a relative-link checker over `docs/darkfactory/{factory,blog}/*.md`, and JSON parsing of `stories.json` / `graph.json` / `glossary.json`.

| Claim (source) | Manifest / stats | Actual files | Result |
|---|---|---|---|
| 425 news editions (`ANALYSIS.md:9`, `docs/README.md:27`) | 425 | 425 `*.md` (excluding INDEX) | match |
| 681 stories, 32 thread watches (`ANALYSIS.md:9`) | 681 / 32 | `stories.json` → 681 / 32 | match |
| 327 glossary terms (`ANALYSIS.md:12`) | 327 | `glossary.json.term_count` | match |
| 791 nodes / 2,279 edges (`ANALYSIS.md:12`) | 791 / 2,279 | `graph.json` → 791 / 2,279 | match |
| 21 factory subsystems (`ANALYSIS.md:10`) | 21 | 21 `*.md` + INDEX | match |
| 9 essays (`ANALYSIS.md:11`) | 9 | 9 `*.md` + INDEX + INDEX entries | match |
| Internal index links | — | 30 relative links checked, 0 broken | match |

The corpus spans `2026-07-29` through `2026-11-25` (the news INDEX is reverse-chronological and starts at `2026-11-25-evening.md`), consistent with `ANALYSIS.md:9` ("July through November 2026"). `INDEX.md` lists all 21 subsystems and every one has a file.

**Conclusion:** the corpus is not the problem. The drift is in the documents that *interpret* it and in the missing generator that is supposed to refresh it.

---

## 4. Findings

Severity is my own (P0 = blocks a documented workflow or the main loop; P1 = wrong behavior or misleading architecture; P2 = quality/operability). Each finding lists the evidence I actually read or ran.

### A. Documentation drift and broken promises

#### D1 (P0) — The documented `docs:sync` pipeline is missing, and it breaks `npm test`

**Evidence**
- `docs/README.md:32-44` documents `npm run docs:sync` and four options: `--concurrency <n>` (default 8), `--only <blog,factory,news,glossary,graph>`, `--force`, `--limit <n>`.
- `package.json:11` defines `"docs:sync": "node scripts/parse-darkfactory.mjs"`; `package.json:10` appends `node --check scripts/parse-darkfactory.mjs` to `"test"`.
- `scripts/` exists but holds only `factory-manager.mjs` and `factory-manager.md` (`find scripts -type f`); there is no `parse-darkfactory.mjs`.
- `npm test` → exit 1, `Error: Cannot find module '/Users/wtf403/repos/wtfactory/scripts/parse-darkfactory.mjs'`.
- `npm run docs:sync` → exit 1, the same `MODULE_NOT_FOUND`.
- `git diff package.json` shows both lines are **uncommitted**; `git status` reports `M package.json`. HEAD's test script is green.
- `.github/workflows/release.yml` runs `npm test` on Node 18/20/22 in the `build` matrix, so committing this change turns CI red.

**Impact:** the only documented way to regenerate the corpus is a dead end, and the test gate is red in the working tree (green only because the change is uncommitted).

**Fix options:** (a) implement `scripts/parse-darkfactory.mjs` with the documented flags; (b) if the corpus is vendored, delete `docs:sync`, remove the `--check` from `test`, and document the corpus as read-only; (c) keep a separate `test:docs` and never put a network fetcher in `test`.

**Acceptance:** `npm test` exits 0 on a clean clone; `npm run docs:sync -- --limit 1` either works or is no longer advertised.

---

#### D2 (P1) — The documentation set is untracked and unvalidated

**Evidence**
- `git status --short` (at the time of writing; the workspace is shared with parallel work): `M package.json` and untracked `.factory/`, `.github/workflows/pages.yml`, `FACTORY_GOAL.md`, `STATUS.md`, `ai-software-factory/`, `docs/`, `scripts/`, `storybook/`, `www/`.
- `.gitignore` contains only `node_modules/`.
- No CI job validates docs: `release.yml` checks `bin/`, `lib/`, `templates/`, then runs `npm test`.
- `docs/` holds ~4 MB of corpus plus `ANALYSIS.md`, `README.md`, and five research reports (`docs/research/*.md`).
- `ai-software-factory/` is a nested git repository (it has its own `.git/`), so a careless `git add -A` would embed it as a gitlink or fail confusingly.

**Impact:** the architecture documentation can silently rot, and the repo has several unignored generated/vendored trees that invite accidental commits.

**Fix:** decide what is source vs generated; add `.gitignore` entries for `storybook/storybook-static`, `www/dist`, and `ai-software-factory/` (or make it a submodule); keep source such as `www/public` and `www/server.js` tracked; commit `docs/darkfactory/` + `docs/ANALYSIS.md` if they are deliverables; add `docs:check` (§D16).

**Acceptance:** `git status` is clean except for intentional changes, and CI validates corpus counts and links.

---

#### D3 (P1) — Three incompatible harness/engine stories

**Evidence**
- `README.md:15`: "AW — renders `templates/factory.md` (Pi harness, your gateway)".
- `templates/factory.md:19-24`: `engine.id: pi`, `model: openai/__PI_MODEL__`, `OPENAI_BASE_URL: ${{ vars.PI_PROVIDER_BASE_URL }}`, `OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}`.
- `.github/workflows/factory.md:19-21`: `engine.id: codex`, `model: gpt-5.2-codex`.
- `.github/workflows/factory-session.yml:35-36`: `FACTORY_HARNESS: codex`, `FACTORY_MODEL: gpt-5.2-codex`; `chat-session.mjs:212` defaults the harness to `codex`.
- `.github/factory/README.md:13-27`: says the App and model provider fail in different places, "the Copilot harness needs no model secret", then instructs `gh secret set OPENAI_API_KEY` for "OpenAI Codex".

**Impact:** an operator cannot tell which engine the product runs, which secret to set, or whether Pi, Copilot, and Codex are all supported. The installer ships Pi; this repo runs Codex.

**Fix:** pick one shipped engine (or make it a documented flag with a supported matrix), generate the harness block from one source, and reconcile `README.md` and `.github/factory/README.md`.

**Cross-ref:** board-layer F10 (template drift).

---

#### D4 (P1) — `ANALYSIS.md` coverage ratings overstate reality, and the roadmap has no status

**Evidence**
- `ANALYSIS.md:38` credits security with a "strict egress allowlist". `templates/factory.md:27` grants `bash: ["*"]`, and `:35-72` allow ~35 language ecosystems plus the gateway host. Default-deny is real, but "strict" is not an accurate description.
- `ANALYSIS.md:45` says FinOps "Tracks basic usage". Nothing reads or writes usage or cost; the only `Cost` reference is the field definition in `board.js:47`.
- `ANALYSIS.md:34` rates execution environments "Covered". The ARC report argues Partial (privileged dind pod, no resource governance, secret exposure) — see arc-runner A6/A7/A8.
- `ANALYSIS.md:47` says egress "blocks raw database connections". That is true only as a consequence of default-deny; there is no named database control.
- `ANALYSIS.md:43` correctly says board telemetry fields (`Cost`, `Attempt`, `Head SHA`) are created but never populated; verified: `board.js:43-47` creates them, and no code writes them (grep over `lib/`, `.github/`, excluding generated trees).
- Roadmap `ANALYSIS.md:79-108` has five nodes. None is implemented: P0.1 controller not shipped (`lib/setup.js:79-84`); P0.2 no board write-back in `chat-session.mjs`; P1.1 no `Merge Risk` field (`board.js:43-47`) and no two-question protocol in `templates/factory.md`; P1.2 no `.github/factory-policy.yml`; P2.1 no isolated verifier phase.

**Impact:** the central architecture document reads like an assessment of today, but much of it is a wish list. Readers will believe capabilities exist that do not.

**Fix:** add `Status` (Done / Partial / Missing) and an evidence pointer to every row of the 21-row table and every roadmap node; re-rate rows 8, 12, 19, 21; stamp `verified against <commit>` at the top.

**Cross-ref:** arc-runner, board-layer F12.

---

#### D5 (P1) — `.github/factory/README.md` describes an install that does not happen

**Evidence**
- `.github/factory/README.md:3-8`: "Installed by wtfactory. Four files matter here" and lists `factory.md`, `factory.lock.yml`, `chat-session.mjs`, `factory-session.yml`.
- `lib/setup.js:69-95` (`stepWorkflows`) writes only `factory.md` (`:79`), compiles it, and commits only `factory.md` + `factory.lock.yml` (`:84`). `chat-session.mjs` and `factory-session.yml` are not in `templates/` and are never copied.
- `.github/factory/README.md:36`: "Check it with `npx wtfactory doctor --repo OWNER/REPO`", but `doctor()` (`bin/wtfactory.js:46-59`) accepts no `--repo`.

**Impact:** a target repo receives the phase engine but no controller, and the README that explains the controller is itself not installed. The doctor command it recommends is invalid.

**Fix:** move both files into `templates/` and install them in `stepWorkflows`, or rewrite the README to say they are repo-internal. Remove `--repo` from the docs or implement it.

**Cross-ref:** board-layer F2, installer-flow, github-layer.

---

#### D6 (P2) — CLI surface vs docs; `--version` lies

**Evidence**
- `README.md:22` lists only `--app`, `--runner`, `--board-url`, `--dry-run`.
- `bin/wtfactory.js:21-29` additionally advertises `--board-title`, `--pi-base`, `--pi-model`, `--no-app`, `--yes`.
- `--yes` is never read (grep finds it only in the help string at `bin:29`).
- `bin/wtfactory.js:8`: `const VERSION = '0.1.0';` while `package.json:3` is `0.1.7`; `node bin/wtfactory.js --version` prints `0.1.0`.
- `cmdArc` (`bin:77-86`) ignores `--runner` and always prints `helmInstructions('arc-factory')`.

**Impact:** users cannot discover real options; automation that passes `--yes` gets prompts anyway; `--version` misreports the release.

**Fix:** derive the version from `package.json` (or inject at release), implement or delete `--yes`, document every flag in `README.md`, and thread the runner label through `cmdArc`.

**Cross-ref:** installer-flow I-4/I-11, github-layer.

---

#### D7 (P2) — `docs/README.md` has dead links and a stale inventory

**Evidence**
- `docs/README.md:48-52` uses `file:///Users/wtf403/repos/wtfactory/...` absolute links, valid only on this machine.
- The directory tree at `:8-30` omits `docs/research/` (now five reports) and does not say the corpus is untracked.
- `stats.json`, `news/stories.json`, and `news/INDEX.md` referenced in the tree do exist, so the inventory is otherwise accurate.

**Fix:** use relative links, add `docs/research/`, and label generated vs source content.

---

#### D8 (P2) — `manifestInstallHint()` points at a file npm does not ship

**Evidence**
- `lib/app.js:15-21` tells users to open `.github/agent-factory/create-app.html`.
- `package.json:21-26` ships only `bin/`, `lib/`, `templates/`, `README.md`. An `npx wtfactory` user has no `.github/` directory.

**Impact:** the first-run App-creation path is unusable for npm consumers.

**Fix:** ship the manifest page under `templates/` and print that path, or print the GitHub URL of the page.

**Cross-ref:** github-layer (package contents).

---

### B. Orchestration state

#### D9 (P0) — "The board is the control plane" is not implemented

**Evidence**
- `chat-session.mjs:11-16`: "The board is the control plane... This controller only decides *whether* and *for which thread* a session runs."
- `main()` sets `const status = env.FACTORY_STATUS || ''` (`:216`), passed from `factory-session.yml:38` (`FACTORY_STATUS: ${{ github.event.inputs.phase }}`), whose input is described as "a hint" (`factory-session.yml:13`).
- The file never calls the Projects API. It lists issue comments (`:231`), task-branch PRs (`:239`), and workflow runs (`:251`) only.

**Impact:** the durable-state design the architecture docs claim is actually a manual hint. If the input is missing or stale, the controller runs the wrong phase or nothing; a board drag has no effect on the controller.

**Fix:** read the item's `Status` from Projects V2 (or an issue label) before deciding, use the input only as a fallback, and document the precedence.

**Cross-ref:** board-layer F1.

---

#### D10 (P0/P1) — A claim is written before dispatch and never released

**Evidence**
- `chat-session.mjs:259` posts the claim comment before dispatch.
- `:266-274` dispatches; on failure it comments a remedy and throws.
- No code deletes or updates the claim comment.
- `decideClaim` (`:95-98`) refuses to act while `heldKey === currentKey` and `heldAgeMs < ttlMs`; `CLAIM_TTL_MS = 6h` (`:27`).
- Dispatch failures are expected and classified (`:139-150`), e.g. the workflow not being on the default branch yet.

**Impact:** one transient dispatch error stalls that delivery for six hours. The "stale claim expired" path only fires after the TTL.

**Fix:** dispatch first and claim on success (or mark/delete the claim on failure), surface the attempt number in the claim, and consider a shorter TTL with an explicit retry marker.

**Cross-ref:** board-layer F4.

---

#### D11 (P1) — One state machine, two divergent specs

**Evidence** — `templates/factory.md:128-138` (Step 0) vs `chat-session.mjs:88-109`:

| Aspect | `factory.md` text | `chat-session.mjs` |
|---|---|---|
| Where Status comes from | "scanning the board" (`:132-133`) | `FACTORY_STATUS` env (`:216`) |
| Claim check | open PR on same head with live run, or fresh `InProgress` claim comment (`:135-137`) | any-phase claim key + TTL + per-item live run (`:95-98`) |
| Claim expiry | not specified | 6 h (`:27`) |
| Trigger | schedule, label, dispatch (`:2-12`) | `workflow_dispatch` only (`factory-session.yml:5-15`) |
| Concurrency | absent in template | `job-discriminator` in the installed workflow (`factory.md:39-40`), per-number group in `factory-session.yml:21-23` |

**Impact:** two implementations of the same state machine with different guards; a reviewer cannot tell which is authoritative.

**Fix:** write one `docs/orchestration.md` with a state diagram and a transition/guard table, make both implementations cite it, or delete the Step 0 claim logic and let the controller own claims.

**Cross-ref:** board-layer F9.

---

#### D12 (P1) — Docs say humans move cards; the system dispatches by phase

**Evidence**
- `templates/factory.md:123-126` and the installed `.github/workflows/factory.md:104-107`: "Board movement is done by humans dragging cards. The agent reads Status..."
- But the controller decides from a phase input and runs one phase prompt (`chat-session.mjs:153-164`), and `factory-session.yml` accepts a `phase` input.
- The lifecycle diagram (`templates/factory.md:118-121`) includes a `Blocked` state, but the Status enum has no `Blocked` (`board.js:3`, `chat-session.mjs:24`).

**Impact:** operators are told to drag cards while the controller expects a phase parameter; the documented `Blocked` state cannot be represented on the board.

**Fix:** state explicitly who moves cards, add `Blocked` to the enum (or change the diagram to labels), and align the session workflow input with the board.

**Cross-ref:** board-layer F7.

---

#### D13 (P2) — Status/phase lists are duplicated four ways

**Evidence:** `lib/board.js:3`, `chat-session.mjs:24`, `templates/factory.md:109-110`, `.github/workflows/factory.md:90-91`. No shared source.

**Impact:** adding a phase requires four edits and can silently diverge.

**Fix:** one `templates/board.json` (or YAML) consumed by `board.js` and `chat-session.mjs` and rendered into `factory.md`; assert equality in `docs:check`.

**Cross-ref:** board-layer F11.

---

### C. Quality and tests

#### D14 (P0) — The test gate is syntax-only and does not cover the controller

**Evidence**
- `package.json:10` runs `node --check` on `bin/wtfactory.js` and five `lib/` files, then `echo OK`.
- `chat-session.mjs` is not checked at all, even though it is the most logic-dense file.
- There is no `test/` directory and no assertion anywhere in the repo (the release workflow only dry-runs `init` with `|| true`).
- In this checkout `npm test` fails on the missing docs script (§D1).

**Impact:** regressions in claim, steer, dispatch, and scan logic pass CI; the gate is both weak and currently red.

**Fix:** `"test": "node --check ... && node --test"`, add `test/*.test.mjs`, and keep `docs:check` separate. Include `chat-session.mjs` in the syntax check.

**Cross-ref:** arc-runner A13, board-layer F15.

---

#### D15 (P1) — The pure orchestration helpers are untested, though cheap to test

**Evidence:** `chat-session.mjs` exports `threadName`, `claimKey`, `parseSteer`, `claimComment`, `readClaim`, `readClaims`, `decideClaim`, `pickScanItem`, `runBelongsToItem`, `dispatchArgs`, `classifyDispatchError`, `dispatchRemedy`, `phasePrompt`, `summaryMarkdown`. I ran 12 ad-hoc assertions in memory (no repo changes) and all passed:

```
PASS threadName sanitizes          PASS decideClaim TODO inert
PASS claimKey phase-scoped         PASS decideClaim held blocks
PASS parseSteer ignores quotes     PASS decideClaim stale reclaims
PASS readClaims latest            PASS pickScanItem prefers InProgress
PASS runBelongsToItem #12 != 1     PASS runBelongsToItem #1 == 1
PASS classifyDispatchError        PASS renderScaleSet no leftover names
SUMMARY 12/12
```

**Impact:** behavior is currently correct but unprotected; a future edit to `decideClaim` or `runBelongsToItem` can silently break serialization.

**Fix:** commit those assertions as `test/chat-session.test.mjs` using `node:test`, plus `renderFactory` (assert no `__PLACEHOLDER__` remains) and `renderScaleSet` tests.

**Cross-ref:** board-layer F15, github-layer (`:240` proposes the same helpers).

---

#### D16 (P2) — No documentation validation

**Evidence:** `manifest.json` / `stats.json` are the only source of counts; nothing asserts that the 425/21/9 files match, that INDEX entries exist, that relative links resolve, or that rendered templates contain no `__PLACEHOLDER__`. The links happen to be valid today (§3), but no check enforces it.

**Fix:** `scripts/check-docs.mjs`: compare manifest counts to file counts, verify INDEX entries, check relative links, assert rendered templates have no placeholders; wire to `npm run docs:check` and CI.

**Acceptance:** deleting one news file fails the check.

---

## 5. Risk register

| # | Risk | Likelihood | Impact | Evidence | Mitigation |
|---|---|---|---|---|---|
| R1 | Committing the current `package.json` turns release CI red on 18/20/22 | High | High | `package.json:10`, `release.yml` `npm test` | D1 |
| R2 | Wrong phase runs because the board is never read | High | High | `chat-session.mjs:216` | D9 |
| R3 | A delivery stalls 6 h after one dispatch error | Medium | High | `chat-session.mjs:27,259,266-274` | D10 |
| R4 | Operator sets the wrong model secret / runs the wrong harness | High | Medium | §D3 | D3 |
| R5 | Architecture doc overstates coverage; decisions based on it | High | Medium | §D4 | D4 |
| R6 | Target repo gets no controller | High | High | `setup.js:79-84` | D5 |
| R7 | Silent regression in claim/steer logic | Medium | High | §D14-D15 | D14/D15 |
| R8 | Accidental commit of ~4 MB corpus / nested repo / generated site | Medium | Medium | `git status`, `.gitignore` | D2 |

---

## 6. Prioritized patch plan

### P0 — restore the gates and the loop

1. **Make the test gate real and green.**
   - `package.json:10-11`: either add `scripts/parse-darkfactory.mjs` or revert both lines; add `node --check .github/factory/chat-session.mjs`; add `node --test`.
   - Add `test/chat-session.test.mjs` from D15.
   - *Acceptance:* `npm test` exits 0 on Node 18/20/22 and fails when `runBelongsToItem` is broken.

2. **Make the board authoritative (or stop claiming it is).**
   - `chat-session.mjs`: resolve `Status` from Projects V2 for the issue, fall back to `FACTORY_STATUS`, document precedence in a comment.
   - *Acceptance:* a session with no `phase` input still runs the right phase; moving the card changes behavior.

3. **Fix the claim lifecycle.**
   - `chat-session.mjs:259-274`: dispatch first, then write the claim; on failure delete or annotate the claim; record the attempt.
   - *Acceptance:* a forced dispatch failure leaves no claim that blocks the next run.

4. **Ship the controller or fix the claim that it is shipped.**
   - Move `chat-session.mjs` and `factory-session.yml` into `templates/`, install both in `stepWorkflows`, or rewrite `.github/factory/README.md:3-8`.
   - *Acceptance:* `init` into a scratch repo produces exactly the four files the README lists (or the README lists two).

### P1 — one story, one state machine

5. **Pick one harness.** Decide Pi vs Codex, regenerate `templates/factory.md` and `.github/workflows/factory.md` from it, and update `README.md:15` and `.github/factory/README.md:13-27` with the supported matrix and required secrets.

6. **Refresh `ANALYSIS.md`.** Add `Status` + evidence to all 21 rows and all five roadmap nodes; re-rate execution environments, security, FinOps, and data lifecycle; stamp the commit.

7. **Write `docs/orchestration.md`.** One state diagram and guard table; delete or align the duplicate Step 0 logic in `factory.md`.

8. **Document who moves cards and reconcile `Blocked`.** Either add `Blocked` to the Status enum or change the diagram to labels.

9. **Fix `docs/README.md`.** Relative links, add `docs/research/`, state that the corpus is untracked.

### P2 — make drift hard

10. **`npm run docs:check`** (counts, INDEX entries, links, placeholders) and run it in CI.
11. **One status enum source** consumed by board, controller, and template.
12. **CLI truth:** version from `package.json`, implement or remove `--yes`, document all flags, pass `--runner` through `arc`.
13. **Repo hygiene:** `.gitignore` for `storybook/storybook-static`, `www` build output, `ai-software-factory/`; decide what under `docs/` is committed.

### P3 — polish

14. Add a release-checklist item to regenerate/verify docs when phases or counts change.
15. Ship `create-app.html` under `templates/` or print its GitHub URL.

---

## 7. Verification appendix (commands run, results observed)

```
npm test                      -> MODULE_NOT_FOUND scripts/parse-darkfactory.mjs
npm run docs:sync             -> MODULE_NOT_FOUND scripts/parse-darkfactory.mjs
find scripts -type f          -> scripts/factory-manager.mjs, scripts/factory-manager.md (no parse-darkfactory.mjs)
git status --short            -> M package.json; untracked .factory/ .github/workflows/pages.yml FACTORY_GOAL.md STATUS.md ai-software-factory/ docs/ scripts/ storybook/ www/ (shared workspace; see D2)
git diff package.json         -> adds parse-darkfactory to test; adds docs:sync
ls docs/darkfactory/news/*.md (excl INDEX) -> 425
ls docs/darkfactory/factory/*.md (excl INDEX) -> 21
ls docs/darkfactory/blog/*.md (excl INDEX) -> 9
stories.json                  -> 681 stories, 32 thread watches
graph.json                    -> 791 nodes, 2279 edges
glossary.json                 -> term_count 327
relative links in factory/blog indexes -> 30 checked, 0 broken
node --check bin/wtfactory.js lib/*.js .github/factory/chat-session.mjs -> all OK
node .github/factory/chat-session.mjs --dry-run -> JSON plan, no side effects
diff templates/factory.md .github/workflows/factory.md -> differ (engine, runner, network, permissions, concurrency, board URL, chat-session section)
ad-hoc controller assertions  -> 12/12 PASS
```

Not re-verified here (covered by companion reports or out of reach): GitHub API behavior, external `darkfactory.dev` links, Linux runtime (`installer-flow.md` proved the `have()` failure on the `us2` Linux host), and `npm test` on Node 18/20/22 (only Node 26 is installed locally).

---

## 8. Cross-report index

| This report | Companion report | What this report adds |
|---|---|---|
| D1 | arc-runner A13, github-layer P2-6 | The `docs:sync` CLI options in `docs/README.md` and the fact both scripts fail |
| D3 | board-layer F10 | The Pi/Codex/Copilot contradiction across five files |
| D4 | arc-runner A6-A8, board-layer F12 | Row-by-row rating audit and roadmap implementation status |
| D5 | board-layer F2, installer-flow, github-layer | The "four files" README claim and the invalid `doctor --repo` |
| D6 | installer-flow I-4/I-11, github-layer | Consolidated CLI/version drift |
| D9 | board-layer F1 | The exact comment-vs-`FACTORY_STATUS` evidence |
| D10 | board-layer F4 | The claim-before-dispatch code path and 6 h TTL |
| D11 | board-layer F9 | A side-by-side state-machine spec table |
| D12 | board-layer F7 | The `Blocked`-not-in-enum documentation contradiction |
| D13 | board-layer F11 | Enum duplication as a docs-generation problem |
| D14/D15 | arc-runner A13, board-layer F15, github-layer | The 12 passing assertions proving a suite is cheap |

---

## 9. Assumptions and open questions

- **Assumption:** the working tree (modified `package.json`, untracked `docs/`) is the intended state, not a half-finished checkout. If it is temporary, D1/D2 shrink to "revert or commit". The workspace is shared with parallel sessions and changed while this report was written (`.factory/`, `FACTORY_GOAL.md`, `STATUS.md`, `scripts/factory-manager.*` appeared); every finding was re-verified against the state at the end of the run.
- **Open:** Is `docs/darkfactory/` a build input or a reference corpus? If it is an input, `parse-darkfactory.mjs` must exist; if it is a reference, `docs:sync` should be removed.
- **Open:** Which engine is the product, Pi (template) or Codex (this repo)?
- **Open:** Is `chat-session.mjs` meant to be installed into target repos or to stay internal to `wtfactory`?
- **Open:** Should the research reports under `docs/research/` be committed? They are useful, but they are untracked and will be lost on a clean checkout.
