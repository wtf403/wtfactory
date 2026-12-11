/**
 * CLI flag parsing for the wtfactory command line.
 *
 * `--name value` and `--name=value` are both accepted. A valueless flag is
 * boolean true; a flag that must carry a value is parsed by parseValue, which
 * treats an absent flag as its default (the default may be empty) and a
 * present-but-valueless flag as an error.
 */

/** `--name value` or `--name=value`; a valueless flag is boolean true. */
export function parseFlag(args, n, d) {
  const inline = args.find((a) => a.startsWith(`--${n}=`));
  if (inline !== undefined) return inline.slice(n.length + 3);
  const i = args.indexOf(`--${n}`);
  if (i === -1) return d;
  const v = args[i + 1];
  if (!v || v.startsWith('--')) return true;
  return v;
}

/**
 * The first positional argument after the command word, skipping flags.
 *
 * `valueFlags` names the flags that consume the following token, so a flag's
 * value (a board URL, a model name) is never mistaken for the positional.
 * `--name=value` carries its value inline and consumes nothing. An unknown
 * flag is treated as boolean, exactly as parseFlag does.
 */
export function positional(args, { valueFlags = [], from = 1 } = {}) {
  const takesValue = new Set(valueFlags.map((f) => `--${f}`));
  for (let i = from; i < args.length; i++) {
    const a = args[i];
    if (a === '--') return args[i + 1];
    if (a.startsWith('-')) {
      if (!a.includes('=') && takesValue.has(a)) i++;
      continue;
    }
    return a;
  }
  return undefined;
}

/**
 * A flag that must carry a value. An absent flag returns `d` even when `d` is
 * empty (e.g. --pi-base has no default); a flag present without a value calls
 * `onError` instead of becoming "true".
 */
export function parseValue(args, n, d, { onError = () => {} } = {}) {
  const present = args.some((a) => a === `--${n}` || a.startsWith(`--${n}=`));
  const v = parseFlag(args, n, d);
  if (present && (v === true || v === '')) {
    onError(`--${n} needs a value`);
    return d;
  }
  return v;
}

/**
 * Options a command does not accept, plus boolean options given a value.
 *
 * Both are silent today and both are dangerous: a typo (`--dryrun`) is ignored,
 * so the command runs for real, and `--dry-run=false` reads as true. `known`
 * names every option the command reads; `valueFlags` names the ones that
 * consume the following token, so a value (`-1`, a URL) is never mistaken for
 * an option. `--` itself is reported and ends the scan: parseFlag cannot
 * honour it, so the CLI rejects it instead of guessing.
 */
export function unknownOptions(args, { known = [], valueFlags = [], from = 1 } = {}) {
  const knownSet = new Set(known.map((n) => `--${n}`));
  const takesValue = new Set(valueFlags.map((f) => `--${f}`));
  const bad = [];
  for (let i = from; i < args.length; i++) {
    const a = args[i];
    if (a === '--') { bad.push('--'); break; }
    if (!a.startsWith('-') || a === '-') continue;
    const eq = a.indexOf('=');
    const name = eq === -1 ? a : a.slice(0, eq);
    if (!knownSet.has(name)) { bad.push(a); continue; }
    if (eq !== -1 && !takesValue.has(name)) bad.push(a);
    else if (eq === -1 && takesValue.has(name)) i++;
  }
  return bad;
}

/** The known option closest to `flag` (edit distance <= 2), or '' when nothing is close. */
export function closestOption(flag, known = []) {
  const name = flag.replace(/^--?/, '').split('=')[0].toLowerCase();
  let best = '';
  let bestD = 3;
  for (const k of known) {
    const d = editDistance(name, k.toLowerCase());
    if (d < bestD) { bestD = d; best = `--${k}`; }
  }
  return best;
}

function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}
