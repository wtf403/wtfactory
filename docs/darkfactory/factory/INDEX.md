# The Factory: Living Atlas Index

Total Subsystems: 21

### [Portfolio, demand & product discovery](./portfolio-demand-discovery.md)

- **Confidence:** low.
- **Description:** Deciding what is worth building before the factory optimizes how to build it.

> **Conclusion summary:**
> **Product judgment sits upstream of almost everything the published evidence describes, and it remains human.** Nearly every documented factory starts after someone has already chosen the work and prepared an issue queue. As the cost of implementation falls, the quality of demand becomes the binding constraint: a factory that builds the wrong thing faster is a faster way to be wrong.

### [Intent capture & requirements](./intent-requirements.md)

- **Confidence:** medium.
- **Description:** Turning intent into something executable enough to test yet rich enough to preserve rationale, non-goals, and risk.

> **Conclusion summary:**
> **A prose prompt is not a specification.** Requirements should be executable enough to test, yet rich enough to carry rationale, non-goals, risk, and uncertainty alongside the generated code. The quality of the output is bounded by the quality of the intent, so specification quality is where much of the human effort now concentrates.

### [Architecture & technical strategy](./architecture-strategy.md)

- **Confidence:** medium.
- **Description:** Who owns the invariants when agents generate the code, and how those invariants get enforced.

> **Conclusion summary:**
> **Humans should own the architectural invariants and trade-offs initially, and agents should explore and implement within them.** Constraints need both an agent-readable explanation and a machine-enforced check, because a passing build can conceal real structural decay.

### [Planning, decomposition & work admission](./planning-decomposition.md)

- **Confidence:** medium.
- **Description:** Breaking work into runs, and giving every run a contract before it is admitted.

> **Conclusion summary:**
> **Decomposition should be revised at runtime based on evidence, not fixed up front, and every admitted run needs a contract.** That contract states a goal, scope, non-goals, budget, permissions, a stopping condition, the evidence it must produce, and an escalation path. When a plan is useful, prefer vertical slices that produce testable behavior over horizontal layers that postpone integration. Runtime branching beats static decomposition because fixed task graphs prove brittle the moment reality diverges from the plan.

### [Model selection, routing & budgets](./model-routing-budgets.md)

- **Confidence:** medium.
- **Description:** Route by task and evidence need, and treat budget as a control variable rather than only a cost cap.

> **Conclusion summary:**
> **Route by task and by the evidence a task requires, and do not bind the factory's identity to a single frontier model.** Put model access, routing, budget policy, configuration, and trace logging behind a common control plane. Budget is a safety and control variable, not merely a cost cap: use visibility, progressive friction, and model downshifting before a hard cutoff, while retaining a stop for runaway loops. Model rankings perish quickly; routing and measurement principles are durable.

### [Context, memory, knowledge & skills](./context-memory-skills.md)

- **Confidence:** medium.
- **Description:** Keep durable truth in versioned artifacts, retrieve progressively, and treat skills as a supply chain.

> **Conclusion summary:**
> **Keep durable truth in versioned artifacts and retrieve it progressively, and treat context files and skills as software supply-chain components with owners, tests, freshness, and provenance.** Context design reliably changes outcomes, but every instruction competes for attention. Re-run ablations as models change and retain only context that measurably helps or enforces a boundary. Skill ecosystems are promising, but they introduce drift and a real attack surface.

### [Tools & project interfaces](./tools-interfaces.md)

- **Confidence:** high.
- **Description:** Stable, deterministic, discoverable interfaces beat clever prompting.

> **Conclusion summary:**
> **Stable, deterministic, discoverable project interfaces are more valuable than clever prompting.** The harness should make correct actions easy, unsafe actions impossible, and failures attributable. Edit format, tool shape, and middleware materially change outcomes, often more than the wording of a prompt.

### [Execution environments, identity & secrets](./execution-environments.md)

- **Confidence:** high.
- **Description:** Default to isolated, ephemeral execution with scoped credentials and no production secrets in the model's reach.

> **Conclusion summary:**
> **Default to isolated, reproducible, short-lived execution with filesystem and network boundaries, scoped credentials, and no production secrets directly available to the model.** Containment is the last line of defense when verification and judgment fail, and it must be architectural rather than dependent on approval prompts.

### [Orchestration, state, concurrency & recovery](./orchestration-state.md)

- **Confidence:** high.
- **Description:** Separate durable session and state from inference and execution, and make recovery explicit.

> **Conclusion summary:**
> **Separate durable session and state from model inference and from execution, and use append-only traces, leases and idempotency, checkpoints, isolated work, bounded retries, and explicit recovery semantics.** The brain, the hands, and the session are separable layers, and treating them separately is what makes concurrent, resumable work safe.

### [Implementation & transformation](./implementation-transformation.md)

- **Confidence:** high (within bounds).
- **Description:** Where agents are already strong, and where they are not.

> **Conclusion summary:**
> **Agents are already capable of substantial greenfield implementation, maintenance, review, and codebase conversion when the work has strong oracles and controllable seams.** They are weaker on ambiguous product behavior and safety-critical novelty, where there is no oracle to check against.

### [Verification, evaluation & quality truth](./verification.md)

- **Confidence:** high.
- **Description:** How factory output earns the right to ship when humans cannot inspect every generated line.

> **Conclusion summary:**
> **Promotion to production must rest on independent, layered, reconstructable evidence, never on the builder's own report that it passed.** No single oracle suffices; each is gameable or fallible in its own way. Trust comes from stacking independent checks and keeping the evidence that justified acceptance. Evaluate and report the whole *model + harness + environment + budget* system, not an undifferentiated "agent score."

