#!/usr/bin/env node
/**
 * factory board sync
 *
 * Delivery events -> board Status transitions.
 *
 * The session controller decides *whether* to run a session; this script only
 * records the outcome of a delivery on the board, so an item does not sit in
 * `Review` forever after it merged:
 *
 *   pull request opened / reopened / updated -> Test
 *   pull request ready for review           -> Review
 *   pull request merged, or issue closed     -> Completed
 *   a check run on a pull request           -> CI Status (Status untouched)
 *
 * The sync only moves forward, and it never overwrites a human decision: an
 * item labeled `blocked` or parked in `Analytics` (triage) is left alone, an
 * unknown Status is not guessed at, and `Completed` is terminal.
 *
 * Input is the standard GitHub event payload ($GITHUB_EVENT_PATH); no event
 * field is passed as an env var, so a multi-line PR body cannot break a run.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const STATUSES = ['TODO', 'Analytics', 'InProgress', 'Test', 'Review', 'Completed'];
export const STATUS_RANK = Object.fromEntries(STATUSES.map((s, i) => [s, i]));

/**
 * Was this module started as a program, or imported by another one?
 *
 * Compare the resolved filesystem paths, not string suffixes: `argv[1]` is a
 * native path (backslashes on Windows, which an `import.meta.url` suffix match
 * never contains) and two different files can share a basename.
 */
export function isDirectInvocation(argv1, moduleUrl) {
  if (!argv1) return false;
  let modulePath;
  try {
    modulePath = fileURLToPath(moduleUrl);
  } catch {
    return false;
  }
  // Resolve symlinks too: Node loads a module by its real path, so on macOS
  // `/var/...` (argv) and `/private/var/...` (import.meta.url) are one file.
  const canonical = (p) => {
    try { return realpathSync(p); } catch { return resolve(p); }
  };
  return canonical(modulePath) === canonical(argv1);
}
/** Statuses a human sets deliberately; the sync never overwrites them. */
export const HUMAN_STATUSES = ['Analytics'];
export const CLOSING_KEYWORDS = ['close', 'closes', 'closed', 'fix', 'fixes', 'fixed', 'resolve', 'resolves', 'resolved'];

/**
 * Canonical board Status for a raw value (the board is human-edited, so
 * `in progress`, `In Progress` and `INPROGRESS` all mean `InProgress`).
 * An unrecognized value is returned trimmed, never coerced.
 */
export function normalizeStatus(value) {
  const raw = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';
  const key = raw.toLowerCase().replace(/[\s_-]+/g, '');
  return STATUSES.find((s) => s.toLowerCase() === key) || raw;
}

/** The Status a delivery event implies, or null when it implies none. */
export function targetStatus({ event, action, merged } = {}) {
  if (event === 'issues' && action === 'closed') return 'Completed';
  if (event !== 'pull_request') return null;
  if (action === 'closed') return merged ? 'Completed' : null;
  if (action === 'ready_for_review') return 'Review';
  if (action === 'opened' || action === 'reopened' || action === 'synchronize') return 'Test';
  return null;
}

/**
 * CI Status value for a check-run conclusion (null: leave the field alone).
 * The values are the board's `CI Status` options (lib/board.js), not free text:
 * the field is a single select, so a value outside the option list cannot be
 * written at all.
 */
export function ciStatus(conclusion) {
  if (conclusion === 'success') return 'passed';
  if (conclusion === 'failure' || conclusion === 'timed_out' || conclusion === 'startup_failure') return 'failed';
  return null;
}

/** Merge-risk grades; the board's `Merge Risk` options (lib/board.js). */
export const MERGE_RISKS = ['Low', 'Medium', 'High'];

/**
 * Merge-risk grade from a pull request body ("Merge risk: High",
 * "**Merge-Risk Score:** medium"). Only a labeled line counts: prose that
 * merely mentions risk is not a grade. Returns null when unlabeled/unknown.
 */
export function mergeRiskFrom(body) {
  const m = /^[\s>*_~-]*merge[\s_-]*risk(?:\s*score)?[\s*_~]*[:=-][\s*_~]*[*_~]*\s*(low|medium|high)\b/im.exec(String(body || ''));
  if (!m) return null;
  const v = m[1].toLowerCase();
  return MERGE_RISKS.find((r) => r.toLowerCase() === v) || null;
}

