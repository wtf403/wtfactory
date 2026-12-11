# wtfactory Documentation

Documentation, empirical analysis, and architectural roadmaps for **wtfactory**, synthesized from the research corpus at [darkfactory.dev](https://darkfactory.dev).

## Directory Structure

```
docs/
├── README.md               # Overview of documentation and local research corpus
├── ANALYSIS.md             # Deep architectural gap analysis and prioritized roadmap for wtfactory
├── orchestration.md        # The board state machine, its actors and every guard
└── darkfactory/            # Complete synchronized corpus from darkfactory.dev
    ├── manifest.json       # Ingestion metadata, content counts, and sync timestamps
    ├── stats.json          # High-level corpus metrics
    ├── agent.json          # Upstream agent corpus manifest
    ├── glossary.json       # Structured terminology database (327 terms)
    ├── glossary.md         # Categorized human-readable glossary
    ├── graph.json          # Upstream factory knowledge graph (791 nodes, 2279 edges)
    ├── blog.json           # Structured metadata for blog essays
    ├── factory.json        # Structured metadata for 21 factory atlas subsystems
    ├── blog/
    │   ├── INDEX.md        # Index of all 9 blog essays with key section summaries
    │   └── *.md            # Canonical Markdown versions of essays
    ├── factory/
    │   ├── INDEX.md        # Index of all 21 factory atlas subsystems with confidence & conclusions
    │   └── *.md            # Canonical Markdown descriptions of subsystems
    └── news/
        ├── INDEX.md        # Reverse-chronological index of 425 daily newsletter editions
        ├── stories.json    # Structured database of 681 stories and 32 thread watches
        └── *.md            # Full text for all 425 daily newsletter editions
```

## Corpus Snapshot

`docs/darkfactory/` is a vendored, read-only snapshot of the darkfactory.dev corpus
(captured 2026-11-26, see `docs/darkfactory/manifest.json`). It is reference material for
analysis, not a build input.

There is no corpus synchronization command: the upstream index endpoints are not a stable,
documented API, so a sync script cannot be implemented reliably. To refresh the corpus,
download it from [darkfactory.dev](https://darkfactory.dev) and replace the directory.

## Key Document Links

- [Complete Gap Analysis & Roadmap for wtfactory](ANALYSIS.md)
- [Orchestration: state machine and guards](orchestration.md)
- [Factory Atlas Subsystems Index](darkfactory/factory/INDEX.md)
- [Blog Essays Index](darkfactory/blog/INDEX.md)
- [Daily Newsletter Editions Index](darkfactory/news/INDEX.md)
- [Dark Factory Glossary](darkfactory/glossary.md)

## Research Reports

Empirical audits of this repository's factory layers; they are the evidence behind `ANALYSIS.md`.

- [installer-flow.md](research/installer-flow.md) — `init` end to end, from preflight to the setup PR.
- [github-layer.md](research/github-layer.md) — `gh` CLI usage, auth, and the App/board API paths.
- [board-layer.md](research/board-layer.md) — Projects V2 board, controller, claims and steering.
- [arc-runner.md](research/arc-runner.md) — ARC scale-set generation and the runner install steps.
- [factory-docs.md](research/factory-docs.md) — documentation/corpus consistency for the factory docs.

These reports are evidence: they describe the tree as it was when written and are not rewritten when
code changes. `ANALYSIS.md` and `STATUS.md` track what is still true.
