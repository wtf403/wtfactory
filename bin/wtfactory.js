#!/usr/bin/env node
// npx wtfactory — install the factory (App + board + AW + runner) into any repo.
import { createRequire } from 'node:module';
import * as clack from '@clack/prompts';
import { preflight, stepApp, stepBoard, stepWorkflows, stepAdmissionLabel, stepVarsSecrets, stepRunner, gatewayPolicy, initSummary } from '../lib/setup.js';
import { DEFAULT_APP_SLUG } from '../lib/app.js';
import { gh, ghAwExtOk, ghAuthOk, repoExists, have } from '../lib/gh.js';
import { parseFlag, parseValue, positional, unknownOptions, closestOption } from '../lib/args.js';

// Single source of truth: the version shipped in package.json.
const VERSION = createRequire(import.meta.url)('../package.json').version;
const s = clack;

function help() {
  console.log(`wtfactory v${VERSION} — factory installer for any GitHub repo

Usage:
  npx wtfactory init OWNER/REPO [options]   full setup: App → board → AW → vars/secrets → runner
  npx wtfactory board --owner LOGIN          create Projects board only
  npx wtfactory arc --org LOGIN [--repo OWNER/REPO] [--runner label]
                                            print ARC install + write arc-scaleset.yaml
  npx wtfactory doctor                       check toolchain (gh, gh aw, git, auth, kubectl, helm)

Every option is checked: an unknown or misspelled option is an error (never
ignored), and a boolean option takes no =value.

init options:
  --repo <owner/name>   repository to install into (same as the positional)
  --app <slug>          GitHub App slug (default: ${DEFAULT_APP_SLUG})
  --manifest-code <c>   exchange the code GitHub shows after creating the App
                        (writes its private key and client id; no PEM paste)
  --runner <label>      ARC scale-set label (default: arc-factory)
  --namespace <ns>      ARC runner namespace (default: arc-runners)
  --runner-group <g>    ARC runner group (default: omit → ARC joins Default)
  --min-runners <n>     ARC minRunners, warm runners kept ready (default: 0)
  --max-runners <n>     ARC maxRunners (default: 8)
  --container-mode <m>  dind | kubernetes | kubernetes-novolume (default: dind)
  --board-title <t>     (default: Agent Factory)
  --pi-base <url>       model gateway base URL (no default; or PI_PROVIDER_BASE_URL)
  --insecure-http       allow a plaintext http:// gateway (loopback is always allowed)
  --pi-model <name>     Pi model id
  --board-url <url>     reuse existing board, skip creation
  --no-app              skip opening the App install page
  --force               overwrite an existing arc-scaleset.yaml
  --dry-run             print the plan, change nothing
  --yes                 unattended: no prompts (secrets come from PI_API_KEY / APP_PRIVATE_KEY / APP_ID env vars)
`);
}

const args = process.argv.slice(2);
const cmd = args[0];
if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') { help(); process.exit(0); }
if (cmd === '--version' || cmd === '-v') { console.log(VERSION); process.exit(0); }

const flag = (n, d) => parseFlag(args, n, d);
// A flag that must carry a value: `--app` alone is an error, never the string "true".
const value = (n, d) => parseValue(args, n, d, { onError: (m) => { console.error(m); process.exit(1); } });

// Every option each command reads. `value` options consume the next token;
// `boolean` options never carry one. An option outside this table is a usage
// error, never silently ignored: `--dryrun` used to run a REAL install, and
// `--dry-run=false` reads as true (any value does), so both are rejected.
const OPTIONS = {
  init: {
    value: ['repo', 'app', 'manifest-code', 'runner', 'namespace', 'runner-group', 'min-runners',
      'max-runners', 'container-mode', 'board-title', 'pi-base', 'pi-model', 'board-url'],
    boolean: ['help', 'insecure-http', 'no-app', 'force', 'dry-run', 'yes'],
  },
  board: { value: ['owner', 'board-title'], boolean: ['help', 'dry-run'] },
  arc: {
    value: ['org', 'repo', 'runner', 'namespace', 'runner-group', 'min-runners', 'max-runners', 'container-mode'],
    boolean: ['help', 'force'],
  },
  doctor: { value: [], boolean: ['help'] },
};

function checkOptions(cmd) {
  const spec = OPTIONS[cmd];
  const known = [...spec.value, ...spec.boolean];
  const bad = unknownOptions(args, { known, valueFlags: spec.value });
  if (!bad.length) return;
  for (const o of bad) {
    if (o === '--') {
      console.error("`--` is not supported: an argument is either an option or the positional OWNER/REPO");
      continue;
    }
    const name = o.split('=')[0];
    if (!known.includes(name.slice(2))) {
      const near = closestOption(name, known);
      console.error(`unknown option: ${o}${near ? ` (did you mean ${near}?)` : ''}`);
    } else {
      console.error(`${name} does not take a value: ${o}`);
    }
  }
  console.error(`Run 'npx wtfactory help' for the options ${cmd} accepts.`);
  process.exit(1);
}