/**
 * Repository policy (`.github/factory-policy.yml`): the auto-approval
 * boundaries for delivery pull requests. The defaults are autonomy-first (a
 * dark factory merges everything it can verify); a repo tightens them.
 *
 *   auto_approve:
 *     max_merge_risk: Medium     # Low | Medium | High
 *     max_changed_lines: 400
 *   protected_paths:             # always human review
 *     - lib/auth/
 *     - database/migrations/
 */
export const DEFAULT_POLICY = { maxMergeRisk: 'High', maxChangedLines: 1500, protectedPaths: [] };

const RISK_RANK = { Low: 0, Medium: 1, High: 2 };

function unquote(value) {
  const v = String(value ?? '').trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1);
  return v;
}

/**
 * Items of a YAML flow sequence (`[lib/auth/, "database/migrations/"]`), or
 * null when the value is not a well-formed flow sequence. This form is valid
 * YAML and reads naturally for a short list, so it must not be dropped: an
 * ignored `protected_paths` list silently widens the only human-review gate.
 * Quotes are stripped and a comma inside quotes does not split an item; an
 * unbalanced quote makes the list unreadable instead of silently partial.
 */
export function flowSequence(value) {
  const v = String(value ?? '').trim();
  if (!v.startsWith('[') || !v.endsWith(']')) return null;
  const items = [];
  let buf = '';
  let quote = '';
  for (const ch of v.slice(1, -1)) {
    if (quote) {
      if (ch === quote) quote = '';
      else buf += ch;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === ',') {
      if (buf.trim()) items.push(buf.trim());
      buf = '';
      continue;
    }
    buf += ch;
  }
  if (quote) return null;
  if (buf.trim()) items.push(buf.trim());
  return items;
}

const POLICY_VALUE_KEYS = ['max_merge_risk', 'max_changed_lines'];

/**
 * Parse the small YAML subset the policy uses (one nested map, string lists,
 * and their `[...]`/`{}` flow forms).
 *
 * Fail closed: a recognized setting whose value cannot be read marks the policy
 * `unreadable` (policyReview then holds the pull request for a human) instead of
 * silently keeping the permissive default, which would widen the gate the file
 * exists to tighten. Unknown keys are still ignored, and `version` is metadata.
 */
