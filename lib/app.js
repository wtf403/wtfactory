import open from 'open';
import { createPrivateKey } from 'node:crypto';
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
    '  3. Copy the manifest code GitHub shows, then re-run:',
    '     npx wtfactory init OWNER/REPO --manifest-code <code>',
    '     (the installer exchanges it for the App id and private key — no PEM paste)',
  ].join('\n');
}

/** A manifest code is the short opaque token GitHub shows after App creation. */
export function manifestCodeFrom(value) {
  const v = String(value ?? '').trim();
  return /^[A-Za-z0-9]+$/.test(v) ? v : undefined;
}

/**
 * Exchange the one-time manifest code for the App's credentials.
 * GitHub generated the private key when the App was created from the
 * manifest; this call (POST /app-manifests/{code}/conversions) is how it is
 * retrieved, so the user never has to paste a PEM into a terminal prompt.
 * Returns { id, slug, pem, webhookSecret, clientId }.
 */
export function exchangeManifestCode(code, run = ghJson) {
  const c = manifestCodeFrom(code);
  if (!c) throw new Error(`Invalid manifest code: ${JSON.stringify(code)}`);
  const r = run(['api', '--method', 'POST', `app-manifests/${c}/conversions`]);
  if (!r || !r.pem) throw new Error('Manifest exchange returned no private key');
  return {
    id: String(r.id ?? ''),
    slug: String(r.slug ?? ''),
    pem: String(r.pem),
    webhookSecret: String(r.webhook_secret ?? ''),
    clientId: String(r.client_id ?? ''),
  };
}

/** An App private key must be a real PEM key before it becomes a long-lived repo secret. */
export function validateAppKey(pem) {
  try {
    createPrivateKey(String(pem));
    return true;
  } catch {
    return false;
  }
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
