---
title: 'Release, deployment & rollback'
description: 'Can deploy is not may deploy: promotion is a separate capability with staged rollout, health gates, and automatic rollback.'
canonical_url: 'https://darkfactory.dev/factory/release-rollback'
markdown_url: 'https://darkfactory.dev/factory/release-rollback.md'
collection: factory
date_published: '2026-07-16T00:00:00-04:00'
date_modified: '2026-07-16T00:00:00-04:00'
---

# Release, deployment & rollback


**Confidence: low.** *Evidence: surprisingly thin as a distinct area.* *Last substantive change: 2026-07.*

A change is not finished when it passes review. It still has to reach production safely and come back if it misbehaves.

## The conclusion

**Deployment capability and deployment authority must stay separate.** Promotion should be a deterministic capability with signed evidence, staged rollout, health gates, automatic rollback, and an accountable release policy. The factory boundary includes deploy, break, fix, and rollback; merge is only a handoff.

## How the thinking got here

For a long time the merged pull request was treated as the finish line. Production systems made it clear that the finish line is further out: a factory that can build but cannot safely release, observe, and roll back is only half a factory. Deployment turns out to be underexamined relative to how much it matters.

## Credible alternatives, and when each is right

| Approach | Right when |
|---|---|
| Human release manager | high-stakes or irreversible releases |
| GitOps policy | declarative, auditable delivery |
| Canary or blue-green | catching regressions before full exposure |
| Feature flags and progressive delivery | decoupling deploy from release |
| Immutable releases | reproducibility and clean rollback |
| Autonomous low-risk deploy only | reversible changes with strong health gates |

## Where it fails and what we still don't know

Failures include rollbacks that do not actually restore state, schema and database changes that cannot be reversed, and irreversible external effects. Case studies mention deployment, but comparative evidence on autonomous release is limited. Open questions include rollback correctness, database and schema changes, mobile and edge releases, and autonomous change freezes.

## What would change our mind

A documented autonomous release path with tested rollback across schema and external effects would move deployment from a human-owned step to a governed factory capability.

## Evidence and further reading

No directly supporting research captured yet; the current position is provisional.