export function parsePolicy(text) {
  const out = { ...DEFAULT_POLICY, protectedPaths: [] };
  const fail = (msg) => { out.unreadable = out.unreadable ? `${out.unreadable}; ${msg}` : msg; };
  let section = '';
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/(^|\s)#.*$/, '').trimEnd();
    if (!line.trim()) continue;
    const item = /^\s*-\s*(.+)$/.exec(line);
    if (item) {
      if (section === 'protected_paths') {
        const v = unquote(item[1]);
        if (v) out.protectedPaths.push(v);
      }
      continue;
    }
    const kv = /^(\s*)([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(line);
    if (!kv) {
      // `max_changed_lines 40` (no colon) is a typo nobody would notice: the
      // boundary it meant to set would silently not exist.
      if (/^\s*(?:auto[-_]?approve|max[-_]?merge[-_]?risk|max[-_]?changed[-_]?lines|protected[-_]?paths)\b/i.test(line)) {
        fail(`unparsable policy line ${JSON.stringify(line.trim().slice(0, 80))}`);
      }
      continue;
    }
    const [, indent, key, restRaw] = kv;
    const keyNorm = key.toLowerCase().replace(/-/g, '_');
    const rest = unquote(restRaw);
    if (!rest) {
      if (POLICY_VALUE_KEYS.includes(keyNorm)) { fail(`${keyNorm} has no value`); continue; }
      section = indent === '' ? keyNorm : section;
      continue;
    }
    section = '';
    if (keyNorm === 'max_merge_risk') {
      const grade = MERGE_RISKS.find((r) => r.toLowerCase() === rest.toLowerCase());
      if (grade) out.maxMergeRisk = grade;
      else fail(`max_merge_risk ${JSON.stringify(rest)} is not ${MERGE_RISKS.join('/')}`);
    } else if (keyNorm === 'max_changed_lines') {
      const n = Number(rest);
      if (Number.isInteger(n) && n >= 0) out.maxChangedLines = n;
      else fail(`max_changed_lines ${JSON.stringify(rest)} is not a non-negative integer`);
    } else if (keyNorm === 'protected_paths') {
      const list = flowSequence(rest);
      if (list) out.protectedPaths = list;
      else fail(`protected_paths must be a list of paths (block items or [a, b]), not ${JSON.stringify(rest)}`);
    } else if (keyNorm === 'auto_approve') {
      // `auto_approve: {max_changed_lines: 5}` is a YAML map this parser does
      // not read; ignoring it would silently keep the wider defaults.
      fail(`auto_approve must be a block mapping, not ${JSON.stringify(rest)}`);
    }
  }
  return out;
}

/** Load the policy from a repo root, or the defaults when the file is absent. */
export function loadPolicy(root = '.') {
  const path = `${String(root).replace(/\/$/, '')}/.github/factory-policy.yml`;
  return existsSync(path) ? parsePolicy(readFileSync(path, 'utf8')) : { ...DEFAULT_POLICY, protectedPaths: [] };
}

/** Run git and return stdout, throwing stderr on failure. */
export function gitText(args, { cwd = '.' } = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${(r.stderr || r.stdout || 'failed').trim().slice(0, 2000)}`);
  return r.stdout;
}

/**
 * Load the policy as of a git ref (the pull request's base commit), so a pull
 * request can never widen the gate that judges it by editing the policy file.
 * A file absent at that ref means the defaults; a ref that cannot be read at
 * all is marked `unreadable` and policyReview fails closed on it.
 */
export function loadPolicyFromRef(ref, { root = '.', git = gitText } = {}) {
  if (!ref) return loadPolicy(root);
  try {
    return parsePolicy(git(['show', `${ref}:.github/factory-policy.yml`], { cwd: root }));
  } catch (e) {
    const msg = String(e?.message || e);
    if (/does not exist|exists on disk, but not in/i.test(msg)) return { ...DEFAULT_POLICY, protectedPaths: [] };
    return { ...DEFAULT_POLICY, protectedPaths: [], unreadable: `the policy at ${String(ref).slice(0, 12)} could not be read: ${msg.slice(0, 200)}` };
  }
}

/** Does a changed file match a protected path (exact, directory prefix, or glob)? */
export function matchesPath(file, pattern) {
  const f = String(file || '').replace(/^\.\//, '');
  const p = String(pattern || '').replace(/^\.\//, '');
  if (!f || !p) return false;
  if (p.endsWith('/')) return f.startsWith(p) || f === p.slice(0, -1);
  if (!p.includes('*')) return f === p || f.startsWith(`${p}/`);
  const re = new RegExp(`^${p
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '\u0000')
    .replace(/\*\*/g, '\u0001')
    .replace(/\*/g, '\u0002')
    .replace(/\u0000/g, '(?:.*/)?')
    .replace(/\u0001/g, '.*')
    .replace(/\u0002/g, '[^/]*')}$`);
  return re.test(f);
}

/**
 * Whether a delivery pull request falls outside the auto-approval boundaries.
 * `filesError` fails closed: if the changed files cannot be read, a protected
 * path cannot be ruled out, so the PR is not moved to Test.
 */
export function policyReview({ policy = DEFAULT_POLICY, changedLines = 0, files = [], mergeRisk, filesError } = {}) {
  const reasons = [];
  if (policy.unreadable) reasons.push(policy.unreadable);
  if (mergeRisk && RISK_RANK[mergeRisk] > RISK_RANK[policy.maxMergeRisk]) {
    reasons.push(`merge risk ${mergeRisk} exceeds ${policy.maxMergeRisk}`);
  }
  if (policy.maxChangedLines && changedLines > policy.maxChangedLines) {
    reasons.push(`${changedLines} changed lines exceeds ${policy.maxChangedLines}`);
  }
  const hit = new Set();
  for (const file of files) {
    for (const pattern of policy.protectedPaths) {
      if (matchesPath(file, pattern) && !hit.has(file)) { hit.add(file); reasons.push(`protected path ${file}`); }
    }
  }
  if (filesError) reasons.push(`changed files could not be read: ${filesError}`);
  return { required: reasons.length > 0, reasons };
}

/** Changed file names of a pull request, one per line. */
export function listChangedFiles(repo, number, run = ghText) {
  const out = run(['api', `repos/${repo}/pulls/${number}/files`, '--paginate', '--jq', '.[].filename']);
  return String(out || '').split('\n').map((s) => s.trim()).filter(Boolean);
}

/** Issue numbers a pull request claims to close ("Closes #12", "Fixes: #7"). */
export function linkedNumbers({ title = '', body = '' } = {}) {
  const text = `${title}\n${body}`;
  const re = new RegExp(`\\b(?:${CLOSING_KEYWORDS.join('|')})\\b:?\\s+#([0-9]+)`, 'gi');
  const out = [];
  for (const m of text.matchAll(re)) out.push(Number(m[1]));
  return [...new Set(out)];
}

