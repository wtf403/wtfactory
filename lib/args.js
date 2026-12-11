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
