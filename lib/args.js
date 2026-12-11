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
