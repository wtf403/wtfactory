#!/usr/bin/env node
/**
 * factory chat-session controller
 *
 * One in-work pull request == one live agent chat.
 *
 * This is the executor's edge, and it runs on the runner:
 *   1. resolve the work item (explicit number, else dispatcher input),
 *   2. claim it exactly once (no two controllers per delivery),
 *   3. name a deterministic chat thread for the PR,
 *   4. collect steering comments left by humans on that thread,
 *   5. dispatch the agentic workflow that runs the harness session.
 *
 * The board is the control plane. The agentic workflow (factory.md) is the
 * phase engine and carries the harness (codex or claude) in its engine block.
 * This controller only decides *whether* and *for which thread* a session runs.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const STEER_PREFIX = 'factory-steer:';
export const CLAIM_PREFIX = '<!-- factory-session:';
export const RELEASE_PREFIX = '<!-- factory-release:';
export const PHASES = ['Analytics', 'InProgress', 'Test', 'Review'];
export const STATUSES = ['TODO', 'Analytics', 'InProgress', 'Test', 'Review', 'Completed'];
export const SESSION_WORKFLOW = 'factory.lock.yml';

/**
 * Canonical board Status for a raw value. Board columns are human-edited, so
 * `in progress`, `In Progress` and `INPROGRESS` all mean `InProgress`; an
 * unrecognized value is returned trimmed (and later treated as unknown, loudly).
 */
export function normalizeStatus(value) {
  const raw = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';
  // Compare without spaces or case so "In Progress" and "INPROGRESS" both
  // resolve to the canonical column name.
  const folded = raw.toLowerCase().replace(/\s+/g, '');
  return STATUSES.find((s) => s.toLowerCase() === folded) || raw;
}

/** Is this a Status the controller knows how to act on? */
export function isKnownStatus(value) {
  return STATUSES.includes(normalizeStatus(value));
}
/** A held claim older than this no longer blocks a fresh run (2x the 60-min AW timeout). */
export const CLAIM_TTL_MS = 2 * 60 * 60 * 1000;

