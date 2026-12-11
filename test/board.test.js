import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBoard, followPages, projectsQuery, fieldsQuery, STATUSES, CI_STATUSES, MERGE_RISKS } from '../lib/board.js';
import { installFakeGh } from './helpers/fake-gh.js';

const FIELD_NAMES = ['Attempt', 'Blocker Reason', 'CI Status', 'Cost', 'Head SHA', 'Merge Risk', 'PR', 'Priority', 'Status', 'Team'];

// Rebuild the option array gh's -F parser would produce from `opts[][name]=...`
// style arguments (a `name` entry starts a new option).
const optsOf = (call) => {
  const opts = [];
  for (let i = 0; i < call.length - 1; i++) {
    if (call[i] !== '-F') continue;
    const m = call[i + 1].match(/^opts\[\]\[(name|color|description)\]=(.*)$/);
    if (!m) continue;
    if (m[1] === 'name') opts.push({ name: m[2] });
    else opts[opts.length - 1][m[1]] = m[2];
  }
  return opts;
};

test('createBoard resolves a user owner, creates the project and every field', async (t) => {
  const fake = installFakeGh({ userId: 'U1' });
  t.after(() => fake.restore());

  const proj = await createBoard({ owner: 'acme', title: 'My Board' });
  assert.deepEqual(proj, { id: 'P1', number: 3, url: 'https://github.com/orgs/acme/projects/3' });

  const calls = fake.calls();
  // Owner lookup goes through the user query first, carrying the login.
  assert.deepEqual(calls[0], ['api', 'graphql', '-f', 'query=query($l:String!){user(login:$l){id}}', '-f', 'l=acme']);

  const create = calls.find((c) => c.join(' ').includes('createProjectV2('));
  assert.ok(create.includes('ownerId=U1'));
  assert.ok(create.includes('title=My Board'));

  const created = calls
    .filter((c) => c.join(' ').includes('createProjectV2Field'))
    .map((c) => c.find((a) => a.startsWith('name=')).slice('name='.length));
  assert.deepEqual(created.sort(), [...FIELD_NAMES].sort());
});

test('createBoard seeds single-select options from the exported STATUSES list', async (t) => {
  const fake = installFakeGh();
  t.after(() => fake.restore());

  await createBoard({ owner: 'acme' });

  const calls = fake.calls();
  const optsFor = (field) => {
    const call = calls.find((c) => c.join(' ').includes(`fid=F-${field}`));
    assert.ok(call, `no options update for ${field}`);
    return optsOf(call).map((o) => o.name);
  };
  assert.deepEqual(optsFor('Status'), STATUSES);
  assert.deepEqual(optsFor('Priority'), ['Low', 'Medium', 'High']);
  assert.deepEqual(optsFor('Team'), ['Platform', 'Docs', 'Product']);
  assert.deepEqual(optsFor('CI Status'), CI_STATUSES);
  assert.deepEqual(optsFor('Merge Risk'), MERGE_RISKS);
});

test('createBoard sends GraphQL options as a real typed array with colour and description', async (t) => {
  // Regression: the update used --raw-field with a JSON string, so the API got
  // the string "[{\"name\":\"TODO\"}]" for a [ProjectV2SingleSelectFieldOptionInput!]!
  // variable, and each option lacked the required colour/description.
  const fake = installFakeGh();
  t.after(() => fake.restore());

  await createBoard({ owner: 'acme' });

  const call = fake.calls().find((c) => c.join(' ').includes('fid=F-Status'));
  assert.ok(call, 'no Status options update');
  assert.ok(!call.includes('--raw-field'), 'options must not be sent as a raw JSON string');
  const opts = optsOf(call);
  assert.deepEqual(opts.map((o) => o.name), STATUSES);
  for (const o of opts) {
    assert.ok(o.color, `option ${o.name} has no colour`);
    assert.equal(o.description, '');
  }
});

test('createBoard creates fields with the ProjectV2CustomFieldType enum and seeds options at creation', async (t) => {
  // Regression: the mutation declared $type:ProjectV2FieldType!, but
  // createProjectV2Field takes dataType:ProjectV2CustomFieldType!, and a
  // SINGLE_SELECT field cannot be created without singleSelectOptions.
  const fake = installFakeGh({ userId: 'U1' });
  t.after(() => fake.restore());

  await createBoard({ owner: 'acme' });

  const creates = fake.calls().filter((c) => c.join(' ').includes('createProjectV2Field'));
  assert.ok(creates.length > 0);
  for (const c of creates) {
    const query = c.find((a) => a.startsWith('query='));
    assert.match(query, /\$type:ProjectV2CustomFieldType!/);
    assert.doesNotMatch(query, /ProjectV2FieldType/);
  }
  const status = creates.find((c) => c.join(' ').includes('name=Status'));
  assert.match(status.find((a) => a.startsWith('query=')), /singleSelectOptions:\$opts/);
  assert.deepEqual(optsOf(status).map((o) => o.name), STATUSES);
  const attempt = creates.find((c) => c.join(' ').includes('name=Attempt'));
  assert.doesNotMatch(attempt.find((a) => a.startsWith('query=')), /singleSelectOptions/);
});

