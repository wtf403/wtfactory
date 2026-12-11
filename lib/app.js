import open from 'open';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ghJson } from './gh.js';

export const DEFAULT_APP_SLUG = 'wtfactory';

export function installUrl(appSlug) {
  return `https://github.com/apps/${appSlug}/installations/new`;
}

export async function openInstallPage(appSlug) {
  const url = installUrl(appSlug);
  await open(url);
  return url;
}

/** Directory holding the manifest-creation page, shipped inside the package. */
export function manifestDir() {
  return fileURLToPath(new URL('../templates/agent-factory/', import.meta.url));
}

export function manifestInstallHint() {
  return [
    'No App yet? Create it once from this page (it ships with wtfactory):',
    `  1. Open ${join(manifestDir(), 'create-app.html')} in your browser (logged in as the App owner)`,
    '  2. Click "Create GitHub App from manifest"',
    '  3. Note the App slug, then re-run: npx wtfactory init OWNER/REPO --app <slug>',
  ].join('\n');
}

/** Owner login of a public App slug (null when the App does not exist). */
export function appOwner(appSlug, run = ghJson) {
  return run(['api', `apps/${appSlug}`])?.owner?.login ?? null;
}

/** Login of the gh-authenticated user (null when gh is not signed in). */
export function authenticatedUser(run = ghJson) {
  return run(['api', 'user'])?.login ?? null;
}

/**
 * Decide whether it is safe to open the install page for `appSlug`.
 * The default slug belongs to the maintainer, so opening it blindly would
 * send another user to install an App they do not control.
 * Returns { ok, owner?, user?, error? }.
 */
export function checkAppSlug(appSlug, run = ghJson) {
  const slug = String(appSlug ?? '').trim();
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
    return { ok: false, error: `Invalid GitHub App slug: ${JSON.stringify(appSlug)}` };
  }
  let owner;
  try {
    owner = appOwner(slug, run);
  } catch (e) {
    if (/404|not found/i.test(e.message)) {
      return { ok: false, error: `GitHub App "${slug}" does not exist. Create it first (see below), then pass its slug with --app.` };
    }
    return { ok: false, error: `Could not look up GitHub App "${slug}": ${e.message}` };
  }
  if (!owner) {
    return { ok: false, error: `GitHub App "${slug}" does not exist. Create it first (see below), then pass its slug with --app.` };
  }
  let user;
  try {
    user = authenticatedUser(run);
  } catch (e) {
    return { ok: false, owner, error: `Could not determine the gh user: ${e.message}` };
  }
  if (!user) return { ok: false, owner, error: 'gh is not signed in (run: gh auth login)' };
  if (owner !== user) {
    return {
      ok: false,
      owner,
      user,
      error: `GitHub App "${slug}" belongs to ${owner}, not ${user}. Pass your own App with --app <slug>.`,
    };
  }
  return { ok: true, owner, user };
}
