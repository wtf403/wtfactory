import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { gatewayPolicy, gatewayHost, renderFactory } from '../lib/setup.js';

/**
 * Minimal OpenAI-compatible gateway: the same protocol the Pi engine speaks
 * (POST /v1/chat/completions, bearer key, model + messages in, completion out).
 */
async function startMockGateway() {
  const seen = [];
  const server = createServer((req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: `no route ${req.method} ${req.url}` } }));
      return;
    }
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(raw); } catch { /* handled below */ }
      seen.push({ auth: req.headers.authorization, body });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        id: 'chatcmpl-mock',
        object: 'chat.completion',
        created: 0,
        model: body.model,
        choices: [{ index: 0, message: { role: 'assistant', content: 'pong from the mock gateway' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8 },
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    seen,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('installer gateway config drives a real OpenAI-protocol call end to end', async () => {
  const gw = await startMockGateway();
  try {
    // 1. What the installer accepts and stores as PI_PROVIDER_BASE_URL.
    const policy = gatewayPolicy(`${gw.base}/`);
    assert.equal(policy.error, undefined);
    assert.equal(policy.base, gw.base, 'trailing slash trimmed, port preserved');
    assert.match(policy.warning, /plaintext HTTP/);

    // 2. What it renders into the agentic workflow.
    const model = 'gpt-4o-mini';
    const rendered = renderFactory({
      projectUrl: 'https://github.com/orgs/o/projects/1',
      runnerLabel: 'arc-factory',
      piModel: model,
      gatewayHost: gatewayHost(policy.base),
    });
    assert.match(rendered, new RegExp(`^  model: openai/${model}$`, 'm'));
    assert.match(rendered, /OPENAI_BASE_URL: \$\{\{ vars\.PI_PROVIDER_BASE_URL \}\}/);
    assert.match(rendered, /^\s+- local$/m, 'loopback egress is the gh-aw local identifier');

    // 3. The client half: same URL, key and model the workflow exports.
    const res = await fetch(`${policy.base}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer test-key' },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: 'ping' }] }),
    });
    assert.equal(res.status, 200);
    const completion = await res.json();
    assert.equal(completion.choices[0].message.content, 'pong from the mock gateway');

    assert.equal(gw.seen.length, 1);
    assert.equal(gw.seen[0].auth, 'Bearer test-key');
    assert.equal(gw.seen[0].body.model, model);
    assert.equal(gw.seen[0].body.messages[0].content, 'ping');
  } finally {
    await gw.close();
  }
});

test('gatewayHost renders an egress entry gh-aw accepts (regression: IPv6 loopback)', () => {
  // bracketed IPv6 used to render as `- [::1]`: invalid YAML and an invalid domain
  const v6 = gatewayPolicy('http://[::1]:8080');
  assert.equal(v6.error, undefined);
  assert.equal(gatewayHost(v6.base), 'local');
  const rendered = renderFactory({
    projectUrl: 'https://github.com/orgs/o/projects/1',
    runnerLabel: 'arc-factory',
    piModel: 'gpt-4o-mini',
    gatewayHost: gatewayHost(v6.base),
  });
  assert.match(rendered, /^\s+- local$/m);
  assert.doesNotMatch(rendered, /\[::1\]/);

  assert.equal(gatewayHost('http://127.0.0.1:8080'), 'local');
  assert.equal(gatewayHost('http://localhost:8080'), 'local');
  assert.equal(gatewayHost('https://gw.example.com:8443/v1'), 'gw.example.com');
  assert.equal(gatewayHost('gw.example.com/v1'), 'gw.example.com');
  assert.equal(gatewayHost(''), '');
});
