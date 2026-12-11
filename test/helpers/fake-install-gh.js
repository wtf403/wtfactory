// A fake `gh` for the installer end-to-end test: it answers exactly the
// subcommands `wtfactory init` runs, logs every call, and delegates the one
// real operation (`repo clone`) to git against a local bare remote.
import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SCRIPT = `#!/usr/bin/env node
const fs = require('fs');
const cp = require('child_process');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_GH_LOG, JSON.stringify(args) + '\\n');
const cmd = args.slice(0, 2).join(' ');
const out = (s) => process.stdout.write(s);
if (cmd === 'auth status') { out('Logged in to github.com account tester\\n'); process.exit(0); }
if (cmd === 'aw --version') { out('gh-aw version 0.88.7\\n'); process.exit(0); }
if (cmd === 'aw compile') {
  fs.mkdirSync('.github/workflows', { recursive: true });
  fs.writeFileSync('.github/workflows/factory.lock.yml', '# compiled action lock\\n');
  out('Compiled 1 workflow\\n');
  process.exit(0);
}
if (cmd === 'api -i') { out('HTTP/2 200\\nx-oauth-scopes: repo, workflow, project\\n\\n'); process.exit(0); }
if (cmd === 'repo view') {
  const json = args[args.indexOf('--json') + 1];
  if (json === 'name') { out('{"name":"demo"}\\n'); process.exit(0); }
  if (json === 'defaultBranchRef') { out('{"defaultBranchRef":{"name":"main"}}\\n'); process.exit(0); }
  out('{}\\n'); process.exit(0);
}
if (cmd === 'repo clone') {
  const target = args[3];
  cp.execFileSync('git', ['clone', process.env.FAKE_REMOTE, target], { stdio: 'ignore' });
  process.exit(0);
}
if (cmd === 'pr list') { out('[]\\n'); process.exit(0); }
if (cmd === 'pr create') { out('https://github.com/acme/demo/pull/1\\n'); process.exit(0); }
if (cmd === 'label list') { out('[]\\n'); process.exit(0); }
if (cmd === 'label create') { process.exit(0); }
if (cmd === 'variable set' || cmd === 'secret set') { process.exit(0); }
process.stderr.write('fake gh: unhandled ' + args.join(' ') + '\\n');
process.exit(1);
`;

export function installFakeGh(binDir) {
  const file = join(binDir, 'gh');
  writeFileSync(file, SCRIPT);
  chmodSync(file, 0o755);
  return file;
}