/** Pull request number embedded in a PR URL, or null. */
export function prNumberFromUrl(url) {
  const m = /\/pull\/([0-9]+)/.exec(String(url || ''));
  return m ? Number(m[1]) : null;
}

/**
 * The board item a pull request belongs to, in order of trust:
 *   1. the `PR` telemetry the controller wrote on dispatch (exact PR match),
 *   2. an issue the PR body/title says it closes,
 *   3. the item whose number equals the PR number (PRs tracked as items).
 */
export function prItemNumber(items = [], { prNumber, title, body } = {}) {
  const n = Number(prNumber) || null;
  if (n) {
    const byTelemetry = items.find((i) => prNumberFromUrl(i.pr) === n);
    if (byTelemetry) return byTelemetry.number;
  }
  for (const linked of linkedNumbers({ title, body })) {
    const hit = items.find((i) => i.number === linked);
    if (hit) return hit.number;
  }
  if (n) {
    const same = items.find((i) => i.number === n);
    if (same) return same.number;
  }
  return null;
}

/**
 * The field updates one event implies for one board item, plus the reasons a
 * move was refused (logged, never silent). A pull request outside the
 * repository policy's auto-approval boundaries goes to `Review` instead of
 * `Test`, with the reason recorded in `Blocker Reason`.
 */
export function planSync({ item, event, action, merged, conclusion, runEvent, mergeRisk, policy, files = [], changedLines = 0, filesError } = {}) {
  const current = normalizeStatus(item?.status || '');
  const blocked = Boolean(item?.blocked);
  const updates = [];
  const notes = [];

  // CI Status belongs to check runs that ran for a pull request.
  if (event === 'workflow_run' && (!runEvent || runEvent === 'pull_request')) {
    const next = ciStatus(conclusion);
    if (next && next !== item?.ciStatus) updates.push({ field: 'CI Status', value: next });
  }

  // Merge Risk is the grade the delivery prompt put in the PR body: only a
  // pull-request event carries one, and an unchanged grade is not rewritten.
  if (event === 'pull_request' && mergeRisk && item?.mergeRisk !== mergeRisk) {
    updates.push({ field: 'Merge Risk', value: mergeRisk });
  }

  let target = targetStatus({ event, action, merged });
  if (event === 'pull_request' && target === 'Test') {
    const review = policyReview({ policy, changedLines, files, mergeRisk, filesError });
    if (review.required) {
      target = 'Review';
      const reason = `policy: human review required (${review.reasons.join('; ')})`;
      notes.push(reason);
      if (current !== 'Completed' && item?.blockerReason !== reason) updates.push({ field: 'Blocker Reason', value: reason });
    } else if (current !== 'Completed' && String(item?.blockerReason || '').startsWith('policy:')) {
      updates.push({ field: 'Blocker Reason', value: '' });
    }
  }

  if (target) {
    const curRank = STATUS_RANK[current];
    if (blocked) notes.push(`labeled blocked: keeping ${current || 'unset'}`);
    else if (current === 'Completed') notes.push('Completed is terminal');
    else if (HUMAN_STATUSES.includes(current)) notes.push(`human triage status ${current}: not overwritten`);
    else if (current && curRank === undefined) notes.push(`unknown status ${current}: not overwritten`);
    else if (current && STATUS_RANK[target] <= curRank) notes.push(`no backward move: ${current} -> ${target}`);
    else updates.push({ field: 'Status', value: target });
  }
  return { updates, notes };
}

