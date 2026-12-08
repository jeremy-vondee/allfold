import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BACKUP_FREQUENCIES,
  backupDue,
  nextBackupDay,
  parseBackupFrequency,
  wholeDaysBetween,
} from '../src/logic/autoBackup.ts';

const at = (iso) => new Date(iso);

test('an unknown frequency is never, not a default that uploads', () => {
  assert.equal(parseBackupFrequency('daily'), 'daily');
  assert.equal(parseBackupFrequency('weekly'), 'weekly');
  assert.equal(parseBackupFrequency('never'), 'never');
  assert.equal(parseBackupFrequency(undefined), 'never');
  assert.equal(parseBackupFrequency('hourly'), 'never');
  assert.equal(parseBackupFrequency(1), 'never');
  assert.equal(parseBackupFrequency(true), 'never');
});

test('never is never due, whatever the last backup says', () => {
  assert.equal(backupDue(undefined, 'never', at('2026-11-29T09:00:00')), false);
  assert.equal(backupDue('2020-01-01T09:00:00', 'never', at('2026-11-29T09:00:00')), false);
});

test('the first backup is due as soon as the setting is on', () => {
  assert.equal(backupDue(undefined, 'daily', at('2026-11-29T09:00:00')), true);
  assert.equal(backupDue('', 'weekly', at('2026-11-29T09:00:00')), true);
});

test('daily is a calendar day, not 24 hours', () => {
  const last = '2026-11-28T23:50:00';
  // Two minutes later is the same day: not due.
  assert.equal(backupDue(last, 'daily', at('2026-11-28T23:52:00')), false);
  // The next morning is a new day, ten minutes after the last one.
  assert.equal(backupDue(last, 'daily', at('2026-11-29T00:10:00')), true);
});

test('weekly waits seven calendar days', () => {
  const last = '2026-11-22T09:00:00';
  assert.equal(backupDue(last, 'weekly', at('2026-11-28T09:00:00')), false);
  assert.equal(backupDue(last, 'weekly', at('2026-11-29T09:00:00')), true);
});

test('a corrupt timestamp is treated as never backed up', () => {
  assert.equal(backupDue('not a date', 'daily', at('2026-11-29T09:00:00')), true);
});

test('a backup dated in the future is not due', () => {
  // A clock that went backwards must not cause a backup loop.
  assert.equal(backupDue('2026-12-05T09:00:00', 'daily', at('2026-11-29T09:00:00')), false);
});

test('days are counted on the calendar, across a month end', () => {
  assert.equal(wholeDaysBetween(at('2026-01-31T22:00:00'), at('2026-02-01T01:00:00')), 1);
  assert.equal(wholeDaysBetween(at('2026-02-28T23:00:00'), at('2026-03-01T00:30:00')), 1);
  assert.equal(wholeDaysBetween(at('2026-03-01T09:00:00'), at('2026-03-01T09:00:00')), 0);
});

test('the next due day is named only when the setting is on', () => {
  assert.equal(nextBackupDay(undefined, 'never', at('2026-11-29T09:00:00')), undefined);
  assert.deepEqual(nextBackupDay(undefined, 'daily', at('2026-11-29T09:00:00')), at('2026-11-29T09:00:00'));
  assert.deepEqual(
    nextBackupDay('2026-11-29T08:00:00', 'daily', at('2026-11-29T09:00:00')),
    at('2026-11-30T09:00:00'),
  );
  assert.deepEqual(
    nextBackupDay('2026-11-25T08:00:00', 'weekly', at('2026-11-29T09:00:00')),
    at('2026-12-02T09:00:00'),
  );
});

test('the frequency list is the three the user is offered', () => {
  assert.deepEqual([...BACKUP_FREQUENCIES], ['never', 'daily', 'weekly']);
});
