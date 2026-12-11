import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderScaleSet, writeScaleSet, helmInstructions } from '../lib/arc.js';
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

test('helmInstructions substitutes the real owner (regression: literal <OWNER>)', () => {
  const out = helmInstructions('my-runner', 'acme');
  assert.doesNotMatch(out, /<OWNER>/);
  assert.match(out, /--set githubConfigUrl="https:\/\/github\.com\/acme"/);
  assert.match(out, /npx wtfactory arc --org acme/);
});

test('renderScaleSet substitutes the config URL and set name into the YAML', () => {
  const yaml = renderScaleSet({ githubConfigUrl: 'https://github.com/acme', setName: 'acme-runner' });
  assert.match(yaml, /^githubConfigUrl: "https:\/\/github\.com\/acme"$/m);
  assert.match(yaml, /^runnerScaleSetName: "acme-runner"$/m);
  assert.match(yaml, /^githubConfigSecret: arc-github-secret$/m);
  assert.match(yaml, /^containerMode:$/m);
  // No literal placeholder survives into the file the cluster admin runs helm with.
  assert.doesNotMatch(yaml, /<OWNER>/);
  assert.match(yaml, /npx wtfactory arc --org acme/);
});

test('renderScaleSet refuses to render a required URL as the string "undefined"', () => {
  // A missing value used to be substituted literally, producing a scale set
  // that only fails later at helm install time with a confusing error.
  assert.throws(() => renderScaleSet({}), /githubConfigUrl/);
  assert.throws(() => renderScaleSet({ githubConfigUrl: '' }), /githubConfigUrl/);
});

test('writeScaleSet creates the output directory and writes the rendered file', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'arc-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const opts = { githubConfigUrl: 'https://github.com/acme', setName: 'acme-runner' };
  const outDir = join(dir, 'nested', 'out');
  const path = writeScaleSet(outDir, opts);

  assert.equal(path, join(outDir, 'arc-scaleset.yaml'));
  assert.equal(readFileSync(path, 'utf8'), renderScaleSet(opts));
});
