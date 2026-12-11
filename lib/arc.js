import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Pinned so two installs months apart resolve the same runner and charts.
// Update deliberately (and re-run the arc tests) instead of floating `latest`.
export const RUNNER_IMAGE_TAG = '2.339.0';
// The multi-arch index digest for the tag above, from ghcr.io. A tag can be
// re-pushed; the digest cannot, so the runner pod is byte-identical on every
// install. Bump tag and digest together (see test/arc.test.js).
export const RUNNER_IMAGE_DIGEST = 'sha256:10b27a808cadac719f97ba54e0aad3f97de2809fae33a9d7c0e7173147952359';
export const ARC_CHART_VERSION = '0.15.1';
export const CONTAINER_MODES = ['dind', 'kubernetes', 'kubernetes-novolume'];

function tokenValue(name, value) {
  const v = String(value ?? '');
  if (!v || /[\s"'\\#]/.test(v)) {
    throw new Error(`renderScaleSet: invalid ${name} ${JSON.stringify(v)} (must be non-empty, single line, no quotes/whitespace)`);
  }
  return v;
}

// The config URL is substituted inside a double-quoted YAML scalar: a quote or
// newline would inject keys into the scale set, so it is validated like every
// other substituted value (and must at least be an http(s) URL).
function configUrlValue(value) {
  const v = tokenValue('githubConfigUrl', value);
  let u;
  try { u = new URL(v); } catch { throw new Error(`renderScaleSet: invalid githubConfigUrl ${JSON.stringify(v)} (not a URL)`); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new Error(`renderScaleSet: invalid githubConfigUrl ${JSON.stringify(v)} (must be http or https)`);
  }
  return v;
}

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;

// Render the scale-set values file. `setName` is authoritative: it is written as
// `runnerScaleSetName`, which is what `runs-on:` in the workflow must match.
// `runnerGroup` is omitted unless explicitly passed: runner groups are an
// org/enterprise concept that must already exist, and ARC joins `Default`
// when the field is unset. Emitting a made-up group name breaks registration.
export function renderScaleSet({
  namespace = 'arc-runners',
  setName = 'arc-factory',
  githubConfigUrl,
  runnerGroup,
  minRunners = 0,
  maxRunners = 8,
  containerMode = 'dind',
} = {}) {
  if (!githubConfigUrl) throw new Error('renderScaleSet: githubConfigUrl is required');
  const url = configUrlValue(githubConfigUrl);
  const ns = tokenValue('namespace', namespace);
  const set = tokenValue('setName', setName);
  const max = Number(maxRunners);
  if (!Number.isInteger(max) || max < 1) throw new Error(`renderScaleSet: maxRunners must be a positive integer, got ${JSON.stringify(maxRunners)}`);
  const min = Number(minRunners);
  if (!Number.isInteger(min) || min < 0) throw new Error(`renderScaleSet: minRunners must be a non-negative integer, got ${JSON.stringify(minRunners)}`);
  if (min > max) throw new Error(`renderScaleSet: minRunners (${min}) must not exceed maxRunners (${max})`);
  if (!CONTAINER_MODES.includes(containerMode)) {
    throw new Error(`renderScaleSet: containerMode must be one of ${CONTAINER_MODES.join(', ')}, got ${JSON.stringify(containerMode)}`);
  }
  const tpl = readFileSync(join(root, 'templates', 'arc-scaleset.yaml'), 'utf8');
  const groupLine = runnerGroup ? `runnerGroup: "${tokenValue('runnerGroup', runnerGroup)}"\n` : '';
  const out = tpl
    .replaceAll('__NAMESPACE__', ns)
    .replaceAll('__SET_NAME__', set)
    .replaceAll('__GITHUB_CONFIG_URL__', url)
    .replaceAll('__RUNNER_IMAGE_TAG__', RUNNER_IMAGE_TAG)
    .replaceAll('__RUNNER_IMAGE_DIGEST__', RUNNER_IMAGE_DIGEST)
    .replaceAll('__CONTAINER_MODE__', containerMode)
    .replaceAll('__MIN_RUNNERS__', String(min))
    .replaceAll('__MAX_RUNNERS__', String(max))
    .replace('# __RUNNER_GROUP_LINE__\n', groupLine);
  const left = out.match(/__[A-Z_]+__/);
  if (left) throw new Error(`renderScaleSet: unresolved template token ${left[0]}`);
  return out;
}

export function writeScaleSet(outDir, opts, { force = false } = {}) {
  mkdirSync(outDir, { recursive: true });
  const p = join(outDir, 'arc-scaleset.yaml');
  const body = renderScaleSet(opts);
  // A hand-customized scale set must not be silently destroyed by a re-run.
  if (existsSync(p) && !force) {
    if (readFileSync(p, 'utf8') !== body) {
      throw new Error(`${p} already exists and differs from the generated scale set; pass --force to overwrite (your file was kept)`);
    }
    return p;
  }
  writeFileSync(p, body);
  return p;
}

/**
 * The githubConfigUrl ARC should register the scale set against. A repository
 * URL works for user-owned and org-owned repos; a bare user URL is not a valid
 * registration target, so for a personal account we demand OWNER/REPO.
 * `run` returns the owner type ("User" | "Organization") for a login.
 */
export function githubConfigUrlFor({ owner, repo, run }) {
  const o = String(owner ?? '').trim();
  if (!OWNER_RE.test(o)) throw new Error(`invalid GitHub owner ${JSON.stringify(owner)}: expected a login like "acme"`);
  if (repo) {
    const r = String(repo).trim();
    const [ro, rr, ...rest] = r.split('/');
    if (!ro || !rr || rest.length || !OWNER_RE.test(ro) || !REPO_RE.test(rr)) {
      throw new Error(`invalid repository ${JSON.stringify(repo)}: expected OWNER/REPO`);
    }
    return `https://github.com/${ro}/${rr}`;
  }
  const type = String(run ? run(o) : '').trim();
  if (type === 'Organization') return `https://github.com/${o}`;
  if (type === 'User') {
    throw new Error(`${o} is a user account: pass the repository (--repo ${o}/REPO). A bare user URL is not a valid ARC registration target.`);
  }
  throw new Error(`could not determine whether ${o} is a user or an organization; pass --repo ${o}/REPO`);
}

export function kubectlOk() {
  return spawnSync('kubectl', ['version', '--client'], { stdio: 'ignore' }).status === 0;
}

export function helmOk() {
  return spawnSync('helm', ['version'], { stdio: 'ignore' }).status === 0;
}

export function helmInstructions(setName = 'arc-factory', { installationId, namespace = 'arc-runners' } = {}) {
  const ns = tokenValue('namespace', namespace);
  const installLine = installationId
    ? `    --from-literal=github_app_installation_id=${installationId} \\`
    : '    --from-literal=github_app_installation_id=<INSTALLATION_ID> \\';
  return [
    'ARC controller (run where your cluster admin works):',
    `  helm install arc oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set-controller --namespace arc-systems --create-namespace --version ${ARC_CHART_VERSION}`,
    '',
    'Runner GitHub App secret (the chart does NOT create it; must exist in the runner namespace first):',
    `  kubectl create secret generic arc-github-secret -n ${ns} \\`,
    '    --from-literal=github_app_id=<APP_ID> \\',
    installLine,
    '    --from-file=github_app_private_key=app.pem',
    '  # or: --from-literal=github_token=<PAT> instead of the three github_app_* keys',
    '',
    `  helm install ${setName} oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set \\`,
    `    --namespace ${ns} --create-namespace \\`,
    `    --version ${ARC_CHART_VERSION} \\`,
    '    --set githubConfigSecret=arc-github-secret \\',
    '    -f arc-scaleset.yaml   # shipped by the setup PR; regenerate with `npx wtfactory arc`',
    '',
    '# arc-scaleset.yaml is the only config source: it carries githubConfigUrl,',
    '# runnerScaleSetName, containerMode, minRunners and maxRunners, so no --set overrides them.',
  ].join('\n');
}
