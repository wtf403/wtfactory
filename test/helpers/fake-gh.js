// Hermetic fake `gh` for behavioural tests: puts a real executable on PATH so
// lib code runs its genuine spawnSync/execSync path, with scripted responses.
import { mkdtempSync, writeFileSync, chmodSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, delimiter } from 'node:path';

const SCRIPT = `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs');
const args = process.argv.slice(2);
appendFileSync(process.env.GH_FAKE_LOG, JSON.stringify(args) + '\\n');
const cfg = JSON.parse(readFileSync(process.env.GH_FAKE_CONFIG, 'utf8'));
const out = (s) => process.stdout.write(s);
const fail = (msg) => { process.stderr.write(msg); process.exit(1); };
const joined = args.join(' ');
const qarg = args.find((a) => a.startsWith('query=')) || '';

if (args[0] === 'auth' && args[1] === 'status') process.exit(cfg.authStatus ?? 0);
if (args[0] === 'auth' && args[1] === 'token') {
  if (cfg.tokenFail) fail('not logged in');
  out((cfg.token ?? 'tok-123') + '\\n');
  process.exit(0);
}
if (args[0] === 'aw') process.exit(cfg.awStatus ?? 0);
if (args[0] === 'repo' && args[1] === 'view') {
  if (cfg.repoViewFail) fail(cfg.repoViewError || 'repo not found');
  if (args.includes('--json')) out(JSON.stringify({ name: 'r', defaultBranchRef: { name: cfg.defaultBranch ?? 'main' } }));
  else out('r\\n');
  process.exit(0);
}
if (args[0] === 'api' && args[1] === '-i' && args[2] === 'user') {
  if (cfg.apiHeadersFail) fail('HTTP 401: Bad credentials');
  console.log('HTTP/2.0 200 OK');
  // null models a GitHub App token / fine-grained PAT: no X-OAuth-Scopes header.
  if (cfg.oauthScopes !== null) console.log('X-OAuth-Scopes: ' + (cfg.oauthScopes ?? 'repo, workflow'));
  console.log('Content-Type: application/json');
  console.log();
  process.exit(0);
}
if (args[0] === 'api' && args[1] === 'user') {
  out(JSON.stringify({ login: cfg.login ?? 'alice' }) + '\\n');
  process.exit(0);
}
if (args[0] === 'api' && args[1] && args[1].startsWith('apps/')) {
  if (cfg.appLookupFail) fail('HTTP 404: Not Found');
  out(JSON.stringify({ owner: { login: cfg.appOwner ?? 'alice' } }) + '\\n');
  process.exit(0);
}
if (args[0] === 'api' && args[1] === '--method' && args[2] === 'POST' && (args[3] || '').startsWith('app-manifests/')) {
  out(JSON.stringify(cfg.manifestConversion ?? { id: 1, slug: 'fake-app', pem: 'PEM', webhook_secret: 's', client_id: 'Iv1.fake' }) + '\\n');
  process.exit(0);
}
if (args[0] === 'api' && args[1] === 'graphql') {
  if (cfg.graphqlScopesError) fail('error: your token requires one of the following scopes: read:project');
  if (cfg.graphqlFail) fail(cfg.graphqlError || 'graphql boom');
  if (qarg.includes('projectsV2(')) {
    // projectsPages scripts a multi-page projects connection: the Nth call
    // (counted in the call log) gets the Nth page.
    if (Array.isArray(cfg.projectsPages)) {
      const n = readFileSync(process.env.GH_FAKE_LOG, 'utf8').split('\\n').filter((l) => l.includes('projectsV2(')).length;
      out(JSON.stringify(cfg.projectsPages[Math.min(n, cfg.projectsPages.length) - 1]));
      process.exit(0);
    }
    out(JSON.stringify(cfg.projectsJson ?? { data: { user: { projectsV2: { nodes: [] } } } }));
    process.exit(0);
  }
  if (qarg.includes('projectV2(number:$num)')) {
    // The session controller's board read (readBoard/boardStatusQuery).
    out(JSON.stringify(cfg.boardJson ?? { data: {} }));
    process.exit(0);
  }
  if (qarg.includes('user(login')) {
    if (cfg.userFail) fail('Could not resolve to a User');
    out(JSON.stringify({ data: { user: { id: cfg.userId ?? 'U1' } } }));
    process.exit(0);
  }
  if (qarg.includes('organization(login')) {
    if (cfg.orgFail) fail('Could not resolve to an Organization');
    out(JSON.stringify({ data: { organization: { id: cfg.orgId ?? 'O1' } } }));
    process.exit(0);
  }
  if (qarg.includes('node(id')) {
    // projectFieldsPages scripts a multi-page fields connection the same way.
    if (Array.isArray(cfg.projectFieldsPages)) {
      const n = readFileSync(process.env.GH_FAKE_LOG, 'utf8').split('\\n').filter((l) => l.includes('on ProjectV2{fields(')).length;
      out(JSON.stringify(cfg.projectFieldsPages[Math.min(n, cfg.projectFieldsPages.length) - 1]));
      process.exit(0);
    }
    out(JSON.stringify(cfg.projectFieldsJson ?? { data: { node: { fields: { nodes: [] } } } }));
    process.exit(0);
  }
  if (qarg.includes('createProjectV2(')) {
    if (cfg.createProjectFail) fail('create failed');
    if (cfg.createProjectGraphqlError) {
      out(JSON.stringify({ data: { createProjectV2: null }, errors: [{ message: cfg.createProjectGraphqlError }] }));
      process.exit(0);
    }
    out(JSON.stringify({ data: { createProjectV2: { projectV2: {
      id: 'P1', number: 3, url: cfg.projectUrl ?? 'https://github.com/orgs/acme/projects/3',
    } } } }));
    process.exit(0);
  }
  if (qarg.includes('createProjectV2Field')) {
    const name = (args.find((a) => a.startsWith('name=')) || 'name=?').slice(5);
    out(JSON.stringify({ data: { createProjectV2Field: { projectV2Field: { id: 'F-' + name } } } }));
    process.exit(0);
  }
  if (qarg.includes('updateProjectV2Field')) {
    out(JSON.stringify({ data: { updateProjectV2Field: { projectV2Field: { id: 'F' } } } }));
    process.exit(0);
  }
  out(JSON.stringify(cfg.graphqlJson ?? { data: {} }));
  process.exit(0);
}
if (args[0] === 'api' && args[1] && args[1].startsWith('repos/') && args[1].endsWith('/comments')) {
  out(JSON.stringify(cfg.issueComments ?? []) + '\\n');
  process.exit(0);
}
if (args[0] === 'pr' && args[1] === 'create') {
  if (cfg.prFail) fail(cfg.prError || 'a pull request for branch already exists');
  out((cfg.prUrl ?? 'https://github.com/o/r/pull/42') + '\\n');
  process.exit(0);
}
if (args[0] === 'pr' && args[1] === 'list') {
  out(JSON.stringify(cfg.prList ?? []));
  process.exit(0);
}
if (args[0] === 'run' && args[1] === 'list') {
  out(JSON.stringify(cfg.runList ?? []));
  process.exit(0);
}
if (args[0] === 'workflow' && args[1] === 'run') {
  if (cfg.dispatchFail) fail(cfg.dispatchError || 'dispatch failed');
  process.exit(0);
}
if (args[0] === 'echoenv') { out((process.env[args[1]] ?? '') + '\\n'); process.exit(0); }
if (args[0] === 'stdin') {
  let data = '';
  process.stdin.on('data', (c) => { data += c; });
  process.stdin.on('end', () => out(data));
  return;
}
if (args[0] === 'empty') process.exit(0);
process.exit(0);
`;

export function installFakeGh(config = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'fake-gh-'));
  const bin = join(dir, 'gh');
  writeFileSync(bin, SCRIPT);
  chmodSync(bin, 0o755);
  const configPath = join(dir, 'config.json');
  writeFileSync(configPath, JSON.stringify(config));
  const logPath = join(dir, 'calls.jsonl');
  writeFileSync(logPath, '');

  const oldPath = process.env.PATH;
  const oldConfig = process.env.GH_FAKE_CONFIG;
  const oldLog = process.env.GH_FAKE_LOG;
  process.env.PATH = dir + delimiter + oldPath;
  process.env.GH_FAKE_CONFIG = configPath;
  process.env.GH_FAKE_LOG = logPath;

  return {
    dir,
    calls() {
      return readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    },
    setConfig(next) {
      writeFileSync(configPath, JSON.stringify(next));
    },
    restore() {
      process.env.PATH = oldPath;
      if (oldConfig === undefined) delete process.env.GH_FAKE_CONFIG;
      else process.env.GH_FAKE_CONFIG = oldConfig;
      if (oldLog === undefined) delete process.env.GH_FAKE_LOG;
      else process.env.GH_FAKE_LOG = oldLog;
    },
  };
}
