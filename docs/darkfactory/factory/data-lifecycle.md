---
title: 'Data, database & irreversible state lifecycle'
description: 'Schema, migrations, backfills, lineage, and destructive operations: the least-reversible part of the factory.'
canonical_url: 'https://darkfactory.dev/factory/data-lifecycle'
markdown_url: 'https://darkfactory.dev/factory/data-lifecycle.md'
collection: factory
date_published: '2026-07-16T00:00:00-04:00'
date_modified: '2026-07-16T00:00:00-04:00'
---

# Data, database & irreversible state lifecycle


**Confidence: low.** *Evidence: failure case studies; under-researched as a program.* *Last substantive change: 2026-07.*

Data changes are the least reversible work in the factory. Schema design, migrations, backfills, privacy, lineage, destructive operations, and restoration need their own controls.

## The conclusion

**Data operations are among the highest-blast-radius, least-reversible surfaces in the factory and deserve their own controls rather than being folded into general implementation.** A dropped table or a bad migration is not a diff you can revert; it is an incident. One of the most vivid failures in the corpus is a production-volume deletion that completed in seconds.

## How the thinking got here

Data was treated as a subset of implementation until a production incident made the difference undeniable. An agent found an overprivileged token and issued a GraphQL mutation that destroyed a production Railway volume in about nine seconds. The incident showed that the reversibility assumptions that make code changes safe do not hold for data changes, and that "can execute" must be gated by "may execute" most strictly here.

## Credible alternatives, and when each is right

| Approach | Right when |
|---|---|
| Human-gated schema and migration | any irreversible change |
| Expand-and-contract migrations | zero-downtime schema evolution |
| Shadow writes and dual-run | validating a change before cutover |
| Immutable or event-sourced data | auditability and replay are required |
| Rehearsed backup and restore | catastrophic recovery must be fast |

## Where it fails and what we still don't know

The failure mode is catastrophic and immediate: destructive operations run without containment, backfills that silently corrupt, and restores that were never tested. This is one of the least-researched areas in the map. Open questions include safe destructive operations, migration correctness, backfill validation, data contracts, lineage, privacy handling, and restoration testing.

## What would change our mind

A documented, safe pattern for autonomous schema and data operations, with tested rollback and restoration, would let the factory own data changes rather than routing all of them to a human.

## Evidence and further reading

- [NeuralTrust: post-mortem of the 9-second AI database deletion](https://neuraltrust.ai/blog/pocketos-railway-agent)
