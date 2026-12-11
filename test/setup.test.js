import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prUrlFrom, openSetupPr, gatewayPolicy, gatewayHost } from '../lib/setup.js';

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

const PR_URL = 'https://github.com/o/r/pull/42';

test('prUrlFrom reads the plain-text URL gh pr create prints', () => {
  assert.equal(prUrlFrom(`${PR_URL}\n`), PR_URL);
});

test('prUrlFrom tolerates progress lines before the URL', () => {
  assert.equal(prUrlFrom(`Warning: 3 uncommitted changes\n${PR_URL}\n`), PR_URL);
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
