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
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

export const STATUSES = ['TODO', 'Analytics', 'InProgress', 'Test', 'Review', 'Completed'];
export const STATUS_RANK = Object.fromEntries(STATUSES.map((s, i) => [s, i]));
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
 * move was refused (logged, never silent).
 */
export function planSync({ item, event, action, merged, conclusion, runEvent, mergeRisk } = {}) {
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

  const target = targetStatus({ event, action, merged });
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
    prUrl: pr.html_url || (runPr.url ? String(runPr.url).replace(/\/pulls\/([0-9]+)$/, '/pull/$1') : ''),
    title: pr.title || '',
    body: pr.body || '',
    mergeRisk: mergeRiskFrom(pr.body),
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
 * GraphQL document that reads the project id, each field with its single-select
 * option ids (a Status write needs the option id, not the option name) and every
 * item's Status, labels, PR and CI Status.
 */
export function boardQuery(kind) {
  return `query($owner:String!,$num:Int!){${kind}(login:$owner){projectV2(number:$num){id fields(first:50){nodes{... on ProjectV2FieldCommon{id name} ... on ProjectV2SingleSelectField{id name options{id name}}}} items(first:100){nodes{id content{... on Issue{number labels(first:20){nodes{name}}}} fieldValues(first:20){nodes{... on ProjectV2ItemFieldSingleSelectValue{name field{... on ProjectV2SingleSelectField{name}}} ... on ProjectV2ItemFieldTextValue{text field{... on ProjectV2FieldCommon{name}}}}}}}}}}`;
}

const CONN = (payload) => payload?.data?.organization?.projectV2 || payload?.data?.user?.projectV2;

/**
 * The board in one pass: project id, fields by name ({ id, options }), and every
 * item ({ id, number, status, blocked, pr, ciStatus }).
 */
export function parseBoard(payload) {
  const conn = CONN(payload);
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
    const item = { id: node.id || null, number: Number(number), status: null, blocked: false, pr: null, ciStatus: null, mergeRisk: null };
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
    }
    items.push(item);
  }
  return { projectId: conn?.id || null, fields, items };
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
export function syncBoard({ projectUrl, info, run = ghJson, log = (m) => console.log(m) }) {
  const coords = parseProjectUrl(projectUrl);
  if (!coords) throw new Error(`invalid project URL: ${projectUrl}`);
  const payload = run([
    'api', 'graphql',
    '-f', `query=${boardQuery(coords.kind)}`,
    '-f', `owner=${coords.owner}`,
    '-F', `num=${coords.number}`,
  ]);
  if (payload && payload.errors && payload.errors.length) {
    throw new Error(payload.errors.map((e) => e.message || String(e)).join('; '));
  }
  const board = parseBoard(payload);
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

  const { updates, notes } = planSync({ item, ...info });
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

function main() {
  const env = process.env;
  const projectUrl = env.PROJECT_URL || env.FACTORY_PROJECT_URL || '';
  if (!projectUrl) throw new Error('PROJECT_URL is required');
  const eventPath = env.GITHUB_EVENT_PATH || '';
  if (!eventPath) throw new Error('GITHUB_EVENT_PATH is required (run this from a GitHub workflow)');
  const payload = JSON.parse(readFileSync(eventPath, 'utf8'));
  const info = eventInfo(payload, env.GITHUB_EVENT_NAME || '');
  syncBoard({ projectUrl, info });
}

const invokedDirectly = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop());
if (invokedDirectly) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}
