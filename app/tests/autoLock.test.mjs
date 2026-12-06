/* Allfold — how long the app may sit before it locks.

   The mapping is pure so it can be pinned without a clock or a renderer. The
   values are the stored preference strings, so a choice written by an older
   build still maps. The lock is **off** until the user asks for it — it is what
   makes the app ask for their fingerprint, face or device PIN, and that is their
   decision — so a missing or unrecognised value means off, not a minute. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  AUTO_LOCK_CHOICES,
  DEFAULT_AUTO_LOCK,
  LOCK_AFTER_MS,
  lockAfterMs,
  readAutoLockChoice,
} from '../src/logic/autoLock.ts';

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

test('Off never fires, and it is the default', () => {
  assert.equal(lockAfterMs('Off'), Number.POSITIVE_INFINITY);
  assert.equal(lockAfterMs('whenever'), Number.POSITIVE_INFINITY);
  assert.equal(lockAfterMs(''), Number.POSITIVE_INFINITY);
  assert.equal(DEFAULT_AUTO_LOCK, 'Off');
});

test('the old name for Off still reads as Off', () => {
  // 'Never' is what a build before this one stored; the picker has no row for
  // it, so it must come back as the value the row shows.
  assert.equal(readAutoLockChoice('Never'), 'Off');
  assert.equal(lockAfterMs('Never'), Number.POSITIVE_INFINITY);
});

test('a stored choice is kept, and nothing else is invented', () => {
  assert.equal(readAutoLockChoice('5 min'), '5 min');
  assert.equal(readAutoLockChoice(null), 'Off');
});
