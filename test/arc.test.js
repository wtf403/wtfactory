import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderScaleSet, writeScaleSet, helmInstructions, githubConfigUrlFor, RUNNER_IMAGE_TAG, RUNNER_IMAGE_DIGEST, ARC_CHART_VERSION } from '../lib/arc.js';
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
  const workflow = renderFactory({ projectUrl: 'https://github.com/users/o/projects/1', runnerLabel: label, piModel: 'm', gatewayHost: 'h.example.com' });
  assert.match(workflow, new RegExp(`^runs-on: ${label}$`, 'm'));
});

test('helmInstructions documents provisioning of githubConfigSecret (regression: A2)', () => {
  const out = helmInstructions('my-runner');
  assert.match(out, /kubectl create secret generic arc-github-secret -n arc-runners/);
  assert.match(out, /github_app_private_key/);
  assert.match(out, /helm install my-runner /);
});

test('helmInstructions fills the installation id captured during init', () => {
  assert.match(helmInstructions('r'), /github_app_installation_id=<INSTALLATION_ID>/);
  assert.match(helmInstructions('r', { installationId: '12345' }), /github_app_installation_id=12345/);
});

test('renderScaleSet substitutes the config URL and set name into the YAML', () => {
  const yaml = renderScaleSet({ githubConfigUrl: 'https://github.com/acme', setName: 'acme-runner' });
  assert.match(yaml, /^githubConfigUrl: "https:\/\/github\.com\/acme"$/m);
  assert.match(yaml, /^runnerScaleSetName: "acme-runner"$/m);
  assert.match(yaml, /^githubConfigSecret: arc-github-secret$/m);
  assert.match(yaml, /^containerMode:$/m);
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

test('helmInstructions never overrides the generated file with placeholders (regression: I-9)', () => {
  const out = helmInstructions('my-runner');
  assert.doesNotMatch(out, /<OWNER>/);
  assert.doesNotMatch(out, /--set githubConfigUrl/);
  assert.doesNotMatch(out, /--set containerMode/);
  assert.match(out, /-f arc-scaleset\.yaml/);
});

test('githubConfigUrlFor uses the repo URL and refuses a bare user URL (regression: I-8)', () => {
  assert.equal(githubConfigUrlFor({ owner: 'wtf403', repo: 'wtf403/wtfactory' }), 'https://github.com/wtf403/wtfactory');
  assert.equal(githubConfigUrlFor({ owner: 'acme', run: () => 'Organization' }), 'https://github.com/acme');
  assert.throws(() => githubConfigUrlFor({ owner: 'wtf403', run: () => 'User' }), /--repo wtf403\/REPO/);
  assert.throws(() => githubConfigUrlFor({ owner: 'x', run: () => '' }), /--repo x\/REPO/);
});

test('runner pod is hardened and the image is pinned (regression: A6/A8)', () => {
  const yaml = renderScaleSet(base);
  assert.match(yaml, /^    automountServiceAccountToken: false$/m);
  // A tag can be re-pushed; the digest is what makes the runner reproducible.
  assert.match(RUNNER_IMAGE_DIGEST, /^sha256:[0-9a-f]{64}$/);
  assert.match(yaml, new RegExp(`image: ghcr\\.io/actions/actions-runner:${RUNNER_IMAGE_TAG.replaceAll('.', '\\.')}@${RUNNER_IMAGE_DIGEST}$`, 'm'));
  assert.doesNotMatch(yaml, /actions-runner:latest/);
  assert.match(yaml, /^          allowPrivilegeEscalation: false$/m);
  assert.match(yaml, /^            drop: \["ALL"\]$/m);
  assert.match(yaml, /^            type: RuntimeDefault$/m);
  assert.match(yaml, /^            ephemeral-storage: 1Gi$/m);
  assert.match(yaml, /^          limits:$/m);
});

test('containerMode and maxRunners render into the scale set (regression: A9/A11)', () => {
  const yaml = renderScaleSet({ ...base, containerMode: 'kubernetes', maxRunners: 3 });
  assert.match(yaml, /^  type: kubernetes$/m);
  assert.match(yaml, /^maxRunners: 3$/m);
});

test('renderScaleSet rejects invalid container modes, maxRunners and namespaces', () => {
  assert.throws(() => renderScaleSet({ ...base, containerMode: 'docker' }), /containerMode/);
  assert.throws(() => renderScaleSet({ ...base, maxRunners: 0 }), /maxRunners/);
  assert.throws(() => renderScaleSet({ ...base, maxRunners: '8\nx' }), /maxRunners/);
  assert.throws(() => renderScaleSet({ ...base, namespace: 'ns\nx' }), /namespace/);
  assert.throws(() => renderScaleSet({ ...base, setName: 'a"b' }), /setName/);
  assert.throws(() => renderScaleSet({ ...base, runnerGroup: 'g\nx' }), /runnerGroup/);
});

test('minRunners is configurable, defaults to 0 and cannot exceed maxRunners (regression: A11)', () => {
  assert.match(renderScaleSet(base), /^minRunners: 0$/m);
  const yaml = renderScaleSet({ ...base, minRunners: 2, maxRunners: 4 });
  assert.match(yaml, /^minRunners: 2$/m);
  assert.match(yaml, /^maxRunners: 4$/m);
  assert.throws(() => renderScaleSet({ ...base, minRunners: -1 }), /minRunners/);
  assert.throws(() => renderScaleSet({ ...base, minRunners: '1.5' }), /minRunners/);
  assert.throws(() => renderScaleSet({ ...base, minRunners: 'two' }), /minRunners/);
  assert.throws(() => renderScaleSet({ ...base, minRunners: 9, maxRunners: 8 }), /minRunners/);
});

// The config URL lands inside a double-quoted YAML scalar. An unvalidated
// quote/newline injected arbitrary keys into the scale set (A12).
test('renderScaleSet rejects a config URL that would inject YAML (regression: A12)', () => {
  assert.throws(() => renderScaleSet({ githubConfigUrl: 'https://github.com/o"\nruns-on: self-hosted' }), /githubConfigUrl/);
  assert.throws(() => renderScaleSet({ githubConfigUrl: 'javascript:alert(1)' }), /githubConfigUrl/);
  assert.throws(() => renderScaleSet({ githubConfigUrl: 'not-a-url' }), /githubConfigUrl/);
});

test('githubConfigUrlFor rejects an owner/repo that is not a GitHub slug (regression: A12)', () => {
  assert.throws(() => githubConfigUrlFor({ owner: 'o', repo: 'o/r"\nruns-on: x' }), /invalid repository/);
  assert.throws(() => githubConfigUrlFor({ owner: 'o"x', run: () => 'Organization' }), /invalid GitHub owner/);
  assert.throws(() => githubConfigUrlFor({ owner: 'o', repo: 'only-owner' }), /invalid repository/);
});

test('namespace is used by the scale set header and the helm runbook', () => {
  const ns = 'runners-prod';
  assert.match(renderScaleSet({ ...base, namespace: ns }), new RegExp(`kubectl create secret generic arc-github-secret -n ${ns}`));
  assert.match(helmInstructions('r', { namespace: ns }), new RegExp(`kubectl create secret generic arc-github-secret -n ${ns}`));
  assert.match(helmInstructions('r', { namespace: ns }), new RegExp(`--namespace ${ns} --create-namespace`));
});

test('helm runbook pins both chart versions (regression: A8)', () => {
  const out = helmInstructions('r');
  const versions = out.match(new RegExp(`--version ${ARC_CHART_VERSION.replaceAll('.', '\\.')}`, 'g')) || [];
  assert.equal(versions.length, 2);
});

test('writeScaleSet keeps a customized file unless forced (regression: I-6)', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'arc-force-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const opts = { githubConfigUrl: 'https://github.com/acme/repo', setName: 'r' };
  const p = writeScaleSet(dir, opts);
  writeFileSync(p, 'custom: true\n');
  assert.throws(() => writeScaleSet(dir, opts), /--force/);
  assert.equal(readFileSync(p, 'utf8'), 'custom: true\n');
  writeScaleSet(dir, opts, { force: true });
  assert.equal(readFileSync(p, 'utf8'), renderScaleSet(opts));
  // Identical content is a no-op, not an error.
  writeScaleSet(dir, opts);
});
