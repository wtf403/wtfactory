import { gh } from './gh.js';
import { STATUSES } from './statuses.js';

/**
 * CI Status options. The delivery sync writes these exact values, so the two
 * lists must never drift apart (a single-select rejects an unknown value).
 */
export const CI_STATUSES = ['pending', 'passed', 'failed', 'timed_out'];

/** Merge-risk grades the delivery prompt asks the agent to pick from. */
export const MERGE_RISKS = ['Low', 'Medium', 'High'];

const scopeError = (text) =>
  /INSUFFICIENT_SCOPES|requires one of the following scopes/i.test(text);

function q(args) {
  const r = gh(['api', 'graphql', ...args]);
  const out = r.stdout || '';
  if (r.status !== 0) {
    if (scopeError(r.stderr + out)) {
      const e = new Error('NEED_PROJECT_SCOPE');
      e.detail = (r.stderr || out).slice(0, 1500);
      throw e;
    }
    throw new Error(((r.stderr || out) || 'graphql failed').slice(0, 2000));
  }
  let payload;
  try {
    payload = JSON.parse(out || '{}');
  } catch {
    throw new Error(`graphql returned non-JSON output: ${out.slice(0, 500)}`);
  }
  // GraphQL errors are returned with HTTP 200: surface them here instead of
  // letting a later `payload.data.x` access throw a bare TypeError.
  if (Array.isArray(payload.errors) && payload.errors.length) {
    const msg = payload.errors.map((e) => e && e.message).filter(Boolean).join('; ');
    if (scopeError(msg)) {
      const e = new Error('NEED_PROJECT_SCOPE');
      e.detail = msg.slice(0, 1500);
      throw e;
    }
    throw new Error(`graphql: ${msg}`.slice(0, 2000));
  }
  return payload;
}

/**
 * Follow a Projects V2 connection to its last page. GitHub serves these
 * connections one page at a time, so a single read silently loses whatever is
 * past it (a board hidden on page 2 would be duplicated, a field missing from
 * page 2 would be recreated). `stop` may end the walk early once the caller has
 * what it needs; a page that claims another page but has no usable cursor ends
 * the walk instead of looping.
 */
export function followPages(fetchPage, { maxPages = 50, stop = null } = {}) {
  const nodes = [];
  let after = '';
  for (let i = 0; i < maxPages; i++) {
    const conn = fetchPage(after);
    nodes.push(...(conn?.nodes || []));
    if (stop && stop(nodes)) break;
    const info = conn?.pageInfo || {};
    if (!info.hasNextPage || !info.endCursor || info.endCursor === after) break;
    after = info.endCursor;
  }
  return nodes;
}

export const projectsQuery = (kind, after) => `query($l:String!${after ? ',$after:String' : ''}){${kind}(login:$l){projectsV2(first:50${after ? ', after:$after' : ''}){pageInfo{hasNextPage endCursor} nodes{id number url title}}}}`;

export const fieldsQuery = (after) => `query($pid:ID!${after ? ',$after:String' : ''}){node(id:$pid){... on ProjectV2{fields(first:100${after ? ', after:$after' : ''}){pageInfo{hasNextPage endCursor} nodes{... on ProjectV2FieldCommon{id name} ... on ProjectV2SingleSelectField{id name options{name color description}}}}}}}`;

// GitHub's single-select option input needs all three fields; the UI's palette
// is a fixed set of names, and the API rejects an unknown colour.
const OPTION_COLORS = ['GRAY', 'BLUE', 'GREEN', 'YELLOW', 'ORANGE', 'RED', 'PINK', 'PURPLE'];

// gh's -F parser turns `key[][sub]=value` into a real array of objects. A JSON
// blob passed with --raw-field arrives as a *string*, and GraphQL rejects the
// coercion to [ProjectV2SingleSelectFieldOptionInput!]!.
const optionFields = (opts) => opts.flatMap((o) => [
  '-F', `opts[][name]=${o.name}`,
  '-F', `opts[][color]=${o.color}`,
  '-F', `opts[][description]=${o.description}`,
]);

const asOptions = (names, existing = []) => names.map((name, i) => {
  const prev = existing.find((o) => o && o.name === name);
  return {
    name,
    color: prev?.color || OPTION_COLORS[i % OPTION_COLORS.length],
    description: prev?.description || '',
  };
});