/** Everything the script needs from a GitHub event payload. */
export function eventInfo(payload = {}, eventName = '') {
  const event = eventName || payload.event_name || '';
  const action = String(payload.action || '');
  const pr = payload.pull_request || {};
  const issue = payload.issue || {};
  const run = payload.workflow_run || {};
  const runPr = Array.isArray(run.pull_requests) && run.pull_requests[0] ? run.pull_requests[0] : {};
  return {
    event,
    action,
    merged: Boolean(pr.merged),
    conclusion: run.conclusion || '',
    runEvent: run.event || '',
    prNumber: Number(pr.number || runPr.number) || null,
    baseSha: pr.base?.sha || '',
    prUrl: pr.html_url || (runPr.url ? String(runPr.url).replace(/\/pulls\/([0-9]+)$/, '/pull/$1') : ''),
    title: pr.title || '',
    body: pr.body || '',
    mergeRisk: mergeRiskFrom(pr.body),
    changedLines: (Number(pr.additions) || 0) + (Number(pr.deletions) || 0),
    changedFiles: Number(pr.changed_files) || 0,
    issueNumber: Number(issue.number) || null,
  };
}

/** Parse a Projects V2 URL into the GraphQL coordinates needed to read it. */
export function parseProjectUrl(url) {
  const m = /github\.com\/(?:orgs\/([^/]+)|users\/([^/]+))\/projects\/([0-9]+)/.exec(String(url || ''));
  if (!m) return null;
  return { kind: m[1] ? 'organization' : 'user', owner: m[1] || m[2], number: Number(m[3]) };
}

/**
 * The field-value shapes the sync reads. Kept in one constant so the board
 * query and the follow-up page query can never disagree.
 */
const FIELD_VALUE_NODES = '... on ProjectV2ItemFieldSingleSelectValue{name field{... on ProjectV2SingleSelectField{name}}} ... on ProjectV2ItemFieldTextValue{text field{... on ProjectV2FieldCommon{name}}}';

/**
 * GraphQL document that reads the project id, each field with its single-select
 * option ids (a Status write needs the option id, not the option name) and every
 * item's Status, labels, PR and CI Status.
 *
 * The fields and labels lists ask for GitHub's per-connection maximum (100): a
 * `blocked` label past the old 20-label cap would let the sync overwrite a
 * human's decision, and a field id past the old 50-field cap would silently
 * skip its write.
 */
export function boardQuery(kind) {
  return `query($owner:String!,$num:Int!,$after:String){${kind}(login:$owner){projectV2(number:$num){id fields(first:100){nodes{... on ProjectV2FieldCommon{id name} ... on ProjectV2SingleSelectField{id name options{id name}}}} items(first:100, after:$after){pageInfo{hasNextPage endCursor} nodes{id content{... on Issue{number labels(first:100){nodes{name}}}} fieldValues(first:100){pageInfo{hasNextPage endCursor} nodes{${FIELD_VALUE_NODES}}}}}}}}`;
}

/** GraphQL document that reads the next page of one item's field values. */
export function fieldValuesPageQuery() {
  return `query($id:ID!,$after:String){node(id:$id){... on ProjectV2Item{fieldValues(first:100, after:$after){pageInfo{hasNextPage endCursor} nodes{${FIELD_VALUE_NODES}}}}}}`;
}

const CONN = (payload) => payload?.data?.organization?.projectV2 || payload?.data?.user?.projectV2;

/**
 * The board in one pass: project id, fields by name ({ id, options }), and every
 * item ({ id, number, status, blocked, pr, ciStatus }).
 */
export function parseBoardFromConn(conn) {
  const fields = {};
  for (const f of conn?.fields?.nodes || []) {
    if (!f || !f.name || !f.id) continue;
    const options = {};
    for (const o of f.options || []) if (o && o.name && o.id) options[normalizeStatus(o.name)] = o.id;
    fields[f.name] = { id: f.id, options };
  }
  const items = [];
  for (const node of conn?.items?.nodes || []) {
    const number = node?.content?.number;
    if (number === undefined || number === null) continue;
    const item = { id: node.id || null, number: Number(number), status: null, blocked: false, pr: null, ciStatus: null, mergeRisk: null, blockerReason: null };
    const labels = (node.content.labels?.nodes || []).map((l) => String(l?.name || '').toLowerCase());
    item.blocked = labels.includes('blocked');
    for (const fv of node.fieldValues?.nodes || []) {
      const name = fv && fv.field && fv.field.name;
      if (!name) continue;
      const value = fv.name ?? fv.text ?? null;
      if (name === 'Status') item.status = normalizeStatus(value);
      else if (name === 'PR') item.pr = value;
      else if (name === 'CI Status') item.ciStatus = value;
      else if (name === 'Merge Risk') item.mergeRisk = value;
      else if (name === 'Blocker Reason') item.blockerReason = value;
    }
    items.push(item);
  }
  return { projectId: conn?.id || null, fields, items };
}

