import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  prUrlFrom,
  openSetupPr,
  findOpenPr,
  gatewayPolicy,
  gatewayHost,
  preflight,
  renderFactory,
  stepBoard,
  FACTORY_INSTALL_FILES,
  factoryFileContents,
  isPromptCancel,
  askPrompt,
  installationIdFrom,
  resolveSecretInputs,
  initSummary,
  setupCommitPaths,
  planAdmissionLabel,
  stepAdmissionLabel,
  POLICY_PATH,
  policyFileBody,
  stepApp,
  stepVarsSecrets,
  stepRunner,
  stepWorkflows,
} from '../lib/setup.js';
import { installFakeGh } from './helpers/fake-gh.js';

test('the session controller is installed into target repos (regression: P0.1)', () => {
  const dest = FACTORY_INSTALL_FILES.map((f) => f.to);
  assert.ok(dest.includes('.github/factory/chat-session.mjs'));
  assert.ok(dest.includes('.github/workflows/factory-session.yml'));
  assert.ok(dest.includes('.github/factory/board-sync.mjs'), 'the board sync ships with the controller');
  assert.ok(dest.includes('.github/workflows/factory-board-sync.yml'));
  assert.ok(dest.includes('.github/factory/README.md'), 'the README explaining the controller ships with it (D5)');
  assert.ok(dest.includes('.github/factory/verifier.mjs'), 'the independent verifier ships with the controller');
  assert.ok(dest.includes('.github/workflows/factory-verify.yml'));
  const files = factoryFileContents();
  assert.equal(files.length, 7);
  for (const f of files) {
    assert.ok(f.body.length > 500, `${f.to} must ship real content`);
    assert.equal(f.from, f.to, 'installed from the package copy of the same path');
  }
  const controller = files.find((f) => f.to.endsWith('chat-session.mjs')).body;
  assert.match(controller, /claimState/);
  const session = files.find((f) => f.to.endsWith('factory-session.yml')).body;
  assert.match(session, /chat-session\.mjs --dispatch/);
  assert.match(session, /PROJECT_URL/);
  const sync = files.find((f) => f.to.endsWith('board-sync.mjs')).body;
  assert.match(sync, /planSync/);
  const syncWorkflow = files.find((f) => f.to.endsWith('factory-board-sync.yml')).body;
  assert.match(syncWorkflow, /board-sync\.mjs/);
});

test('the board sync can authenticate as the factory App instead of a PAT (T-062)', () => {
  const files = factoryFileContents();
  const syncWorkflow = files.find((f) => f.to.endsWith('factory-board-sync.yml')).body;
  const session = files.find((f) => f.to.endsWith('factory-session.yml')).body;
  assert.match(syncWorkflow, /uses: actions\/create-github-app-token@v2/);
  assert.match(syncWorkflow, /app-id: \$\{\{ vars\.APP_ID \}\}/);
  assert.match(syncWorkflow, /private-key: \$\{\{ secrets\.APP_PRIVATE_KEY \}\}/);
  // either credential works; the PAT wins when both are present
  const fallback = 'GH_TOKEN: ${{ secrets.GH_AW_GITHUB_TOKEN || steps.app-token.outputs.token }}';
  assert.ok(syncWorkflow.split(fallback).length - 1 >= 2, 'both the preflight and the sync step use the fallback');
  // a repo with only the PAT (no App) must still work: the mint is optional
  assert.match(syncWorkflow, /continue-on-error: true/);
  assert.match(syncWorkflow, /APP_ID \+ APP_PRIVATE_KEY/);
  // the controller dispatches workflow runs (actions: write), which the App lacks
  assert.match(session, /secrets\.GH_AW_GITHUB_TOKEN/);
});

test('openSetupPr names the controller files in the PR body', () => {
  const calls = [];
  const run = (args) => { calls.push(args); return { status: 0, stdout: 'https://github.com/o/r/pull/7\n', stderr: '' }; };
  openSetupPr({ repo: 'o/r', branch: 'b', base: 'main', boardUrl: 'https://b', extraFiles: ['.github/factory/chat-session.mjs'], run });
  const body = calls[0][calls[0].indexOf('--body') + 1];
  assert.match(body, /chat-session\.mjs/);
});

test('gatewayPolicy has no default endpoint (regression: P0-7)', () => {
  const p = gatewayPolicy('');
  assert.equal(p.base, '');
  assert.match(p.error, /--pi-base/);
  assert.equal(gatewayPolicy(undefined).error, gatewayPolicy('').error);
});

test('gatewayPolicy accepts https and trims trailing slashes', () => {
  assert.deepEqual(gatewayPolicy('https://gw.example.com/v1/'), { base: 'https://gw.example.com/v1' });
});

test('gatewayPolicy refuses plaintext http to a non-loopback host', () => {
  const p = gatewayPolicy('http://77.110.124.102:8081');
  assert.match(p.error, /clear text/);
  assert.match(p.error, /--insecure-http/);
});

