#!/usr/bin/env node
// factory-manager.mjs - deterministic cycle harness for the autonomous factory manager.
// It gathers state, runs real checks, picks the highest-value next task and prints a
// concrete cycle brief. It never edits source and never touches the network.
//
// Usage:
//   node scripts/factory-manager.mjs                 # verify + print brief (dry run)
//   node scripts/factory-manager.mjs --no-verify     # print brief without running checks
//   node scripts/factory-manager.mjs --json          # machine-readable brief
//   node scripts/factory-manager.mjs --update        # persist cycle snapshot to .factory/state.json
//   node scripts/factory-manager.mjs --task T-001 --status done|blocked|open   # record outcome

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATE_PATH = join(ROOT, '.factory', 'state.json');
const STATUS_PATH = join(ROOT, 'STATUS.md');
const RESEARCH_DIR = join(ROOT, 'docs', 'research');

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : undefined; };

const PRIORITY_RANK = { P0: 0, P1: 1, P2: 2 };

function run(cmd, args = [], { timeout = 240000 } = {}) {
  try {
    const out = execFileSync(cmd, args, {
      cwd: ROOT,
      encoding: 'utf8',
      timeout,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    });
    return { code: 0, out: out.trim() };
  } catch (err) {
    return {
      code: typeof err.status === 'number' ? err.status : 1,
      out: `${err.stdout || ''}${err.stderr || ''}`.trim() || String(err.message || err),
    };
  }
}

const tail = (s, n = 8) => s.split('\n').filter(Boolean).slice(-n).join('\n');

function loadState() {
  return JSON.parse(readFileSync(STATE_PATH, 'utf8'));
}
function saveState(state) {
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + '\n');
}

function jsFiles() {
  const files = [];
  for (const dir of ['bin', 'lib']) {
    for (const f of readdirSync(join(ROOT, dir))) {
      if (f.endsWith('.js')) files.push(join(dir, f));
    }
  }
  return files.sort();
}

function runChecks() {
  const checks = [];

  const syntax = [];
  for (const f of jsFiles()) {
    const r = run(process.execPath, ['--check', f]);
    syntax.push({ file: f, ok: r.code === 0, detail: r.code === 0 ? 'ok' : tail(r.out, 4) });
  }
  checks.push({
    id: 'syntax',
    title: 'node --check (bin + lib)',
    ok: syntax.every((s) => s.ok),
    cmd: 'node --check bin/wtfactory.js lib/*.js',
    detail: syntax.map((s) => `${s.ok ? 'OK ' : 'FAIL'} ${s.file}${s.ok ? '' : `\n${s.detail}`}`).join('\n'),
  });

  const npm = run('npm', ['test']);
  checks.push({
    id: 'npm-test',
    title: 'npm test',
    ok: npm.code === 0,
    cmd: 'npm test',
    detail: npm.code === 0 ? 'OK' : tail(npm.out, 6),
  });

  const verOut = run(process.execPath, ['bin/wtfactory.js', '--version']);
  const pkgVersion = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
  const cliVersion = verOut.out.split('\n').find((l) => /^\d+\.\d+\.\d+/.test(l.trim()))?.trim();
  checks.push({
    id: 'version',
    title: 'CLI version matches package.json',
    ok: cliVersion === pkgVersion,
    cmd: 'node bin/wtfactory.js --version && node -p "require(\'./package.json\').version"',
    detail: `cli=${cliVersion || '?'} package=${pkgVersion}`,
  });

  const dry = run(process.execPath, ['bin/wtfactory.js', 'init', 'wtf403/wtfactory', '--dry-run']);
  checks.push({
    id: 'dry-run',
    title: 'installer dry run (init wtf403/wtfactory --dry-run)',
    ok: dry.code === 0,
    cmd: 'node bin/wtfactory.js init wtf403/wtfactory --dry-run',
    detail: dry.code === 0 ? 'OK (exit 0)' : tail(dry.out, 6),
  });

  const doc = run(process.execPath, ['bin/wtfactory.js', 'doctor']);
  checks.push({
    id: 'doctor',
    title: 'toolchain doctor (environment-dependent, informational)',
    ok: doc.code === 0,
    cmd: 'node bin/wtfactory.js doctor',
    detail: tail(doc.out, 7),
  });

  return checks;
}

function gitSnapshot() {
  const branch = run('git', ['branch', '--show-current']).out || '?';
  const head = run('git', ['rev-parse', '--short', 'HEAD']).out || '?';
  const dirty = run('git', ['status', '--porcelain']).out.split('\n').filter(Boolean);
  return { branch, head, dirtyCount: dirty.length, dirty: dirty.slice(0, 12) };
}