test('createBoard falls back to an organization owner when the user lookup fails', async (t) => {
  const fake = installFakeGh({ userFail: true, orgId: 'O9' });
  t.after(() => fake.restore());

  const proj = await createBoard({ owner: 'acme' });
  assert.equal(proj.id, 'P1');

  const calls = fake.calls();
  assert.match(calls[1].join(' '), /organization\(login:\$l\)/);
  assert.ok(calls.find((c) => c.join(' ').includes('createProjectV2(')).includes('ownerId=O9'));
});

test('createBoard reports an unknown owner instead of a raw GraphQL error', async (t) => {
  const fake = installFakeGh({ userFail: true, orgFail: true });
  t.after(() => fake.restore());

  await assert.rejects(createBoard({ owner: 'nobody' }), /owner not found: nobody/);
});

test('createBoard surfaces an auth failure during the owner lookup instead of "owner not found"', async (t) => {
  const fake = installFakeGh({ graphqlFail: true, graphqlError: 'HTTP 401: Bad credentials' });
  t.after(() => fake.restore());

  await assert.rejects(createBoard({ owner: 'acme' }), /Bad credentials/);
});

test('createBoard surfaces a missing project scope instead of "owner not found"', async (t) => {
  // gh exits non-zero with an INSUFFICIENT_SCOPES message; the owner lookup
  // used to swallow it and report the owner as missing.
  const fake = installFakeGh({ graphqlScopesError: true });
  t.after(() => fake.restore());

  await assert.rejects(createBoard({ owner: 'acme' }), (e) => {
    assert.equal(e.message, 'NEED_PROJECT_SCOPE');
    assert.match(e.detail, /scopes/);
    return true;
  });
});

test('createBoard propagates a failure while creating the project', async (t) => {
  const fake = installFakeGh({ createProjectFail: true });
  t.after(() => fake.restore());

  await assert.rejects(createBoard({ owner: 'acme' }), /create failed/);
});

test('createBoard reuses an existing board with the same title instead of duplicating it', async (t) => {
  const fake = installFakeGh({
    userId: 'U1',
    projectsJson: { data: { user: { projectsV2: { nodes: [
      { id: 'P9', number: 9, url: 'https://github.com/users/acme/projects/9', title: 'Other' },
      { id: 'P7', number: 7, url: 'https://github.com/users/acme/projects/7', title: 'Agent Factory' },
    ] } } } },
  });
  t.after(() => fake.restore());

  const proj = await createBoard({ owner: 'acme' });
  assert.deepEqual(proj, { id: 'P7', number: 7, url: 'https://github.com/users/acme/projects/7' });
  assert.equal(fake.calls().some((c) => c.join(' ').includes('createProjectV2(')), false);
});

test('createBoard with reuse:false always creates a new board', async (t) => {
  const fake = installFakeGh({
    userId: 'U1',
    projectsJson: { data: { user: { projectsV2: { nodes: [{ id: 'P7', number: 7, url: 'u', title: 'Agent Factory' }] } } } },
  });
  t.after(() => fake.restore());

  const proj = await createBoard({ owner: 'acme', reuse: false });
  assert.equal(proj.id, 'P1');
  assert.ok(fake.calls().some((c) => c.join(' ').includes('createProjectV2(')));
});

test('createBoard surfaces a GraphQL error returned with HTTP 200 instead of a TypeError', async (t) => {
  // gh exits 0 but the payload carries errors: the old code read
  // mk.data.createProjectV2.projectV2 and threw "Cannot read properties of undefined".
  const fake = installFakeGh({ userId: 'U1', createProjectGraphqlError: 'Name has already been taken' });
  t.after(() => fake.restore());

  await assert.rejects(createBoard({ owner: 'acme' }), (e) => {
    assert.match(e.message, /graphql: Name has already been taken/);
    assert.doesNotMatch(e.message, /Cannot read propert/);
    return true;
  });
});

