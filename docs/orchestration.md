# Orchestration: the state machine and its guards

One story for how work moves through the factory: which component may change what, and which
guard stops two of them from doing it at once. The canonical vocabulary is
`lib/statuses.js` (Status columns and phases); the standalone controller
(`.github/factory/chat-session.mjs`) keeps its own copy because it ships into target repos,
guarded by a drift test.

## The board is the control plane

`Status` on the Projects V2 board is the state. A human, the delivery sync, or the controller's
own telemetry may write to it; the controller reads it to decide whether to run.

| Status | Meaning | Who moves it there |
| --- | --- | --- |
| `TODO` | admitted, not actionable yet | admission (`factory` label), a human |
| `Analytics` | triage / decomposition; a human decision | a human, or the AW's Analytics phase |
| `InProgress` | a session is working it | the controller when it dispatches, a human |
| `Test` | a pull request exists and checks run | the delivery sync on PR open/reopen/synchronize |
| `Review` | ready for review, or a policy blocker | the delivery sync on `ready_for_review` (or a policy violation) |
| `Completed` | delivered; terminal | the delivery sync on merge or issue close |

`blocked` is a **label convention**, not a Status column: an item carrying the label is skipped by
the scan and never overwritten by the sync. `Analytics` is a human-triage status the sync leaves
alone. An unknown Status is a loud stop for the controller (comment + non-zero exit), never a
silent skip.

## State diagram

```
 issue opened (label: factory)
        │  admission (scheduled scan only, deduped by number)
        ▼
      TODO ────────────── human triage ──────────────► Analytics
        │                                                 │
        │                                                 │ decomposition done
        ▼                                                 ▼
   InProgress ◄──────────────────────────────────── (human or controller)
        │
        │ controller dispatch ──► AW run (factory.lock.yml) ──► branch + PR
        ▼
      Test ◄── PR opened / reopened / synchronize
        │
        ├── ready_for_review ──► Review ──► (merge) ──► Completed
        └── policy violation ──► Review  (Blocker Reason recorded)
                                        issue closed ──► Completed
```

The sync only moves **forward**: it never takes an item back a column, never overwrites a human
status, and `Completed` is terminal.

## Actors

- **Session controller** — `.github/factory/chat-session.mjs`, run by `factory-session.yml` on a
  two-hour schedule or by dispatch. Resolves the board Status, admits labeled issues, collects
  steering, decides the claim, dispatches the AW (`.github/workflows/factory.lock.yml`), and
  writes telemetry (`Attempt`, `PR`, `Head SHA`, `Blocker Reason`).
- **Delivery sync** — `.github/factory/board-sync.mjs`, run by `factory-board-sync.yml` on
  `pull_request`, `issues` and `workflow_run` events. Records the outcome: forward Status,
  `CI Status`, `Merge Risk`, and a policy blocker.
- **The AW** — the agentic workflow that does the work in a phase (`Analytics`, `InProgress`,
  `Test`, `Review`) and delivers a pull request. It does not scan the board and has no schedule.
- **Installer** — `wtfactory init` writes all of the above into the target repo and creates the
  board, the admission label and the policy file.

## Guards

| Guard | Enforced by | Stops |
| --- | --- | --- |
| Work-item concurrency group | `factory-session.yml`, `factory.lock.yml` (`cancel-in-progress: false`) | two sessions for the same issue |
| Claim key, 2 h TTL, release marker | `claimKey()` / `claimState()` / `decideClaim()` | a retry being blocked by a dead claim, and a second run over a held one |
| Live-run check | `runBelongsToItem()` against `run-name: factory #<n>` | dispatching while a run for the item is live |
| Status gate | `decideClaim()` | acting on `TODO`/`Completed` or an unknown phase |
| Trusted authors | `trustedConfig()` / `isTrustedComment()` | steering or claims from outside OWNER/MEMBER/COLLABORATOR |
| Digits-only number | `itemNumber()` | a dispatch input redirecting an API path |
| Steering cap | `steerText()` (4000 chars) | workflow input overflow |
| Admission label + dedupe | `planAdmission()` | an issue arriving twice or unlabeled |
| `blocked` label | `pickScanItem()`, `planSync()` | the scan and the sync touching parked work |
| Scan phase preference | `pickScanItem()` (InProgress → Test → Review → Analytics, Priority tie-break) | starving an item with work in flight |
| Forward-only Status | `planSync()` / `STATUS_RANK` | a backward move, overwriting a human status, leaving `Completed` |
| Policy gate | `policyReview()` + `.github/factory-policy.yml` | auto-merging a PR outside the boundaries (goes to `Review`) |
| Fail-closed credentials | preflight steps in both workflows | a run degrading silently to a read-only token |

## Two Step 0s, one rule

The AW prompt's Step 0 and the controller both describe "who may act". They agree by rule:
**the controller owns claims and scanning; the AW never scans and never claims.** Step 0 only
restates the controller's guard (live run or held claim stops the run; a claim expires after two
hours or is released on a failed dispatch) so the agent knows why it was dispatched. If the two
ever disagree, the controller's code is the truth and the prompt is the bug.
