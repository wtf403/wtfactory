import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Pinned so two installs months apart resolve the same runner and charts.
// Update deliberately (and re-run the arc tests) instead of floating `latest`.
export const RUNNER_IMAGE_TAG = '2.339.0';
export const ARC_CHART_VERSION = '0.15.1';
export const CONTAINER_MODES = ['dind', 'kubernetes', 'kubernetes-novolume'];

function tokenValue(name, value) {
  const v = String(value ?? '');
  if (!v || /[\s"'\\#]/.test(v)) {
    throw new Error(`renderScaleSet: invalid ${name} ${JSON.stringify(v)} (must be non-empty, single line, no quotes/whitespace)`);
  }
  return v;
}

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
  maxRunners = 8,
  containerMode = 'dind',
} = {}) {
  if (!githubConfigUrl) throw new Error('renderScaleSet: githubConfigUrl is required');
  const ns = tokenValue('namespace', namespace);
  const set = tokenValue('setName', setName);
  const max = Number(maxRunners);
  if (!Number.isInteger(max) || max < 1) throw new Error(`renderScaleSet: maxRunners must be a positive integer, got ${JSON.stringify(maxRunners)}`);
  if (!CONTAINER_MODES.includes(containerMode)) {
    throw new Error(`renderScaleSet: containerMode must be one of ${CONTAINER_MODES.join(', ')}, got ${JSON.stringify(containerMode)}`);
  }
  const tpl = readFileSync(join(root, 'templates', 'arc-scaleset.yaml'), 'utf8');
  const groupLine = runnerGroup ? `runnerGroup: "${tokenValue('runnerGroup', runnerGroup)}"\n` : '';
  const out = tpl
    .replaceAll('__NAMESPACE__', ns)
    .replaceAll('__SET_NAME__', set)
    .replaceAll('__GITHUB_CONFIG_URL__', githubConfigUrl)
    .replaceAll('__RUNNER_IMAGE_TAG__', RUNNER_IMAGE_TAG)
    .replaceAll('__CONTAINER_MODE__', containerMode)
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
  if (repo) return `https://github.com/${repo}`;
  const type = String(run ? run(owner) : '').trim();
  if (type === 'Organization') return `https://github.com/${owner}`;
  if (type === 'User') {
    throw new Error(`${owner} is a user account: pass the repository (--repo ${owner}/REPO). A bare user URL is not a valid ARC registration target.`);
  }
  throw new Error(`could not determine whether ${owner} is a user or an organization; pass --repo ${owner}/REPO`);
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
    '    -f arc-scaleset.yaml   # generated by `npx wtfactory arc`',
    '',
    '# arc-scaleset.yaml is the only config source: it carries githubConfigUrl,',
    '# runnerScaleSetName, containerMode and maxRunners, so no --set overrides them.',
  ].join('\n');
}
