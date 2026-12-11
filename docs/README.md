# wtfactory Documentation

Documentation, empirical analysis, and architectural roadmaps for **wtfactory**, synthesized from the research corpus at [darkfactory.dev](https://darkfactory.dev).

## Directory Structure

```
docs/
├── README.md               # Overview of documentation and local research corpus
├── ANALYSIS.md             # Deep architectural gap analysis and prioritized roadmap for wtfactory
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

- [Complete Gap Analysis & Roadmap for wtfactory](file:///Users/wtf403/repos/wtfactory/docs/ANALYSIS.md)
- [Factory Atlas Subsystems Index](file:///Users/wtf403/repos/wtfactory/docs/darkfactory/factory/INDEX.md)
- [Blog Essays Index](file:///Users/wtf403/repos/wtfactory/docs/darkfactory/blog/INDEX.md)
- [Daily Newsletter Editions Index](file:///Users/wtf403/repos/wtfactory/docs/darkfactory/news/INDEX.md)
- [Dark Factory Glossary](file:///Users/wtf403/repos/wtfactory/docs/darkfactory/glossary.md)
