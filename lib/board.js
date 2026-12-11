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

const projectsQuery = (kind) => `query($l:String!){${kind}(login:$l){projectsV2(first:50){nodes{id number url title}}}}`;

const fieldsQuery = `query($pid:ID!){node(id:$pid){... on ProjectV2{fields(first:100){nodes{... on ProjectV2FieldCommon{id name} ... on ProjectV2SingleSelectField{id name options{name}}}}}}}`;

export async function createBoard({ owner, title = 'Agent Factory', reuse = true }) {
  let ownerId = null;
  let kind = null;
  for (const k of ['user', 'organization']) {
    try {
      const who = q(['-f', `query=query($l:String!){${k}(login:$l){id}}`, '-f', `l=${owner}`]);
      ownerId = who.data?.[k]?.id;
    } catch (e) {
      // A missing project scope is a real blocker: surface it instead of
      // pretending the owner does not exist.
      if (e.message === 'NEED_PROJECT_SCOPE') throw e;
    }
    if (ownerId) { kind = k; break; }
  }
  if (!ownerId) throw new Error(`owner not found: ${owner}`);

  // Re-running init must not duplicate the board: reuse one with the same
  // title. A reused board may be half-configured (an earlier run failed while
  // creating fields), so the field step below is idempotent and resumes it.
  let proj = null;
  if (reuse) {
    const existing = q(['-f', `query=${projectsQuery(kind)}`, '-f', `l=${owner}`])
      .data?.[kind]?.projectsV2?.nodes?.find((p) => p && p.title === title);
    if (existing) proj = { id: existing.id, number: existing.number, url: existing.url };
  }
  if (!proj) {
    const mk = q(['-f', 'query=mutation($ownerId:ID!,$title:String!){createProjectV2(input:{ownerId:$ownerId,title:$title}){projectV2{id number url}}}',
      '-f', `ownerId=${ownerId}`, '-f', `title=${title}`]);
    proj = mk.data?.createProjectV2?.projectV2;
    if (!proj) throw new Error('createProjectV2 returned no project');
  }

  const fields = q(['-f', `query=${fieldsQuery}`, '-f', `pid=${proj.id}`])
    .data?.node?.fields?.nodes ?? [];
  const byName = new Map(fields.filter(Boolean).map((f) => [f.name, f]));

  const ensureField = (name, type) => {
    const existing = byName.get(name);
    if (existing) return existing;
    const created = q([
      '-f', 'query=mutation($pid:ID!,$name:String!,$type:ProjectV2FieldType!){createProjectV2Field(input:{projectId:$pid,name:$name,dataType:$type}){projectV2Field{... on ProjectV2Field{id} ... on ProjectV2SingleSelectField{id}}}}',
      '-f', `pid=${proj.id}`, '-f', `name=${name}`, '-f', `type=${type}`,
    ]).data?.createProjectV2Field?.projectV2Field;
    if (!created) throw new Error(`createProjectV2Field returned no field for ${name}`);
    byName.set(name, created);
    return created;
  };

  // updateProjectV2Field replaces the whole option list, so merge the desired
  // options with the ones already there (existing options may hold item values).
  const setopts = (field, opts) => {
    const have = (field.options ?? []).map((o) => o.name);
    if (opts.every((n) => have.includes(n))) return;
    const merged = [...opts, ...have.filter((n) => !opts.includes(n))].map((name) => ({ name }));
    q([
      '-f', 'query=mutation($fid:ID!,$opts:[ProjectV2SingleSelectFieldOptionInput!]!){updateProjectV2Field(input:{fieldId:$fid,singleSelectOptions:$opts}){projectV2Field{... on ProjectV2SingleSelectField{id}}}',
      '-f', `fid=${field.id}`, '--raw-field', `opts=${JSON.stringify(merged)}`,
    ]);
  };

  setopts(ensureField('Status', 'SINGLE_SELECT'), STATUSES);
  setopts(ensureField('Priority', 'SINGLE_SELECT'), ['Low', 'Medium', 'High']);
  setopts(ensureField('Team', 'SINGLE_SELECT'), ['Platform', 'Docs', 'Product']);
  setopts(ensureField('Merge Risk', 'SINGLE_SELECT'), MERGE_RISKS);
  setopts(ensureField('CI Status', 'SINGLE_SELECT'), CI_STATUSES);
  // Cost stays TEXT on purpose: it is free-form (a human or the harness writes
  // it), so it cannot be summed by the API. The controller writes Attempt, PR,
  // Head SHA and Blocker Reason back to the item.
  for (const [n, t] of [['Attempt', 'NUMBER'], ['PR', 'TEXT'], ['Head SHA', 'TEXT'], ['Blocker Reason', 'TEXT'], ['Cost', 'TEXT']]) ensureField(n, t);
  return proj; // { id, number, url }
}

export { STATUSES };