export function parseBoard(payload) {
  return parseBoardFromConn(CONN(payload));
}

/** One board connection from the pages read so far (first page's fields, every page's items). */
function mergeBoardPages(pages) {
  const first = pages[0];
  if (!first) return null;
  return { ...first, items: { ...(first.items || {}), nodes: pages.flatMap((p) => p?.items?.nodes || []) } };
}

/**
 * Every field value of one item. Projects V2 serves field values one page at a
 * time (`fieldValues(first:100)`), so a board with many fields can push Status
 * or CI Status past the first page and the sync would silently see neither.
 * Remaining pages are read by item id while hasNextPage is true; a page without
 * a usable cursor stops the walk instead of looping.
 */
export function readItemFieldValues(node, { run = ghJson, maxPages = 20, log = (m) => console.error(m) } = {}) {
  const fv = node?.fieldValues;
  if (!fv || !node?.id) return node;
  fv.nodes = fv.nodes || [];
  let info = fv.pageInfo || {};
  let after = info.endCursor || '';
  for (let i = 0; i < maxPages && info.hasNextPage && after; i++) {
    const payload = run([
      'api', 'graphql',
      '-f', `query=${fieldValuesPageQuery()}`,
      '-f', `id=${node.id}`,
      '-f', `after=${after}`,
    ]);
    if (payload && payload.errors && payload.errors.length) {
      throw new Error(payload.errors.map((e) => e.message || String(e)).join('; '));
    }
    const conn = payload?.data?.node?.fieldValues;
    fv.nodes.push(...(conn?.nodes || []));
    const next = conn?.pageInfo || {};
    if (!next.hasNextPage || !next.endCursor || next.endCursor === after) return node;
    info = next;
    after = next.endCursor;
  }
  // The cap was hit with another page pending: say so instead of returning a
  // partial item as if it were complete.
  if (info.hasNextPage) log(`item ${node.id}: field values stopped at the ${maxPages}-page cap, later values were not read`);
  return node;
}

/**
 * Every page of the board. Projects V2 serves items one page at a time
 * (`items(first:100)`), so reading a single page silently loses every item past
 * it: a delivery for an item on a later page would log "nothing to sync" and
 * never move. Pages are followed while hasNextPage is true; a page without a
 * usable cursor stops the walk instead of looping.
 */
export function readBoardPages({ projectUrl, run = ghJson, maxPages = 50, log = (m) => console.error(m) }) {
  const coords = parseProjectUrl(projectUrl);
  if (!coords) throw new Error(`invalid project URL: ${projectUrl}`);
  const pages = [];
  let after = '';
  for (let i = 0; i < maxPages; i++) {
    const args = [
      'api', 'graphql',
      '-f', `query=${boardQuery(coords.kind)}`,
      '-f', `owner=${coords.owner}`,
      '-F', `num=${coords.number}`,
    ];
    if (after) args.push('-f', `after=${after}`);
    const payload = run(args);
    if (payload && payload.errors && payload.errors.length) {
      throw new Error(payload.errors.map((e) => e.message || String(e)).join('; '));
    }
    const conn = CONN(payload) || null;
    // Field values are a nested connection with their own cursor: finish each
    // item before the page counts as read.
    for (const node of conn?.items?.nodes || []) readItemFieldValues(node, { run, log });
    pages.push(conn);
    const info = conn?.items?.pageInfo || {};
    if (!info.hasNextPage || !info.endCursor || info.endCursor === after) return pages;
    after = info.endCursor;
  }
  // A sync that silently read half a board could leave a delivery unrecorded:
  // say it out loud instead of returning the pages as if they were all.
  log(`board read stopped at the ${maxPages}-page cap: later items were not read`);
  return pages;
}

/** GraphQL mutation argv for a single-select field write (needs the option id). */
export function singleSelectArgs({ projectId, itemId, fieldId, optionId }) {
  const query = 'mutation($p:ID!,$i:ID!,$f:ID!,$v:String!){updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f,value:{singleSelectOptionId:$v}}){projectV2ItemFieldValue{__typename}}}';
  return ['api', 'graphql', '-f', `query=${query}`, '-f', `p=${projectId}`, '-f', `i=${itemId}`, '-f', `f=${fieldId}`, '-f', `v=${optionId}`];
}

