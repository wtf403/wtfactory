# GitHub App manifest

`create-app.html` loads `app-manifest.json` and posts it to GitHub's manifest
flow. The App it creates is the identity the factory agent uses for the
Projects board and safe outputs, so its permissions are a security boundary:
`APP_PRIVATE_KEY` is a long-lived repo secret readable by every workflow in the
repo, and any installation token minted from it inherits this grant set.

## Permissions (and why each one is here)

| Permission | Level | Why |
|---|---|---|
| `contents` | write | Safe outputs push commits to a PR branch and open pull requests. |
| `issues` | write | Safe outputs create issues and comment on them. |
| `pull_requests` | write | Safe outputs open and update pull requests, and review comments. |
| `actions` | read | The compiled workflow's MCP token requests `actions: read` to read workflow runs. |
| `checks` | read | The agent reads CI check status for a PR before it merges. |
| `repository_projects` | write | The Projects V2 board is the control plane for a user-owned repo; the agent reads items and moves their Status. |
| `organization_projects` | write | Same board, for an org-owned repo. |
| `metadata` | read | Implicit for every GitHub App; listed explicitly. |

Everything else was removed deliberately:

- `secrets: write`, `variables: write`, `environments: write` — the App never
  needs to read or change repo secrets/variables/environments. With these, a
  leaked private key could exfiltrate every repo secret.
- `actions: write` → `read` — the App does not dispatch or cancel workflows;
  the session controller dispatches with the user's `GH_TOKEN`, not the App.

Keep this list in sync with `templates/factory.md`: the compiled lock's
`create-github-app-token` steps are the source of truth for what the workflow
actually requests. `test/app.test.js` pins the permission set so a future edit
cannot silently re-broaden it.