/** Deterministic, CLI- and filesystem-safe chat thread name for a PR. */
export function threadName(repo, number, harness) {
  const slug = String(repo || '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `factory-${slug}-${number}-${harness}`;
}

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

/**
 * A work-item number goes into API paths (`repos/…/issues/<n>/comments`) and
 * into the dispatch input, so it must be digits only: a value like
 * `../../other` would redirect the request. Empty stays empty (nothing named).
 */
export function itemNumber(value) {
  const v = String(value ?? '').trim();
  if (!v) return '';
  if (!/^\d+$/.test(v)) {
    throw new Error(`Invalid work item number ${JSON.stringify(value)}: expected digits only`);
  }
  return v;
}

/**
 * Stable identity for one delivery step. Scoped by phase as well as head, so a
 * later phase (InProgress -> Review) is not blocked by an earlier claim, while
 * a second controller for the same phase and head still is.
 */
export function claimKey({ repo, number, headSha, harness, phase }) {
  return `${repo}#${number}@${headSha || 'no-head'}:${harness}:${phase || 'any'}`;
}

/**
 * Parse steering instructions out of a comment body. Quoted lines ("> ...")
 * are ignored so a reply that quotes instructions does not re-trigger them.
 */
export function parseSteer(body) {
  const out = [];
  for (const raw of String(body || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('>')) continue;
    const stripped = line.replace(/^[-*]\s*/, '');
    const m = new RegExp(`^${STEER_PREFIX}\\s*(.+)$`, 'i').exec(stripped);
    if (m && m[1].trim()) out.push(m[1].trim());
  }
  return out;
}

export const TRUSTED_ASSOCIATIONS = ['OWNER', 'MEMBER', 'COLLABORATOR'];
/** Claims are posted by the workflow token, which GitHub reports as this bot. */
export const TRUSTED_BOT_LOGINS = ['github-actions[bot]'];

/** Trust policy from the environment, with the safe defaults always included. */
export function trustedConfig(env = {}) {
  const list = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
  return {
    associations: [...new Set([...TRUSTED_ASSOCIATIONS, ...list(env.FACTORY_TRUSTED_ASSOCIATIONS).map((x) => x.toUpperCase())])],
    bots: [...new Set([...TRUSTED_BOT_LOGINS, ...list(env.FACTORY_TRUSTED_BOTS)])],
  };
}

/**
 * Only a trusted author may steer or claim: an association on the allowlist,
 * or a known automation login. Anything else is ignored, never acted on.
 */
export function isTrustedComment(comment, { associations = TRUSTED_ASSOCIATIONS, bots = TRUSTED_BOT_LOGINS } = {}) {
  if (!comment) return false;
  const login = String(comment.user?.login || comment.author?.login || '');
  if (login && bots.includes(login)) return true;
  const association = String(comment.author_association || comment.authorAssociation || '').toUpperCase();
  return associations.includes(association);
}

export function claimComment(claim) {
  return `${CLAIM_PREFIX}${claim} -->\nClaimed ${claim}`;
}

export function releaseComment(claim, reason) {
  return `${RELEASE_PREFIX}${claim} -->\nReleased ${claim}${reason ? ` (${reason})` : ''}`;
}

export function readClaim(bodies) {
  for (const b of bodies || []) {
    const m = new RegExp(`${CLAIM_PREFIX}([^>]*?)-->`).exec(String(b || ''));
    if (m) return m[1].trim();
  }
  return null;
}

/** Newest claim across a comment list, with its timestamp. */
export function readClaims(comments) {
  let latest = null;
  for (const c of comments || []) {
    const m = new RegExp(`${CLAIM_PREFIX}([^>]*?)-->`).exec(String((c && c.body) || ''));
    if (!m) continue;
    const at = String((c && (c.created_at || c.createdAt)) || '');
    if (!latest || at > latest.at) latest = { key: m[1].trim(), at };
  }
  return latest;
}

/**
 * Lifecycle of one claim key: held, released, expired or absent.
 *
 * A claim is held only when the newest claim for the key is newer than every
 * release marker for it and younger than the TTL. A claim that was released on
 * dispatch failure (or expired) must not block the retry.
 */
export function claimState(comments, key, { now = Date.now(), ttlMs = CLAIM_TTL_MS } = {}) {
  let claimedAt = null;
  let releasedAt = null;
  const claimRe = new RegExp(`${CLAIM_PREFIX}([^>]*?)-->`);
  const releaseRe = new RegExp(`${RELEASE_PREFIX}([^>]*?)-->`);
  for (const c of comments || []) {
    const body = String((c && c.body) || '');
    const at = String((c && (c.created_at || c.createdAt)) || '');
    if (!at) continue;
    const cm = claimRe.exec(body);
    if (cm && cm[1].trim() === key) claimedAt = at;
    const rm = releaseRe.exec(body);
    if (rm && rm[1].trim() === key) releasedAt = at;
  }
  if (!claimedAt) return { held: false, reason: 'no claim', ageMs: 0 };
  const ageMs = Math.max(0, now - Date.parse(claimedAt));
  if (releasedAt && Date.parse(releasedAt) >= Date.parse(claimedAt)) {
    return { held: false, reason: 'released', ageMs };
  }
  if (ageMs >= ttlMs) return { held: false, reason: 'expired', ageMs };
  return { held: true, reason: 'held', ageMs };
}

/** Pure policy: should this run act? */
export function decideClaim({ status, currentKey, heldKey, liveRun, heldAgeMs = 0, ttlMs = CLAIM_TTL_MS }) {
  status = normalizeStatus(status);
  if (!status) return { act: false, reason: 'no board status resolved' };
  if (status === 'TODO' || status === 'Completed') {
    return { act: false, reason: `status ${status} is not actionable` };
  }
  if (!PHASES.includes(status)) return { act: false, reason: `unknown phase ${status}` };
  if (liveRun) return { act: false, reason: 'a live run already owns this delivery' };
  if (heldKey && heldKey === currentKey) {
    if (heldAgeMs < ttlMs) return { act: false, reason: 'claim already held for this head' };
    return { act: true, reason: 'stale claim expired, re-claiming' };
  }
  return { act: true, reason: `run ${status}` };
}

/**
 * Phase preference for a scheduled scan. A delivery moves forward through
 * these, so an item that already has work in flight is picked before a new one.
 */
export const SCAN_PHASES = ['InProgress', 'Test', 'Review', 'Analytics'];
const PRIORITY_RANK = { High: 0, Medium: 1, Low: 2 };

/**
 * Every board item a scheduled scan may work on, in the order it should try
 * them: phase preference (SCAN_PHASES) first, then Priority (High > Medium >
 * Low), then the oldest issue number. The scan walks this list so one busy
 * item (a live run, a held claim) cannot starve the rest of the board.
 *
 * Closed issues, duplicate project items and items carrying the `blocked` label
 * are ignored.
 */
export function scanQueue(items) {
  const seen = new Set();
  const open = (items || []).filter((i) => {
    if (!i) return false;
    if (String(i.state || 'OPEN').toUpperCase() === 'CLOSED') return false;
    if (i.blocked) return false; // `blocked` is a label convention, not a Status column
    if (seen.has(i.number)) return false; // the same issue can be on the board twice
    seen.add(i.number);
    return true;
  });
  const out = [];
  for (const want of SCAN_PHASES) {
    const hits = open.filter((i) => normalizeStatus(i.status) === want);
    hits.sort((a, b) => ((PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9)) || a.number - b.number);
    out.push(...hits);
  }
  return out;
}

/**
 * The next board item a scheduled scan should work on (null when idle).
 * One item per run: the caller dispatches exactly one session.
 */
export function pickScanItem(items) {
  return scanQueue(items)[0] || null;
}

/**
 * Parse a Projects V2 URL into the GraphQL coordinates needed to read it.
 * Accepts https://github.com/orgs/OWNER/projects/N and /users/OWNER/projects/N.
 */
export function parseProjectUrl(url) {
  const m = /github\.com\/(?:orgs\/([^/]+)|users\/([^/]+))\/projects\/([0-9]+)/.exec(String(url || ''));
  if (!m) return null;
  return { kind: m[1] ? 'organization' : 'user', owner: m[1] || m[2], number: Number(m[3]) };
}

/**
 * The field-value shapes the controller reads. Kept in one constant so the
 * board query and the follow-up page query can never disagree on what a value
 * looks like.
 */
const FIELD_VALUE_NODES = '... on ProjectV2ItemFieldSingleSelectValue{name field{... on ProjectV2SingleSelectField{name}}} ... on ProjectV2ItemFieldTextValue{text field{... on ProjectV2FieldCommon{name}}} ... on ProjectV2ItemFieldNumberValue{number field{... on ProjectV2FieldCommon{name}}}';

/**
 * GraphQL document that reads Status, Priority, labels and open/closed state for every item of one project.
 *
 * Every nested list asks for GitHub's per-connection maximum (100): a
 * `labels(first:20)` silently dropped the `blocked` label of a heavily labeled
 * issue (so the scan would dispatch it), and `fields(first:50)` could lose a
 * field id. The item and field-value connections carry their own cursors and
 * are followed; the fields/labels lists are read at the maximum.
 */
export function boardStatusQuery(kind) {
  return `query($owner:String!,$num:Int!,$after:String){${kind}(login:$owner){projectV2(number:$num){id fields(first:100){nodes{... on ProjectV2FieldCommon{id name}}} items(first:100, after:$after){pageInfo{hasNextPage endCursor} nodes{id content{... on Issue{number state labels(first:100){nodes{name}}}} fieldValues(first:100){pageInfo{hasNextPage endCursor} nodes{${FIELD_VALUE_NODES}}}}}}}}`;
}

/** GraphQL document that reads the next page of one item's field values. */
export function fieldValuesPageQuery() {
  return `query($id:ID!,$after:String){node(id:$id){... on ProjectV2Item{fieldValues(first:100, after:$after){pageInfo{hasNextPage endCursor} nodes{${FIELD_VALUE_NODES}}}}}}`;
}

/** Telemetry fields the controller writes back, by Projects V2 type. */
export const TELEMETRY_FIELDS = { Attempt: 'NUMBER', PR: 'TEXT', 'Head SHA': 'TEXT', 'Blocker Reason': 'TEXT' };

const CONN = (payload) => payload?.data?.organization?.projectV2 || payload?.data?.user?.projectV2;

/**
 * The board in one pass: project id, field ids by name, and every item with its
 * Status, state, Priority and telemetry values ({ id, number, status, state,
 * priority, attempt, pr, headSha, ciStatus, blockerReason }).
 */
export function boardStateFromConn(conn) {
  const fields = {};
  for (const f of conn?.fields?.nodes || []) if (f && f.name && f.id) fields[f.name] = f.id;
  const items = [];
  for (const node of conn?.items?.nodes || []) {
    const number = node?.content?.number;
    if (number === undefined || number === null) continue;
    const item = {
      id: node.id || null, number: Number(number), status: null, state: null, priority: null,
      blocked: false, attempt: 0, pr: null, headSha: null, ciStatus: null, blockerReason: null,
    };
    if (node.content.state) item.state = String(node.content.state).toUpperCase();
    const labels = (node.content.labels?.nodes || []).map((l) => String(l?.name || '').toLowerCase());
    item.blocked = labels.includes('blocked');
    for (const fv of node.fieldValues?.nodes || []) {
      const name = fv && fv.field && fv.field.name;
      if (!name) continue;
      const value = fv.name ?? fv.text ?? fv.number ?? null;
      switch (name) {
        case 'Status': item.status = normalizeStatus(value); break;
        case 'Priority': item.priority = value; break;
        case 'Attempt': item.attempt = Number(value) || 0; break;
        case 'PR': item.pr = value; break;
        case 'Head SHA': item.headSha = value; break;
        case 'CI Status': item.ciStatus = value; break;
        case 'Blocker Reason': item.blockerReason = value; break;
        default: break;
      }
    }
    items.push(item);
  }
  return { projectId: conn?.id || null, fields, items };
}

export function boardState(payload) {
  return boardStateFromConn(CONN(payload));
}

/** Status of one issue from a Projects V2 items payload (null when absent). */
export function statusFromProjectItems(payload, issue) {
  const conn = payload?.data?.organization?.projectV2 || payload?.data?.user?.projectV2;
  for (const node of conn?.items?.nodes || []) {
    if (!node || !node.content || Number(node.content.number) !== Number(issue)) continue;
    for (const fv of node.fieldValues?.nodes || []) {
      if (fv && fv.field && fv.field.name === 'Status' && fv.name) return normalizeStatus(fv.name);
    }
    return null;
  }
  return null;
}

/** Every board item as { number, status, state, priority, blocked }, in board order. */
export function itemsFromConn(conn) {
  return boardStateFromConn(conn).items.map(({ number, status, state, priority, blocked }) => ({ number, status, state, priority, blocked }));
}

export function itemsFromProjectPayload(payload) {
  return itemsFromConn(CONN(payload));
}

/** One board connection from the pages read so far (first page's fields, every page's items). */
function mergeBoardPages(pages) {
  const first = pages[0];
  if (!first) return null;
  return { ...first, items: { ...(first.items || {}), nodes: pages.flatMap((p) => p?.items?.nodes || []) } };
}

/**
 * Every field value of one item. Projects V2 serves an item's field values one
 * page at a time (`fieldValues(first:100)`), and a board with many fields (the
 * installer's own ten custom fields plus GitHub's built-ins) can exceed one
 * page: reading only the first page silently loses Status, which is the whole
 * decision input. The remaining pages are read by item id while hasNextPage is
 * true; a page without a usable cursor stops the walk instead of looping.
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
 * it: a scan would never see them, and admission would re-add issues that are
 * already on the board as duplicates. Pages are followed while hasNextPage is
 * true; a page without a usable cursor stops the walk instead of looping.
 */
export function readBoardPages({ projectUrl, run = ghJson, maxPages = 50, log = (m) => console.error(m) }) {
  const coords = parseProjectUrl(projectUrl);
  if (!coords) throw new Error(`invalid project URL: ${projectUrl}`);
  const pages = [];
  let after = '';
  for (let i = 0; i < maxPages; i++) {
    const args = [
      'api', 'graphql',
      '-f', `query=${boardStatusQuery(coords.kind)}`,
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
  // A scan that silently read half a board would make decisions on half the
  // queue (and admission could re-add items it never saw): say it out loud.
  log(`board read stopped at the ${maxPages}-page cap: later items were not read`);
  return pages;
}

/** Read every item of the Projects V2 board. Throws when it cannot be read. */
export function readBoard({ projectUrl, run = ghJson }) {
  return itemsFromConn(mergeBoardPages(readBoardPages({ projectUrl, run })));
}

/** The next board item a scheduled scan should work on (null when the board is idle). */
export function scanTarget({ projectUrl, run = ghJson }) {
  return pickScanItem(readBoard({ projectUrl, run }));
}

/**
 * Labels that put an open issue on the board. `factory` is created by the
 * installer (`wtfactory init`); FACTORY_ADMIT_LABELS overrides it (comma-separated).
 */
export const ADMIT_LABELS = ['factory'];

export function admitLabels(env = {}) {
  const raw = String(env.FACTORY_ADMIT_LABELS ?? '').trim();
  if (!raw) return ADMIT_LABELS;
  const labels = raw.split(',').map((l) => l.trim().toLowerCase()).filter(Boolean);
  return labels.length ? labels : ADMIT_LABELS;
}

/**
 * Admission: an open issue that carries an admission label and has no project
 * item yet is added to the board, so the board is a complete queue instead of
 * something a human has to populate by hand (F5). Issues already on the board
 * are never re-added (that is how duplicate items appear), and a closed issue
 * is ignored even when it is still labeled. Returns [{ number, url }].
 */
export function planAdmission({ issues = [], board = [], labels = ADMIT_LABELS } = {}) {
  const onBoard = new Set(board.map((i) => Number(i && i.number !== undefined ? i.number : i)));
  const wanted = new Set(labels.map((l) => String(l).toLowerCase()));
  const seen = new Set();
  const admit = [];
  for (const issue of issues) {
    const number = Number(issue && issue.number);
    if (!Number.isInteger(number) || onBoard.has(number) || seen.has(number)) continue;
    if (issue.state && String(issue.state).toUpperCase() !== 'OPEN') continue;
    const names = (issue.labels || []).map((l) => String(l && l.name !== undefined ? l.name : l).toLowerCase());
    if (!names.some((n) => wanted.has(n))) continue;
    seen.add(number);
    admit.push({ number, url: issue.url || '' });
  }
  return admit.sort((a, b) => a.number - b.number);
}

/** Open issues carrying any admission label (one gh call per label, ORed and deduped). */
export function listAdmissionIssues({ repo, labels = ADMIT_LABELS, run = ghJson }) {
  if (!repo) throw new Error('GITHUB_REPOSITORY is required to admit issues');
  const byNumber = new Map();
  for (const label of labels) {
    const batch = run(['issue', 'list', '--repo', repo, '--label', label, '--state', 'open', '--limit', '200', '--json', 'number,url,state,labels']) || [];
    for (const issue of batch) byNumber.set(Number(issue.number), issue);
  }
  return [...byNumber.values()];
}

/** `gh project item-add` for one issue. */
export function admitArgs({ owner, projectNumber, url }) {
  if (!owner || !projectNumber || !url) throw new Error('admitArgs: owner, projectNumber and url are required');
  return ['project', 'item-add', String(projectNumber), '--owner', owner, '--url', url, '--format', 'json'];
}

/** `gh project item-edit` that puts a just-admitted item in TODO. */
export function statusArgs({ owner, projectNumber, url, status = 'TODO' }) {
  if (!owner || !projectNumber || !url) throw new Error('statusArgs: owner, projectNumber and url are required');
  return ['project', 'item-edit', String(projectNumber), '--owner', owner, '--url', url, '--field', 'Status', '--value', status];
}

/**
 * Add every labeled open issue that is not on the board yet, as TODO. Best
 * effort: one failed item is logged and skipped, it never aborts the scan.
 * Returns the admitted issue numbers.
 */
export function admitBoardItems({ repo, projectUrl, labels = ADMIT_LABELS, run = ghJson, log = (m) => console.error(m) }) {
  const coords = parseProjectUrl(projectUrl);
  if (!coords) throw new Error(`invalid project URL: ${projectUrl}`);
  const board = readBoard({ projectUrl, run });
  const pending = planAdmission({ issues: listAdmissionIssues({ repo, labels, run }), board, labels });
  const admitted = [];
  for (const item of pending) {
    if (!item.url) continue;
    try {
      run(admitArgs({ owner: coords.owner, projectNumber: coords.number, url: item.url }));
      try {
        run(statusArgs({ owner: coords.owner, projectNumber: coords.number, url: item.url }));
      } catch (e) {
        log(`admitted #${item.number} but could not set Status TODO: ${e.message}`);
      }
      admitted.push(item.number);
    } catch (e) {
      log(`admission failed for #${item.number}: ${e.message}`);
    }
  }
  return admitted;
}

/**
 * Telemetry to write for one dispatch. Attempt always increments. PR and Head
 * SHA are written when known. A failure records the Blocker Reason; a success
 * clears it. CI Status is owned by the workflow that runs the checks and Cost is
 * free-form (documented as TEXT), so the controller writes neither.
 */
export function planTelemetry({ item, headSha, prUrl, blockerReason }) {
  const out = [{ field: 'Attempt', type: 'NUMBER', value: (Number(item?.attempt) || 0) + 1 }];
  if (headSha) out.push({ field: 'Head SHA', type: 'TEXT', value: headSha });
  if (prUrl) out.push({ field: 'PR', type: 'TEXT', value: prUrl });
  if (blockerReason) out.push({ field: 'Blocker Reason', type: 'TEXT', value: blockerReason });
  else if (item?.blockerReason) out.push({ field: 'Blocker Reason', type: 'TEXT', value: '' });
  return out;
}

/** gh argv for one Projects V2 item field update (the value key follows the field type). */
export function itemFieldArgs({ projectId, itemId, fieldId, type, value }) {
  const number = type === 'NUMBER';
  const query = `mutation($p:ID!,$i:ID!,$f:ID!,$v:${number ? 'Float' : 'String'}!){updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f,value:{${number ? 'number' : 'text'}:$v}}){projectV2ItemFieldValue{__typename}}}`;
  return ['api', 'graphql', '-f', `query=${query}`, '-f', `p=${projectId}`, '-f', `i=${itemId}`, '-f', `f=${fieldId}`,
    number ? '-F' : '-f', `v=${value}`];
}

/**
 * Write the dispatch telemetry back to the board item. Best effort: telemetry
 * must never break a dispatch, so a read or write failure is logged and
 * swallowed. Fields the board does not have are skipped, never created.
 */
export function writeTelemetry({ projectUrl, issue, headSha, prUrl, blockerReason, run = ghJson, log = (m) => console.error(m) }) {
  try {
    const pages = readBoardPages({ projectUrl, run });
    const state = boardStateFromConn(mergeBoardPages(pages));
    const item = state.items.find((i) => i.number === Number(issue));
    if (!item || !item.id || !state.projectId) return [];
    const written = [];
    for (const update of planTelemetry({ item, headSha, prUrl, blockerReason })) {
      const fieldId = state.fields[update.field];
      if (!fieldId) continue;
      const r = run(itemFieldArgs({ projectId: state.projectId, itemId: item.id, fieldId, type: update.type, value: update.value }));
      if (r && r.errors && r.errors.length) throw new Error(r.errors.map((e) => e.message || String(e)).join('; '));
      written.push(update.field);
    }
    return written;
  } catch (e) {
    log(`telemetry: ${e.message}`);
    return [];
  }
}

/**
 * Resolve an issue's board Status. Throws when the project cannot be read, so
 * the caller can fail closed and visibly (comment + non-zero exit) instead of
 * silently doing nothing.
 */
export function resolveBoardStatus({ projectUrl, issue, run = ghJson }) {
  const hit = readBoard({ projectUrl, run }).find((i) => i.number === Number(issue));
  return hit ? hit.status : null;
}

/**
 * Does an in-progress workflow run belong to this work item?
 *
 * Runs do not carry the issue number as a first-class field, so match the
 * number the dispatcher puts in the run title/URL. Anything we cannot tie to
 * this item must not block it: a repo-wide "any run is live" gate would let one
 * busy issue starve every other issue.
 */
export function runBelongsToItem(run, number) {
  if (!run) return false;
  const n = String(number === undefined || number === null ? '' : number).trim();
  if (!/^[0-9]+$/.test(n)) return false;
  const hay = [run.displayTitle, run.name, run.url].filter(Boolean).join(' ');
  if (new RegExp('#\\s*' + n + '(?![0-9])').test(hay)) return true;
  if (new RegExp('issue_number=' + n + '(?![0-9])').test(hay)) return true;
  return new RegExp('(^|\\s)' + n + '($|\\s)').test(String(run.displayTitle || ''));
}

/** gh argv that dispatches the agentic workflow for one work item. */
/** Workflow inputs are capped: a long steering comment must not bloat the dispatch. */
export const STEER_INPUT_MAX = 4000;

/** Steering comments joined into one workflow input (newline-separated, capped). */
export function steerText(steer, max = STEER_INPUT_MAX) {
  const items = (Array.isArray(steer) ? steer : [steer])
    .map((s) => String(s ?? '').trim())
    .filter(Boolean);
  const text = items.join('\n');
  return text.length > max ? `${text.slice(0, max)}\n… (truncated)` : text;
}

export function dispatchArgs({ repo, number, workflow = SESSION_WORKFLOW, steer = [], thread = '' }) {
  const args = ['workflow', 'run', workflow, '--repo', repo, '-f', `issue_number=${number}`];
  // The thread name is the identity of the chat this run continues; the AW
  // prose promises to resume it, so it must travel as an input, not a comment.
  if (thread) args.push('-f', `thread=${thread}`);
  // Steering is parsed and trust-filtered here; hand it to the run so it is an
  // instruction the agent sees, not a comment it may or may not read.
  const text = steerText(steer);
  if (text) args.push('-f', `steer=${text}`);
  return args;
}

/**
 * Workflow dispatch only resolves workflows that exist on the default branch,
 * which is the single most common first-run failure: the installer's setup PR
 * has not been merged yet.
 */
export function classifyDispatchError(text) {
  const s = String(text || '');
  if (/not found on the default branch/i.test(s) || /HTTP 404/i.test(s)) return 'not-on-default-branch';
  return 'other';
}

export function dispatchRemedy(kind) {
  if (kind === 'not-on-default-branch') {
    return 'The agentic workflow is not on the default branch yet. Merge the factory/setup pull request, then dispatch again.';
  }
  return 'Dispatch failed. Check the workflow name and that Actions is enabled for this repository.';
}

/**
 * Job-summary markdown for one session run. This is what makes the remote run
 * show up as the pull request's live chat: the thread name, the phase, the
 * decision, and the steering still in force.
 */
export function summaryMarkdown({ repo, number, harness, thread, status, decision, steer, runUrl }) {
  const lines = [
    '### factory chat session',
    '',
    `- Work item: \`${repo}#${number}\``,
    `- Chat thread: \`${thread}\``,
    `- Harness: \`${harness}\``,
    `- Board phase: \`${status || 'unknown'}\``,
    `- Decision: ${decision && decision.act ? 'run' : 'skip'} (${(decision && decision.reason) || 'n/a'})`,
  ];
  if (runUrl) lines.push(`- Run: ${runUrl}`);
  if (steer && steer.length) {
    lines.push('', 'Steering in force:');
    for (const s of steer) lines.push(`- ${s}`);
  }
  return lines.join('\n');
}

export function writeSummary(markdown) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return false;
  try {
    appendFileSync(file, markdown + '\n');
    return true;
  } catch { return false; }
}

export function ghJson(args) {
  const r = spawnSync('gh', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || 'gh failed').trim().slice(0, 2000));
  return JSON.parse(r.stdout || 'null');
}

export function ghRun(args, input) {
  return spawnSync('gh', args, { encoding: 'utf8', input });
}

function main() {
  const argv = process.argv.slice(2);
  const has = (f) => argv.includes(f);
  const env = process.env;
  const harness = env.FACTORY_HARNESS || 'codex';
  const model = env.FACTORY_MODEL || '';
  const repo = env.GITHUB_REPOSITORY || '';
  const projectUrl = env.PROJECT_URL || env.FACTORY_PROJECT_URL || '';
  let number = itemNumber(env.FACTORY_NUMBER || env.FACTORY_ISSUE || '');
  let status = env.FACTORY_STATUS || '';
  let headSha = env.FACTORY_HEAD_SHA || '';
  let prUrl = '';

  if (has('--print-thread')) {
    console.log(threadName(repo, number, harness));
    return;
  }
  // Scheduled scan: no item was named, so pick the next one off the board.
  if (!number && has('--scan')) {
    if (!projectUrl) throw new Error('--scan needs PROJECT_URL (the Projects V2 board URL)');
    // Admission is a board write, so only a real dispatch run does it, and it
    // never blocks the scan: a failed admission is reported and the scan goes on.
    if (has('--dispatch')) {
      try {
        const admitted = admitBoardItems({ repo, projectUrl, labels: admitLabels(env), run: ghJson });
        if (admitted.length) console.log(`admitted to the board: ${admitted.map((n) => '#' + n).join(', ')}`);
      } catch (e) {
        console.error(`admission skipped: ${e.message}`);
      }
    }
    const queue = scanQueue(readBoard({ projectUrl, run: ghJson }));
    if (!queue.length) {
      console.log('scan: no open board item to pick');
      return;
    }
    // Try every candidate in turn: one busy item (a live run, a held claim)
    // must not starve the rest of the board (T-087).
    for (const [i, candidate] of queue.entries()) {
      number = itemNumber(candidate.number);
      status = candidate.status || '';
      headSha = env.FACTORY_HEAD_SHA || '';
      prUrl = '';
      console.log(`scan: trying #${number} (${status || 'no status'})`);
      if (attempt(i === queue.length - 1)) return;
    }
    console.log('scan: every candidate is busy or not actionable');
    return;
  }
  attempt();

  // One candidate end to end. Returns true when a session was dispatched (or
  // planned in dry-run mode), false when the item is busy or not actionable.
  function attempt(final = true) {
    const thread = threadName(repo, number, harness);
    const key = claimKey({ repo, number, headSha, harness, phase: status });
    if (has('--dry-run') || !number) {
      console.log(JSON.stringify({ repo, number, harness, model, thread, claimKey: key, status, dryRun: true }, null, 2));
      return false;
    }
    if (!repo) throw new Error('GITHUB_REPOSITORY is required');

    const comments = ghJson(['api', `repos/${repo}/issues/${number}/comments`, '--paginate']) || [];
    const trust = trustedConfig(env);
    const trustedComments = comments.filter((c) => isTrustedComment(c, trust));
    if (trustedComments.length !== comments.length) {
      console.error(`ignored ${comments.length - trustedComments.length} comment(s) from untrusted authors`);
    }
    const bodies = trustedComments.map((c) => c.body);
    const steer = bodies.flatMap(parseSteer);

    // The board is the control plane: resolve Status from Projects V2 unless a
    // phase hint was passed. Fail closed and visibly when the board cannot be read.
    if (!status) {
      let failure = '';
      if (!projectUrl) {
        failure = `No board status for #${number}: set PROJECT_URL (or pass a phase hint).`;
      } else {
        try {
          status = resolveBoardStatus({ projectUrl, issue: number, run: ghJson }) || '';
          if (!status) failure = `Issue #${number} is not on the board or has no Status field value.`;
        } catch (e) {
          failure = `Could not read board Status for #${number}: ${e.message}`;
        }
      }
      if (failure) {
        console.error(failure);
        if (has('--dispatch')) {
          ghRun(['issue', 'comment', String(number), '--repo', repo, '--body', failure]);
          throw new Error(failure);
        }
      }
    }

    // An unrecognized column name (typo, renamed column, or a "Blocked" column
    // that is really a label convention) used to stop the item silently forever.
    if (status && !isKnownStatus(status)) {
      const msg = `Unknown board Status ${JSON.stringify(status)} for #${number}: expected one of ${STATUSES.join(', ')}. Rename the column or move the item ("Blocked" is a label, not a Status).`;
      console.error(msg);
      if (has('--dispatch') && !comments.some((c) => String((c && c.body) || '').includes(msg))) {
        ghRun(['issue', 'comment', String(number), '--repo', repo, '--body', msg]);
      }
      throw new Error(msg);
    }

    // Resolve the delivery head from the task branch's pull request, when one
    // exists, so a new push re-arms the claim instead of blocking forever.
    if (!headSha) {
      try {
        // An explicit limit: gh pages at 30 by default, and a truncated list
        // here would hide the pull request (and so the head the claim is keyed by).
        const prs = ghJson(['pr', 'list', '--repo', repo, '--head', 'task-' + number, '--state', 'all', '--limit', '100', '--json', 'headRefOid,url']) || [];
        if (prs[0] && prs[0].headRefOid) headSha = prs[0].headRefOid;
        if (prs[0] && prs[0].url) prUrl = prs[0].url;
      } catch { /* no pull request yet */ }
    }
    const currentKey = claimKey({ repo, number, headSha, harness, phase: status });
    const claim = claimState(trustedComments, currentKey);

    let liveRun = false;
    try {
      // Only a run for *this* item blocks it. Per-item serialization is also
      // enforced by the workflow's own concurrency group. The limit is explicit
      // (gh pages at 30 by default): a live run missing from a truncated list
      // would let a second agent dispatch onto the same branch.
      const runs = ghJson(['run', 'list', '--repo', repo, '--workflow', SESSION_WORKFLOW, '--status', 'in_progress', '--limit', '200', '--json', 'databaseId,name,displayTitle,url']) || [];
      liveRun = runs.some((r) => runBelongsToItem(r, number));
    } catch { /* no runs yet */ }

    const decision = decideClaim({ status, currentKey, heldKey: claim.held ? currentKey : null, liveRun, heldAgeMs: claim.ageMs });
    console.log(JSON.stringify({ thread, decision, claim: { held: claim.held, reason: claim.reason }, steerCount: steer.length }, null, 2));
    // Summary first: a skip is a decision too, and a run page with no summary
    // cannot answer "why did nothing happen?" (claim held, live run, TODO...).
    // The summary explains the final attempt (or the one that acted).
    if (decision.act || final) writeSummary(summaryMarkdown({
      repo, number, harness, thread, status, decision, steer,
      runUrl: `${env.GITHUB_SERVER_URL || 'https://github.com'}/${repo}/actions`,
    }));
    if (!decision.act) return false;

    const args = dispatchArgs({ repo, number, workflow: env.FACTORY_WORKFLOW || SESSION_WORKFLOW, steer, thread });
    // Only a run that is actually dispatching may hold a claim, and a failed
    // dispatch releases it so a retry is not blocked for the TTL.
    if (has('--dispatch')) {
      ghRun(['issue', 'comment', String(number), '--repo', repo, '--body', claimComment(currentKey)]);
      console.log(`dispatch: gh ${args.join(' ')}`);
      const r = ghRun(args);
      if (r.status !== 0) {
        const text = (r.stderr || r.stdout || 'dispatch failed').trim();
        const kind = classifyDispatchError(text);
        ghRun(['issue', 'comment', String(number), '--repo', repo, '--body', releaseComment(currentKey, kind)]);
        // Leave the remedy where a human will actually see it.
        ghRun(['issue', 'comment', String(number), '--repo', repo, '--body', dispatchRemedy(kind)]);
        if (projectUrl) writeTelemetry({ projectUrl, issue: number, headSha, prUrl, blockerReason: kind });
        throw new Error(kind + ': ' + dispatchRemedy(kind));
      }
      // Write-back telemetry: the board fields exist for humans reading the
      // board, so record the attempt (and what is known about the delivery).
      if (projectUrl) {
        const wrote = writeTelemetry({ projectUrl, issue: number, headSha, prUrl });
        if (wrote.length) console.log(`telemetry: wrote ${wrote.join(', ')}`);
      }
    } else {
      console.log(`dry dispatch (no --dispatch): gh ${args.join(' ')}`);
    }
    return true;
  }
}

const invokedDirectly = isDirectInvocation(process.argv[1], import.meta.url);
if (invokedDirectly) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}

