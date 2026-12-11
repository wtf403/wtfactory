// The published tarball is the product: an npx user runs whatever `npm pack`
// produced, from an arbitrary directory, with no checkout around. This test
// installs the packed tarball into a temp node_modules (runtime deps symlinked
// from the checkout, so it stays hermetic and offline), then runs the CLI out of
// that install: `--version` must match package.json and a dry-run init must
// complete without the repo tree being present or the cwd being written to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installFakeGh } from './helpers/fake-install-gh.js';

// Node 18 has no import.meta.dirname; resolve from the module URL.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

test('the packed tarball runs the installer from an unrelated cwd', { skip: process.platform === 'win32', timeout: 120000 }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-pack-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  // Pack exactly what npm would publish, then lay it out like an install.
  execFileSync('npm', ['pack', '--pack-destination', dir, '--silent'], { cwd: ROOT, stdio: 'pipe' });
  const tgz = readdirSync(dir).find((f) => f.endsWith('.tgz'));
  assert.ok(tgz, 'npm pack produced a tarball');
  const modules = join(dir, 'app', 'node_modules');
  mkdirSync(modules, { recursive: true });
  execFileSync('tar', ['-xzf', join(dir, tgz), '-C', modules]);
  renameSync(join(modules, 'package'), join(modules, 'wtfactory'));
  // Runtime dependencies come from the checkout's install (offline, same tree).
  for (const dep of ['@clack', 'open']) {
    symlinkSync(join(ROOT, 'node_modules', dep), join(modules, dep), 'dir');
  }

  const installed = join(modules, 'wtfactory');
  // A file-list regression must fail here, not only in the manifest test.
  assert.ok(existsSync(join(installed, 'templates', 'factory.md')), 'templates ship in the tarball');
  assert.ok(existsSync(join(installed, '.github', 'factory', 'chat-session.mjs')), 'controller ships in the tarball');

  // An unrelated cwd, with a fake gh so the dry run needs no network or login.
  const work = join(dir, 'work');
  mkdirSync(work);
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  installFakeGh(bin);
  const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, FAKE_GH_LOG: join(dir, 'gh.log') };
  const cli = join(installed, 'bin', 'wtfactory.js');

  const version = execFileSync(process.execPath, [cli, '--version'], { cwd: work, encoding: 'utf8', env }).trim();
  assert.equal(version, PKG.version, 'the installed CLI reports the packaged version');

  const r = spawnSync(process.execPath, [cli, 'init', 'acme/demo', '--dry-run', '--app', 'wtfactory'], {
    cwd: work,
    encoding: 'utf8',
    timeout: 60000,
    env,
  });
  assert.equal(r.status, 0, `installed init failed:\n${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /Dry run complete/, 'the installed dry run reaches the end of the plan');
  // The dry run must not write into whatever directory the user ran it from.
  assert.deepEqual(readdirSync(work), [], 'the installer leaves the cwd untouched');
});
