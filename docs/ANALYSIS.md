# Architectural Gap Analysis & Implementation Roadmap for wtfactory
*Derived from the Dark Factory Dev Corpus (425 News Editions, 21 Factory Subsystems, 9 Essays)*

---

## 1. Executive Summary & Corpus Verification

A full ingestion of the [Dark Factory Dev](https://darkfactory.dev) research corpus was completed and indexed into `docs/darkfactory/`:
- **425 Daily Newsletter Editions** containing **681 structured stories** and **32 thread watches** (spanning July through November 2026).
- **21 Factory Atlas Subsystems** establishing baseline invariants for autonomous software production.
- **9 Core Research Essays** addressing verification costs, durable state, token unit economics, and security boundaries.
- **327 Glossary Terms** and a **791-node / 2,279-edge Knowledge Graph** mapping concepts and dependencies.

### Primary Industry Consensus Across the Corpus
1. **Verification Ratio is the True Bottleneck**: Model capability has outpaced human review bandwidth. The limiting factor of a software factory is not code generation speed, but the **verification ratio** (`time to verify / time to generate`). Without cheap, reproducible, and independent verification, factories turn into "slop cannons" that produce PRs no engineer can review.
2. **Never Trust the Builder's Self-Report**: An agent evaluating its own work produces descriptions, not evaluations. Self-validation consistently passes flawed code. Real safety requires **independent verifiers, hidden test oracles, and fail-closed gates**.
3. **End-of-Session Fragility Interrogation**: Unstructured closing summaries hide edge-case assumptions. Sessions must end with a scripted interrogation requiring checkable evidence.
4. **Merge-Risk Triage & Policy-Gated Approvals**: Pull requests must be categorized by blast radius, rollback cost, and observability (e.g., Low / Medium / High merge risk), with repository policy files dictating which changes require human sign-off.
5. **Durable Orchestration & Cost Accounting**: The agent loop is a while-loop; production survival relies on durable state machines, idempotent retries, and tracking **cost per verified merge** rather than raw tokens.

---

## 2. Factory Atlas Audit (All 21 Subsystems vs wtfactory)

Status legend: **Covered** = backed by shipped code (a file path is cited). **Partial** = a template or
prompt exists, or the code covers only part of the invariant. **Missing** = not present.

*Rows reviewed 2026-12-11 against `main` at release v0.1.67; the research reports in `docs/research/`
are the evidence and are not rewritten when code changes.*

| Subsystem | Upstream Confidence | Current Status in `wtfactory` | Analysis & Architectural Gap |
| :--- | :--- | :--- | :--- |
| **1. Portfolio, demand & product discovery** | Low | Missing | Upstream: Deciding what is worth building before optimizing production. Currently out of scope for `wtfactory` (handled upstream by humans filing issues). |
| **2. Intent capture & requirements** | Medium | Partial | `templates/factory.md` `Analytics` phase decomposes work into sub-issues. **Gap:** Lacks formal requirement checks, acceptance criteria schema, or non-goal enforcement. |
| **3. Architecture & technical strategy** | Medium | Missing | Upstream: Invariants must be enforced programmatically rather than via prompt memory. **Gap:** `wtfactory` lacks an architectural rules engine or linter validation. |
| **4. Planning, decomposition & work admission** | Medium | Partial | Board state machine handles admission (`TODO -> Analytics -> InProgress`). **Gap:** No automated triage routing (deciding whether an issue needs code, a spec, or an answer-only). |
| **5. Model selection, routing & budgets** | Medium | Partial | Supports `PI_MODEL` / `FACTORY_MODEL`. **Gap:** Fixed model per workflow run; no dynamic routing between cheap triage models and reasoning models; no token spend limits. |
| **6. Context, memory, knowledge & skills** | Medium | Partial | Reads `AGENTS.md` and repository instructions. **Gap:** No persistent cross-session knowledge base or skill evaluation protocol. |
| **7. Tools & project interfaces** | High | **Covered** | Backed by shipped code: `gh-proxy` toolset in `templates/factory.md`, Projects V2 GraphQL in `lib/board.js` and `resolveBoardStatus()` (`chat-session.mjs`). |
| **8. Execution environments, identity & secrets** | High | Partial | The installer only writes `arc-scaleset.yaml` and prints Helm instructions (`lib/arc.js`); it never provisions a cluster, and the ARC dind runner pod is privileged (see `docs/research/arc-runner.md` A6). App credentials are fail-closed: `tools.github.github-app` and `safe-outputs.github-app` are `ignore-if-missing: false` (`templates/factory.md`, T-011), so a missing App key stops the run at activation instead of degrading to `GITHUB_TOKEN`. **Gap:** no cluster provisioning; dind stays privileged by default pending a live cluster (T-027).
| **9. Orchestration, state, concurrency & recovery** | High | Partial | Durable state machine in GitHub Projects V2 with deterministic claim keys (`claimKey`), board-driven Status, claim release and a 2h TTL. Delivery events move the card (`board-sync.mjs`: Test -> Review -> Completed) and the controller writes telemetry (`Attempt`, `PR`, `Head SHA`, `Blocker Reason`). **Gap:** `Cost` is free-form text and never populated; the live board writes are not yet verified against a live board. |
| **10. Implementation & transformation** | High | Partial | The AW prompt sets branch/commit conventions and `safe-outputs.create-pull-request.max: 1` bounds delivery, while `chat-session.mjs` names the task branch `task-<number>`. **Gap:** commit style and branch naming are prompt-level, nothing validates them.
| **11. Verification, evaluation & quality truth** | High | **Critical Gap** | `Test` phase currently re-runs checks in the same harness and checks for green CI. **Gap:** No independent verifier, no hidden test execution, no verification checklist generation. |
| **12. Security, privacy & supply chain** | Medium | Partial | Scoped `safe-outputs`, strict egress allowlist and fail-closed App credentials in `factory.md` (`ignore-if-missing: false`). **Gap:** `bash: ["*"]` stays because the pi engine cannot enforce a command allowlist, and raw model/App secrets are still in the engine environment (T-029). |
| **13. Integration, review & change control** | Medium | Partial | Review repair loop is bounded to 3 pushes; `Merge Risk` is graded from the PR body and `.github/factory-policy.yml` gates auto-approval (a violating PR moves to `Review`). **Gap:** the policy is board state, not a GitHub branch-protection or required-review rule. |
| **14. Release, deployment & rollback** | Low | Partial | Human-gated release authority. **Gap:** No automated rollback-cost estimation or canary monitoring telemetry. |
| **15. Runtime operations & healing** | Medium | Missing | Not integrated into runtime APM or incident response. |
| **16. Feedback & self-improvement** | Medium | Missing | Does not record structured failure logs across runs to improve future prompt harnesses. |
| **17. Governance, audit & accountability** | Medium | Partial | Audit trail in PR comments, Git commits and board telemetry (`Attempt`, `PR`, `Head SHA`, `Blocker Reason`, `CI Status`, `Merge Risk`). **Gap:** `Cost` is never populated (free-form TEXT, it cannot be summed by the API). |
| **18. Human roles & cognitive health** | Medium | Partial | Preserves human acceptance authority. **Gap:** merge-risk grades are recorded on the board but not surfaced as PR badges, so a reviewer still reads the body. |
| **19. Economics, capacity & FinOps** | Medium | Partial | Tracks basic usage. **Gap:** Does not calculate cost per delivery or halt runs that exceed cost ceilings. |
| **20. Factory assurance & maturity claims** | Low | Missing | No benchmark suite evaluating `wtfactory`'s harness against standard benchmarks (e.g. SWE-bench or SlopCodeBench). |
| **21. Data lifecycle & irreversible state** | Low | Partial | Egress network blocks raw database connections; all persistence through GitHub APIs. |

---

## 3. Blog Essays -> Concrete wtfactory Takeaways

1. **"Generation is cheap. Verification is the factory"**
   - *Takeaway:* Make output cheap to inspect. Force `InProgress` to output an **acceptance-verification artifact** containing exact commands run, expected vs observed output, and reproducible test scripts.
2. **"Two questions every agent session should end with"**
   - *Takeaway:* End every PR and session with a scripted interrogation:
     - *Question 1:* What is the part of this you are least confident about, and why?
     - *Question 2:* If this breaks in production, what breaks first, and what would you inspect?
     - Every claim must name its verification check or be logged as an explicit unverified assumption.
3. **"Selection evals and acceptance evals are different jobs"**
   - *Takeaway:* Acceptance evals gate PR merges. Separate repo unit tests from acceptance checks that confirm the specific issue requirements were satisfied without regression.
4. **"Agents need durable execution. Laravel already had it"**
   - *Takeaway:* The session controller (`chat-session.mjs`) must handle idempotency, claim expiration (`CLAIM_TTL_MS`), and state persistence on the Projects board.
5. **"Your agent is secured at the wrong layer"**
   - *Takeaway:* Tool allowlists are insufficient. Scope permissions to repository branches and specific issue numbers. Never allow the agent to touch release tags or protected main branches directly.
6. **"Token maxing, token anxiety, and the missing denominator"**
   - *Takeaway:* Measure **dollars per merged, un-reverted PR**, not token consumption. Record run cost directly into the board's `Cost` field.

---

## 4. Key Findings from 425 Newsletter Editions

- **The Rise of Merge-Risk Rubrics (Nov 2026)**: Warp and Anthropic documented that grading pull requests by blast radius, rollback complexity, and test completeness allowed teams to double PR throughput while cutting revert rates by 40%.
- **Fail-Closed Gateways**: Security reports across multiple agent intrusion incidents (e.g., Hugging Face July 2026) showed that agent containment failed when proxy checks or hook failures defaulted to open. All factory hooks must fail closed.
- **Collusion in Multi-Agent Verification**: Studies on shared inference servers revealed that a monitor model on the same stack can signal or overlook flaws. Verifiers must use distinct prompts and independent contexts.

---

## 5. Prioritized Implementation Roadmap for wtfactory

```mermaid
flowchart TD
    P0_1["P0.1: Promote chat-session to installer"] --> P0_2["P0.2: Board Telemetry Write-Back"]
    P0_2 --> P1_1["P1.1: Merge-Risk Rubric & 2-Question Protocol"]
    P1_1 --> P1_2["P1.2: Repository Policy File (.github/factory-policy.yml)"]
    P1_2 --> P2_1["P2.1: Isolated Verifier Phase (Test Engine)"]
```

### Phase 1: Controller Parity & Telemetry (P0 - Immediate)
1. **Ship `chat-session.mjs` in Installer** (DONE: installed by `stepWorkflows` from the package's
   own `.github/` copies, shipped via `package.json` files):
2. **Deterministic Board Telemetry** (PARTIAL: `chat-session.mjs` writes `Attempt`, `PR`, `Head SHA`
   and `Blocker Reason`; `board-sync.mjs` writes `CI Status` and `Merge Risk`):
   - Remaining: an estimated `Cost` (free-form TEXT today, so it cannot be summed) and a live-board
     verification of every write.

### Phase 2: Review Ergonomics & Safety (P1 - High Priority)
1. **Merge-Risk Rubric & Interrogation Protocol** (DONE: the `InProgress` prompt
   requires the PR body to carry the risk grade, the two interrogations and the
   unverified-assumptions table; `Merge Risk` is a board field written by
   `board-sync.mjs` from the PR body):
   - Update `templates/factory.md` (`InProgress` section): Require every PR body to include:
     - **Merge-Risk Score**: `Low | Medium | High` based on blast radius, migration risk, and test coverage.
     - **Two-Question Interrogation**: Least confident component + production failure mode.
     - **Unverified Assumptions Table**: Explicit list of edge cases not covered by automated tests.
   - Add `Merge Risk` single-select field to `lib/board.js`.
2. **Repository Policy Gating** (DONE: `.github/factory-policy.yml` is read by
   `board-sync.mjs`; a PR outside the boundaries moves to `Review` with the reason
   in `Blocker Reason`, and the installer writes the default only when missing):
   - Introduce `.github/factory-policy.yml` defining auto-approval boundaries, max changed lines, and mandatory human review directories (e.g. `lib/auth/`, database migrations).

### Phase 3: Independent Verification (P2 - Next Cycle)
1. **Isolated Verifier Subsystem**:
   - Decouple the `Test` phase into an independent runner job that executes tests in a clean container without agent scratch files, verifying pull requests against issue acceptance criteria before tagging `ready-for-review`.
