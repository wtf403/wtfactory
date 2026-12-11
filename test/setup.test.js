import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  prUrlFrom,
  openSetupPr,
  gatewayPolicy,
  gatewayHost,
  preflight,
  renderFactory,
  stepBoard,
  FACTORY_INSTALL_FILES,
  factoryFileContents,
} from '../lib/setup.js';
import { installFakeGh } from './helpers/fake-gh.js';

test('the session controller is installed into target repos (regression: P0.1)', () => {
  const dest = FACTORY_INSTALL_FILES.map((f) => f.to);
  assert.ok(dest.includes('.github/factory/chat-session.mjs'));
  assert.ok(dest.includes('.github/workflows/factory-session.yml'));
  const files = factoryFileContents();
  assert.equal(files.length, 2);
  for (const f of files) {
    assert.ok(f.body.length > 500, `${f.to} must ship real content`);
    assert.equal(f.from, f.to, 'installed from the package copy of the same path');
  }
  const controller = files.find((f) => f.to.endsWith('chat-session.mjs')).body;
  assert.match(controller, /claimState/);
  const session = files.find((f) => f.to.endsWith('factory-session.yml')).body;
  assert.match(session, /chat-session\.mjs --dispatch/);
  assert.match(session, /PROJECT_URL/);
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
  const egress = out.split('network:')[1].split('runs-on:')[0];
  for (const eco of ['defaults', 'github', 'node', 'python']) {
    assert.match(egress, new RegExp(`^\\s+- ${eco}$`, 'm'), `${eco} stays allowed`);
  }
  for (const eco of ['containers', 'linux-distros', 'go', 'rust', 'ruby', 'java', 'dotnet', 'php',
    'swift', 'dart', 'terraform', 'chrome', 'playwright', 'powershell', 'latex']) {
    assert.doesNotMatch(egress, new RegExp(`^\\s+- ${eco}$`, 'm'), `${eco} must not be pre-allowed`);
  }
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

// --- ARC/DinD CLI proxy mount fix -------------------------------------------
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