export async function createBoard({ owner, title = 'Agent Factory', reuse = true }) {
  let ownerId = null;
  let kind = null;
  let lookupError = null;
  for (const k of ['user', 'organization']) {
    try {
      const who = q(['-f', `query=query($l:String!){${k}(login:$l){id}}`, '-f', `l=${owner}`]);
      ownerId = who.data?.[k]?.id;
    } catch (e) {
      // A missing project scope is a real blocker: surface it instead of
      // pretending the owner does not exist.
      if (e.message === 'NEED_PROJECT_SCOPE') throw e;
      // Keep the error: an auth/network failure must not be reported as a
      // nonexistent owner (the same distinction repoExists makes).
      lookupError = e;
    }
    if (ownerId) { kind = k; break; }
  }
  if (!ownerId) {
    const msg = String(lookupError?.message || '');
    if (msg && !/could not resolve|not found/i.test(msg)) throw lookupError;
    throw new Error(`owner not found: ${owner}`);
  }

  // Re-running init must not duplicate the board: reuse one with the same
  // title. A reused board may be half-configured (an earlier run failed while
  // creating fields), so the field step below is idempotent and resumes it.
  let proj = null;
  if (reuse) {
    const existing = followPages((after) => {
      const args = ['-f', `query=${projectsQuery(kind, after)}`, '-f', `l=${owner}`];
      if (after) args.push('-f', `after=${after}`);
      return q(args).data?.[kind]?.projectsV2;
    }, { stop: (nodes) => nodes.some((p) => p && p.title === title) })
      .find((p) => p && p.title === title);
    if (existing) proj = { id: existing.id, number: existing.number, url: existing.url };
  }
  if (!proj) {
    const mk = q(['-f', 'query=mutation($ownerId:ID!,$title:String!){createProjectV2(input:{ownerId:$ownerId,title:$title}){projectV2{id number url}}}',
      '-f', `ownerId=${ownerId}`, '-f', `title=${title}`]);
    proj = mk.data?.createProjectV2?.projectV2;
    if (!proj) throw new Error('createProjectV2 returned no project');
  }

  const fields = followPages((after) => {
    const args = ['-f', `query=${fieldsQuery(after)}`, '-f', `pid=${proj.id}`];
    if (after) args.push('-f', `after=${after}`);
    return q(args).data?.node?.fields;
  });
  const byName = new Map(fields.filter(Boolean).map((f) => [f.name, f]));

  const ensureField = (name, type, opts) => {
    const existing = byName.get(name);
    if (existing) return existing;
    const single = type === 'SINGLE_SELECT';
    const args = [
      '-f', `query=mutation($pid:ID!,$name:String!,$type:ProjectV2CustomFieldType!${single ? ',$opts:[ProjectV2SingleSelectFieldOptionInput!]!' : ''})`
        + `{createProjectV2Field(input:{projectId:$pid,name:$name,dataType:$type${single ? ',singleSelectOptions:$opts' : ''}})`
        + '{projectV2Field{... on ProjectV2Field{id} ... on ProjectV2SingleSelectField{id options{name color description}}}}}',
      '-f', `pid=${proj.id}`, '-f', `name=${name}`, '-f', `type=${type}`,
    ];
    // GitHub rejects a SINGLE_SELECT field created without options, so seed the
    // desired set up front (setopts below still merges a resumed board).
    if (single && opts) args.push(...optionFields(asOptions(opts)));
    const created = q(args).data?.createProjectV2Field?.projectV2Field;
    if (!created) throw new Error(`createProjectV2Field returned no field for ${name}`);
    byName.set(name, created);
    return created;
  };

  // updateProjectV2Field replaces the whole option list, so merge the desired
  // options with the ones already there (existing options may hold item values,
  // and their colours must be preserved: an option's colour is part of it).
  const setopts = (field, opts) => {
    const have = field.options ?? [];
    if (opts.every((n) => have.some((o) => o && o.name === n))) return;
    const merged = asOptions(opts, have);
    for (const o of have) {
      if (o && !opts.includes(o.name)) merged.push({ name: o.name, color: o.color || 'GRAY', description: o.description || '' });
    }
    q([
      '-f', 'query=mutation($fid:ID!,$opts:[ProjectV2SingleSelectFieldOptionInput!]!){updateProjectV2Field(input:{fieldId:$fid,singleSelectOptions:$opts}){projectV2Field{... on ProjectV2SingleSelectField{id}}}',
      '-f', `fid=${field.id}`,
      ...optionFields(merged),
    ]);
  };

  const single = (name, opts) => setopts(ensureField(name, 'SINGLE_SELECT', opts), opts);
  single('Status', STATUSES);
  single('Priority', ['Low', 'Medium', 'High']);
  single('Team', ['Platform', 'Docs', 'Product']);
  single('Merge Risk', MERGE_RISKS);
  single('CI Status', CI_STATUSES);
  // Cost stays TEXT on purpose: it is free-form (a human or the harness writes
  // it), so it cannot be summed by the API. The controller writes Attempt, PR,
  // Head SHA and Blocker Reason back to the item.
  for (const [n, t] of [['Attempt', 'NUMBER'], ['PR', 'TEXT'], ['Head SHA', 'TEXT'], ['Blocker Reason', 'TEXT'], ['Cost', 'TEXT']]) ensureField(n, t);
  return proj; // { id, number, url }
}

export { STATUSES };
