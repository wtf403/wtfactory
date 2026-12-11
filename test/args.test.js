import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFlag, parseValue } from '../lib/args.js';

const args = (...a) => a;

test('parseFlag reads --name value and --name=value', () => {
  assert.equal(parseFlag(args('--runner', 'x'), 'runner', 'd'), 'x');
  assert.equal(parseFlag(args('--runner=x'), 'runner', 'd'), 'x');
  assert.equal(parseFlag(args('--runner='), 'runner', 'd'), '', 'an explicit empty value is kept');
  assert.equal(parseFlag(args(), 'runner', 'd'), 'd');
});

test('parseFlag keeps a valueless flag boolean', () => {
  assert.equal(parseFlag(args('--dry-run'), 'dry-run', false), true);
  assert.equal(parseFlag(args('--dry-run', '--yes'), 'dry-run', false), true);
});

test('parseValue keeps an empty default when the flag is absent (regression: --pi-base)', () => {
  const errors = [];
  assert.equal(parseValue(args(), 'pi-base', '', { onError: (m) => errors.push(m) }), '');
  assert.deepEqual(errors, []);
});

test('parseValue rejects a present flag without a value', () => {
  const errors = [];
  const onError = (m) => errors.push(m);
  assert.equal(parseValue(args('--max-runners'), 'max-runners', 8, { onError }), 8);
  assert.deepEqual(errors, ['--max-runners needs a value']);
  errors.length = 0;
  parseValue(args('--pi-base='), 'pi-base', '', { onError });
  assert.deepEqual(errors, ['--pi-base needs a value']);
});

test('parseValue returns the value when the flag is present', () => {
  assert.equal(parseValue(args('--max-runners', '12'), 'max-runners', 8), '12');
  assert.equal(parseValue(args('--max-runners=3'), 'max-runners', 8), '3');
});
