# ARC runner and execution environments: research report

Status: research only. No source files were edited, no packages installed, no commits made.
Repository snapshot: `main` at `748a5f7` (working tree dirty: `package.json` modified, `docs/`, `www/`, `storybook/`, `ai-software-factory/` untracked).
Focus: `lib/arc.js`, `templates/arc-scaleset.yaml`, `templates/factory.md` runner wiring, `lib/setup.js` runner step, and `docs/darkfactory/factory/execution-environments.md`.

---

## 1. Executive summary

The ARC support is a renderer plus printed instructions, not an installer. It writes one
YAML file and prints two `helm install` commands. Nothing verifies the cluster side, and the
generated values are internally inconsistent with how ARC actually registers runners.

The three highest-impact problems are:

1. **The default runner group is the scale-set name (`arc-factory`), which almost never
   exists.** ARC requires a pre-created GitHub runner group and defaults to `Default` when
   `runnerGroup` is unset. The generated config therefore fails registration out of the box.
2. **The Kubernetes secret referenced by the scale set is never created.** The chart does not
   create a secret when `githubConfigSecret` is a string, and no command in the repo creates
   `arc-github-secret`. The runner listener cannot authenticate.
3. **The workflow label and the scale-set name can drift.** `init --runner foo` writes
   `runs-on: foo` into the workflow but still installs a scale set named `arc-factory`, so jobs
   queue forever. The YAML does not pin `runnerScaleSetName` to prevent this.

Beyond those blockers, the shipped execution model is a privileged Docker-in-Docker pod with
no resource limits, no pod hardening, no NetworkPolicy, and floating image/chart versions.
That is materially weaker than the containment claim in
`docs/darkfactory/factory/execution-environments.md:20`, and `docs/ANALYSIS.md:34` marks this
subsystem "Covered" when the implementation is only a template.

---

## 2. How the runner path works today

Call graph:

```
bin/wtfactory.js
  cmdArc   (bin/wtfactory.js:77-86)
    -> lib/arc.js writeScaleSet(process.cwd(), { githubConfigUrl })
         -> renderScaleSet()  (lib/arc.js:8-15)
              reads templates/arc-scaleset.yaml, replaces __GITHUB_CONFIG_URL__ and __RUNNER_GROUP__
         -> writes ./arc-scaleset.yaml
    -> lib/arc.js helmInstructions('arc-factory')  (lib/arc.js:32-42)

  cmdInit  (bin/wtfactory.js:88-129)
    -> stepWorkflows(... runnerLabel ...)  (lib/setup.js:69-95)
         -> renderFactory() replaces __RUNNER_LABEL__ in templates/factory.md
    -> stepRunner({ org: owner })          (lib/setup.js:123-131)
         -> writeScaleSet(cwd, { githubConfigUrl: https://github.com/<owner> })
         -> prints helmInstructions('arc-factory')
         -> prompts for a label (default arc-factory) and returns it
    -> warns if the prompted label differs from --runner (bin/wtfactory.js:126)
```

Nothing in this path calls `kubectl` or `helm`; the exported probes
`kubectlOk()` and `helmOk()` (`lib/arc.js:24-30`) are dead code. The installer never inspects a
cluster, never creates a namespace or secret, and never checks that the scale set registered.

The execution contract in the workflow template is:

- `runs-on: __RUNNER_LABEL__` (`templates/factory.md:73`)
- `runner.topology: arc-dind` (`templates/factory.md:74-75`)
- `timeout-minutes: 60` (`templates/factory.md:76`)

So the runner is expected to be an ARC dind scale set, but the only artifact produced is a
15-line values file.

---

## 3. Findings

Severity: **P0** = blocks a first successful install; **P1** = security or operational defect;
**P2** = correctness/quality; **P3** = polish.

### A1 (P0) Default `runnerGroup` is a non-existent group

Evidence:
- `lib/arc.js:14` - `.replaceAll('__RUNNER_GROUP__', runnerGroup || setName)`
- `templates/arc-scaleset.yaml:9` - `runnerGroup: "__RUNNER_GROUP__"`
- `setName` defaults to `arc-factory` (`lib/arc.js:8`)

ARC behavior (GitHub docs, "Deploying runner scale sets with ARC"): a runner group must
already exist before a scale set can join it, and when `runnerGroup` is unset the scale set
joins `Default`. The generated file always sets it to `arc-factory`.

