import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderScaleSet, helmInstructions } from '../lib/arc.js';
import { renderFactory } from '../lib/setup.js';

const base = { githubConfigUrl: 'https://github.com/o' };

test('renderScaleSet leaves no unresolved template tokens', () => {
  const yaml = renderScaleSet(base);
  assert.doesNotMatch(yaml, /__[A-Z_]+__/);
});

test('runnerGroup is omitted by default and only emitted when requested (regression: A1)', () => {
  assert.doesNotMatch(renderScaleSet(base), /runnerGroup:/);
  assert.match(renderScaleSet({ ...base, runnerGroup: 'my-group' }), /^runnerGroup: "my-group"$/m);
});

test('runnerScaleSetName matches the workflow runs-on label (regression: A3)', () => {
  const label = 'my-runner';
  const yaml = renderScaleSet({ ...base, setName: label });
  assert.match(yaml, new RegExp(`^runnerScaleSetName: "${label}"$`, 'm'));
  const workflow = renderFactory({ projectUrl: 'u', runnerLabel: label, piModel: 'm', gatewayHost: 'h' });
  assert.match(workflow, new RegExp(`^runs-on: ${label}$`, 'm'));
});

test('helmInstructions documents provisioning of githubConfigSecret (regression: A2)', () => {
  const out = helmInstructions('my-runner');
  assert.match(out, /kubectl create secret generic arc-github-secret -n arc-runners/);
  assert.match(out, /github_app_private_key/);
  assert.match(out, /helm install my-runner /);
});