test('createBoard resumes a half-created board: missing fields only, existing options kept', async (t) => {
  const fake = installFakeGh({
    userId: 'U1',
    projectsJson: { data: { user: { projectsV2: { nodes: [{ id: 'P7', number: 7, url: 'u', title: 'Agent Factory' }] } } } },
    projectFieldsJson: { data: { node: { fields: { nodes: [
      { id: 'F-Status', name: 'Status', options: [{ name: 'TODO', color: 'RED', description: '' }, { name: 'Done', color: 'GREEN', description: '' }] },
      { id: 'F-Priority', name: 'Priority' },
    ] } } } },
  });
  t.after(() => fake.restore());

  const proj = await createBoard({ owner: 'acme' });
  assert.equal(proj.id, 'P7');

  const calls = fake.calls();
  assert.equal(calls.some((c) => c.join(' ').includes('createProjectV2(')), false);
  const created = calls.filter((c) => c.join(' ').includes('createProjectV2Field'))
    .map((c) => c.find((a) => a.startsWith('name=')).slice('name='.length));
  assert.ok(!created.includes('Status'), 'existing Status field is not duplicated');
  assert.ok(!created.includes('Priority'), 'existing Priority field is not duplicated');
  assert.ok(created.includes('Team'), 'missing fields are still created');

  const statusOpts = calls.find((c) => c.join(' ').includes('fid=F-Status'));
  const opts = optsOf(statusOpts);
  for (const s of STATUSES) assert.ok(opts.some((o) => o.name === s), `missing Status option ${s}`);
  assert.ok(opts.some((o) => o.name === 'Done'), 'existing options with item values are kept');
  assert.equal(opts.find((o) => o.name === 'TODO').color, 'RED', 'an existing option keeps its colour');
});

test('followPages reads every page and stops on a page with no usable cursor', () => {
  const pages = {
    '': { nodes: [1, 2], pageInfo: { hasNextPage: true, endCursor: 'c1' } },
    c1: { nodes: [101], pageInfo: { hasNextPage: false, endCursor: 'c2' } },
  };
  const seen = [];
  assert.deepEqual(followPages((after) => { seen.push(after || '-'); return pages[after]; }), [1, 2, 101]);
  assert.deepEqual(seen, ['-', 'c1']);
  // A page that claims another page but has no cursor ends the walk.
  let calls = 0;
  assert.deepEqual(followPages(() => { calls += 1; return { nodes: [7], pageInfo: { hasNextPage: true, endCursor: '' } }; }), [7]);
  assert.equal(calls, 1);
  // stop ends the walk as soon as the caller has what it needs.
  const paged = (after) => (after ? { nodes: [9], pageInfo: { hasNextPage: true, endCursor: 'c2' } } : { nodes: [8], pageInfo: { hasNextPage: true, endCursor: 'c1' } });
  assert.deepEqual(followPages(paged, { stop: (ns) => ns.includes(8) }), [8]);
});

test('createBoard follows every page of the project list before duplicating a board', async (t) => {
  const page = (nodes, pageInfo) => ({ data: { user: { projectsV2: { pageInfo, nodes } } } });
  const fake = installFakeGh({
    userId: 'U1',
    projectsPages: [
      page([{ id: 'P9', number: 9, url: 'u9', title: 'Other' }], { hasNextPage: true, endCursor: 'p1' }),
      page([{ id: 'P7', number: 7, url: 'u7', title: 'Agent Factory' }], { hasNextPage: false, endCursor: 'p2' }),
    ],
  });
  t.after(() => fake.restore());

  const proj = await createBoard({ owner: 'acme' });
  assert.deepEqual(proj, { id: 'P7', number: 7, url: 'u7' });
  assert.equal(fake.calls().some((c) => c.join(' ').includes('createProjectV2(')), false);
  assert.ok(fake.calls().some((c) => c.join(' ').includes('after=p1')), 'the second page was requested');
  assert.match(projectsQuery('user', 'p1'), /projectsV2\(first:50, after:\$after\)\{pageInfo\{hasNextPage endCursor\}/);
});

test('createBoard follows every page of the field list before recreating a field', async (t) => {
  const page = (nodes, pageInfo) => ({ data: { node: { fields: { pageInfo, nodes } } } });
  const fake = installFakeGh({
    userId: 'U1',
    projectFieldsPages: [
      page([{ id: 'F-Status', name: 'Status', options: STATUSES.map((name) => ({ name, color: 'GRAY', description: '' })) }], { hasNextPage: true, endCursor: 'f1' }),
      page([{ id: 'F-Attempt', name: 'Attempt' }], { hasNextPage: false, endCursor: 'f2' }),
    ],
  });
  t.after(() => fake.restore());

  await createBoard({ owner: 'acme' });
  const calls = fake.calls();
  const created = calls.filter((c) => c.join(' ').includes('createProjectV2Field'))
    .map((c) => c.find((a) => a.startsWith('name=')).slice('name='.length));
  assert.ok(!created.includes('Status'), 'a field on the first page is not duplicated');
  assert.ok(!created.includes('Attempt'), 'a field on the second page is not duplicated');
  assert.ok(created.includes('Team'));
  assert.ok(calls.some((c) => c.join(' ').includes('after=f1')), 'the second field page was requested');
  assert.match(fieldsQuery('f1'), /fields\(first:100, after:\$after\)\{pageInfo\{hasNextPage endCursor\}/);
});
