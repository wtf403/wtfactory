import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installFakeGh } from './helpers/fake-gh.js';

const bin = fileURLToPath(new URL('../bin/wtfactory.js', import.meta.url));

function run(args, opts = {}) {
  return spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', ...opts });
}

test('arc --help is a real help path (regression: I-18)', () => {
  const r = run(['arc', '--help']);
  assert.equal(r.status, 0);
  assert.match(r.stderr, /--org ORG/);
  assert.match(r.stderr, /--container-mode/);
  assert.match(r.stderr, /--force/);
});

test('arc without --org still fails with usage', () => {
  const r = run(['arc']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Usage/);
});

test('a flag that needs a value never becomes the string "true" (regression: flag parser)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-flag-'));
  const noValue = run(['arc', '--org'], { cwd: dir });
  assert.equal(noValue.status, 1);
  assert.match(`${noValue.stdout}${noValue.stderr}`, /--org needs a value/);

  const noNumber = run(['arc', '--org', 'wtf403', '--repo', 'wtf403/wtfactory', '--max-runners'], { cwd: dir });
  assert.equal(noNumber.status, 1);
  assert.match(`${noNumber.stdout}${noNumber.stderr}`, /--max-runners needs a value/);

  const noMin = run(['arc', '--org', 'wtf403', '--repo', 'wtf403/wtfactory', '--min-runners'], { cwd: dir });
  assert.equal(noMin.status, 1);
  assert.match(`${noMin.stdout}${noMin.stderr}`, /--min-runners needs a value/);
});

test('arc wires minRunners into the scale set (regression: A11)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-min-'));
  const r = run(['arc', '--org', 'wtf403', '--repo', 'wtf403/wtfactory', '--min-runners', '2', '--max-runners', '4'], { cwd: dir });
  assert.equal(r.status, 0, r.stderr);
  const yaml = readFileSync(join(dir, 'arc-scaleset.yaml'), 'utf8');
  assert.match(yaml, /^minRunners: 2$/m);
  assert.match(yaml, /^maxRunners: 4$/m);
});

test('--name=value is accepted (regression: flag parser)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-inline-'));
  const r = run(['arc', '--org=wtf403', '--repo=wtf403/wtfactory', '--runner=inline-runner'], { cwd: dir });
  assert.equal(r.status, 0, r.stderr);
  assert.match(readFileSync(join(dir, 'arc-scaleset.yaml'), 'utf8'), /runnerScaleSetName: "inline-runner"/);
});

test('arc --force overwrites a customized scale set (regression: A12)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-arc-cli-'));
  // --repo keeps githubConfigUrlFor off the network (no `gh api users/...`).
  const base = ['arc', '--org', 'wtf403', '--repo', 'wtf403/wtfactory', '--runner', 't-runner'];
  const first = run(base, { cwd: dir });
  assert.equal(first.status, 0, first.stderr);
  const file = join(dir, 'arc-scaleset.yaml');
  writeFileSync(file, 'customized: true\n');

  const refused = run(base, { cwd: dir });
  assert.notEqual(refused.status, 0);
  assert.match(`${refused.stdout}${refused.stderr}`, /--force/);
  assert.equal(readFileSync(file, 'utf8'), 'customized: true\n');

  const forced = run([...base, '--force'], { cwd: dir });
  assert.equal(forced.status, 0, forced.stderr);
  assert.match(readFileSync(file, 'utf8'), /runnerScaleSetName: "t-runner"/);
});

test('init finds the repository past flags, and accepts --repo (T-093)', () => {
  const fake = installFakeGh({ oauthScopes: 'repo, workflow, project' });
  try {
    const dir = mkdtempSync(join(tmpdir(), 'wtfactory-init-args-'));
    const plan = ['--dry-run', '--no-app', '--board-url', 'https://github.com/users/x/projects/1', '--pi-base', 'https://gw.example.com'];

    // A flag before the repository no longer hides it.
    const positionalRepo = run(['init', ...plan, 'acme/demo'], { cwd: dir });
    assert.equal(positionalRepo.status, 0, `${positionalRepo.stdout}\n${positionalRepo.stderr}`);
    assert.match(positionalRepo.stdout, /Dry run complete/);

    // A flag's value is never mistaken for the repository.
    const noRepo = run(['init', '--board-url', 'https://github.com/users/x/projects/1', '--dry-run'], { cwd: dir });
    assert.equal(noRepo.status, 1);
    assert.match(noRepo.stderr, /Usage/);

    // --repo is an explicit alternative to the positional.
    const viaFlag = run(['init', '--repo', 'acme/demo', ...plan], { cwd: dir });
    assert.equal(viaFlag.status, 0, `${viaFlag.stdout}\n${viaFlag.stderr}`);
    assert.match(viaFlag.stdout, /Dry run complete/);
  } finally {
    fake.restore();
  }
});

test('an unknown or misspelled option is a usage error, never a silent real install (T-095)', () => {
  // A typo used to be ignored, so the command ran for real.
  const typo = run(['init', 'acme/demo', '--dryrun']);
  assert.equal(typo.status, 1);
  assert.match(typo.stderr, /unknown option: --dryrun/);
  assert.match(typo.stderr, /did you mean --dry-run\?/);
  assert.doesNotMatch(`${typo.stdout}${typo.stderr}`, /No model gateway|Dry run complete/,
    'the typoed run never starts');

  // A boolean given a value is a usage error, not a silent "true".
  const valued = run(['init', 'acme/demo', '--dry-run=false']);
  assert.equal(valued.status, 1);
  assert.match(valued.stderr, /--dry-run does not take a value/);

  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-unknown-'));

  // A flag's value is never mistaken for an option.
  const negative = run(['arc', '--org', 'wtf403', '--repo', 'wtf403/wtfactory', '--max-runners', '-1'], { cwd: dir });
  assert.equal(negative.status, 1);
  assert.match(`${negative.stdout}${negative.stderr}`, /maxRunners must be a positive integer/);

  // A typoed option writes nothing.
  const badArc = run(['arc', '--org', 'wtf403', '--repo', 'wtf403/wtfactory', '--runnr', 'x'], { cwd: dir });
  assert.equal(badArc.status, 1);
  assert.match(badArc.stderr, /unknown option: --runnr/);
  assert.equal(existsSync(join(dir, 'arc-scaleset.yaml')), false, 'no scale set from a typoed run');
});

test('init --help prints the options instead of a bare usage error', () => {
  const r = run(['init', '--help']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /init options:/);
  assert.match(r.stdout, /--repo OWNER\/REPO/);
});
