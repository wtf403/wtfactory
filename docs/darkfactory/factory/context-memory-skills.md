---
title: 'Context, memory, knowledge & skills'
description: 'Keep durable truth in versioned artifacts, retrieve progressively, and treat skills as a supply chain.'
canonical_url: 'https://darkfactory.dev/factory/context-memory-skills'
markdown_url: 'https://darkfactory.dev/factory/context-memory-skills.md'
collection: factory
date_published: '2026-07-16T00:00:00-04:00'
date_modified: '2026-08-09T00:00:00-04:00'
---

# Context, memory, knowledge & skills


**Confidence: medium.** *Evidence: controlled study and case study.* *Last substantive change: 2026-08.*

An agent can use only what reaches its context. This area covers what gets loaded, what persists as memory, and which reusable skills shape later work.

## The conclusion

**Keep durable truth in versioned artifacts and retrieve it progressively, and treat context files and skills as software supply-chain components with owners, tests, freshness, and provenance.** Context design reliably changes outcomes, but every instruction competes for attention. Re-run ablations as models change and retain only context that measurably helps or enforces a boundary. Skill ecosystems are promising, but they introduce drift and a real attack surface.

## How the thinking got here

Giant prompts gave way to repository maps and just-in-time context, then to persistent sessions with externalized state, then to trainable and curated skill libraries. Along the way it became clear that a skill is not a harmless snippet: it is a dependency, and dependencies rot, drift, and can be poisoned. A first-party account of [removing 80% of a coding agent's system prompt](https://www.youtube.com/watch?v=qyPCVqFUyDo) supplies an important counterweight to accumulation: model upgrades should trigger line-by-line harness ablation, because yesterday's helpful scaffold can become tomorrow's conflicting instruction.

The same progression is happening in retrieval. Vector indexes find semantically similar passages. Knowledge graphs make entities, claims, and named relationships queryable. GraphRAG combines graph-derived structure with source text and retrieval. This can help with relationship and whole-corpus questions that similarity alone misses, but the graph is still a fallible index. Canonical, versioned artifacts and their provenance remain the source of truth.

## Credible alternatives, and when each is right

| Approach | Right when |
|---|---|
| Full-context loading | small codebases |
| Retrieval | large corpora, targeted needs |
| Knowledge graph or GraphRAG | questions depend on relationships or themes spread across a corpus |
| Summaries | long histories that must be compressed |
| Event-sourced memory | auditability and replay matter |
| Clean-slate subagents | a task benefits from a fresh, distilled brief |
| Skills and code APIs | recurring, well-scoped capabilities |
| Minimal harness plus release-by-release ablation | model capability changes faster than accumulated instructions |

## Where it fails and what we still don't know

Failures include memory poisoning, stale context that silently misleads, instruction overload, generated graph edges that overstate uncertain relationships, and skill drift that breaks a contract the factory relied on. Evidence is strong that context design matters and contested on which document structures actually improve adherence; in one [factorial study of 1,650 coding-agent sessions](https://arxiv.org/abs/2605.10039), the measurable effect was within-session decay rather than any of the tested file-structure variables. Open questions include truth reconciliation, stale-context detection, skill dependency graphs, safe forgetting, and when a model improvement makes a scaffold obsolete.

## What would change our mind

A standard for skill provenance and freshness that measurably reduces drift and poisoning would make the skill supply chain trustworthy by default.

## Evidence and further reading

- [Prompt Caching Is Everything](https://claude.com/blog/lessons-from-building-claude-code-prompt-caching-is-everything)
- [Long-Running Agents](https://addyosmani.com/blog/long-running-agents/)
- [BootstrapAgent: Distilling Repository Setup](https://arxiv.org/abs/2605.15815)
- [SkillOpt: Training Skills as Artifacts](https://arxiv.org/abs/2605.23904)
- [SkillLens: Diagnosing Agent Skills](https://arxiv.org/abs/2605.23899)
- [Semia: auditing 13,728 agent skills](https://arxiv.org/abs/2605.00314)
- [Agent Skills](https://addyosmani.com/blog/agent-skills/)
- [Instruction Adherence in Coding Agent Configuration Files](https://arxiv.org/abs/2605.10039)
- [Microsoft GraphRAG Documentation](https://microsoft.github.io/graphrag/)
- [Turing Post: Is Graph Engineering Real?](https://www.turingpost.com/p/is-graph-engineering-real-why-everyone-is-talking-about-it)
- [We Cut 80% of Claude Code's Prompt](https://www.youtube.com/watch?v=qyPCVqFUyDo)
