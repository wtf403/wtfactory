#!/usr/bin/env node
/**
 * factory verifier
 *
 * The independent Test-phase gate. The agent that wrote a pull request also
 * wrote its tests and its summary, so neither is evidence. This script runs the
 * test suite *as it existed before the pull request* (the hidden oracle)
 * against the pull request's code, in a clean worktree:
 *
 *   1. a fresh `git worktree` of the pull request head (no agent scratch files),
 *   2. every file under the test paths restored from the base commit, and test
 *      files that only exist in the pull request removed,
 *   3. the base `scripts` block of package.json restored (a pull request cannot
 *      pass by weakening the test command),
 *   4. `npm test`, with the observed output recorded.
 *
 * On top of the oracle it reports the acceptance criteria of the linked issue
 * (AC1..ACn from the issue body) against the pull request body, flags test
 * weakening (a test file that loses more assertions than it gains), and reuses
 * the repository policy review from board-sync.mjs.
 *
 * The verdict is posted as one sticky comment on the pull request (updated in
 * place, never duplicated) and the process exits non-zero when the oracle fails
 * or the policy is violated, so the check itself is the gate.
 *
 * Environment: GITHUB_REPOSITORY, GH_TOKEN (gh auth), and either a
 * pull_request event payload (GITHUB_EVENT_PATH) or PR_NUMBER.
 * FACTORY_VERIFY_TIMEOUT_MS caps the oracle run; FACTORY_VERIFY_ACCEPTANCE_GATE=0
 * makes the acceptance trace advisory instead of a gate.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { linkedNumbers, loadPolicyFromRef, mergeRiskFrom, policyReview } from './board-sync.mjs';

export const VERDICT_MARKER = '<!-- factory-verifier -->';

/** A path that belongs to the test harness (tests, fixtures, helpers). */
export function isTestFile(file) {
  const f = String(file || '').replace(/^\.\//, '');
  return /(^|\/)(test|tests|__tests__)\//.test(f) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(f);
}

/** Lowercase, collapsed, punctuation-free text for criterion matching. */
function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[`*_#>]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Acceptance criteria from an issue body: the checklist items of the
 * `Acceptance` section, or every checklist item when no such section exists.
 * A section ends at the next heading, so `## Acceptance` followed by
 * `### Notes` does not leak the notes checklist.
 */
export function parseAcceptanceCriteria(body) {
  const lines = String(body || '').split(/\r?\n/);
  const items = [];
  const push = (line) => {
    const m = /^\s*[-*]\s*\[( |x|X)\]\s*(.+?)\s*$/.exec(line);
    if (m) items.push({ text: m[2].replace(/\s+/g, ' ').trim(), checked: m[1].toLowerCase() === 'x' });
  };
  let inSection = false;
  let found = false;
  for (const line of lines) {
    const h = /^\s*#{1,6}\s+(.*)$/.exec(line);
    if (h) {
      inSection = /acceptance/i.test(h[1]);
      if (inSection) found = true;
      continue;
    }
    if (inSection) push(line);
  }
  if (!found) for (const line of lines) push(line);
  return items;
}

/** The line of `body` that matches `re`, or ''. */
function matchingLine(body, re) {
  for (const line of String(body || '').split(/\r?\n/)) if (re.test(line)) return line;
  return '';
}

/**
 * Map each criterion to how the pull request body accounts for it:
 * `verified` (referenced as done), `unverified` (explicitly not verified),
 * `referenced` (mentioned, no claim either way) or `missing` (not mentioned).
 * `AC<n>` or the first words of the criterion both count as a reference.
 */
export function acceptanceReport(criteria = [], prBody = '') {
  const body = String(prBody || '');
  const items = criteria.map((c, i) => {
    const index = i + 1;
    const acRe = new RegExp(`\\bAC[-_ ]?${index}\\b`, 'i');
    const text = normalizeText(c.text).slice(0, 60);
    const mentioned = acRe.test(body) || (text.length > 0 && normalizeText(body).includes(text));
    if (!mentioned) return { index, text: c.text, status: 'missing' };
    const line = matchingLine(body, acRe) || matchingLine(body, new RegExp(text.split(' ').slice(0, 5).join('\\s+')));
    if (/\b(?:unverified|not\s+verified|n\/a|not\s+covered)\b/i.test(line)) return { index, text: c.text, status: 'unverified' };
    if (/\[x\]|\bverified\b|✅|\bpass(?:ed)?\b/i.test(line)) return { index, text: c.text, status: 'verified' };
    return { index, text: c.text, status: 'referenced' };
  });
  return {
    criteria: items.map((i) => i.text),
    items,
    missing: items.filter((i) => i.status === 'missing'),
    unverified: items.filter((i) => i.status === 'unverified'),
    verified: items.filter((i) => i.status === 'verified'),
  };
}

/** Diff lines of one file patch, without the file headers. */
function diffLines(patch) {
  const out = [];
  for (const line of String(patch || '').split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    if (line.startsWith('+')) out.push({ op: '+', text: line.slice(1) });
    else if (line.startsWith('-')) out.push({ op: '-', text: line.slice(1) });
  }
  return out;
}

const CHECK_RE = /\b(?:assert|expect|test|it|describe)\s*[.(]/;
const NEW_TEST_RE = /^\s*(?:test|it)\s*\(/;

/**
 * What a pull request does to the test harness. `weakened` is a test file that
 * is deleted, whose diff is unavailable (fail closed), or that removes more
 * assertion/test lines than it adds. `codeFiles` is the source it touches, so a
 * code change with no test change can be flagged.
 */
export function testFileDiff(files = []) {
  const testFiles = [];
  const weakened = [];
  let addedTests = 0;
  const codeFiles = [];
  for (const f of files) {
    const filename = f.filename || '';
    const patch = String(f.patch || '');
    if (!isTestFile(filename)) {
      if (/\.(?:mjs|cjs|js|jsx|ts|tsx|py|go|rb|rs|java|sh)$/.test(filename)) codeFiles.push(filename);
      continue;
    }
    const lines = diffLines(patch);
    const addedChecks = lines.filter((l) => l.op === '+' && CHECK_RE.test(l.text)).length;
    const removedChecks = lines.filter((l) => l.op === '-' && CHECK_RE.test(l.text)).length;
    addedTests += lines.filter((l) => l.op === '+' && NEW_TEST_RE.test(l.text)).length;
    const entry = {
      file: filename,
      status: f.status || 'modified',
      added: lines.filter((l) => l.op === '+').length,
      removed: lines.filter((l) => l.op === '-').length,
      addedChecks,
      removedChecks,
    };
    testFiles.push(entry);
    if (entry.status === 'removed') weakened.push({ ...entry, reason: 'test file deleted' });
    else if (!patch && entry.status !== 'added') weakened.push({ ...entry, reason: 'diff unavailable' });
    else if (removedChecks > addedChecks) weakened.push({ ...entry, reason: `-${removedChecks} checks +${addedChecks}` });
  }
  return { testFiles, weakened, addedTests, codeFiles };
}

/**
 * Files the oracle must restore and remove, given the base and head trees.
 * Restore every base file that belongs to the test harness (a helper can weaken
 * a test just as easily as the test itself); remove test files that only the
 * pull request has, so the oracle runs the old suite, not the new one.
 * `isTestFile` decides by default, so `test/`, `tests/`, `__tests__/` and
 * co-located `*.test.js` layouts all work; `testPaths` adds extra directories.
 */
export function oraclePlan({ base = [], head = [], testPaths } = {}) {
  const inPaths = (p) => (testPaths ?? []).some((t) => {
    const clean = String(t).replace(/\/$/, '');
    return p === clean || p.startsWith(`${clean}/`);
  });
  const isHarness = (p) => isTestFile(p) || inPaths(p);
  const baseSet = new Set(base.filter(isHarness));
  const headSet = new Set(head.filter(isHarness));
  return {
    restore: [...baseSet].sort(),
    remove: [...headSet].filter((p) => !baseSet.has(p)).sort(),
  };
}

/** Run git, throwing its stderr on failure. */
export function gitRun(args, { cwd = '.' } = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${(r.stderr || r.stdout || 'failed').trim().slice(0, 2000)}`);
  return r.stdout;
}

/**
 * Build the oracle workspace: a detached worktree of `head`, with the base test
 * tree and the base package.json scripts, and the checkout's node_modules
 * linked so it runs offline. Returns what it restored.
 */
export function prepareOracle({ repo = '.', base, head = 'HEAD', dir, testPaths, git = gitRun, log = () => {} }) {
  if (!base) throw new Error('the base commit is required');
  if (!dir) throw new Error('a workspace directory is required');
  git(['worktree', 'add', '--detach', dir, head], { cwd: repo });
  const tree = (ref) => git(['ls-tree', '-r', '--name-only', ref], { cwd: repo }).split('\n').filter(Boolean);
  const plan = oraclePlan({ base: tree(base), head: tree(head), testPaths });
  for (const path of plan.remove) rmSync(join(dir, path), { force: true });
  for (const path of plan.restore) {
    const content = git(['show', `${base}:${path}`], { cwd: repo });
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }

  // The harness is pinned to the base commit: dependencies stay the pull
  // request's, but the commands that decide pass/fail are the old ones.
  let scripts = null;
  try {
    scripts = JSON.parse(git(['show', `${base}:package.json`], { cwd: repo })).scripts || null;
  } catch {
    scripts = null;
  }
  const pkgPath = join(dir, 'package.json');
  if (scripts && existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    pkg.scripts = scripts;
    writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
  }

  const modules = join(resolve(repo), 'node_modules');
  if (existsSync(modules) && !existsSync(join(dir, 'node_modules'))) {
    try {
      symlinkSync(modules, join(dir, 'node_modules'), 'dir');
    } catch (e) {
      log(`node_modules could not be linked (${e.message}): the oracle may fail to resolve dependencies`);
    }
  }
  return { dir, restored: plan.restore.length, removed: plan.remove, scripts };
}

/** Remove the oracle worktree, keeping a cleanup failure non-fatal. */
export function cleanupOracle({ repo = '.', dir, git = gitRun }) {
  if (!dir) return;
  try {
    git(['worktree', 'remove', '--force', dir], { cwd: repo });
  } catch {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Run the oracle command in the workspace and keep a bounded output tail. */
export function runOracle({ dir, command = 'npm test', timeoutMs = 600000, env = {} } = {}) {
  const childEnv = { ...process.env, ...env };
  // node --test skips every file when NODE_TEST_CONTEXT is inherited from an
  // outer test runner, which would turn the oracle into a green no-op. The
  // oracle is always a fresh run.
  delete childEnv.NODE_TEST_CONTEXT;
  const r = spawnSync(command, {
    shell: true,
    cwd: dir,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 32 * 1024 * 1024,
    env: childEnv,
  });
  const timedOut = r.error && r.error.code === 'ETIMEDOUT';
  const raw = `${r.stdout || ''}${r.stderr || ''}`;
  return {
    command,
    status: timedOut ? 124 : r.status ?? 1,
    timedOut: Boolean(timedOut),
    output: raw.length > 8000 ? `…\n${raw.slice(-8000)}` : raw,
  };
}

/**
 * The verdict. The oracle and the repository policy are hard gates; test
 * weakening and an oracle failure are too, unless the pull request body carries
 * a `test-removal: <reason>` / `oracle-exception: <reason>` line. Acceptance
 * trace is a gate only when the issue has criteria and the pull request
 * references none of them.
 */
export function verdict({ oracle, testDiff, acceptance, policy, body = '', acceptanceGate = true } = {}) {
  const failures = [];
  const warnings = [];
  const escape = (name) => new RegExp(`^\\s*${name}\\s*:\\s*(\\S.*)$`, 'im').exec(String(body || ''))?.[1] || '';
  const testRemovalReason = escape('test-removal');
  const oracleException = escape('oracle-exception');
  if (!oracle) failures.push('the hidden oracle did not run');
  else if (oracle.status !== 0) {
    const msg = `hidden oracle: the test suite as it existed before this PR fails against it (${oracle.timedOut ? 'timed out' : `exit ${oracle.status}`})`;
    (oracleException ? warnings : failures).push(
      oracleException
        ? `${msg} [accepted: ${oracleException}]`
        : `${msg} [escape hatch: an "oracle-exception: <reason>" line in the PR body]`,
    );
  }
  if (testDiff?.weakened?.length) {
    const detail = testDiff.weakened.map((w) => `${w.file} (${w.reason || 'weakened'})`).join(', ');
    (testRemovalReason ? warnings : failures).push(`tests weakened: ${detail}${testRemovalReason ? ` [accepted: ${testRemovalReason}]` : ' [escape hatch: a "test-removal: <reason>" line in the PR body]'}`);
  }
  if (policy?.required) failures.push(`repository policy: ${policy.reasons.join('; ')}`);
  if (testDiff && testDiff.codeFiles.length && !testDiff.testFiles.length) {
    warnings.push(`code changed without a test change: ${testDiff.codeFiles.slice(0, 5).join(', ')}`);
  }
  if (acceptance?.criteria?.length) {
    if (acceptance.missing.length) warnings.push(`acceptance not referenced: ${acceptance.missing.map((i) => `AC${i.index}`).join(', ')}`);
    if (acceptance.unverified.length) warnings.push(`acceptance marked unverified: ${acceptance.unverified.map((i) => `AC${i.index}`).join(', ')}`);
    if (acceptanceGate && acceptance.missing.length === acceptance.criteria.length) {
      failures.push('no acceptance criterion of the linked issue is referenced in the pull request body');
    }
  }
  return { pass: failures.length === 0, failures, warnings };
}

const short = (sha) => String(sha || '').slice(0, 12);

/** The sticky comment: verdict, the real command output, and the AC table. */
export function renderArtifact({ pr = {}, oracle, testDiff, acceptance, policy, verdict: v, generatedAt = new Date().toISOString() } = {}) {
  const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
  const rows = [];
  if (oracle) rows.push(`| hidden oracle (\`${esc(oracle.command)}\`) | ${oracle.status === 0 ? 'PASS' : `FAIL (exit ${oracle.status})`} |`);
  if (testDiff) {
    rows.push(`| test changes | ${testDiff.testFiles.length ? `${testDiff.testFiles.length} file(s), +${testDiff.addedTests} test(s)${testDiff.weakened.length ? `, **weakened: ${testDiff.weakened.length}**` : ''}` : 'none'} |`);
  }
  if (policy) rows.push(`| repository policy | ${policy.required ? `REVIEW: ${esc(policy.reasons.join('; '))}` : 'within boundaries'} |`);
  if (acceptance?.criteria?.length) {
    const done = acceptance.items.filter((i) => i.status === 'verified').length;
    rows.push(`| acceptance | ${done}/${acceptance.items.length} verified, ${acceptance.unverified.length} unverified, ${acceptance.missing.length} missing |`);
  }
  const lines = [
    VERDICT_MARKER,
    `## Independent verification: ${v.pass ? 'PASS' : 'FAIL'}`,
    '',
    `_#${pr.number ?? '?'} · base \`${short(pr.baseSha)}\` → head \`${short(pr.headSha)}\` · ${generatedAt}_`,
    '',
    '| check | result |',
    '|---|---|',
    ...rows,
  ];
  if (v.failures.length) lines.push('', '**Failures**', ...v.failures.map((f) => `- ${f}`));
  if (v.warnings.length) lines.push('', '**Warnings**', ...v.warnings.map((w) => `- ${w}`));
  if (acceptance?.items?.length) {
    lines.push('', '### Acceptance criteria', '', '| # | criterion | status |', '|---|---|---|');
    for (const item of acceptance.items) lines.push(`| AC${item.index} | ${esc(item.text).slice(0, 200)} | ${item.status} |`);
  }
  if (oracle) {
    lines.push(
      '',
      '<details><summary>oracle output (tail)</summary>',
      '',
      '```',
      String(oracle.output || '(no output)').replace(/```/g, '`\u200b``'),
      '```',
      '',
      '</details>',
    );
  }
  return lines.join('\n');
}

/** gh with JSON output; `input` feeds `--input -` mutations. */
export function ghJson(args, { input } = {}) {
  const r = spawnSync('gh', args, { encoding: 'utf8', input, maxBuffer: 32 * 1024 * 1024 });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || 'gh failed').trim().slice(0, 2000));
  return JSON.parse(r.stdout || 'null');
}

/** Every page of a `gh api --paginate --slurp` call, flattened. */
function pages(run, path) {
  const out = run(['api', path, '--paginate', '--slurp']);
  return (Array.isArray(out) ? out.flat() : []).filter(Boolean);
}

/** Pull request fields from a webhook payload. */
export function prInfoFromPayload(payload = {}) {
  const pr = payload.pull_request || {};
  return {
    number: Number(pr.number) || null,
    title: pr.title || '',
    body: pr.body ?? '',
    baseSha: pr.base?.sha || '',
    headSha: pr.head?.sha || '',
    additions: Number(pr.additions) || 0,
    deletions: Number(pr.deletions) || 0,
    url: pr.html_url || '',
  };
}

/** The pull request under test: from the event payload, else PR_NUMBER + gh. */
export function loadPr({ env = process.env, run = ghJson } = {}) {
  const repo = env.GITHUB_REPOSITORY;
  if (!repo) throw new Error('GITHUB_REPOSITORY is required');
  let info = {};
  if (env.GITHUB_EVENT_PATH && existsSync(env.GITHUB_EVENT_PATH)) {
    info = prInfoFromPayload(JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')));
  }
  const number = Number(env.PR_NUMBER) || info.number;
  if (!number) throw new Error('no pull request: run from a pull_request event or set PR_NUMBER');
  if (!info.baseSha) {
    const pr = run(['api', `repos/${repo}/pulls/${number}`]);
    info = {
      number,
      title: pr.title || info.title,
      body: pr.body ?? info.body,
      baseSha: pr.base?.sha || '',
      headSha: pr.head?.sha || '',
      additions: Number(pr.additions) || 0,
      deletions: Number(pr.deletions) || 0,
      url: pr.html_url || info.url,
    };
  }
  return { repo, ...info, number };
}

/** Changed files of a pull request, with their patches. */
export function listPrFiles(repo, number, run = ghJson) {
  return pages(run, `repos/${repo}/pulls/${number}/files`).map((f) => ({
    filename: f.filename,
    status: f.status,
    additions: f.additions,
    deletions: f.deletions,
    patch: f.patch || '',
  }));
}

/** The issue a pull request claims to close, or null. */
export function linkedIssue({ repo, title, body }, run = ghJson) {
  const numbers = linkedNumbers({ title, body });
  if (!numbers.length) return null;
  const issue = run(['api', `repos/${repo}/issues/${numbers[0]}`]);
  return issue && issue.number ? { number: issue.number, title: issue.title || '', body: issue.body || '' } : null;
}

/** Create or update the one verifier comment on the pull request. */
export function upsertComment({ repo, number, body, run = ghJson }) {
  const existing = pages(run, `repos/${repo}/issues/${number}/comments`).find((c) => String(c.body || '').includes(VERDICT_MARKER));
  if (existing) {
    run(['api', '-X', 'PATCH', `repos/${repo}/issues/comments/${existing.id}`, '--input', '-'], { input: JSON.stringify({ body }) });
    return existing.id;
  }
  const created = run(['api', '-X', 'POST', `repos/${repo}/issues/${number}/comments`, '--input', '-'], { input: JSON.stringify({ body }) });
  return created?.id ?? null;
}

/**
 * One verification pass. Everything external is injectable so the whole flow
 * is testable without GitHub.
 */
export function main({
  env = process.env,
  run = ghJson,
  git = gitRun,
  oracleRun = runOracle,
  log = (m) => console.log(m),
  repoPath = '.',
} = {}) {
  const pr = loadPr({ env, run });
  const files = listPrFiles(pr.repo, pr.number, run);
  const issue = linkedIssue(pr, run);
  const acceptance = acceptanceReport(parseAcceptanceCriteria(issue?.body || ''), pr.body);
  const testDiff = testFileDiff(files);
  const policy = policyReview({
    // From the base commit, never the pull request checkout: a PR editing the
    // policy must still be judged by the rules it inherited.
    policy: loadPolicyFromRef(pr.baseSha, { root: repoPath, git }),
    changedLines: pr.additions + pr.deletions,
    files: files.map((f) => f.filename),
    mergeRisk: mergeRiskFrom(pr.body),
  });

  const dir = mkdtempSync(join(tmpdir(), 'factory-verify-'));
  let oracle;
  try {
    prepareOracle({ repo: repoPath, base: pr.baseSha, head: 'HEAD', dir, git, log });
    oracle = oracleRun({ dir, timeoutMs: Number(env.FACTORY_VERIFY_TIMEOUT_MS) || undefined });
  } finally {
    cleanupOracle({ repo: repoPath, dir, git });
  }

  const v = verdict({ oracle, testDiff, acceptance, policy, body: pr.body, acceptanceGate: env.FACTORY_VERIFY_ACCEPTANCE_GATE !== '0' });
  const artifact = renderArtifact({ pr, oracle, testDiff, acceptance, policy, verdict: v });
  log(artifact);
  try {
    upsertComment({ repo: pr.repo, number: pr.number, body: artifact, run });
  } catch (e) {
    log(`could not post the verdict comment: ${e.message}`);
  }
  return { pr, issue, oracle, testDiff, acceptance, policy, verdict: v, artifact };
}

const invokedDirectly = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop());
if (invokedDirectly) {
  try {
    process.exit(main().verdict.pass ? 0 : 1);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