test('gatewayPolicy allows loopback http but warns', () => {
  const p = gatewayPolicy('http://127.0.0.1:8080');
  assert.equal(p.error, undefined);
  assert.match(p.warning, /plaintext HTTP/);
  assert.equal(gatewayPolicy('http://localhost:8080').error, undefined);
});

test('gatewayPolicy allows http only with an explicit opt-in, and still warns', () => {
  const p = gatewayPolicy('http://10.0.0.5:8081', { allowHttp: true });
  assert.equal(p.error, undefined);
  assert.match(p.warning, /clear text/);
});

test('gatewayPolicy rejects non-http schemes and junk', () => {
  assert.match(gatewayPolicy('ftp://x/y').error, /http\(s\)/);
  assert.match(gatewayPolicy('not a url').error, /Invalid/);
  assert.equal(gatewayHost('https://gw.example.com:8443/v1'), 'gw.example.com');
});

test('gatewayHost reduces a gateway URL to the bare host allowed by network.allowed', () => {
  assert.equal(gatewayHost('https://gw.example.com/v1'), 'gw.example.com');
  // loopback is gh-aw's `local` ecosystem id (a raw IP or [::1] is rejected)
  assert.equal(gatewayHost('http://127.0.0.1:8080/v1'), 'local');
  assert.equal(gatewayHost('gw.example.com:9000/v1'), 'gw.example.com');
});

const PR_URL = 'https://github.com/o/r/pull/42';

test('prUrlFrom reads the plain-text URL gh pr create prints', () => {
  assert.equal(prUrlFrom(`${PR_URL}\n`), PR_URL);
});

test('prUrlFrom tolerates progress lines before the URL', () => {
  assert.equal(prUrlFrom(`Warning: 3 uncommitted changes\n${PR_URL}\n`), PR_URL);
});

test('prUrlFrom keeps the last URL and accepts a trailing slash', () => {
  assert.equal(prUrlFrom(`https://github.com/o/r/pull/1\n${PR_URL}/\n`), `${PR_URL}/`);
});

test('prUrlFrom rejects output with no PR URL', () => {
  assert.throws(() => prUrlFrom('not a url'), /did not print a PR URL/);
});

test('openSetupPr treats gh output as text (regression: I-2)', () => {
  const calls = [];
  const run = (args) => {
    calls.push(args);
    // Exactly what `gh pr create` does: plain text, no --json.
    return { status: 0, stdout: `${PR_URL}\n`, stderr: '' };
  };
  const url = openSetupPr({ repo: 'o/r', branch: 'factory/setup', base: 'main', boardUrl: 'https://b', run });
  assert.equal(url, PR_URL);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(0, 3), ['pr', 'create', '--repo']);
  assert.ok(!calls[0].includes('--json'), 'gh pr create has no --json flag');
});

test('openSetupPr surfaces a gh failure with stderr', () => {
  const run = () => ({ status: 1, stdout: '', stderr: 'a pull request for branch already exists' });
  assert.throws(
    () => openSetupPr({ repo: 'o/r', branch: 'b', base: 'main', boardUrl: 'https://b', run }),
    /already exists/,
  );
});

test('openSetupPr runs the real gh and returns its PR URL', (t) => {
  const fake = installFakeGh({ prUrl: 'https://github.com/o/r/pull/9' });
  t.after(() => fake.restore());

  const url = openSetupPr({ repo: 'o/r', branch: 'factory/setup', base: 'trunk', boardUrl: 'https://board' });
  assert.equal(url, 'https://github.com/o/r/pull/9');

  const call = fake.calls()[0];
  assert.deepEqual(call.slice(0, 3), ['pr', 'create', '--repo']);
  assert.equal(call[call.indexOf('--head') + 1], 'factory/setup');
  assert.equal(call[call.indexOf('--base') + 1], 'trunk');
  assert.match(call[call.indexOf('--body') + 1], /Board: https:\/\/board/);
});

test('preflight lists every missing tool, and nothing when the toolchain is ready', (t) => {
  const fake = installFakeGh({ authStatus: 0, awStatus: 0 });
  t.after(() => fake.restore());

  assert.deepEqual(preflight(), []);

  fake.setConfig({ authStatus: 1, awStatus: 1 });
  const missing = preflight();
  assert.ok(missing.includes('gh auth login'));
  assert.ok(missing.includes('gh extension install github/gh-aw'));

  // board / dry runs do not use gh aw: do not block on it (regression: I-10).
  assert.ok(!preflight({ aw: false }).includes('gh extension install github/gh-aw'));
});

