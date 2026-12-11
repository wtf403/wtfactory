---
title: 'Integration, review & change control'
description: 'Risk-calibrated review: auto-promote low-risk changes on strong evidence, keep accountable human ownership on critical ones.'
canonical_url: 'https://darkfactory.dev/factory/integration-review'
markdown_url: 'https://darkfactory.dev/factory/integration-review.md'
collection: factory
date_published: '2026-07-16T00:00:00-04:00'
date_modified: '2026-08-09T00:00:00-04:00'
---

# Integration, review & change control


**Confidence: medium.** *Evidence: production telemetry, controlled study, and practitioner counterevidence.* *Last substantive change: 2026-08.*

A finished change reaches the mainline only after a review gate decides who must inspect it and what evidence is enough to merge.

## The conclusion

**Review policy should be risk-calibrated.** Low-risk changes can be auto-promoted when the evidence is strong, while critical changes need accountable human ownership even when agents perform the technical review. A [controlled sabotage study](https://arxiv.org/abs/2606.05647) found human review less reliable than teams often assume, so it cannot be the sole detector. At the same time, independent practitioner accounts from [Horthy](https://www.youtube.com/watch?v=YwZR6tc7qYg) and [Willison](https://www.youtube.com/watch?v=owmJyKVu5f8) reject the literal no-read position for production code. Spend human attention where consequence, semantic judgment, and retained system understanding matter.

## How the thinking got here

The starting point was a human reading every diff. Then agents began to pre-review, then automated low-risk review ran at scale, and then context-separated adversarial agent review with risk-calibrated merge rules emerged. Production systems reviewing hundreds of thousands of diffs showed that risk calibration, not universal human review, is what scales. The newer correction is that scalable detection and human comprehension are different jobs: automated evidence can carry the former while consequential domains still require the latter.

## Credible alternatives, and when each is right

| Approach | Right when |
|---|---|
| Mandatory human review | high-stakes or regulated changes |
| Agent-only review | low-risk, high-volume changes with strong evidence |
| Sampled human audit | maintaining trust in an automated lane |
| Risk-based review | changes span very different blast radii |
| Pairwise or ensemble reviewers | independent perspectives reduce correlated error |

## Where it fails and what we still don't know

Failures include correlated reviewer error, collusion between a builder and its reviewer, merge-queue backpressure when generation outruns review, and accountable owners who no longer understand what they operate. Evidence is strong for automated low-risk review and clear that human oversight is less reliable than assumed as a primary detector. Evidence is weaker on how much manual code reading preserves comprehension and incident readiness. Open questions include no-review merge outcomes, reviewer independence, change attribution, comprehension thresholds, and safe emergency bypasses.

## What would change our mind

Controlled evidence comparing agent-only and human-gated review on the same consequential changes would settle how far the automated lane can safely extend.

## Evidence and further reading

- [Automating Low-Risk Code Review at Meta (RADAR)](https://arxiv.org/abs/2605.30208)
- [Collaborator or Assistant: Work Partitioning](https://arxiv.org/abs/2605.08017)
- [Cloudflare: Build your own vulnerability harness](https://blog.cloudflare.com/build-your-own-vulnerability-harness/)
- [Can Human Developers Detect AI Agent Sabotage?](https://arxiv.org/abs/2606.05647)
- [Everything We Got Wrong About Research-Plan-Implement](https://www.youtube.com/watch?v=YwZR6tc7qYg)
- [Engineering Practices That Make Coding Agents Work](https://www.youtube.com/watch?v=owmJyKVu5f8)
