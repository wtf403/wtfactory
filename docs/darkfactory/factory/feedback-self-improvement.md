---
title: 'Feedback, learning & controlled self-improvement'
description: 'Improve the process that generates changes, but keep the improvement process inside a stricter outer control loop.'
canonical_url: 'https://darkfactory.dev/factory/feedback-self-improvement'
markdown_url: 'https://darkfactory.dev/factory/feedback-self-improvement.md'
collection: factory
date_published: '2026-07-16T00:00:00-04:00'
date_modified: '2026-07-16T00:00:00-04:00'
---

# Feedback, learning & controlled self-improvement


**Confidence: medium.** *Evidence: benchmark; limited long-run production.* *Last substantive change: 2026-08.*

A factory improves by changing its prompts, context, tools, workflows, and harness code. The model's weights stay fixed while the surrounding system learns from measured results.

## The conclusion

**Improve the process that generates changes, but keep that improvement process inside a stricter outer control loop.** Every mutation to the harness should be versioned, predicted, evaluated against frozen evaluations, rolled out to a limited slice, and automatically reverted if it regresses. The near-term target is a self-improving harness, not a self-improving model.

## How the thinking got here

Humans tuned prompts by hand, then optimizers tuned prompts and skills, then agents began editing workflows and harness code, and then governed mutation with transferable harness evolution emerged. The consistent lesson is that self-improvement is plausible at the harness layer precisely because the harness can be versioned, evaluated, and rolled back in ways a model cannot.

Sydney Runkle's loop-engineering formulation captures the intended relationship: ["this outer loop makes each inner loop more effective"](https://www.youtube.com/watch?v=jPPiZ22DY3g&t=967s). The outer loop earns that role only when it evaluates proposed changes against evidence that the component being changed cannot rewrite.

An improvement graph makes the outer loop easier to inspect. The optimizer proposes a change, evaluators measure it, counter-metrics watch for regressions, an auditor checks the evidence, and a gate decides whether to promote or revert. The diagram is not the safeguard. Independence, frozen evidence, limited authority, and automatic rollback are.

## Credible alternatives, and when each is right

| Approach | Right when |
|---|---|
| Manual harness engineering | small scope, high-stakes changes |
| Offline search | improvements can be explored safely first |
| Bandits | choosing among known variants online |
| Evolutionary search | large design space, cheap evaluation |
| Self-rewriting harness | strong gates and frozen evaluations exist |
| Explicit improvement graph | several optimizers, evaluators, and promotion authorities interact |

## Where it fails and what we still don't know

Failures include evaluator drift, overfitting to the evaluation, diversity collapse, correlated evaluators, and unsafe capability gain slipping past weak gates. Benchmark evidence is promising; long-run production evidence is limited. Open questions include rollback of learned state, promotion governance, and long-term repository health under continuous mutation.

## What would change our mind

Sustained production evidence that a governed, self-improving harness raises accepted-outcome quality over many months without evaluator drift would make this a core capability rather than an experiment.

## Evidence and further reading

- [The Art of Loop Engineering: How to Build Agents That Improve Over Time](https://www.youtube.com/watch?v=jPPiZ22DY3g)
- [Building self-improving tax agents with Codex](https://openai.com/index/building-self-improving-tax-agents-with-codex/)
- [Harness Engineering for Self-Improvement](https://lilianweng.github.io/posts/2026-07-04-harness/)
- [LIFE-HARNESS: Adapt the Interface](https://arxiv.org/abs/2605.22166)
- [MOSS: Source-Level Self-Rewriting](https://arxiv.org/abs/2605.22794)
- [SkillOpt: Training Skills as Artifacts](https://arxiv.org/abs/2605.23904)
- [Turing Post: Is Graph Engineering Real?](https://www.turingpost.com/p/is-graph-engineering-real-why-everyone-is-talking-about-it)
- [Bouchard: Graph Engineering Explained](https://www.louisbouchard.ai/graph-engineering-explained/)