test('preflight checks the gh token scopes a real install needs (T-041)', (t) => {
  const fake = installFakeGh({ authStatus: 0, awStatus: 0, oauthScopes: 'repo, workflow' });
  t.after(() => fake.restore());

  const missing = preflight({ scopes: ['repo', 'workflow', 'project'] });
  assert.equal(missing.length, 1);
  assert.match(missing[0], /gh token scope: project/);
  assert.match(missing[0], /gh auth refresh -s project/);

  fake.setConfig({ authStatus: 0, awStatus: 0, oauthScopes: 'repo, workflow, project' });
  assert.deepEqual(preflight({ scopes: ['repo', 'workflow', 'project'] }), []);

  // An App token / fine-grained PAT has no X-OAuth-Scopes header: do not block.
  fake.setConfig({ authStatus: 0, awStatus: 0, oauthScopes: null });
  assert.deepEqual(preflight({ scopes: ['project'] }), []);

  // No requested scopes: no extra gh call and no behaviour change.
  fake.setConfig({ authStatus: 0, awStatus: 0, oauthScopes: 'repo' });
  assert.deepEqual(preflight(), []);
});

test('renderFactory fills every template token', () => {
  const out = renderFactory({
    projectUrl: 'https://github.com/orgs/acme/projects/3',
    runnerLabel: 'acme-runner',
    piModel: 'acme-model',
    gatewayHost: 'gw.example.com',
  });
  assert.doesNotMatch(out, /__[A-Z_]+__/);
  assert.match(out, /https:\/\/github\.com\/orgs\/acme\/projects\/3/);
  assert.match(out, /^runs-on: acme-runner$/m);
  assert.match(out, /gw\.example\.com/);
  assert.match(out, /acme-model/);
});

test('renderFactory ships a hardened AW: fail-closed App, least-privilege egress, concurrency guard', () => {
  const out = renderFactory({ projectUrl: 'https://github.com/users/o/projects/1', runnerLabel: 'r', piModel: 'm', gatewayHost: 'gw.example.com' });
  assert.doesNotMatch(out, /ignore-if-missing: true/);
  assert.equal((out.match(/ignore-if-missing: false/g) || []).length, 2, 'both App blocks fail closed');
  assert.match(out, /^concurrency:$/m);
  // One scanner only: the AW never schedules its own board scan (F9).
  assert.doesNotMatch(out, /^\s+schedule:/m);
  assert.ok(out.includes('group: factory-${{ github.event.inputs.issue_number || github.event.issue.number || \'factory\' }}'));
  assert.match(out, /^  cancel-in-progress: false$/m);
  const egress = out.split('network:')[1].split('runs-on:')[0];
  for (const eco of ['defaults', 'github', 'node', 'python']) {
    assert.match(egress, new RegExp(`^\\s+- ${eco}$`, 'm'), `${eco} stays allowed`);
  }
  for (const eco of ['containers', 'linux-distros', 'go', 'rust', 'ruby', 'java', 'dotnet', 'php',
    'swift', 'dart', 'terraform', 'chrome', 'playwright', 'powershell', 'latex']) {
    assert.doesNotMatch(egress, new RegExp(`^\\s+- ${eco}$`, 'm'), `${eco} must not be pre-allowed`);
  }
});

// F10: the shipped template is the product. If this repo's own workflow has a
// section or rule the template lacks, every user gets an older workflow. The
// engine/runner/gateway blocks are configuration and legitimately differ; the
// prose body after the frontmatter must not.
test('the shipped workflow template does not drift from this repo\'s own workflow (regression: F10)', () => {
  const rendered = renderFactory({ ...VALID_TEMPLATE_VALUES, projectUrl: 'https://github.com/users/wtf403/projects/30' });
  const repoWorkflow = readFileSync('.github/workflows/factory.md', 'utf8');
  const body = (md) => md.split(/^---$/m).slice(2).join('---');
  // Board URL and engine identity are per-install values, not shared prose.
  const comparable = (md) => body(md).split('\n')
    .filter((l) => !/^(Board project|Harness):/.test(l.trim()))
    .join('\n').replace(/\s+/g, ' ').trim();
  assert.equal(comparable(rendered), comparable(repoWorkflow));
});

test('stepBoard dry-run returns a placeholder instead of touching GitHub', async () => {
  const r = await stepBoard({ owner: 'acme', title: 'Board', dry: true });
  assert.match(r.url, /^https:\/\/github\.com\/users\/OWNER\/projects\/1$/);
});

const VALID_TEMPLATE_VALUES = {
  projectUrl: 'https://github.com/users/o/projects/1',
  runnerLabel: 'arc-factory',
  piModel: 'gpt-4o-mini',
  gatewayHost: 'gw.example.com',
};

test('renderFactory rejects YAML injection through every substituted value', () => {
  const payloads = {
    projectUrl: 'https://github.com/users/o/projects/1\nruns-on: self-hosted',
    runnerLabel: 'x\nruns-on: self-hosted',
    piModel: 'm\npermissions: write-all',
    gatewayHost: 'gw.example.com\n  - evil.example.com',
  };
  for (const [field, payload] of Object.entries(payloads)) {
    assert.throws(() => renderFactory({ ...VALID_TEMPLATE_VALUES, [field]: payload }),
      /single line/, `${field} must reject a newline payload`);
  }
});