Impact: `helm install` may succeed, but the AutoscalingRunnerSet cannot register the scale
set, or the scale set lands in a group no repository can use. The first symptom is usually a
listener error or a job that never leaves the queue.

Fix: omit `runnerGroup` unless the operator explicitly passes one (template needs a
conditional), or default to `Default`. Add `--runner-group` and validate it against the
organization.

### A2 (P0) `githubConfigSecret` is referenced but never provisioned

Evidence:
- `templates/arc-scaleset.yaml:4` - `githubConfigSecret: arc-github-secret`
- `lib/arc.js:39` - `--set githubConfigSecret=arc-github-secret`
- No `kubectl create secret` exists anywhere in the repo (only these two references).
- `lib/setup.js:113-119` stores an App private key as a *repository* secret
  (`APP_PRIVATE_KEY`), not as a Kubernetes secret, and that App is for Projects access.

ARC behavior: when `githubConfigSecret` is a string, the chart does **not** create the
secret; it must pre-exist in the release namespace with either
`github_app_id` / `github_app_installation_id` / `github_app_private_key`, or
`github_token`. The chart only creates the secret when the value is an object.

Impact: the listener cannot authenticate to GitHub. Install appears healthy at the Helm level
but no runner registers.

Fix: add an explicit provisioning step or emitted command, for example:

```
kubectl create secret generic arc-github-secret -n arc-runners \
  --from-literal=github_app_id=<id> \
  --from-literal=github_app_installation_id=<installation> \
  --from-file=github_app_private_key=app.pem
```

Provide `--app-id`, `--installation-id`, `--private-key-file` (or `--token`) on
`wtfactory arc`, and document that the secret must live in the same namespace as the
scale-set release.

### A3 (P0) Workflow label and scale-set name can drift

Evidence:
- `bin/wtfactory.js:94` - `runnerLabel: flag('runner', 'arc-factory')`
- `bin/wtfactory.js:123` - label is rendered into the workflow
- `bin/wtfactory.js:125-126` - `stepRunner` returns a label and only warns on mismatch
- `lib/setup.js:126` - `writeScaleSet(..., { githubConfigUrl })`; no `setName` passed
- `lib/setup.js:127` - `helmInstructions('arc-factory')` is hardcoded
- `templates/arc-scaleset.yaml` has no `runnerScaleSetName`

ARC behavior: the scale-set name defaults to the Helm release name, and `runs-on` must match
that name (plus any labels). With `init OWNER/REPO --runner foo`, the workflow waits on `foo`
while the installed scale set is `arc-factory`.

Impact: silent, permanent queueing ("Waiting for a runner to pick up this job"). The warning
at `bin/wtfactory.js:126` compares the prompt answer to `--runner` but never to the name that
was actually written.

Fix: make one value authoritative. Pass the label into `writeScaleSet` as `setName`, add
`runnerScaleSetName: <label>` to the YAML, use the same value in `helmInstructions`, and
delete the interactive prompt (or make it regenerate the workflow). Add a test asserting the
workflow `runs-on` equals the rendered `runnerScaleSetName`.

### A4 (P1) Helm `--set` overrides the generated file with a literal placeholder

Evidence:
- `lib/arc.js:38` - `--set githubConfigUrl="https://github.com/<OWNER>"`
- `lib/arc.js:41` - `-f arc-scaleset.yaml`

Helm gives `--set` higher precedence than `-f`, regardless of flag order. A user who
copy-pastes the instructions registers the scale set against the literal string
`<OWNER>` and ignores the correct value in the file.

Impact: confusing registration failure; the generated artifact is not the source of truth.

Fix: remove `--set githubConfigUrl` (and the duplicate `--set containerMode.type=dind`) and
put every value in the file, or interpolate the real owner into the printed command.

### A5 (P1) `init` can target an invalid `githubConfigUrl` for user-owned repos

Evidence:
- `bin/wtfactory.js:108` - `owner = repo.split('/')[0]`
- `bin/wtfactory.js:125` - `stepRunner({ org: owner })`
- `lib/setup.js:125` - `url = https://github.com/${org}`

ARC accepts a repository, organization, or enterprise URL. `https://github.com/<user>` for a
user account is not one of those. `init` accepts any `OWNER/REPO`, including user-owned repos.

Impact: scale set registration fails for repositories not owned by an organization.

Fix: always default to the repository URL (`https://github.com/OWNER/REPO`), which ARC
supports at repo scope, and only use the org URL when the owner is confirmed to be an
organization. Note that runner groups are an org/enterprise concept, so repo-scope installs
should not set `runnerGroup` at all.