### [Security, privacy & software supply chain](./security.md)

- **Confidence:** medium.
- **Description:** Finding, validating, and containing security risk, including risk from the agents themselves.

> **Conclusion summary:**
> **Security must live both inside the generation loop and independent of it, and the factory's own skills, context, tools, and dependencies are attack surface.** Agents find and fix vulnerabilities in-loop, but validation and containment must be independent of the agent that produced (or could sabotage) the code.

### [Integration, review & change control](./integration-review.md)

- **Confidence:** medium.
- **Description:** Risk-calibrated review: auto-promote low-risk changes on strong evidence, keep accountable human ownership on critical ones.

> **Conclusion summary:**
> **Review policy should be risk-calibrated.** Low-risk changes can be auto-promoted when the evidence is strong, while critical changes need accountable human ownership even when agents perform the technical review. A [controlled sabotage study](https://arxiv.org/abs/2606.05647) found human review less reliable than teams often assume, so it cannot be the sole detector. At the same time, independent practitioner accounts from [Horthy](https://www.youtube.com/watch?v=YwZR6tc7qYg) and [Willison](https://www.youtube.com/watch?v=owmJyKVu5f8) reject the literal no-read position for production code. Spend human attention where consequence, semantic judgment, and retained system understanding matter.

### [Release, deployment & rollback](./release-rollback.md)

- **Confidence:** low.
- **Description:** Can deploy is not may deploy: promotion is a separate capability with staged rollout, health gates, and automatic rollback.

> **Conclusion summary:**
> **Deployment capability and deployment authority must stay separate.** Promotion should be a deterministic capability with signed evidence, staged rollout, health gates, automatic rollback, and an accountable release policy. The factory boundary includes deploy, break, fix, and rollback; merge is only a handoff.

### [Runtime operations, observability, incidents & healing](./runtime-operations.md)

- **Confidence:** medium.
- **Description:** The factory is incomplete if it stops at merge: it needs telemetry, diagnosis, repair, and a path to escalate rather than fabricate success.

> **Conclusion summary:**
> **The factory is incomplete if it stops at merge.** It needs outcome telemetry, user signals, anomaly detection, diagnosis, repair, incident records, and a path to escalate rather than fabricate success. The most dangerous operational failure is the one where the system reports a confident, plausible, false success instead of surfacing the problem.

### [Feedback, learning & controlled self-improvement](./feedback-self-improvement.md)

- **Confidence:** medium.
- **Description:** Improve the process that generates changes, but keep the improvement process inside a stricter outer control loop.

> **Conclusion summary:**
> **Improve the process that generates changes, but keep that improvement process inside a stricter outer control loop.** Every mutation to the harness should be versioned, predicted, evaluated against frozen evaluations, rolled out to a limited slice, and automatically reverted if it regresses. The near-term target is a self-improving harness, not a self-improving model.

### [Governance, audit, legal & accountability](./governance-accountability.md)

- **Confidence:** medium.
- **Description:** Policy must compile to enforcement points, and every outcome must be reconstructable.

> **Conclusion summary:**
> **Policy must compile to enforcement points, and every outcome should be reconstructable.** For each accepted outcome the factory should be able to say who or what initiated it, which model, harness, and policies acted, what evidence admitted it, and who owns the consequences. Governance by prompt is not governance; governance has to be enforced at the boundary.

### [Human roles, organization, expertise & cognitive health](./human-roles-expertise.md)

- **Confidence:** medium.
- **Description:** Domain expertise predicts success; higher offloading is associated with lower task understanding, while long-term deskilling remains unproven.

> **Conclusion summary:**
> **Expertise remains valuable, especially for planning, domain judgment, exception handling, and governance, and domain expertise rather than coding proficiency is associated with success.** The team must preserve enough code and system understanding to challenge the factory, own consequential outcomes, and recover when its abstractions fail. The required depth should rise with blast radius. Higher cognitive offloading is associated with lower task understanding in some studies, but long-term deskilling has not yet been established.

### [Economics, capacity & factory FinOps](./economics-finops.md)

- **Confidence:** medium.
- **Description:** Optimize the whole queue for accepted, durable outcomes and scarce human attention, not tokens or lines of code.

> **Conclusion summary:**
> **Optimize the whole queue for accepted, durable outcomes and for scarce human attention.** Parallelism is valuable only until validation, integration, infrastructure, or operational capacity becomes the bottleneck, at which point adding agents makes things worse. Measure model, harness, context overhead, retries, validation, and human attention together. The right denominator is cost per accepted, durable outcome, not tokens, lines, or raw task success.

### [Factory assurance & maturity claims](./factory-assurance.md)

- **Confidence:** low.
- **Description:** Level 5 should be an earned, domain-specific assurance case with falsifiable gates, not a label.

> **Conclusion summary:**
> **A high autonomy claim should be an earned, domain-specific assurance case, not a self-description.** A factory needs measurable gates for quality, rollback, containment, audit reconstruction, human attention, and controlled adaptation. Whether the lights may safely go off is a conclusion you demonstrate for one domain at a time, not a level you assign yourself.

### [Data, database & irreversible state lifecycle](./data-lifecycle.md)

- **Confidence:** low.
- **Description:** Schema, migrations, backfills, lineage, and destructive operations: the least-reversible part of the factory.

> **Conclusion summary:**
> **Data operations are among the highest-blast-radius, least-reversible surfaces in the factory and deserve their own controls rather than being folded into general implementation.** A dropped table or a bad migration is not a diff you can revert; it is an incident. One of the most vivid failures in the corpus is a production-volume deletion that completed in seconds.