test('renderFactory rejects values that are not the expected shape', () => {
  const bad = {
    projectUrl: 'javascript:alert(1)',
    runnerLabel: 'a b',
    piModel: 'a"b',
    gatewayHost: 'http://gw.example.com',
  };
  for (const [field, value] of Object.entries(bad)) {
    assert.throws(() => renderFactory({ ...VALID_TEMPLATE_VALUES, [field]: value }), undefined, field);
  }
});

test('findOpenPr reuses an existing open setup PR (regression: I-6)', () => {
  const calls = [];
  const run = (args) => { calls.push(args); return [{ url: 'https://github.com/o/r/pull/9' }]; };
  assert.equal(findOpenPr({ repo: 'o/r', head: 'factory/setup', run }), 'https://github.com/o/r/pull/9');
  assert.deepEqual(calls[0].slice(0, 6), ['pr', 'list', '--repo', 'o/r', '--head', 'factory/setup']);
  assert.equal(findOpenPr({ repo: 'o/r', head: 'factory/setup', run: () => [] }), null);
  assert.equal(findOpenPr({ repo: 'o/r', head: 'factory/setup', run: () => null }), null);
});

test('a cancelled prompt aborts instead of becoming a literal secret (regression: I-17)', async () => {
  // clack resolves a cancelled prompt to a symbol; String(symbol) is non-empty.
  assert.equal(isPromptCancel(Symbol('clack:cancel')), true);
  assert.equal(isPromptCancel('Symbol(clack:cancel)'), false);
  assert.equal(isPromptCancel(''), false);
  assert.equal(isPromptCancel(null), false);

  assert.equal(await askPrompt(Promise.resolve('arc-factory')), 'arc-factory');
  assert.equal(await askPrompt(Promise.resolve('')), '');
  await assert.rejects(
    askPrompt(Promise.resolve(Symbol('clack:cancel'))),
    (e) => e.name === 'CancelledError' && /cancelled/.test(e.message),
  );
});

test('--yes resolves secrets from the environment and never prompts (regression: I-11)', async () => {
  let asked = 0;
  const ask = async () => { asked++; return 'prompted'; };

  assert.deepEqual(
    await resolveSecretInputs({ yes: true, env: { PI_API_KEY: 'pk', APP_PRIVATE_KEY: 'pem', APP_ID: '42' }, ask }),
    { piKey: 'pk', appKey: 'pem', appId: '42' },
  );
  // Missing values are skipped, not prompted for: unattended installs must not block on a TTY.
  assert.deepEqual(await resolveSecretInputs({ yes: true, env: {}, ask }), { piKey: '', appKey: '', appId: '' });
  assert.equal(asked, 0);
});

test('without --yes an env var wins over the prompt and the client id is only asked with a key', async () => {
  const asked = [];
  const ask = async (kind) => { asked.push(kind); return kind === 'appId' ? 'id-from-prompt' : ''; };

  assert.deepEqual(await resolveSecretInputs({ env: { PI_API_KEY: 'env-key' }, ask }),
    { piKey: 'env-key', appKey: '', appId: '' });
  assert.deepEqual(asked, ['appKey'], 'the key already in the environment is not asked for');

  asked.length = 0;
  assert.deepEqual(await resolveSecretInputs({ env: { APP_PRIVATE_KEY: 'pem' }, ask }),
    { piKey: '', appKey: 'pem', appId: 'id-from-prompt' });
  assert.deepEqual(asked, ['piKey', 'appId']);
});

test('installationIdFrom accepts digits only', () => {
  assert.equal(installationIdFrom(' 123 '), '123');
  assert.equal(installationIdFrom('12a'), undefined);
  assert.equal(installationIdFrom(''), undefined);
  assert.equal(installationIdFrom(undefined), undefined);
});

// A manifest code carries the App's private key, so the exchange is what lets
// the user skip the manual PEM prompt (github-layer P1-5).
test('a manifest code becomes the App credentials without a PEM prompt (regression: P1-5)', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs1', format: 'pem' });
  const gh = installFakeGh({
    login: 'alice',
    appOwner: 'alice',
    manifestConversion: { id: 42, slug: 'alice-factory', pem, client_id: 'Iv1.abc' },
  });
  try {
    const app = await stepApp({ appSlug: 'alice-factory', dry: false, skip: false, yes: true, env: {}, manifestCode: 'code123' });
    assert.equal(app.appSlug, 'alice-factory');
    assert.equal(app.appId, 'Iv1.abc');
    assert.equal(app.appKey, pem);
    assert.ok(gh.calls().some((a) => a.join(' ').includes('app-manifests/code123/conversions')));
  } finally {
    gh.restore();
  }
});

