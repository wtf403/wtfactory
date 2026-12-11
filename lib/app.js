import open from 'open';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
