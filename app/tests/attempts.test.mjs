/* The wipe rule, tested where it lives.

   A wipe destroys the user's ledger and cannot be undone, so the conditions are
   pinned here rather than trusted to a screen: off means never, and the count is
   consecutive. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  attemptsWarning,
  shouldWipe,
  WIPE_AFTER_ATTEMPTS,
} from '../src/logic/attempts.ts';

test('the setting being off means it never wipes', () => {
  assert.equal(shouldWipe(0, false), false);
  assert.equal(shouldWipe(9, false), false);
  assert.equal(shouldWipe(10, false), false);
  // Not even after a thousand guesses: off is off.
  assert.equal(shouldWipe(1000, false), false);
});

test('it wipes on the tenth consecutive failure, not before', () => {
  assert.equal(shouldWipe(0, true), false);
  assert.equal(shouldWipe(9, true), false);
  assert.equal(shouldWipe(10, true), true);
  assert.equal(shouldWipe(11, true), true);
});

test('the threshold is the constant, not a literal in two places', () => {
  assert.equal(WIPE_AFTER_ATTEMPTS, 10);
  assert.equal(shouldWipe(WIPE_AFTER_ATTEMPTS - 1, true), false);
  assert.equal(shouldWipe(WIPE_AFTER_ATTEMPTS, true), true);
});

test('the warning counts down and is silent when the setting is off', () => {
  assert.equal(attemptsWarning(0, true), null);
  assert.equal(attemptsWarning(1, false), null);
  assert.equal(attemptsWarning(1, true), '9 attempts left before the ledger is erased.');
  assert.equal(attemptsWarning(9, true), '1 attempt left before the ledger is erased.');
  assert.equal(attemptsWarning(10, true), 'That was the last attempt. The ledger has been erased.');
});
