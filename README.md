# wtfactory

One-command installer: GitHub App + Projects board + Agentic Workflows + ARC runner, for any repo.

```sh
npx wtfactory init OWNER/REPO
```

No local server: GitHub is the backend, and the `gh` CLI does the auth.

## Flow

1. **App** — verifies the App slug exists and belongs to the signed-in `gh` user, then opens `github.com/apps/<slug>/installations/new`; install on the repo, come back. The optional installation id you enter is used in the ARC secret instructions. Creating the App is one click plus one code: open `templates/agent-factory/create-app.html`, click "Create GitHub App from manifest", copy the manifest code GitHub shows and re-run with `--manifest-code <code>` (or `APP_MANIFEST_CODE`). The installer exchanges it for the App id, slug and private key, so no PEM is ever pasted by hand.
2. **Board** — creates the Project V2 (`TODO|Analytics|InProgress|Test|Review|Completed` + fields) via API. Needs `project` scope once: `gh auth refresh -s project`. Admission is automatic: the installer creates the `factory` label, and the session controller adds every open issue carrying it to the board as `TODO` on its next scan, never duplicating an item already there. Delivery events move the card forward (`Test` on PR open, `Review` ready-for-review, `Completed` on merge or issue close) and record `CI Status`; the sync never overwrites a `blocked` or `Analytics` item.
3. **AW** — renders `templates/factory.md` (Pi harness, your gateway), compiles with `gh aw`, opens a `factory/setup` PR. The workflow is hardened: App credentials fail closed (`ignore-if-missing: false`), egress is a least-privilege allowlist (`defaults`, `github`, `node`, `python`, your gateway), and runs are serialized per issue by a concurrency guard.
4. **Vars/secrets** — `PI_PROVIDER_BASE_URL` (no default: pass `--pi-base` or set the env var; https unless `--insecure-http`), `PI_MODEL`, `PROJECT_URL` as vars; provider key via hidden prompt straight into the repo secret.
5. **Runner** — writes a hardened `arc-scaleset.yaml` (no service-account token, dropped capabilities, resource limits, pinned runner image and Helm chart versions) and prints the Helm install for your cluster.

## Commands

```sh
npx wtfactory init OWNER/REPO [--app slug] [--manifest-code code] [--runner label] [--namespace ns] [--min-runners n] [--container-mode dind|kubernetes|kubernetes-novolume] [--board-url URL] [--pi-base URL] [--dry-run] [--yes]
npx wtfactory board --owner LOGIN
npx wtfactory arc --org ORG [--repo OWNER/REPO]
npx wtfactory doctor
```

### Unattended installs

`--yes` never prompts (and never opens a browser): the secrets come from the environment, so a CI job can run end to end.

```sh
PI_API_KEY=... APP_PRIVATE_KEY=... APP_ID=... APP_INSTALLATION_ID=... \
  npx wtfactory init OWNER/REPO --yes --pi-base https://gateway.example.com
```

`APP_MANIFEST_CODE` (or `--manifest-code`) works here too: the installer exchanges it for the App credentials, so an unattended install can create its own App instead of pre-setting `APP_PRIVATE_KEY`/`APP_ID`.

Any value that is missing is skipped with a warning (set the repo secret later). Without `--yes` the same env vars are still used when present instead of prompting.

A real install preflights the token scopes it needs (`repo`, `workflow`, and `project` unless `--board-url` is given) and stops before the App step with the exact `gh auth refresh -s ...` command. A token whose scopes cannot be read (GitHub App token, fine-grained PAT) is not blocked.

Requires: `gh`, `gh extension install github/gh-aw`, `git`, node 18+.
