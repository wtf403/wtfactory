import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBoard, STATUSES, CI_STATUSES, MERGE_RISKS } from '../lib/board.js';
import { installFakeGh } from './helpers/fake-gh.js';

const FIELD_NAMES = ['Attempt', 'Blocker Reason', 'CI Status', 'Cost', 'Head SHA', 'Merge Risk', 'PR', 'Priority', 'Status', 'Team'];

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
    const call = calls.find((c) => c.includes('--raw-field') && c.join(' ').includes(`fid=F-${field}`));
    assert.ok(call, `no options update for ${field}`);
    return JSON.parse(call[call.indexOf('--raw-field') + 1].slice('opts='.length)).map((o) => o.name);
  };
  assert.deepEqual(optsFor('Status'), STATUSES);
  assert.deepEqual(optsFor('Priority'), ['Low', 'Medium', 'High']);
  assert.deepEqual(optsFor('Team'), ['Platform', 'Docs', 'Product']);
  assert.deepEqual(optsFor('CI Status'), CI_STATUSES);
  assert.deepEqual(optsFor('Merge Risk'), MERGE_RISKS);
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
      { id: 'F-Status', name: 'Status', options: [{ name: 'TODO' }, { name: 'Done' }] },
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

  const statusOpts = calls.find((c) => c.includes('--raw-field') && c.join(' ').includes('fid=F-Status'));
  const names = JSON.parse(statusOpts[statusOpts.indexOf('--raw-field') + 1].slice('opts='.length)).map((o) => o.name);
  for (const s of STATUSES) assert.ok(names.includes(s), `missing Status option ${s}`);
  assert.ok(names.includes('Done'), 'existing options with item values are kept');
});