async function doctor() {
  checkOptions('doctor');
  if (flag('help', false)) { help(); process.exit(0); }
  s.intro('wtfactory doctor');
  const { kubectlOk, helmOk } = await import('../lib/arc.js');
  const rows = [
    ['node', process.version],
    ['gh', have('gh') ? 'ok' : 'MISSING'],
    ['gh auth', ghAuthOk() ? 'ok' : 'run: gh auth login'],
    ['gh aw', ghAwExtOk() ? 'ok' : 'run: gh extension install github/gh-aw'],
    ['git', have('git') ? 'ok' : 'MISSING'],
    // Only needed for the ARC runner install, which runs on the cluster host.
    ['kubectl', kubectlOk() ? 'ok' : 'not found (needed for the ARC runner install)'],
    ['helm', helmOk() ? 'ok' : 'not found (needed for the ARC runner install)'],
  ];
  for (const [k, v] of rows) console.log(`  ${k}: ${v}`);
  const bad = preflight();
  if (bad.length) { s.log.error(`Missing: ${bad.join(', ')}`); process.exit(1); }
  s.outro('All good');
}

async function cmdBoard() {
  checkOptions('board');
  if (flag('help', false)) { console.log('Usage: npx wtfactory board --owner LOGIN [--board-title T] [--dry-run]'); process.exit(0); }
  const owner = value('owner');
  if (!owner) { console.error('Usage: npx wtfactory board --owner LOGIN'); process.exit(1); }
  s.intro('wtfactory board');
  const missing = preflight({ aw: false, scopes: flag('dry-run', false) ? [] : ['project'] });
  if (missing.length) { s.log.error(`Missing: ${missing.join(', ')}`); process.exit(1); }
  try {
    const proj = await stepBoard({ owner, title: value('board-title', 'Agent Factory'), dry: flag('dry-run', false) });
    s.outro(`Board: ${proj.url}`);
  } catch (e) {
    s.log.error(e.message);
    if (e.message === 'NEED_PROJECT_SCOPE') console.log('\n' + 'Fix: gh auth refresh -s project');
    process.exit(1);
  }
}

async function cmdArc() {
  checkOptions('arc');
  const org = value('org');
  const usage = () => console.error(`Usage: npx wtfactory arc --org ORG [--repo OWNER/REPO] [--runner label]
       [--namespace ns] [--runner-group g] [--min-runners n] [--max-runners n] [--container-mode dind|kubernetes|kubernetes-novolume]
       [--force]

Writes arc-scaleset.yaml and prints the Helm install for the ARC runner.`);
  if (flag('help', false)) { usage(); process.exit(0); }
  if (!org) { usage(); process.exit(1); }
  const label = value('runner', 'arc-factory');
  const repo = value('repo', null);
  s.intro('wtfactory arc');
  const { writeScaleSet, helmInstructions, githubConfigUrlFor } = await import('../lib/arc.js');
  let url;
  try {
    url = githubConfigUrlFor({
      owner: org,
      repo,
      run: (owner) => gh(['api', `users/${owner}`, '--jq', '.type'], {}).stdout,
    });
  } catch (e) { s.log.error(e.message); process.exit(1); }
  const namespace = value('namespace', 'arc-runners');
  const runnerGroup = value('runner-group', null);
  const minRunners = value('min-runners', 0);
  const maxRunners = value('max-runners', 8);
  const containerMode = value('container-mode', 'dind');
  let p;
  try {
    p = writeScaleSet(process.cwd(), { githubConfigUrl: url, setName: label, namespace, runnerGroup, minRunners, maxRunners, containerMode }, { force: Boolean(flag('force', false)) });
  } catch (e) { s.log.error(e.message); process.exit(1); }
  s.log.success(`Wrote ${p} (githubConfigUrl: ${url})`);
  console.log('\n' + helmInstructions(label, { namespace }));
  s.outro('Done');
}