### A6 (P1) dind means a privileged, unhardened pod with cluster credentials

Evidence:
- `templates/arc-scaleset.yaml:5-6` - `containerMode: type: dind`
- `templates/arc-scaleset.yaml:10-15` - only a runner container; no `securityContext`,
  no `resources`, no `automountServiceAccountToken: false`, no `nodeSelector`
- `templates/factory.md:27` - `bash: ["*"]`
- `templates/factory.md:31-34` - GitHub App client id and private key are handed to the engine
- `docs/darkfactory/factory/execution-environments.md:20` - containment must be architectural

ARC/GitHub docs: the dind container runs `docker:dind` with
`securityContext.privileged: true`; Docker-in-Docker requires privileged mode. A privileged
pod on a shared node is effectively node-level access. By default the pod also mounts a
service-account token, so a compromised job can talk to the Kubernetes API.

Impact: agent-generated code with unrestricted bash runs in a privileged pod. That is the
opposite of the "sealed VM for high-risk" guidance in the same document. There is also no
NetworkPolicy, so the runner pod is not bounded to the domains in `factory.md`.

Fix, in order of preference:
1. Use `containerMode.type: kubernetes` (job containers become separate pods) or
   `kubernetes-novolume`, or run the scale set on a dedicated node pool / gVisor / Kata.
2. If dind stays, set `automountServiceAccountToken: false`, resource requests and limits
   (including `ephemeral-storage`), a restrictive `securityContext` for the runner container
   (drop caps, `allowPrivilegeEscalation: false`, seccomp `RuntimeDefault`), a NetworkPolicy,
   and Pod Security Admission. Accept that the dind sidecar remains privileged.
3. Document the blast radius in `execution-environments.md` instead of implying the
   default is sealed.

### A7 (P1) Secrets are in the model's reach

Evidence:
- `templates/factory.md:22-24` - `OPENAI_API_KEY` in the engine environment
- `templates/factory.md:31-34` - App client id and private key for GitHub auth
- `templates/factory.md:27` - `bash: ["*"]`

The agent process can read its environment and run arbitrary shell. A prompt injection in
issue text, a PR comment, or a fetched dependency can exfiltrate the provider key or the App
private key to any allowed host. Masking in logs does not prevent exfiltration.

Impact: direct contradiction of "no production secrets directly available to the model"
(`execution-environments.md:20`). The safe-outputs allowlist limits writes, not reads.

Fix: do not put raw secrets in the engine environment. Use the AW api-proxy / token steering
already present in the compiled workflow, scope the App token through `gh-proxy`, and give
bash a narrower contract or run it in a container without the secret environment. Rotate the
provider key per run where possible.

### A8 (P1) The execution environment is not reproducible

Evidence:
- `templates/arc-scaleset.yaml:14` - `ghcr.io/actions/actions-runner:latest`
- `lib/arc.js:35-36` - chart references without `--version`
- dind sidecar uses the chart's floating `docker:dind`

Impact: a `helm install` months apart can produce different runner behavior; a compromised
or broken `latest` breaks every install. This contradicts the "reproducible" requirement in
`execution-environments.md:20`.

Fix: pin the runner image by digest (or at least a version tag), pin both chart versions with
`--version`, and record the resolved versions in the generated file header or a lock file.
Add a renovate/dependabot rule rather than floating tags.

### A9 (P2) `namespace` and `setName` are dead parameters; CLI surface is narrower than the API

Evidence:
- `lib/arc.js:8` accepts `namespace` and `setName`
- `templates/arc-scaleset.yaml` contains only `__GITHUB_CONFIG_URL__` (line 3) and
  `__RUNNER_GROUP__` (line 9)
- A direct probe rendered with `namespace: ns-x, setName: set-y` produced no `ns-x` or `set-y`
  anywhere in the output.

Impact: callers believe they can control the namespace and name; they cannot. `wtfactory arc`
also exposes only `--org` (`bin/wtfactory.js:77-86`), while `--runner` exists only on `init`
(`bin/wtfactory.js:22`).

Fix: either add the placeholders to the template and wire flags (`--namespace`, `--runner`,
`--runner-group`, `--max-runners`, `--dind|--kubernetes`), or remove the unused parameters.

### A10 (P2) `kubectl`/`helm` are never preflighted

