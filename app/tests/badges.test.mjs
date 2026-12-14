import assert from 'node:assert/strict';
import test from 'node:test';

import {
  badgesFor,
  currentStreak,
  earnedCount,
  entryDays,
  longestStreak,
} from '../src/logic/badges.ts';

test('entryDays keeps one key per day, newest first', () => {
  assert.deepEqual(
    entryDays(['2026-11-03T10:00', '2026-11-05', '2026-11-03T18:00', '2026-10-31']),
    ['2026-11-05', '2026-11-03', '2026-10-31'],
  );
  assert.deepEqual(entryDays([]), []);
});

test('a streak counts consecutive days and survives a month end', () => {
  const days = ['2026-11-01', '2026-10-31', '2026-10-30'];
  assert.equal(currentStreak(days, '2026-11-01'), 3);
  // A leap day in the run, so the arithmetic cannot be a 24-hour guess.
  assert.equal(currentStreak(['2028-03-01', '2028-02-29', '2028-02-28'], '2028-03-01'), 3);
});

test('a streak is alive while today is still empty, and dead once a day is missed', () => {
  assert.equal(currentStreak(['2026-11-04', '2026-11-03'], '2026-11-05'), 2);
  assert.equal(currentStreak(['2026-11-03'], '2026-11-05'), 0);
  assert.equal(currentStreak([], '2026-11-05'), 0);
});

test('longestStreak finds the best run anywhere in the history', () => {
  assert.equal(longestStreak(['2026-11-01', '2026-11-02', '2026-11-05', '2026-11-06', '2026-11-07']), 3);
  assert.equal(longestStreak([]), 0);
  assert.equal(longestStreak(['2026-11-01']), 1);
});

test('badges are earned by what the ledger holds, and count up', () => {
  const none = badgesFor({
    entries: 0,
    budgets: 0,
    goalsReached: 0,
    holdings: 0,
    invoicesSettled: 0,
    daysLogged: 0,
    streak: 0,
  });
  assert.equal(earnedCount(none), 0);

  const some = badgesFor({
    entries: 12,
    budgets: 1,
    goalsReached: 0,
    holdings: 0,
    invoicesSettled: 0,
    daysLogged: 12,
    streak: 7,
  });
  assert.deepEqual(
    some.filter((b) => b.earned).map((b) => b.id),
    ['first', 'ten', 'week', 'budget'],
  );
});