function researchInventory() {
  if (!existsSync(RESEARCH_DIR)) return { reports: [], totalLines: 0 };
  const reports = readdirSync(RESEARCH_DIR)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => {
      const text = readFileSync(join(RESEARCH_DIR, f), 'utf8');
      const lines = text.split('\n').length;
      const p0Headings = text
        .split('\n')
        .filter((l) => /^#{2,4}\s/.test(l) && /(P0|\(P0\))/.test(l))
        .map((l) => l.replace(/^#+\s*/, '').trim());
      return { file: `docs/research/${f}`, lines, p0Headings };
    });
  const expected = ['installer-flow.md', 'github-layer.md', 'board-layer.md', 'arc-runner.md', 'factory-docs.md'];
  const missing = expected.filter((e) => !reports.some((r) => r.file.endsWith(e)));
  return { reports, missing, totalLines: reports.reduce((n, r) => n + r.lines, 0) };
}

function derivedTasks(state, checks) {
  const tasks = [];
  for (const c of checks) {
    if (c.ok) continue;
    const covered = state.backlog.some((t) => t.fixes_check === c.id && t.status !== 'done');
    if (covered) continue;
    if (c.id === 'doctor' || c.id === 'dry-run') continue; // environment/informational
    tasks.push({
      id: `auto:${c.id}`,
      title: `Fix failing check: ${c.title}`,
      priority: c.id === 'npm-test' ? 'P0' : 'P1',
      phase: 1,
      source: 'auto-derived from check',
      status: 'open',
      why: `Check \`${c.cmd}\` is failing right now.`,
      acceptance: `\`${c.cmd}\` exits 0.`,
      verify: [c.cmd],
    });
  }
  return tasks;
}

function pickNext(backlog) {
  const open = backlog.filter((t) => t.status === 'open' || t.status === 'in-progress');
  const done = new Set(backlog.filter((t) => t.status === 'done').map((t) => t.id));
  const ready = open.filter((t) => (t.depends_on || []).every((d) => done.has(d)));
  ready.sort((a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9));
  return ready;
}

function printBrief({ checks, git, research, state, next }) {
  const lines = [];
  lines.push('# Factory manager cycle brief');
  lines.push('');
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push(`Repo: ${ROOT} (${git.branch}@${git.head}, ${git.dirtyCount} dirty path${git.dirtyCount === 1 ? '' : 's'})`);
  lines.push(`Goal: FACTORY_GOAL.md · Status: STATUS.md · Cycle: ${state.cycle}`);
  lines.push('');

  if (checks) {
    lines.push('## Checks (real command output)');
    for (const c of checks) {
      lines.push(`- ${c.ok ? 'PASS' : 'FAIL'} ${c.title}`);
      lines.push(`  $ ${c.cmd}`);
      for (const l of c.detail.split('\n')) lines.push(`  ${l}`);
    }
    lines.push('');
  }

  lines.push('## Research inventory');
  lines.push(`- ${research.reports.length} report(s), ${research.totalLines} lines`);
  for (const r of research.reports) lines.push(`  - ${r.file} (${r.lines} lines, ${r.p0Headings.length} P0 heading(s))`);
  if (research.missing?.length) lines.push(`- missing: ${research.missing.join(', ')}`);
  lines.push('');

  const counts = { done: 0, open: 0, blocked: 0, 'in-progress': 0 };
  for (const t of state.backlog) counts[t.status] = (counts[t.status] || 0) + 1;
  lines.push(`## Goal progress: ${counts.done} done · ${counts.open} open · ${counts.blocked} blocked · ${counts['in-progress']} in progress`);
  lines.push('');

  if (!next.length) {
    lines.push('## NEXT TASK: none ready');
    lines.push('All tasks are done, blocked, or waiting on a dependency. Re-read STATUS.md and decide whether the goal needs a new task or a human decision.');
    return lines.join('\n');
  }

  const t = next[0];
  lines.push(`## NEXT TASK: ${t.id} — ${t.title}`);
  lines.push(`Priority: ${t.priority} · Phase: ${t.phase} · Source: ${t.source}`);
  lines.push('');
  lines.push(`Why now: ${t.why}`);
  lines.push('');
  lines.push('Acceptance:');
  for (const a of String(t.acceptance).split('; ')) lines.push(`- ${a}`);
  lines.push('');
  lines.push('Verify with:');
  for (const v of t.verify || []) lines.push(`  $ ${v}`);
  lines.push('');
  lines.push('Then (next in queue):');
  for (const n of next.slice(1, 4)) lines.push(`- ${n.id} (${n.priority}) ${n.title}`);
  return lines.join('\n');
}

// --- main ---
const state = loadState();

if (has('--task')) {
  const id = val('--task');
  const status = val('--status') || 'done';
  const t = state.backlog.find((b) => b.id === id);
  if (!t) { console.error(`No task ${id}`); process.exit(2); }
  t.status = status;
  t.updated_at = new Date().toISOString();
  if (has('--note')) t.notes = val('--note');
  saveState(state);
  console.log(`${id} -> ${status}`);
  process.exit(0);
}

const checks = has('--no-verify') ? null : runChecks();
const git = gitSnapshot();
const research = researchInventory();
const backlog = [...state.backlog, ...(checks ? derivedTasks(state, checks) : [])];
const next = pickNext(backlog);

if (has('--json')) {
  console.log(JSON.stringify({ generated: new Date().toISOString(), git, checks, research, next: next.slice(0, 4), counts: state.backlog.reduce((m, t) => (m[t.status] = (m[t.status] || 0) + 1, m), {}) }, null, 2));
} else {
  console.log(printBrief({ checks, git, research, state, next }));
}

if (has('--update')) {
  state.cycle = (state.cycle || 0) + 1;
  state.last_cycle_at = new Date().toISOString();
  state.last_task = next[0]?.id || null;
  state.last_checks = checks ? Object.fromEntries(checks.map((c) => [c.id, c.ok])) : state.last_checks;
  saveState(state);
  const dir = join(ROOT, '.factory', 'cycles');
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  writeFileSync(join(dir, `${stamp}.json`), JSON.stringify({ git, checks, next: next[0] || null }, null, 2) + '\n');
  console.error(`# state updated: cycle ${state.cycle}, next ${state.last_task}`);
}