test('the manifest App credentials are written without prompting (regression: P1-5)', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs1', format: 'pem' });
  const gh = installFakeGh({});
  try {
    const res = await stepVarsSecrets({
      repo: 'o/r', boardUrl: 'https://github.com/users/o/projects/1',
      piBase: 'https://gw.example.com', piModel: 'm', dry: false, yes: true, env: {},
      appKey: pem, appId: 'Iv1.abc',
    });
    assert.equal(res.appPrivateKey, true);
    const calls = gh.calls().map((a) => a.join(' '));
    assert.ok(calls.some((c) => c.startsWith('variable set APP_ID')));
    assert.ok(calls.some((c) => c.startsWith('secret set APP_PRIVATE_KEY')));
  } finally {
    gh.restore();
  }
});

test('an invalid App private key is never stored as a secret', async () => {
  const gh = installFakeGh({});
  try {
    await assert.rejects(
      stepVarsSecrets({
        repo: 'o/r', boardUrl: 'https://b', piBase: 'https://gw.example.com', piModel: 'm',
        dry: false, yes: true, env: {}, appKey: 'not-a-key', appId: 'x',
      }),
      /not a valid PEM/,
    );
    assert.ok(!gh.calls().some((a) => a.join(' ').startsWith('secret set APP_PRIVATE_KEY')));
  } finally {
    gh.restore();
  }
});

test('a failed secrets step still reports the secrets it already set (T-088)', async () => {
  const gh = installFakeGh({});
  try {
    const result = {};
    await assert.rejects(
      stepVarsSecrets({
        repo: 'o/r', boardUrl: 'https://b', piBase: 'https://gw.example.com', piModel: 'm',
        dry: false, yes: true, env: { PI_API_KEY: 'sk-test' }, appKey: 'not-a-key', appId: 'x', result,
      }),
      /not a valid PEM/,
    );
    // The summary reads this object after the throw: OPENAI_API_KEY was set.
    assert.deepEqual(result, { openai: true, appPrivateKey: false });
    assert.ok(gh.calls().some((a) => a.join(' ').startsWith('secret set OPENAI_API_KEY')));
  } finally {
    gh.restore();
  }
});

test('initSummary reports what was installed and what is still missing', () => {
  const done = initSummary({
    repo: 'o/r',
    boardUrl: 'https://github.com/users/o/projects/1',
    branch: 'factory/setup',
    pr: 'https://github.com/o/r/pull/7',
    runnerLabel: 'arc-factory',
    namespace: 'arc-runners',
    secrets: { openai: true, appPrivateKey: false },
  });
  assert.ok(done.some((l) => l.includes('pull/7')));
  assert.ok(done.some((l) => /OPENAI_API_KEY:\s+set/.test(l)));
  assert.ok(done.some((l) => /APP_PRIVATE_KEY:\s+NOT set/.test(l)));
  assert.ok(done.some((l) => /Next:/.test(l)));

  const dry = initSummary({ repo: 'o/r', boardUrl: 'b', branch: 'factory/setup', runnerLabel: 'r', namespace: 'ns', dry: true });
  assert.ok(dry.some((l) => /dry run: no PR/.test(l)));
  assert.ok(dry.some((l) => /nothing was changed/.test(l)));

  // A real run is never labeled a dry run, even when it made no PR (T-088).
  const real = initSummary({ repo: 'o/r', boardUrl: 'b', branch: 'factory/setup', runnerLabel: 'r', namespace: 'ns', dry: false });
  assert.ok(real.some((l) => /branch factory\/setup \(no PR\)/.test(l)));
  assert.ok(!real.some((l) => /dry run/.test(l)));
  const installed = initSummary({ repo: 'o/r', boardUrl: 'b', branch: 'factory/setup', installed: true, runnerLabel: 'r', namespace: 'ns' });
  assert.ok(installed.some((l) => /already installed \(no PR needed\)/.test(l)));
});

