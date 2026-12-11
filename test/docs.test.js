import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// D16: nothing validated the docs against the corpus, so a stale count or a
// dead link could rot silently. The corpus is vendored and read-only; this test
// is the guard that keeps the bridge documents honest.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CORPUS = join(ROOT, 'docs', 'darkfactory');
const readJson = (rel) => JSON.parse(readFileSync(join(CORPUS, rel), 'utf8'));
const readText = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const mdFiles = (dir) => readdirSync(join(CORPUS, dir)).filter((f) => f.endsWith('.md') && f !== 'INDEX.md');

const manifest = readJson('manifest.json').collections;
const stats = readJson('stats.json').collections;
const glossary = readJson('glossary.json');
const graph = readJson('graph.json');
const stories = readJson('news/stories.json');

const actual = {
  news: mdFiles('news').length,
  blog: mdFiles('blog').length,
  factory: mdFiles('factory').length,
  terms: glossary.term_count,
  nodes: graph.nodes.length,
  edges: graph.edges.length,
  stories: stories.stories.length,
  threadWatches: stories.thread_watches.length,
};

/** Every "<number> <unit>" claim in a document, as numbers. */
function claims(text, pattern) {
  const out = [];
  for (const m of text.matchAll(pattern)) out.push(Number(m[1].replace(/,/g, '')));
  return out;
}

const CLAIMS = [
  ['news editions', /([0-9][0-9,]*)[\s-]+(?:daily\s+)?news(?:letter)?\s+editions/gi, actual.news],
  ['stories', /([0-9][0-9,]*)\s+(?:structured\s+)?stories/gi, actual.stories],
  ['thread watches', /([0-9][0-9,]*)\s+thread\s+watches/gi, actual.threadWatches],
  ['subsystems', /([0-9][0-9,]*)\s+(?:factory\s+atlas\s+)?subsystems/gi, actual.factory],
  ['essays', /([0-9][0-9,]*)\s+(?:core\s+)?(?:research\s+)?(?:blog\s+)?essays/gi, actual.blog],
  ['glossary terms', /([0-9][0-9,]*)\s+(?:glossary\s+)?terms/gi, actual.terms],
  ['graph nodes', /([0-9][0-9,]*)[\s-]+nodes?/gi, actual.nodes],
  ['graph edges', /([0-9][0-9,]*)[\s-]+edges?/gi, actual.edges],
];

test('the corpus manifest, stats and files agree (regression: D16)', () => {
  assert.equal(actual.news, manifest.news.count);
  assert.equal(actual.blog, manifest.blog.count);
  assert.equal(actual.factory, manifest.factory.count);
  assert.equal(actual.terms, manifest.glossary.count);
  assert.equal(actual.nodes, manifest.graph.node_count);
  assert.equal(actual.edges, manifest.graph.edge_count);
  assert.equal(actual.stories, manifest.stories.count);
  assert.equal(actual.threadWatches, manifest.thread_watches.count);
  assert.deepEqual(stats, manifest, 'stats.json and manifest.json describe the same corpus');
  assert.equal(glossary.terms.length, glossary.term_count, 'term_count matches the terms array');
  assert.equal(stories.story_count, stories.stories.length);
  assert.equal(stories.thread_watch_count, stories.thread_watches.length);
});

test('every count claimed in docs/README.md and docs/ANALYSIS.md matches the corpus (regression: D16)', () => {
  for (const doc of ['docs/README.md', 'docs/ANALYSIS.md']) {
    const text = readText(doc);
    for (const [label, pattern, expected] of CLAIMS) {
      const found = claims(text, pattern);
      assert.ok(found.length > 0, `${doc} should still state the ${label} count`);
      for (const n of found) assert.equal(n, expected, `${doc}: ${label} claim ${n} != corpus ${expected}`);
    }
  }
});

test('every relative link in the bridge docs and corpus indexes resolves (regression: D16)', () => {
  const docs = [
    'docs/README.md',
    'docs/ANALYSIS.md',
    'docs/darkfactory/factory/INDEX.md',
    'docs/darkfactory/blog/INDEX.md',
    'docs/darkfactory/news/INDEX.md',
    'docs/darkfactory/glossary.md',
  ];
  for (const doc of docs) {
    const text = readText(doc);
    const base = dirname(join(ROOT, doc));
    const broken = [];
    for (const m of text.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const target = m[1].replace(/^<|>$/g, '').split('#')[0];
      if (!target || /^(?:https?|mailto|tel):/i.test(target)) continue;
      if (!existsSync(resolve(base, target))) broken.push(target);
    }
    assert.deepEqual(broken, [], `${doc} has dead relative links`);
  }
});