async function cmdInit() {
  checkOptions('init');
  if (flag('help', false)) { help(); process.exit(0); }
  // The repository is the first positional token, wherever it sits among the
  // flags (a flag's value is never mistaken for it), or --repo explicitly.
  const repo = value('repo', null) || positional(args, { valueFlags: OPTIONS.init.value });
  if (!repo || !repo.includes('/')) { console.error('Usage: npx wtfactory init OWNER/REPO [options]'); process.exit(1); }
  const dry = Boolean(flag('dry-run', false));
  const yes = Boolean(flag('yes', false));
  const opts = {
    appSlug: value('app', DEFAULT_APP_SLUG),
    runnerLabel: value('runner', 'arc-factory'),
    boardTitle: value('board-title', 'Agent Factory'),
    piBase: value('pi-base', process.env.PI_PROVIDER_BASE_URL || ''),
    piModel: value('pi-model', process.env.PI_MODEL || 'claude-sonnet-4.5'),
    boardUrl: value('board-url', null),
  };
  s.intro(`wtfactory init ${repo}${dry ? ' (dry run)' : ''}`);
  // No built-in model gateway: a default endpoint would ship the user's model
  // key to an address they never chose.
  const gw = gatewayPolicy(opts.piBase, { allowHttp: Boolean(flag('insecure-http', false)) });
  if (gw.error) {
    s.log.error(gw.error);
    if (!dry) process.exit(1);
  }
  if (gw.warning) s.log.warn(gw.warning);
  // Dry runs render the plan only; keep a visible placeholder instead of failing
  // (and never render a gateway the policy just refused).
  opts.piBase = gw.error ? '<model-gateway>' : gw.base;
  // A dry run never compiles the workflow, so it does not need gh-aw; it also
  // writes nothing, so it needs no token scopes. A real install needs repo
  // (read/write), workflow (the setup PR touches .github/workflows) and project
  // (the board) unless an existing board URL was passed.
  const missing = preflight({
    aw: !dry,
    scopes: dry ? [] : ['repo', 'workflow', ...(opts.boardUrl ? [] : ['project'])],
  });
  if (missing.length) { s.log.error(`Missing: ${missing.join(', ')}`); process.exit(1); }
  if (!repoExists(repo)) {
    s.log.error(`Repo not found: ${repo}`);
    s.log.message('Create the repository first (or check the owner/name), then re-run.');
    process.exit(1);
  }
  const owner = repo.split('/')[0];

  const app = await stepApp({ appSlug: opts.appSlug, dry, skip: Boolean(flag('no-app', false)), yes, manifestCode: value('manifest-code', null) });
  let boardUrl = opts.boardUrl;
  if (!boardUrl) {
    try {
      const proj = await stepBoard({ owner, title: opts.boardTitle, dry });
      boardUrl = proj.url;
    } catch (e) {
      s.log.error(e.message);
      if (e.message === 'NEED_PROJECT_SCOPE') console.log('\nFix: gh auth refresh -s project');
      process.exit(1);
    }
  } else s.log.message(`Reusing board: ${boardUrl}`);

  const namespace = value('namespace', 'arc-runners');
  const runnerGroup = value('runner-group', null);
  const minRunners = value('min-runners', 0);
  const maxRunners = value('max-runners', 8);
  const containerMode = value('container-mode', 'dind');
  let wf = null;
  let secrets = {};
  let label = opts.runnerLabel;
  try {
    wf = await stepWorkflows({ repo, branch: 'factory/setup', boardUrl, runnerLabel: opts.runnerLabel, piModel: opts.piModel, piBase: opts.piBase, dry, scaleSet: { owner, namespace, runnerGroup, minRunners, maxRunners, containerMode } });
    await stepAdmissionLabel({ repo, dry });
    secrets = await stepVarsSecrets({ repo, boardUrl, piBase: opts.piBase, piModel: opts.piModel, dry, yes, appKey: app.appKey, appId: app.appId, result: secrets });
    label = await stepRunner({
      org: owner,
      repo,
      dry,
      runnerLabel: opts.runnerLabel,
      installationId: app.installationId,
      force: Boolean(flag('force', false)),
      namespace,
      runnerGroup,
      minRunners,
      maxRunners,
      containerMode,
    });
  } catch (e) {
    // A partial install must still say what succeeded before it failed.
    s.note(initSummary({ repo, boardUrl, branch: wf?.branch, pr: wf?.pr, installed: wf?.installed, runnerLabel: label, namespace, secrets, dry }).join('\n'), 'Partial install');
    throw e;
  }
  s.note(initSummary({ repo, boardUrl, branch: wf?.branch, pr: wf?.pr, installed: wf?.installed, runnerLabel: label, namespace, secrets, dry }).join('\n'), 'Summary');
  s.outro(dry ? 'Dry run complete — nothing changed' : 'Done.');
}

try {
  if (cmd === 'doctor') await doctor();
  else if (cmd === 'board') await cmdBoard();
  else if (cmd === 'arc') await cmdArc();
  else if (cmd === 'init') await cmdInit();
  else { console.error(`unknown command: ${cmd}`); help(); process.exit(1); }
} catch (e) {
  if (e && e.name === 'CancelledError') {
    // Ctrl-C on a prompt is a deliberate stop, not an error to dump.
    s.cancel('Cancelled.');
    process.exit(130);
  }
  s.log.error(e.message || String(e));
  process.exit(1);
}