test('the setup commit stages the compiled .github tree, including the action lock (regression: P2-2)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-add-'));
  try {
    const git = (...args) => spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
    assert.equal(git('init', '-q').status, 0);
    mkdirSync(join(dir, '.github', 'aw'), { recursive: true });
    mkdirSync(join(dir, '.github', 'workflows'), { recursive: true });
    mkdirSync(join(dir, '.github', 'factory'), { recursive: true });
    writeFileSync(join(dir, '.github', 'aw', 'actions-lock.json'), '{}\n');
    writeFileSync(join(dir, '.github', 'workflows', 'factory.md'), 'x\n');
    writeFileSync(join(dir, '.github', 'workflows', 'factory.lock.yml'), 'x\n');
    writeFileSync(join(dir, '.github', 'factory', 'chat-session.mjs'), 'x\n');
    writeFileSync(join(dir, 'arc-scaleset.yaml'), 'x\n');
    // The real caller passes the installed file list as plain paths.
    const extra = ['.github/factory/chat-session.mjs', 'arc-scaleset.yaml'];
    assert.deepEqual(setupCommitPaths(extra), ['-A', '.github', 'arc-scaleset.yaml']);
    assert.equal(git('add', ...setupCommitPaths(extra)).status, 0);
    const staged = git('diff', '--cached', '--name-only').stdout;
    for (const f of ['.github/aw/actions-lock.json', '.github/workflows/factory.md', '.github/workflows/factory.lock.yml', '.github/factory/chat-session.mjs', 'arc-scaleset.yaml']) {
      assert.ok(staged.includes(f), `${f} must be staged`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the release dry run exercises a real init plan, not a hidden no-op (regression: installer-flow §4)', () => {
  const lines = readFileSync('.github/workflows/release.yml', 'utf8').split('\n');
  const at = lines.findIndex((l) => /- name: Dry-run installer/.test(l));
  assert.ok(at >= 0, 'release.yml must keep a Dry-run installer step');
  const block = [];
  for (let i = at + 1; i < lines.length && !/^\s{6}- name:/.test(lines[i]); i++) block.push(lines[i]);
  const step = block.join('\n');
  assert.doesNotMatch(step, /\|\|\s*true/, 'a failing dry run must fail the build, not be swallowed');
  assert.match(step, /init wtf403\/wtfactory --dry-run/, 'the dry run must target an existing repo so it reaches the real plan');
  assert.match(step, /GH_TOKEN:/, 'repoExists needs a token in CI');
  assert.match(step, /Dry run complete/, 'the step must assert the plan actually completed');
});

test('the admission label is planned from the labels already on the repo', () => {
  assert.deepEqual(planAdmissionLabel({ labels: ['bug', 'docs'], name: 'factory' }), { create: true, name: 'factory' });
  assert.deepEqual(planAdmissionLabel({ labels: ['factory'], name: 'factory' }), { create: false, name: 'factory' });
});

test('the install creates the admission label once (regression: F5 follow-up)', async () => {
  const calls = [];
  const run = (args) => {
    calls.push(args);
    if (args[1] === 'list') return { status: 0, stdout: JSON.stringify([{ name: 'bug' }]), stderr: '' };
    return { status: 0, stdout: '', stderr: '' };
  };
  const created = await stepAdmissionLabel({ repo: 'o/r', dry: false, run });
  assert.equal(created.created, true);
  const create = calls.find((a) => a[1] === 'create');
  assert.ok(create, 'a missing label must be created');
  assert.deepEqual(create.slice(0, 4), ['label', 'create', 'factory', '--repo']);

  const again = [];
  const run2 = (args) => {
    again.push(args);
    if (args[1] === 'list') return { status: 0, stdout: JSON.stringify([{ name: 'factory' }]), stderr: '' };
    return { status: 0, stdout: '', stderr: '' };
  };
  const second = await stepAdmissionLabel({ repo: 'o/r', dry: false, run: run2 });
  assert.equal(second.created, false);
  assert.ok(!again.some((a) => a[1] === 'create'), 'an existing label must not be overwritten');

  const dryCalls = [];
  await stepAdmissionLabel({ repo: 'o/r', dry: true, run: (a) => { dryCalls.push(a); return { status: 0, stdout: '', stderr: '' }; } });
  assert.equal(dryCalls.length, 0, 'a dry run writes nothing');

  // The listing is one capped page: a label that exists but was past it makes
  // `gh label create` fail with "already exists", which is not an install failure.
  const raced = await stepAdmissionLabel({
    repo: 'o/r',
    dry: false,
    run: (args) => (args[1] === 'list'
      ? { status: 0, stdout: JSON.stringify([]), stderr: '' }
      : { status: 1, stdout: '', stderr: 'HTTP 422: Validation Failed (already_exists) label already exists' }),
  });
  assert.equal(raced.created, false, 'an existing label is not a failure');
});

test('the installer ships a default policy file', () => {
  assert.equal(POLICY_PATH, '.github/factory-policy.yml');
  const body = policyFileBody();
  assert.match(body, /max_merge_risk: High/);
  assert.match(body, /max_changed_lines: 1500/);
  assert.match(body, /protected_paths:/);
});

// Files the installer reads at runtime from the package. A file that is shipped
// to the target repo but missing from the npm tarball breaks `npx wtfactory init`
// only for real users, never in this checkout.
test('every file the installer reads is published in the npm package (regression: P0.1)', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const coveredBy = (pattern, file) => {
    if (pattern === file) return true;
    if (pattern.endsWith('/**/*')) return file.startsWith(pattern.slice(0, -'**/*'.length));
    return false;
  };
  const required = [
    ...FACTORY_INSTALL_FILES.map((f) => f.from),
    'templates/factory.md',
    'templates/factory-policy.yml',
    'templates/arc-scaleset.yaml',
    'templates/agent-factory/app-manifest.json',
    'templates/agent-factory/create-app.html',
  ];
  for (const f of required) {
    assert.ok(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').length > 0, `${f} exists`);
    assert.ok(
      pkg.files.some((pattern) => coveredBy(pattern, f)),
      `${f} is read by the installer but not matched by package.json files`,
    );
  }
});

// --- ARC/DinD agent-job staging fixes ---------------------------------------
// gh-aw v0.88.7 stages the Copilot CLI on ARC/DinD even when the engine is pi,
// and the stock actions-runner image has no copilot binary: the staging step
// runs `cp "" ...` and kills the agent job before Pi CLI starts. The template
// seeds a stub on PATH; prove the staging step then succeeds, that the stub
// fails loudly if Copilot is ever really invoked, and that a real CLI is left
// alone.
function extractStubScript(md) {
  const lines = md.split('\n');
  const step = lines.findIndex((l) => l.includes('- name: Seed Copilot CLI stub'));
  assert.ok(step >= 0, 'the stub step is declared');
  const run = lines.findIndex((l, i) => i > step && l.trim() === 'run: |');
  assert.ok(run >= 0, 'the stub step has a run block');
  const script = [];
  for (let i = run + 1; i < lines.length; i++) {
    if (lines[i].trim() === '') { script.push(''); continue; }
    if (!lines[i].startsWith('      ')) break;
    script.push(lines[i].slice(6));
  }
  return script.join('\n');
}

// The exact staging step gh-aw v0.88.7 emits for ARC/DinD: no -ef guard, so an
// empty COPILOT_SRC is `cp ""`.
const COPILOT_STAGING_STEP = [
  'mkdir -p "${RUNNER_TEMP}/gh-aw/bin"',
  'COPILOT_SRC="$(command -v copilot)"',
  'cp "$COPILOT_SRC" "${RUNNER_TEMP}/gh-aw/bin/copilot"',
  'chmod +x "${RUNNER_TEMP}/gh-aw/bin/copilot"',
].join('\n');

test('the template seeds a Copilot stub so ARC/DinD staging cannot fail the agent job', () => {
  const md = renderFactory(VALID_TEMPLATE_VALUES);
  assert.match(md.split('\n---\n')[0], /- name: Seed Copilot CLI stub for ARC\/DinD staging/,
    'the step must be in the frontmatter, not the markdown body');
  const script = extractStubScript(md);
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-copilot-'));
  try {
    const runnerTemp = join(dir, 'runner');
    mkdirSync(runnerTemp, { recursive: true });
    const ghPath = join(dir, 'github_path');
    writeFileSync(ghPath, '');
    const env = { ...process.env, RUNNER_TEMP: runnerTemp, GITHUB_PATH: ghPath };
    let r = spawnSync('bash', ['-c', script], { env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const stubDir = readFileSync(ghPath, 'utf8').trim();
    assert.match(stubDir, /copilot-stub$/);

    r = spawnSync('bash', ['-c', COPILOT_STAGING_STEP], {
      env: { ...env, PATH: `${stubDir}:${process.env.PATH}` }, encoding: 'utf8',
    });
    assert.equal(r.status, 0, `staging must succeed on a runner without copilot, got: ${r.stderr}`);
    const staged = spawnSync(join(runnerTemp, 'gh-aw', 'bin', 'copilot'), [], { encoding: 'utf8' });
    assert.equal(staged.status, 127);
    assert.match(staged.stderr, /copilot CLI is not installed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the Copilot stub step leaves a real CLI alone', () => {
  const script = extractStubScript(renderFactory(VALID_TEMPLATE_VALUES));
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-copilot-'));
  try {
    const realDir = join(dir, 'real');
    mkdirSync(realDir);
    writeFileSync(join(realDir, 'copilot'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const ghPath = join(dir, 'github_path');
    writeFileSync(ghPath, '');
    const r = spawnSync('bash', ['-c', script], {
      env: { ...process.env, RUNNER_TEMP: join(dir, 'runner'), GITHUB_PATH: ghPath, PATH: `${realDir}:${process.env.PATH}` },
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(ghPath, 'utf8'), '', 'nothing is appended when copilot already exists');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Under DinD the daemon sees runner path X at /tmp/gh-aw/X (gh-aw's
// --docker-host-path-prefix), so start_cli_proxy.sh's `-v "$TLS_DIR:$TLS_DIR"`
// resolves to the runner root and the non-root proxy cannot write ca.crt.
// The pre-agent step rewrites those bind sources to the daemon-visible path.

const PROXY_SCRIPT = [
  'TLS_DIR=/tmp/gh-aw/difc-proxy-tls',
  'MCP_LOG_DIR=/tmp/gh-aw/mcp-logs',
  'docker run -d --name awmg-cli-proxy \\',
  '  --user "$(id -u):$(id -g)" \\',
  '  -v "$TLS_DIR:$TLS_DIR" \\',
  '  -v "$MCP_LOG_DIR:$MCP_LOG_DIR" \\',
  '  "$CONTAINER_IMAGE" proxy',
  '',
].join('\n');

// Pull the `run: |` block out of the pre-agent step. The template is the
// source of truth (the step is inlined in the installed workflow), so the test
// executes exactly what ships instead of a copy.
function preAgentRunBlock(md) {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => l === 'pre-agent-steps:');
  assert.notEqual(start, -1, 'template has a pre-agent-steps hook');
  const runIdx = lines.findIndex((l, i) => i > start && l.trim() === 'run: |');
  assert.notEqual(runIdx, -1, 'pre-agent step has an inline run block');
  const indent = lines[runIdx].search(/\S/);
  const block = [];
  for (let i = runIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() && line.search(/\S/) <= indent) break;
    block.push(line.slice(Math.min(line.length, indent + 2)));
  }
  return block.join('\n');
}

function runPreAgentStep({ dockerHost, script = PROXY_SCRIPT }) {
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-dind-'));
  try {
    mkdirSync(join(dir, 'gh-aw', 'actions'), { recursive: true });
    const path = join(dir, 'gh-aw', 'actions', 'start_cli_proxy.sh');
    writeFileSync(path, script);
    const env = { ...process.env, RUNNER_TEMP: dir };
    if (dockerHost === undefined) delete env.DOCKER_HOST;
    else env.DOCKER_HOST = dockerHost;
    const r = spawnSync('bash', ['-c', preAgentRunBlock(renderFactory(VALID_TEMPLATE_VALUES))], { env, encoding: 'utf8' });
    return { status: r.status, body: readFileSync(path, 'utf8'), stderr: r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('ARC/DinD pre-step mounts the CLI proxy TLS dir from the daemon-visible path', () => {
  const out = runPreAgentStep({ dockerHost: 'tcp://localhost:2375' });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.body, /-v "\/tmp\/gh-aw\$TLS_DIR:\$TLS_DIR"/);
  assert.match(out.body, /-v "\/tmp\/gh-aw\$MCP_LOG_DIR:\$MCP_LOG_DIR"/);
  assert.doesNotMatch(out.body, /-v "\$TLS_DIR:\$TLS_DIR"/);
  assert.doesNotMatch(out.body, /-v "\$MCP_LOG_DIR:\$MCP_LOG_DIR"/);
});

test('ARC/DinD pre-step is a no-op off DinD and idempotent on DinD', () => {
  const plain = runPreAgentStep({ dockerHost: 'unix:///var/run/docker.sock' });
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(plain.body, PROXY_SCRIPT);

  const first = runPreAgentStep({ dockerHost: 'tcp://127.0.0.1:2375' });
  assert.equal(first.status, 0, first.stderr);
  const second = runPreAgentStep({ dockerHost: 'tcp://127.0.0.1:2375', script: first.body });
  assert.equal(second.status, 0, second.stderr);
  assert.equal(second.body.match(/\/tmp\/gh-aw\$TLS_DIR/g).length, 1, 'prefix applied once');
});

test('ARC/DinD pre-step fails closed when start_cli_proxy.sh changes shape', () => {
  const out = runPreAgentStep({ dockerHost: 'tcp://localhost:2375', script: 'TLS_DIR=/tmp/gh-aw/difc-proxy-tls\n' });
  assert.notEqual(out.status, 0, 'a missing bind mount must not pass silently');
});

// The ARC scale set is part of the install, so it ships in the setup PR; it
// must never be written into whatever directory `init` was run from (running
// from the installer's source tree used to pollute it).
test('the ARC scale set ships in the setup PR and never lands in the cwd', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-cwd-'));
  const cwd = process.cwd();
  try {
    process.chdir(dir);
    await stepRunner({ org: 'o', repo: 'o/r', dry: false, runnerLabel: 'arc-x' });
    assert.equal(existsSync(join(dir, 'arc-scaleset.yaml')), false, 'init must not write into the cwd');

    await stepRunner({ org: 'o', repo: 'o/r', outDir: dir, dry: false, runnerLabel: 'arc-x' });
    assert.ok(existsSync(join(dir, 'arc-scaleset.yaml')), 'an explicit outDir still writes the file');
    assert.match(readFileSync(join(dir, 'arc-scaleset.yaml'), 'utf8'), /githubConfigUrl: "https:\/\/github.com\/o\/r"/);

    const wf = await stepWorkflows({
      repo: 'o/r', branch: 'factory/setup', boardUrl: 'https://github.com/users/o/projects/1',
      runnerLabel: 'arc-x', piModel: 'm', piBase: 'https://gw.example.com', dry: true,
      scaleSet: { owner: 'o', namespace: 'arc-runners', maxRunners: 8, containerMode: 'dind' },
    });
    assert.ok(wf.files.includes('arc-scaleset.yaml'), 'the dry-run plan lists the shipped scale set');
  } finally {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  }
});
