import { mkdtempSync, copyFileSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import * as clack from '@clack/prompts';
import { gh, ghJson, ghAwExtOk, ghAuthOk, authScopes, missingScopes, defaultBranch, have } from './gh.js';
import { createBoard } from './board.js';
import { STATUS_LIST, PHASE_LIST } from './statuses.js';
import { openInstallPage, validateAppKey } from './app.js';
import { writeScaleSet, helmInstructions, githubConfigUrlFor, renderScaleSet } from './arc.js';

const s = clack;
const note = (m, t = '') => s.log.message(m);

/**
 * clack resolves a cancelled prompt to a unique symbol, and `String(symbol)` is
 * non-empty: a naive read would store `Symbol(clack:cancel)` as the gateway key,
 * the App PEM, or a runner label. Any symbol therefore means "cancelled".
 */
export function isPromptCancel(value) {
  return typeof value === 'symbol';
}

export class CancelledError extends Error {
  constructor() { super('cancelled'); this.name = 'CancelledError'; }
}

/** Await one prompt and abort the install when it is cancelled. */
export async function askPrompt(prompt) {
  const value = await prompt;
  if (isPromptCancel(value)) throw new CancelledError();
  return value;
}

/** A GitHub installation id is a positive integer; anything else is ignored. */
export function installationIdFrom(value) {
  const v = String(value ?? '').trim();
  return /^\d+$/.test(v) ? v : undefined;
}

/**
 * Resolve the secrets the installer writes. Without `--yes` each value is
 * prompted for (an env var of the same name wins, so a TTY is never required
 * when the value is already exported). With `--yes` nothing is ever prompted:
 * values come only from PI_API_KEY / APP_PRIVATE_KEY / APP_ID and a missing
 * one is simply skipped, which is what makes unattended/CI installs possible.
 */
export async function resolveSecretInputs({ yes = false, env = process.env, ask = async () => '' } = {}) {
  const fromEnv = (key) => String(env[key] ?? '').trim();
  const read = async (kind, key) => {
    const v = fromEnv(key);
    if (v) return v;
    if (yes) return '';
    return String((await ask(kind)) ?? '');
  };
  const piKey = await read('piKey', 'PI_API_KEY');
  const appKey = await read('appKey', 'APP_PRIVATE_KEY');
  // The client id is only meaningful together with the private key.
  const appId = appKey ? await read('appId', 'APP_ID') : '';
  return { piKey, appKey, appId };
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

export function gatewayHost(baseUrl) {
  // network.allowed takes bare domain names only: no scheme, path or port.
  // Loopback is gh-aw's `local` ecosystem identifier: an IPv6 literal is both
  // invalid YAML flow syntax (`- [::1]`) and an invalid domain, and even
  // `127.0.0.1` is only tolerated, so every loopback form maps to `local`.
  const raw = String(baseUrl || '').trim();
  let host;
  try {
    // new URL() accepts junk like "host:9000" as an opaque scheme, so only
    // trust it when it actually resolved a hostname.
    host = new URL(raw).hostname;
  } catch { /* not a URL, fall through to the string form */ }
  if (!host) {
    try { host = new URL(`http://${raw}`).hostname; } catch { return ''; }
  }
  host = host.replace(/^\[|\]$/g, '');
  return LOOPBACK_HOSTS.has(host) ? 'local' : host;
}

/**
 * Model gateway policy: there is no built-in endpoint, and plaintext HTTP is
 * refused unless it is loopback or the caller explicitly opts in, because the
 * model key travels to that URL.
 * Returns { base, error?, warning? }.
 */
export function gatewayPolicy(raw, { allowHttp = false } = {}) {
  const base = String(raw || '').trim().replace(/\/+$/, '');
  if (!base) {
    return { base: '', error: 'No model gateway: pass --pi-base https://HOST or set PI_PROVIDER_BASE_URL' };
  }
  let u;
  try { u = new URL(base); } catch { return { base, error: `Invalid model gateway URL: ${base}` }; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    return { base, error: `Model gateway must be an http(s) URL: ${base}` };
  }
  if (u.protocol === 'http:') {
    const loopback = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname);
    if (!loopback && !allowHttp) {
      return {
        base,
        error: `Refusing plaintext HTTP gateway ${base}: the model key would be sent in clear text. Use https, or pass --insecure-http for a trusted network.`,
      };
    }
    return { base, warning: `Model gateway uses plaintext HTTP (${base}); the model key is sent in clear text.` };
  }
  return { base };
}

// Only check what the command will actually use: `board` and dry runs never
// invoke `gh aw`, so requiring the extension there is a false blocker.
export function preflight({ aw = true, scopes = [] } = {}) {
  const missing = [];
  if (!have('gh')) missing.push('gh CLI (https://cli.github.com)');
  if (!ghAuthOk()) missing.push('gh auth login');
  if (aw && !ghAwExtOk()) missing.push('gh extension install github/gh-aw');
  if (!have('git')) missing.push('git');
  // Check the token scopes the command will need *before* the App install, not
  // after: a missing `project` scope used to surface only when board creation
  // ran, once the user had already been sent through the App flow. A token
  // whose scopes cannot be read (App token, fine-grained PAT) never blocks.
  if (scopes.length) {
    const lack = missingScopes(scopes, authScopes());
    if (lack.length) {
      missing.push(`gh token scope: ${lack.join(', ')} (run: gh auth refresh -s ${lack.join(',')})`);
    }
  }
  return missing;
}

export async function stepApp({ appSlug, dry, skip, yes = false, env = process.env, manifestCode = null }) {
  s.log.step(`GitHub App: ${appSlug}`);
  if (dry || skip) { note('App step skipped.'); return { opened: false }; }
  const { checkAppSlug, installUrl, openInstallPage, manifestInstallHint, exchangeManifestCode, validateAppKey } = await import('./app.js');
  // A manifest code is the whole App credential: GitHub generated the private
  // key at creation, and the exchange retrieves it. This runs before the
  // install page because the App's real slug comes from the exchange.
  const code = manifestCode || env.APP_MANIFEST_CODE || '';
  let exchanged = {};
  if (code) {
    const conv = exchangeManifestCode(code);
    if (!validateAppKey(conv.pem)) throw new Error('The private key returned by the manifest exchange is not a valid PEM key');
    if (!conv.slug) throw new Error('The manifest exchange returned no App slug');
    exchanged = { appSlug: conv.slug, appId: conv.clientId, appKey: conv.pem };
    appSlug = conv.slug;
    s.log.success(`App ${conv.slug} credentials received from the manifest code`);
  }
  // The default slug belongs to the maintainer: never open an install page for
  // an App this user does not own.
  const check = checkAppSlug(appSlug);
  if (!check.ok) {
    s.log.error(check.error);
    note(manifestInstallHint());
    throw new Error(`GitHub App "${appSlug}" is not usable: ${check.error}`);
  }
  const url = installUrl(appSlug);
  note(`Install page: ${url}`);
  if (yes) {
    // Unattended: no browser, no prompt. The installation id comes from the
    // environment when the ARC secret instructions need it.
    note('--yes: not prompting (set APP_INSTALLATION_ID to fill the ARC secret instructions).');
    return { opened: false, owner: check.owner, installationId: installationIdFrom(env.APP_INSTALLATION_ID), ...exchanged };
  }
  // Never block on the opener: headless/CI environments may never resolve it.
  await Promise.race([openInstallPage(appSlug).catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
  const answer = await askPrompt(s.text({ message: 'Installation id (optional; fills the ARC secret instructions)', placeholder: 'Enter to skip' }));
  return {
    opened: true,
    owner: check.owner,
    installationId: installationIdFrom(answer),
    ...exchanged,
  };
}

export async function stepBoard({ owner, title, dry }) {
  s.log.step('Projects board (via GitHub API)');
  // A syntactically valid placeholder keeps the dry run exercising the same
  // template validation as a real run.
  if (dry) return { url: 'https://github.com/users/OWNER/projects/1' };
  const spin = s.spinner();
  spin.start('Creating Project V2 + fields');
  try {
    const proj = await createBoard({ owner, title });
    spin.stop(`Board ready: ${proj.url}`);
    return proj;
  } catch (e) {
    spin.stop('Board creation failed');
    if (e.message === 'NEED_PROJECT_SCOPE') {
      s.log.error('Token lacks the `project` scope (see .github/agent-factory note). Fix with:\n  gh auth refresh -s project\nthen re-run: npx wtfactory init OWNER/REPO');
    }
    throw e;
  }
}

// Every value below is substituted verbatim into the workflow YAML
// (templates/factory.md), so a newline or a stray quote in any of them would
// inject arbitrary keys or steps. Validate before substituting.
const CONTROL_OR_SPACE = /[\u0000-\u001f\u007f]/;

function templateValue(name, value) {
  const v = String(value ?? '');
  if (!v) throw new Error(`${name} is required`);
  if (CONTROL_OR_SPACE.test(v) || /\s/.test(v)) {
    throw new Error(`${name} must be a single line without whitespace or control characters (got ${JSON.stringify(v)})`);
  }
  return v;
}

export function validateTemplateValues({ projectUrl, runnerLabel, piModel, gatewayHost }) {
  const url = templateValue('project URL', projectUrl);
  if (!/^https:\/\/github\.com\/(users|orgs)\/[A-Za-z0-9_.-]+\/projects\/\d+\/?$/.test(url)) {
    throw new Error(`project URL must look like https://github.com/users/OWNER/projects/N or https://github.com/orgs/ORG/projects/N (got ${JSON.stringify(url)})`);
  }
  const runner = templateValue('runner label', runnerLabel);
  if (!/^[A-Za-z0-9._-]+$/.test(runner)) {
    throw new Error(`runner label may only contain letters, digits, '.', '_' and '-' (got ${JSON.stringify(runner)})`);
  }
  const model = templateValue('model id', piModel);
  if (!/^[A-Za-z0-9._:\/-]+$/.test(model)) {
    throw new Error(`model id may only contain letters, digits, '.', '_', ':', '/' and '-' (got ${JSON.stringify(model)})`);
  }
  const host = templateValue('gateway host', gatewayHost);
  if (host !== 'local' && !/^[A-Za-z0-9.-]+$/.test(host)) {
    throw new Error(`gateway host must be a bare domain name (got ${JSON.stringify(host)})`);
  }
  return { projectUrl: url, runnerLabel: runner, piModel: model, gatewayHost: host };
}

export function renderFactory(values) {
  const { projectUrl, runnerLabel, piModel, gatewayHost } = validateTemplateValues(values);
  const tpl = readFileSync(new URL('../templates/factory.md', import.meta.url), 'utf8');
  return tpl
    .replaceAll('__PROJECT_URL__', projectUrl)
    .replaceAll('__RUNNER_LABEL__', runnerLabel)
    .replaceAll('__PI_MODEL__', piModel)
    .replaceAll('__STATUS_LIST__', STATUS_LIST)
    .replaceAll('__PHASE_LIST__', PHASE_LIST)
    .replaceAll('__PI_GATEWAY_HOST__', gatewayHost);
}

// `gh pr create` has no --json output: it prints the PR URL as plain text
// (ghJson would JSON.parse that URL and throw *after* the PR already exists).
// Parse the URL out of stdout, tolerating leading progress lines.
export function prUrlFrom(stdout) {
  const lines = String(stdout || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const url = [...lines].reverse().find((l) => /^https?:\/\/\S+\/pull\/\d+\/?$/.test(l));
  if (!url) throw new Error(`gh pr create did not print a PR URL (got: ${lines.join(' | ').slice(0, 200)})`);
  return url;
}

// An earlier run may have already opened the setup PR: update it instead of
// failing with "a pull request for this branch already exists".
export function findOpenPr({ repo, head, run = ghJson }) {
  const prs = run(['pr', 'list', '--repo', repo, '--head', head, '--state', 'open', '--limit', '100', '--json', 'url']) || [];
  return (prs[0] && prs[0].url) || null;
}

export function openSetupPr({ repo, branch, base, boardUrl, extraFiles = [], run = gh }) {
  const lines = [`Board: ${boardUrl}`];
  if (extraFiles.length) lines.push('', 'Also installs the session controller:', ...extraFiles.map((f) => `- \`${f}\``));
  lines.push('', 'Merge, then drag an issue TODO→Analytics.');
  const r = run(['pr', 'create', '--repo', repo, '--head', branch, '--base', base,
    '--title', 'Install factory worker', '--body', lines.join('\n')]);
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || 'gh pr create failed').trim().slice(0, 500));
  return prUrlFrom(r.stdout);
}

// The board is only a control plane if the dispatcher that reads it is in the
// target repo. Single source: this package's own .github/ copies, shipped in
// the tarball via package.json "files" (no template drift).
export const FACTORY_INSTALL_FILES = [
  { from: '.github/factory/chat-session.mjs', to: '.github/factory/chat-session.mjs' },
  { from: '.github/factory/board-sync.mjs', to: '.github/factory/board-sync.mjs' },
  { from: '.github/factory/verifier.mjs', to: '.github/factory/verifier.mjs' },
  // The README explains the controller, the board and the verifier; shipping
  // the scripts without it leaves the target repo with unexplained files (D5).
  { from: '.github/factory/README.md', to: '.github/factory/README.md' },
  { from: '.github/workflows/factory-session.yml', to: '.github/workflows/factory-session.yml' },
  { from: '.github/workflows/factory-board-sync.yml', to: '.github/workflows/factory-board-sync.yml' },
  { from: '.github/workflows/factory-verify.yml', to: '.github/workflows/factory-verify.yml' },
];

export function factoryFileContents() {
  return FACTORY_INSTALL_FILES.map((f) => ({
    ...f,
    body: readFileSync(new URL(`../${f.from}`, import.meta.url), 'utf8'),
  }));
}

// The policy file is a repo's own decision: the installer writes the default
// only when the target repo has none and never overwrites a tuned policy.
export const POLICY_PATH = '.github/factory-policy.yml';

export function policyFileBody() {
  return readFileSync(new URL('../templates/factory-policy.yml', import.meta.url), 'utf8');
}

// Subprocess deadlines: a hung network call must fail the install with a clear
// error instead of blocking forever. `gh aw compile` is the slow one.
const CLONE_TIMEOUT_MS = 120_000;
const COMPILE_TIMEOUT_MS = 600_000;
const GIT_TIMEOUT_MS = 60_000;

/**
 * Paths the setup commit stages. `gh aw compile` writes more than factory.md and
 * factory.lock.yml: it also refreshes .github/aw/actions-lock.json, which was
 * left behind in the deleted temp clone when only the two known files were
 * staged. Staging the whole compiled .github tree keeps the installed workflow
 * reproducible. Installed extra files are named explicitly in case one ever
 * lives outside .github.
 */
export function setupCommitPaths(extra = []) {
  // Callers pass the installed file list as plain paths, older tests passed
  // `{ to }` objects: accept both, and drop paths already covered by `-A .github`
  // (a duplicated pathspec is harmless, an `undefined` one is fatal to git add).
  const paths = extra
    .map((f) => (typeof f === 'string' ? f : f?.to))
    .filter((p) => p && !p.startsWith('.github/'));
  return ['-A', '.github', ...new Set(paths)];
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', ...opts });
  if (r.error && r.error.code === 'ETIMEDOUT') {
    throw new Error(`${cmd} ${args.slice(0, 2).join(' ')} timed out after ${opts.timeout} ms`);
  }
  return r;
}

export async function stepWorkflows({ repo, branch, boardUrl, runnerLabel, piModel, piBase, dry, scaleSet }) {
  s.log.step('Agentic workflow (AW) + session controller');
  // A dry run with no gateway renders the plan with a syntactically valid
  // placeholder host instead of an empty egress entry (the real run exits
  // earlier when the gateway policy fails).
  const host = gatewayHost(piBase) || (dry ? 'model-gateway.invalid' : '');
  const body = renderFactory({ projectUrl: boardUrl, runnerLabel, piModel, gatewayHost: host });
  // The ARC scale set travels with the setup PR instead of being written into
  // whatever directory `init` was run from: the runner config is part of the
  // install, and running from the installer's source tree must not pollute it.
  const scaleSetBody = scaleSet
    ? renderScaleSet({
      githubConfigUrl: githubConfigUrlFor({ owner: scaleSet.owner, repo }),
      setName: runnerLabel,
      namespace: scaleSet.namespace,
      runnerGroup: scaleSet.runnerGroup,
      minRunners: scaleSet.minRunners,
      maxRunners: scaleSet.maxRunners,
      containerMode: scaleSet.containerMode,
    })
    : '';
  const SCALE_SET_FILE = 'arc-scaleset.yaml';
  const extra = factoryFileContents();
  const policyBody = policyFileBody();
  if (dry) {
    for (const f of extra) note(`(dry) install ${f.to}`);
    note(`(dry) install ${POLICY_PATH} (only when missing)`);
    if (scaleSetBody) note(`(dry) ship ${SCALE_SET_FILE} (ARC runner config) in the setup PR`);
    return { branch, host, files: [...extra.map((f) => f.to), POLICY_PATH, ...(scaleSetBody ? [SCALE_SET_FILE] : [])] };
  }
  const dir = mkdtempSync(join(tmpdir(), 'wtfactory-'));
  try {
    let r = run('gh', ['repo', 'clone', repo, dir, '--', '--depth', '1'], { stdio: 'pipe', timeout: CLONE_TIMEOUT_MS });
    if (r.status !== 0) throw new Error(`clone failed: ${(r.stderr || '').slice(0, 500)}`);
    mkdirSync(join(dir, '.github', 'workflows'), { recursive: true });
    writeFileSync(join(dir, '.github', 'workflows', 'factory.md'), body);
    const installed = extra.map((f) => f.to);
    if (scaleSetBody) {
      writeFileSync(join(dir, SCALE_SET_FILE), scaleSetBody);
      installed.push(SCALE_SET_FILE);
    }
    for (const f of extra) {
      mkdirSync(dirname(join(dir, f.to)), { recursive: true });
      writeFileSync(join(dir, f.to), f.body);
    }
    if (existsSync(join(dir, POLICY_PATH))) {
      note(`Kept the existing ${POLICY_PATH}`);
    } else {
      mkdirSync(dirname(join(dir, POLICY_PATH)), { recursive: true });
      writeFileSync(join(dir, POLICY_PATH), policyBody);
      installed.push(POLICY_PATH);
    }
    r = run('gh', ['aw', 'compile', '--approve'], { cwd: dir, stdio: 'pipe', timeout: COMPILE_TIMEOUT_MS });
    if (r.status !== 0) throw new Error(`gh aw compile failed:\n${(r.stderr || r.stdout || '').slice(0, 3000)}`);
    const base = defaultBranch(repo);
    const gitMust = (gitArgs, what) => {
      const g = run('git', ['-C', dir, ...gitArgs], { stdio: 'pipe', timeout: GIT_TIMEOUT_MS });
      if (g.status !== 0) throw new Error(`${what} failed: ${(g.stderr || g.stdout || '').trim().slice(0, 500)}`);
      return g;
    };
    // A leftover local branch from the shallow clone is unlikely, but reset it
    // rather than committing onto the default branch when -b fails.
    gitMust(['checkout', '-B', branch], 'git checkout');
    gitMust(['add', ...setupCommitPaths(installed)], 'git add');
    // A re-run after the setup PR was merged finds every file already in place:
    // nothing is staged, so there is no commit and no PR to make. That is a
    // successful no-op, not the raw "nothing to commit" git error (T-088).
    const staged = run('git', ['-C', dir, 'diff', '--cached', '--quiet'], { stdio: 'pipe', timeout: GIT_TIMEOUT_MS });
    if (staged.status === 0) {
      s.log.message(`Already installed: ${repo} has the factory files`);
      return { branch, host, files: [], installed: true };
    }
    if (staged.status !== 1) throw new Error(`git diff failed: ${(staged.stderr || staged.stdout || '').trim().slice(0, 500)}`);
    gitMust(['-c', 'user.name=wtfactory', '-c', 'user.email=wtfactory@localhost', 'commit', '-m', 'chore: install factory worker + session controller'], 'git commit');
    r = run('git', ['-C', dir, 'push', '-u', 'origin', branch], { stdio: 'pipe', timeout: CLONE_TIMEOUT_MS });
    if (r.status !== 0) {
      // The setup branch is generated: an earlier run's branch is replaced.
      r = run('git', ['-C', dir, 'push', '--force', 'origin', branch], { stdio: 'pipe', timeout: CLONE_TIMEOUT_MS });
      if (r.status !== 0) throw new Error(`push failed: ${(r.stderr || '').slice(0, 500)}`);
      note(`Replaced the existing ${branch} branch`);
    }
    const existing = findOpenPr({ repo, head: branch });
    if (existing) {
      s.log.success(`Setup PR updated: ${existing}`);
      return { branch, pr: existing, host, files: installed };
    }
    const pr = openSetupPr({ repo, branch, base, boardUrl, extraFiles: installed });
    s.log.success(`Setup PR: ${pr}`);
    return { branch, pr, host, files: installed };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// A fresh board has no items, and the controller only admits an open issue
// carrying the admission label; until now the docs told the user to create the
// label by hand. Creating it during install is what makes a fresh board able to
// receive work at all.
export function planAdmissionLabel({ labels = [], name = 'factory' } = {}) {
  return labels.includes(name) ? { create: false, name } : { create: true, name };
}

export async function stepAdmissionLabel({ repo, label = 'factory', dry, run = gh }) {
  s.log.step(`Admission label: ${label}`);
  if (dry) {
    note(`(dry) gh label create ${label} --repo ${repo}`);
    return { created: false, dry: true };
  }
  const listed = run(['label', 'list', '--repo', repo, '--limit', '200', '--json', 'name']);
  if (listed.status !== 0) throw new Error(`gh label list failed: ${(listed.stderr || listed.stdout || '').slice(0, 300)}`);
  let labels;
  try {
    labels = JSON.parse(listed.stdout || '[]').map((l) => l && l.name).filter(Boolean);
  } catch {
    throw new Error(`gh label list returned non-JSON output: ${(listed.stdout || '').slice(0, 200)}`);
  }
  if (!planAdmissionLabel({ labels, name: label }).create) {
    s.log.message(`Label ${label} already exists`);
    return { created: false };
  }
  const created = run(['label', 'create', label, '--repo', repo, '--description', 'Admitted to the Agent Factory board', '--color', '1D76DB']);
  if (created.status !== 0) {
    const err = (created.stderr || created.stdout || '').trim().slice(0, 300);
    // The listing above is one capped page: a label past its cap (created by
    // someone else since the read) already existing is not a failure.
    if (/already exists/i.test(err)) {
      s.log.message(`Label ${label} already exists`);
      return { created: false };
    }
    throw new Error(`gh label create failed: ${err}`);
  }
  s.log.success(`Label ${label} created`);
  return { created: true };
}

export async function stepVarsSecrets({ repo, boardUrl, piBase, piModel, dry, yes = false, env = process.env, appKey: appKeyIn = '', appId: appIdIn = '', result = {} }) {
  s.log.step('Vars + secrets');
  // The summary reads this same object, so it stays truthful even when a later
  // step throws: a secret is marked set only after `gh secret set` succeeded.
  result.openai = false;
  result.appPrivateKey = false;
  const run = (args, input) => {
    if (dry) { note(`(dry) gh ${args.join(' ')}`); return; }
    const r = gh(args, input !== undefined ? { input } : {});
    if (r.status !== 0) throw new Error(`gh ${args.slice(0, 3).join(' ')} failed: ${(r.stderr || '').slice(0, 500)}`);
  };
  run(['variable', 'set', 'PI_PROVIDER_BASE_URL', '--repo', repo, '--body', piBase]);
  run(['variable', 'set', 'PI_MODEL', '--repo', repo, '--body', piModel]);
  run(['variable', 'set', 'PROJECT_URL', '--repo', repo, '--body', boardUrl]);
  if (dry) { note('(dry) secrets skipped'); return result; }
  const prompts = {
    piKey: () => askPrompt(s.password({ message: 'PI gateway API key (hidden, goes straight to repo secret OPENAI_API_KEY)' })),
    appKey: () => askPrompt(s.password({ message: 'App private key PEM (the factory workflow fails closed without it — Enter only if APP_PRIVATE_KEY is already set)' })),
    appId: () => askPrompt(s.text({ message: 'App client ID (for APP_ID var)' })),
  };
  const resolved = await resolveSecretInputs({ yes, env, ask: (kind) => prompts[kind]() });
  // The manifest exchange already produced the key and id: it wins over a prompt.
  const appKey = appKeyIn || resolved.appKey;
  const appId = appKeyIn ? appIdIn : resolved.appId;
  const { piKey } = resolved;
  if (piKey.length) {
    run(['secret', 'set', 'OPENAI_API_KEY', '--repo', repo], piKey);
    result.openai = true;
    s.log.success('OPENAI_API_KEY set');
  } else s.log.warn(yes
    ? 'Skipped OPENAI_API_KEY: --yes never prompts. Export PI_API_KEY or set the secret yourself, or Pi runs will fail'
    : 'Skipped OPENAI_API_KEY — set it later or Pi runs will fail');
  if (appKey.length) {
    if (!validateAppKey(appKey)) throw new Error('APP_PRIVATE_KEY is not a valid PEM private key; refusing to store it');
    if (appId.length) {
      run(['variable', 'set', 'APP_ID', '--repo', repo, '--body', appId]);
      run(['secret', 'set', 'APP_PRIVATE_KEY', '--repo', repo], appKey);
      result.appPrivateKey = true;
    } else s.log.warn('App private key given without APP_ID: set APP_ID (client id) too, or neither is written');
  }
  return result;
}

/**
 * End-of-run checklist: a partial install must say exactly what was done and
 * what is still missing, instead of only an outro line.
 */
export function initSummary({ repo, boardUrl, branch, pr, installed = false, runnerLabel, namespace, secrets = {}, dry = false }) {
  const setup = installed
    ? 'Setup:  already installed (no PR needed)'
    : pr
      ? `Setup:  ${pr} (branch ${branch})`
      : `Setup:  ${branch ? `branch ${branch}` : 'not created'} (${dry ? 'dry run: no PR' : 'no PR'})`;
  const lines = [
    `Repo:   ${repo}`,
    `Board:  ${boardUrl}`,
    setup,
    `Runner: ${runnerLabel} (namespace ${namespace})`,
    `OPENAI_API_KEY:   ${secrets.openai ? 'set' : 'NOT set'}`,
    `APP_PRIVATE_KEY:  ${secrets.appPrivateKey ? 'set' : 'NOT set'}`,
  ];
  lines.push(dry
    ? 'Dry run: nothing was changed.'
    : 'Next: merge the setup PR, label an issue factory (the controller adds it to the board), drag TODO→Analytics.');
  return lines;
}

export async function stepRunner({ org, repo, outDir, dry, runnerLabel = 'arc-factory', installationId, force = false, namespace = 'arc-runners', runnerGroup, minRunners = 0, maxRunners = 8, containerMode = 'dind' }) {
  s.log.step('ARC runner');
  // Register against the repository URL: it is valid for user- and org-owned
  // repos, while a bare user URL is not a valid ARC registration target.
  const url = githubConfigUrlFor({ owner: org, repo });
  // The workflow's `runs-on` label is the single source of truth: the scale set is
  // named after it, so jobs can never queue on a label no runner set provides.
  if (!dry && outDir) {
    try {
      writeScaleSet(outDir, { githubConfigUrl: url, setName: runnerLabel, namespace, runnerGroup, minRunners, maxRunners, containerMode }, { force });
    } catch (e) {
      // A customized scale set is kept; the printed runbook still applies.
      s.log.warn(e.message);
    }
  }
  note(helmInstructions(runnerLabel, { installationId, namespace }));
  return runnerLabel;
}
