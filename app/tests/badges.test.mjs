import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BADGE_GROUPS,
  badgeStats,
  badgesFor,
  currentStreak,
  earned,
  entryDays,
  groupTally,
  lastDays,
  longestStreak,
  nextUp,
  previousDay,
} from '../src/logic/badges.ts';

const day = (n, base = '2026-11-10') => {
  let d = base;
  for (let i = 0; i < n; i += 1) d = previousDay(d);
  return d;
};

const rates = { gbpPerUnit: { GBP: 1, USD: 0.8, EUR: 0.85, NGN: 0.0005, JPY: 0.005 } };

const data = (over = {}) => ({
  wallets: [], accounts: [], holdings: [], categories: [], transactions: [],
  budgets: [], planned: [], goals: [], goalContributions: [],
  displayCurrency: 'GBP', rates, today: new Date(2026, 10, 10), // 10 Nov 2026
  ...over,
});

const spend = (date, amount = -10, over = {}) => ({ id: `t${date}${amount}${Math.random()}`, accountId: 'a1', date, amount, payee: 'x', cat: 'c1', ...over });

test('entryDays keeps one key per day, newest first', () => {
  assert.deepEqual(
    entryDays(['2026-11-03T10:00', '2026-11-05', '2026-11-03T18:00', '2026-10-31']),
    ['2026-11-05', '2026-11-03', '2026-10-31'],
  );
  assert.deepEqual(entryDays([]), []);
});

test('a streak counts consecutive days and survives a month end and a leap day', () => {
  assert.equal(currentStreak(['2026-11-01', '2026-10-31', '2026-10-30'], '2026-11-01'), 3);
  assert.equal(currentStreak(['2028-03-01', '2028-02-29', '2028-02-28'], '2028-03-01'), 3);
});

test('a streak is alive while today is still empty, and dead once a day is missed', () => {
  assert.equal(currentStreak(['2026-11-09', '2026-11-08'], '2026-11-10'), 2);
  assert.equal(currentStreak(['2026-11-08'], '2026-11-10'), 0);
  assert.equal(currentStreak([], '2026-11-10'), 0);
});

test('longestStreak finds the best run anywhere in the history', () => {
  assert.equal(longestStreak(['2026-11-01', '2026-11-02', '2026-11-05', '2026-11-06', '2026-11-07']), 3);
  assert.equal(longestStreak([]), 0);
});

test('lastDays is the strip: n days ending today, oldest first', () => {
  assert.deepEqual(lastDays('2026-11-03', 3), ['2026-11-01', '2026-11-02', '2026-11-03']);
  assert.equal(lastDays('2026-03-01', 3)[1], '2026-02-28');
});

test('badgeStats reads the ledger, and counts days without spending back from today', () => {
  const s = badgeStats(data({
    transactions: [
      spend('2026-11-10', 500),          // income today
      spend('2026-11-09', -20),
      spend('2026-11-08', -20),
    ],
    categories: [{ id: 'c1', name: 'Food' }],
  }));
  assert.equal(s.entries, 3);
  assert.equal(s.days, 3);
  assert.equal(s.streak, 3);
  assert.equal(s.best, 3);
  // Today has only income, so the no-spend run is 1 — today itself.
  assert.equal(s.noSpendRun, 1);
  assert.equal(s.hasIncome, true);
  assert.equal(s.allFiled, true, 'every entry names a category the app holds');
});

test('badgeStats converts a goal top-up into the display currency before counting it', () => {
  const s = badgeStats(data({
    goals: [{ id: 'g1', name: 'Trip', emoji: '✈️', target: 1000, currency: 'USD', due: '2027-01-01', created: '2026-01-01' }],
    goalContributions: [{ id: 'c', goalId: 'g1', amount: 1000, date: '2026-11-01' }],
  }));
  // $1,000 at 0.8 GBP per USD is £800 — enough for Fund Starter, not Nest Builder.
  assert.equal(Math.round(s.goalSaved), 800);
});

test('the catalogue is 22 badges in five groups, and a group tally counts them', () => {
  const badges = badgesFor(badgeStats(data()));
  assert.equal(badges.length, 22);
  assert.deepEqual(BADGE_GROUPS, ['Tracking', 'Saving', 'Spending', 'Debt', 'Order']);
  assert.deepEqual(groupTally(badges, 'Tracking'), { have: 0, total: 5 });
  assert.deepEqual(groupTally(badges, 'Saving'), { have: 0, total: 6 });
  assert.deepEqual(groupTally(badges, 'Spending'), { have: 0, total: 6 });
  assert.deepEqual(groupTally(badges, 'Debt'), { have: 0, total: 2 });
  assert.deepEqual(groupTally(badges, 'Order'), { have: 0, total: 3 });
});

test('badges are earned by what the ledger holds, and count up', () => {
  const s = badgeStats(data({
    transactions: [spend('2026-11-10', 100), spend('2026-11-09', -5), spend('2026-11-08', -5)],
    categories: [{ id: 'c1', name: 'Food' }],
    budgets: [{ id: 'b1', cat: 'c1', limit: 1000, spent: 10 }],
    goals: [{ id: 'g1', name: 'Trip', emoji: '✈️', target: 100, currency: 'GBP', due: '2027-01-01', created: '2026-01-01' }],
    goalContributions: [{ id: 'c', goalId: 'g1', amount: 100, date: '2026-11-01' }],
  }));
  const badges = badgesFor(s);
  const won = badges.filter(earned).map((x) => x.id);
  assert.ok(won.includes('first'));
  assert.ok(won.includes('crush'), 'the goal is funded to its target');
  assert.ok(won.includes('balanced'));
  assert.ok(won.includes('captain') === false, 'one cap is not five');
});

test('nextUp picks the badge nearest to being earned', () => {
  const s = badgeStats(data({
    transactions: Array.from({ length: 6 }, (_, i) => spend(day(i), -5)),
    categories: [{ id: 'c1', name: 'Food' }],
  }));
  // Six days in a row: 7-Day Tracker is 6/7, the closest anything gets.
  assert.equal(nextUp(badgesFor(s))?.id, 'week');
});