/** GraphQL mutation argv for a text field write. */
export function textArgs({ projectId, itemId, fieldId, value }) {
  const query = 'mutation($p:ID!,$i:ID!,$f:ID!,$v:String!){updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f,value:{text:$v}}){projectV2ItemFieldValue{__typename}}}';
  return ['api', 'graphql', '-f', `query=${query}`, '-f', `p=${projectId}`, '-f', `i=${itemId}`, '-f', `f=${fieldId}`, '-f', `v=${value}`];
}

/**
 * Apply one delivery event to the board. Returns the fields written and the
 * moves refused. A GraphQL error throws: unlike dispatch telemetry this is the
 * whole job of the run, so a failure must be visible in the workflow.
 */
export function syncBoard({ projectUrl, info, policy, run = ghJson, log = (m) => console.log(m) }) {
  const board = parseBoardFromConn(mergeBoardPages(readBoardPages({ projectUrl, run })));
  if (!board.projectId) throw new Error('project not found on the board');

  const number = info.event === 'issues' ? info.issueNumber : prItemNumber(board.items, info);
  if (!number) {
    log(`no board item for ${info.event}${info.prNumber ? ` #${info.prNumber}` : ''}: nothing to sync`);
    return { number: null, written: [], notes: [] };
  }
  const item = board.items.find((i) => i.number === number);
  if (!item || !item.id) {
    log(`issue #${number} is not on the board: nothing to sync`);
    return { number, written: [], notes: [] };
  }

  const { updates, notes } = planSync({ item, ...info, policy });
  for (const note of notes) log(`#${number}: ${note}`);
  const written = [];
  for (const update of updates) {
    const field = board.fields[update.field];
    if (!field) { log(`#${number}: board has no ${update.field} field; skipping`); continue; }
    let args;
    if (update.field === 'Status' || update.field === 'CI Status' || update.field === 'Merge Risk') {
      const optionId = field.options[normalizeStatus(update.value)];
      if (!optionId) { log(`#${number}: ${update.field} has no ${update.value} option; skipping`); continue; }
      args = singleSelectArgs({ projectId: board.projectId, itemId: item.id, fieldId: field.id, optionId });
    } else {
      args = textArgs({ projectId: board.projectId, itemId: item.id, fieldId: field.id, value: update.value });
    }
    const r = run(args);
    if (r && r.errors && r.errors.length) throw new Error(r.errors.map((e) => e.message || String(e)).join('; '));
    written.push(`${update.field}=${update.value}`);
  }
  log(`#${number}: ${written.length ? written.join(', ') : 'no change'}`);
  return { number, written, notes };
}

export function ghJson(args) {
  const r = spawnSync('gh', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || 'gh failed').trim().slice(0, 2000));
  return JSON.parse(r.stdout || 'null');
}

/** gh with plain-text output (file lists, names). */
export function ghText(args) {
  const r = spawnSync('gh', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || 'gh failed').trim().slice(0, 2000));
  return r.stdout || '';
}

function main() {
  const env = process.env;
  const projectUrl = env.PROJECT_URL || env.FACTORY_PROJECT_URL || '';
  if (!projectUrl) throw new Error('PROJECT_URL is required');
  const eventPath = env.GITHUB_EVENT_PATH || '';
  if (!eventPath) throw new Error('GITHUB_EVENT_PATH is required (run this from a GitHub workflow)');
  const payload = JSON.parse(readFileSync(eventPath, 'utf8'));
  const info = eventInfo(payload, env.GITHUB_EVENT_NAME || '');
  // The policy is read as of the base commit: a pull request must not be able
  // to widen the gate that decides whether it needs a human by editing it.
  const policy = loadPolicyFromRef(info.baseSha, { root: '.' });
  // The changed file list is only needed when a protected path is configured;
  // if it cannot be read the policy review fails closed instead of guessing.
  if (policy.protectedPaths.length && info.event === 'pull_request' && info.prNumber && env.GITHUB_REPOSITORY) {
    try {
      info.files = listChangedFiles(env.GITHUB_REPOSITORY, info.prNumber);
    } catch (e) {
      info.filesError = e.message;
    }
  }
  syncBoard({ projectUrl, info, policy });
}

const invokedDirectly = isDirectInvocation(process.argv[1], import.meta.url);
if (invokedDirectly) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}
