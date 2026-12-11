---
title: 'The demo became the search'
description: 'Writing a post about graph engineering forced the glossary to define graphs. Defining them produced a working one. Six hours later it replaced the search box. Receipts included.'
canonical_url: 'https://darkfactory.dev/blog/the-demo-became-the-search'
markdown_url: 'https://darkfactory.dev/blog/the-demo-became-the-search.md'
collection: blog
---

# The demo became the search

In [the last post](/blog/four-graphs-are-hiding-inside-one-term) I complained that the graph engineering discourse was chasing a name rather than an artifact. Two joke tweets, a wave of explainers, and nothing shipped.

This post is the artifact. It is small, it went from nonexistent to load-bearing in one day, and every claim in it has a commit hash behind it.

## A post needed a vocabulary

The graph engineering post could not be written without linking terms this site had never defined. Control graph, execution graph, knowledge graph, improvement graph, GraphRAG, DAG. House rule: if the prose leans on a term, the glossary defines it. So the terms went in.

Then the obvious thing became hard to ignore. The glossary those definitions joined was already a few hundred entries deep, and every entry already declared its relationships: cross-references in the body, aliases in the front matter, links out to the factory pages that use each concept. A [knowledge graph](/glossary/knowledge-graph) was sitting in a folder of Markdown files, undrawn.

The same commit that added the graph vocabulary added the drawing. A parser walks every published page, harvests every internal link out of the rendered HTML, and resolves each one to a node. Factory areas, glossary terms, and their connections became a canvas you can pan around at [/factory/graph](/factory/graph). No graph database, no visualization library, a couple hundred lines of hand-rolled canvas code. The layout is not even force-directed. Factory areas sit on an inner ring and glossary terms spiral outward at the golden angle, the same `Math.PI * (3 - Math.sqrt(5))` that sunflowers use, because deterministic placement means the map looks the same on every visit.

That morning it was a demo. A toy to prove the post's point.

## Six hours from demo to product

The glossary index had a search box, the normal kind: a text input, a keystroke listener, show and hide on match. It worked. It was also the least interesting possible answer to "which of these 250 terms do I want," because it treated every term as an isolated row in a list.

The demo treated terms as neighborhoods. Search for orchestration and you see the term, but you also see what it touches: the factory page that depends on it, the sibling concepts one link away, the cluster it lives in. For a vocabulary whose whole value is its relationships, that is not a nicer rendering of search results. It is a more truthful one.

So the search box lost its job. The commit log is blunt about how quickly. The graph engine landed at 7:59 in the morning. At 1:43 in the afternoon, the glossary's standalone search was deleted and the explorer mounted in its place. The diff is a clean kill: remove the hand-rolled input listener, add one component include. The same search field now drives the canvas, the results panel, and the plain alphabetical list below it, which stayed, because sometimes you just want the definition and the graph should not tax you for that.

Ten minutes later, at 1:53, the news section joined. Every published [news edition](/news) became a third kind of node on its own ring, with edges to the terms and factory areas it covers.

The part I did not have to build is the part doing the most work. This site already runs an auto-linker: any prose mention of a glossary term, on any page, becomes a real link at render time. A news edition that mentions context poisoning in passing is wired to that term without anyone authoring the connection. The graph compiles from those links. Publish a brief, and the map redraws itself around it.

## Why this is the argument, not a feature note

The concept post made a claim: graph structure earns its complexity when it exposes relationships worth owning, and it turns dangerous the moment the graph pretends to be the truth rather than a view of it.

This build is that claim at toy scale, which is exactly the scale where you can check it.

The relationships were worth owning because they already existed. Nobody sat down to author 283 nodes and their edges. The edges are the links the writing already made, harvested rather than declared. The graph added zero new facts to the site. It made existing facts navigable, and that alone was enough to beat the search box at its own job.

And the graph is structurally prevented from becoming a second truth store. It is compiled from the published Markdown the way a page is rendered from it. There is no edit surface on the graph itself. If the graph and a source document disagree, the document wins and the projection gets rebuilt. The public JSON behind the explorer carries a five-minute cache and no authority.

That is what I meant by graph engineering being real in a modest way. No framework was harmed. The name never came up. A derived index over documents, drawn honestly, turned out to be the best interface the site has.

## Where this argument is weak

The graph is one day old. Everything above describes a launch, not an operating history, and launches flatter their builders.

Links are a proxy for meaning, and a lossy one. A mention is not a typed relationship. The edge between a news brief and a glossary term says "these touched," not why. The concept post's taxonomy would call this a knowledge graph with exactly one relationship type, which is the least a knowledge graph can be and still deserve the name.

The counts will not stay small. A few hundred nodes render fine on a canvas. A few thousand will need culling, clustering, or a rethink, and I do not know which yet.

And there is a real risk that I like the map more than readers need it. The alphabetical list survived the redesign for a reason. If the analytics say everyone scrolls past the canvas to the list, the honest move is to demote the graph back to a demo, and I have written this paragraph partly so that future me has to argue with it.

## What shipped, as of August 4

Two hundred forty-nine glossary entries across nine categories. Twenty-one factory pages. Thirteen news editions since July 29, morning and evening most days. One graph over all of it: roughly 283 nodes, edges compiled fresh from the published content, explorable at [/factory/graph](/factory/graph) and doing the searching at [/glossary](/glossary).

The discourse can keep arguing about the name. The artifact does not care.

---

*Research and source trail for this area live in the [Orchestration, state, concurrency & recovery](/factory/orchestration-state) and [Context, memory, knowledge & skills](/factory/context-memory-skills) sections. If your team is moving toward autonomous software production, [Agency Intentional](https://agencyintentional.com/) works on the control, evidence, and operating boundaries that make it usable.*
