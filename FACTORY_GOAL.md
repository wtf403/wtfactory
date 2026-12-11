# FACTORY GOAL — drive wtfactory to "finished end to end"

This file is the durable mission for the autonomous factory manager. It is re-read every cycle.
`STATUS.md` is the short human-readable state; `.factory/state.json` is the machine-readable state.

## Mission

Make `wtfactory` a correct, installable, documented one-command factory installer: a fresh user on
macOS or Linux can run `npx wtfactory init OWNER/REPO` and get a working GitHub App install flow,
a Projects V2 board that drives agentic workflows, and a registered ARC runner set. Keep working
toward that definition across many cycles without losing context.

## Definition of done ("finished end to end")

All of the following must hold, each backed by real command output recorded in `STATUS.md`:

1. **`npm test` passes** and is more than syntax checks: it includes behavioural tests for the
   installer helpers (branch/PR handling, `have()`, board payloads, ARC YAML rendering).
2. **Installer flow works**: `node bin/wtfactory.js init OWNER/REPO --dry-run` exercises every step
   with no throwing path; the non-dry path is verified as far as is possible without live credentials,
   and every step that needs live access is explicitly labelled as such.
3. **Docs match code**: `README.md`, `docs/ANALYSIS.md` and `docs/README.md` describe what the code
   actually does. No subsystem is marked "Covered" when only a template exists. `docs/research/` is
   indexed from `docs/README.md`.
4. **No known P0 gaps** from the research reports remain open or silently deferred. Each P0 is
   fixed, or explicitly marked BLOCKED with why and what a human must decide.
5. `node bin/wtfactory.js --version` matches `package.json`; `node bin/wtfactory.js doctor` is green.

## Phases

Work tends to move through these phases; a cycle picks the highest-value item regardless of phase,
but later phases normally depend on earlier ones.

- **Phase 1 — restore the gate**: make `npm test` pass, add a minimal behavioural test harness,
  fix version drift. Nothing else is credible until the gate is green.
- **Phase 2 — P0 correctness**: fix the installer/GitHub/ARC/board P0s that break a fresh install.
- **Phase 3 — verification depth**: tests for each fixed defect (regression tests, not just syntax).
- **Phase 4 — docs truth**: reconcile docs with code, index research reports, close the missing
  factory-docs report.
- **Phase 5 — autonomy hardening**: make the board the real control plane, ship the session
  controller, fail-closed template settings.

## Rules for the autonomous manager

**Per cycle:** do exactly one primary task (small follow-ups allowed if they are part of its
verification), then write the state and stop. Do not start a second unrelated task in the same cycle.

**It may:**
- Read anything in the repo and in `docs/research/`.
- Edit source, tests, templates and docs in the repo working tree.
- Run local commands: `npm test`, `node --check`, `node bin/wtfactory.js ... --dry-run`,
  `node scripts/factory-manager.mjs`, unit tests, `git status`/`git diff` (read-only git).
- Use the Perplexity MCP tools (`mcp__perplexity__perplexity_search` / `perplexity_ask`) when it
  needs external knowledge (ARC runner-group semantics, `gh` CLI behaviour, GitHub App permissions,
  Projects V2 GraphQL). Record what it learned and the source in STATUS.md.

**It must not:**
- Commit, push, tag, open PRs or issues, or change git history. Work stays in the working tree.
- Create, modify or delete live GitHub resources: Apps, installations, Projects boards, repo
  variables/secrets, runner groups, or the `wtf403` App.
- Run `helm`/`kubectl`, install packages globally, or touch a Kubernetes cluster.
- Delete or rewrite the research reports; they are evidence.
- Put secrets, tokens or App private keys into any file.

**Verification rule:** never claim a task is done from reading code alone. Every DONE entry in
STATUS.md quotes the exact command run and its real output (exit code included). If a check cannot
run locally, the item stays OPEN with the reason.

**Stop-and-ask rule:** write a `BLOCKED` entry in STATUS.md and end the cycle when the next step
needs any of: live GitHub/App/board access, cluster access, credentials, destructive or irreversible
action, a product decision with more than one reasonable answer, or a P0 whose fix would change the
installer's public behaviour in a way the research reports disagree about.

**Budget:** one cycle = one agent run. If the task is not finished in the run, leave precise notes
(files touched, commands run, remaining steps) in STATUS.md so the next cycle resumes instead of restarting.

## Acceptance evidence format

Every task entry in STATUS.md uses:

```
### [TASK-ID] Title
Status: DONE | OPEN | BLOCKED | IN-PROGRESS
Evidence:
  $ <command>
  <real output tail>
Acceptance: <criterion from the task>
```

## Autonomy honesty

This goal supports a long-running loop for local work. It is not yet a fully autonomous software
factory: several acceptance criteria need a human or live environment (real App installation, a
cluster). The manager's job is to drive every locally verifiable item to done and keep the rest
precisely blocked, not to pretend otherwise.