Evidence:
- `lib/arc.js:24-30` exports `kubectlOk` and `helmOk`
- Neither is imported anywhere (`lib/setup.js:9` imports only `writeScaleSet`,
  `helmInstructions`)
- `doctor` checks only node, gh, gh auth, gh aw, git (`bin/wtfactory.js:48-54`)

Impact: the tool prints Helm instructions on a machine that may not have Helm or kubectl, and
`doctor` reports "All good". The user discovers the gap only when the install fails.

Fix: import the probes in `doctor` (and optionally `arc`), and print install links when
missing. If cluster access is intentionally out of scope, say so explicitly in the output.

### A11 (P2) No resource governance or scaling controls

Evidence:
- `templates/arc-scaleset.yaml:7-8` - `minRunners: 0`, `maxRunners: 8`, hardcoded
- no `resources`, `priorityClassName`, `nodeSelector`, `tolerations`, or `topologySpreadConstraints`

Impact: with the default `maxRunners: 8` and BestEffort QoS, eight agent jobs can starve a
node and be the first pods evicted. `minRunners: 0` means every scheduled run (every 15
minutes, `templates/factory.md:3`) pays image-pull cold-start latency.

Fix: add configurable `--max-runners`, resource requests/limits, `ephemeral-storage` limits,
and optional `minRunners: 1` for low-latency scheduled runs. Expose node selection for
dedicated runner pools.

### A12 (P2) No input validation, and silent overwrite

Evidence:
- `lib/arc.js:11-14` - raw `replaceAll` into double-quoted YAML
- `lib/arc.js:19-20` - `writeFileSync` overwrites `arc-scaleset.yaml` unconditionally

Impact: an owner or group containing `"` or a newline breaks the YAML; a re-run silently
destroys local edits.

Fix: validate GitHub owner/group names (`^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$`), YAML-escape
values, write only when content changes, and add `--out` / `--force`.

### A13 (P2) No tests, and the test gate is currently broken

Evidence:
- `package.json:10` includes `node --check scripts/parse-darkfactory.mjs`
- `scripts/parse-darkfactory.mjs` does not exist; `npm test` exits 1 with `MODULE_NOT_FOUND`
  (verified in this session)

Impact: there is no regression net for any behavior above. A single test asserting that
`renderScaleSet` leaves no `__TOKEN__`, that `runnerGroup` is absent by default, and that
`runs-on` equals `runnerScaleSetName` would have caught A1 and A3.

Fix: restore or remove the missing script check, then add `node:test` coverage for
`renderScaleSet`, `writeScaleSet`, and the workflow/label consistency.

---

## 4. Failure-mode map

| Symptom | Likely cause | Finding |
|---|---|---|
| Scale set never registers; listener auth error | `arc-github-secret` missing or in the wrong namespace | A2 |
| Scale set creation fails "runner group not found" | `runnerGroup: arc-factory` does not exist | A1 |
| Job stays queued forever | `runs-on` label differs from the scale-set name | A3 |
| Runners register to the wrong owner | `--set githubConfigUrl=https://github.com/<OWNER>` overrides the file | A4 |
| Works for an org, fails for a user repo | `githubConfigUrl` is a user URL, not repo/org/enterprise | A5 |
| Node compromise / unexpected cluster access | privileged dind + default service-account token + unrestricted bash | A6 |
| Key appears in a comment or outbound request | secret exported into the engine environment | A7 |
| Runner behavior changes without a code change | floating `latest` image and unpinned charts | A8 |
| `--namespace`/`--runner` appears to have no effect | dead parameters / missing flags | A9 |
| `doctor` passes but `helm` is absent | no kubectl/helm preflight | A10 |
| Pods evicted under load | no resource requests, BestEffort QoS, max 8 | A11 |

---

## 5. Prioritized patch plan

### P0 - make the first install actually work

1. **Fix the runner group default** (`lib/arc.js`, `templates/arc-scaleset.yaml`).
   - Render `runnerGroup` only when explicitly provided; otherwise omit it (ARC defaults to
     `Default`).
   - Add `--runner-group`; for repo-scope installs, never set it.
   - Acceptance: rendered YAML has no `runnerGroup` key by default.
2. **Provision the auth secret** (`lib/arc.js`, `lib/setup.js`, `bin/wtfactory.js`).
   - Add `--app-id`, `--installation-id`, `--private-key-file` (or `--token`).
   - Emit or run `kubectl create secret generic arc-github-secret -n <namespace> ...`.
   - Acceptance: the printed runbook contains the secret command before the Helm commands,
     and the namespace matches the release namespace.
