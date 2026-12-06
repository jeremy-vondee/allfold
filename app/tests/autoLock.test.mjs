/* Allfold — how long the app may sit before it locks.

   The mapping is pure so it can be pinned without a clock or a renderer. The
   values are the stored preference strings, so a choice written by an older
   build still maps; an unknown one must fall back to a minute rather than
   leaving the app open forever. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { AUTO_LOCK_CHOICES, LOCK_AFTER_MS, lockAfterMs } from '../src/logic/autoLock.ts';

test('every offered choice has a deadline', () => {
  for (const choice of AUTO_LOCK_CHOICES) {
    assert.equal(typeof LOCK_AFTER_MS[choice], 'number', `${choice} has no deadline`);
  }
});

test('the deadlines are the ones the labels promise', () => {
  assert.equal(lockAfterMs('30 sec'), 30_000);
  assert.equal(lockAfterMs('1 min'), 60_000);
  assert.equal(lockAfterMs('5 min'), 300_000);
  assert.equal(lockAfterMs('15 min'), 900_000);
});

test('Immediately means on leaving the app, not on every keystroke', () => {
  assert.equal(lockAfterMs('Immediately'), 0);
});

test('Never never fires', () => {
  assert.equal(lockAfterMs('Never'), Number.POSITIVE_INFINITY);
});

test('an unknown or missing choice falls back to a minute', () => {
  assert.equal(lockAfterMs('whenever'), 60_000);
  assert.equal(lockAfterMs(''), 60_000);
});
