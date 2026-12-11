---
title: 'Architecture & technical strategy'
description: 'Who owns the invariants when agents generate the code, and how those invariants get enforced.'
canonical_url: 'https://darkfactory.dev/factory/architecture-strategy'
markdown_url: 'https://darkfactory.dev/factory/architecture-strategy.md'
collection: factory
date_published: '2026-07-16T00:00:00-04:00'
date_modified: '2026-07-16T00:00:00-04:00'
---

# Architecture & technical strategy


**Confidence: medium.** *Evidence: case study and controlled study.* *Last substantive change: 2026-07.*

Architecture is the set of constraints the factory must hold even as it generates code quickly. This subsystem owns those invariants: who sets them, how agents work within them, and how the system notices when structure quietly decays.

## The conclusion

**Humans should own the architectural invariants and trade-offs initially, and agents should explore and implement within them.** Constraints need both an agent-readable explanation and a machine-enforced check, because a passing build can conceal real structural decay.

## How the thinking got here

Agents first inherited human scaffolds, then generated whole repositories. That success surfaced a harder problem: [architecture-smell](https://arxiv.org/abs/2605.02741) and [cognitive-debt](https://arxiv.org/abs/2606.15078) research showed that code can pass every test while its structure erodes, its coupling grows, and its shared domain language collapses. Machine legibility improved, but machine legibility is not the same as human governability.

## Credible alternatives, and when each is right

| Approach | Right when |
|---|---|
| Human architecture board | high-stakes, long-lived systems |
| Reference architectures and templates | many similar services |
| Agent-generated design with adversarial review | novel design space, strong reviewers |
| Evolutionary architecture with fitness functions | measurable non-functional goals |

## Where it fails and what we still don't know

The characteristic failure is silent decay: coherence lost across months without a single red test. [StrongDM's greenfield factory](https://factory.strongdm.ai/) and [Bun's migration](https://bun.com/blog/bun-in-rust) coexist with clear evidence of architectural erosion and honest uncertainty about coherence over years. Open questions include longitudinal architecture health, decision-record quality, modularity under agent generation, reversibility, and tests for semantic and domain-model coherence.

## What would change our mind

A reliable observability signal for architectural drift, one that fires before a system becomes unmaintainable, would let agents own more of the design surface safely.

## Evidence and further reading

- [AI-Generated Smells: Architecture Decay](https://arxiv.org/abs/2605.02741)
- [Harness Engineering as Categorical Architecture](https://arxiv.org/abs/2605.12239)
- [Cognitive Debt: AI as Intellectual Leverage and Systemic Fragility](https://arxiv.org/abs/2606.15078)
- [StrongDM: Software Factories and the Agentic Moment](https://factory.strongdm.ai/)
- [Rewriting Bun in Rust](https://bun.com/blog/bun-in-rust)