3. **Single source of truth for the label** (`lib/setup.js`, `lib/arc.js`, `bin/wtfactory.js`).
   - Pass `setName: runnerLabel` into `writeScaleSet`.
   - Add `runnerScaleSetName: <label>` to the YAML.
   - Use the same label in `helmInstructions`.
   - Remove the interactive prompt or make it regenerate both artifacts.
   - Acceptance: test asserts workflow `runs-on` == rendered `runnerScaleSetName`.
4. **Stop overriding the file with a placeholder** (`lib/arc.js:38`).
   - Drop `--set githubConfigUrl` and the duplicate `--set containerMode.type`.
   - Acceptance: printed command contains no `<OWNER>` and the file is the only config source.

### P1 - security and reproducibility

5. **Harden or replace dind** (`templates/arc-scaleset.yaml`).
   - Add `automountServiceAccountToken: false`, resources (including ephemeral storage), a
     restrictive runner `securityContext`, and a NetworkPolicy manifest.
   - Offer `--container-mode dind|kubernetes|kubernetes-novolume`; default to `kubernetes` if
     the cluster supports it, otherwise document the privileged blast radius.
   - Acceptance: rendered manifest passes `kubectl apply --dry-run=server` in a test cluster;
     `automountServiceAccountToken` is false.
6. **Remove raw secrets from the engine environment** (`templates/factory.md`).
   - Route the provider through the api-proxy and the App through `gh-proxy`; do not export
     `OPENAI_API_KEY` or the App private key to a process with `bash: ["*"]`.
   - Acceptance: the compiled workflow has no long-lived secret in the agent container env.
7. **Pin versions** (`templates/arc-scaleset.yaml`, `lib/arc.js`).
   - Pin the runner image by digest, add `--version` to both `helm install` commands, and
     record versions in the file header.
   - Acceptance: two installs at different times resolve identical chart and image versions.
8. **Fix `githubConfigUrl` for user-owned repos** (`lib/setup.js:125`, `bin/wtfactory.js:125`).
   - Default to the repository URL; use the org URL only for confirmed organizations.
   - Acceptance: `init some-user/some-repo` emits a repo-scope URL.

### P2 - correctness and operability

9. Wire or remove `namespace`/`setName`; add `--namespace`, `--max-runners`,
   `--container-mode` (`lib/arc.js`, `bin/wtfactory.js`).
10. Use `kubectlOk`/`helmOk` in `doctor` (`bin/wtfactory.js:46-59`).
11. Add resource/scaling defaults and `minRunners` option (`templates/arc-scaleset.yaml`).
12. Validate and escape inputs; write only on change; add `--out`/`--force` (`lib/arc.js`).
13. Fix `npm test` and add `node:test` coverage for the renderer (`package.json`, new
    `test/arc.test.js`).

### P3 - documentation

14. Rewrite `docs/darkfactory/factory/execution-environments.md` as an operator-facing
    mapping: what the runner pod can reach, what is privileged, where secrets live, and what
    the residual blast radius is. Correct `docs/ANALYSIS.md:34` from "Covered" to "Partial"
    until items 5-7 are done.

---

## 6. Verification notes and open questions

Verified in this session:
- `npm test` fails with `Cannot find module .../scripts/parse-darkfactory.mjs`.
- `node --check lib/arc.js` passes.
- `renderScaleSet({namespace:'ns-x', setName:'set-y', runnerGroup:'grp-z'})` emits `grp-z`
  but neither `ns-x` nor `set-y`, confirming A9.
- `templates/arc-scaleset.yaml` contains exactly two placeholders (lines 3 and 9).

Needs a live cluster to confirm (not available here):
- Exact ARC error text for a missing runner group and a missing secret.
- Whether the chart's dind helper merges a user `template.spec.containers[runner]` as expected
  on the pinned chart version. GitHub docs state dind injects the init/dind containers and
  chart-managed env/volumeMounts; the runner image and command come from the user values.
  Because this relies on chart internals, pin the chart and add a rendered-manifest test.
- Whether a NetworkPolicy plus privileged dind actually contains the job; privileged pods can
  often escape pod-level controls, which is why the recommendation is to move off dind for
  untrusted agent code.

Assumption: the intended deployment is organization-scope ARC, because `cmdArc` takes
`--org` and `stepRunner` passes the repository owner. If repo-scope is intended, A5 and the
runner-group guidance change accordingly.
