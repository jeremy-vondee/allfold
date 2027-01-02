/* Allfold — savings-goal tests.

   A goal is an amount to reach by a date, topped up over time. The figures the
   feature exists to produce are all derived here, so they are what these tests
   pin down:

   - the **saved total** is the sum of the goal's top-ups, never a stored figure
     that could drift from the entries beneath it;
   - the **monthly figure** is the least to put aside each month to still land on
     the date, and it reads zero once the goal is reached or the date has passed;
   - the **missed month** is the month *before* this one, and only if the goal
     already existed by then and nothing was added — the current month is still
     in progress, so it is never "missed".

   The mutation rules are tested too: a goal needs a name, a positive target and
   a date; a top-up needs a positive amount; and deleting a goal takes its top-ups
   with it rather than leaving contributions with no currency to be shown in.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  addedInMonth, contributionsFor, describeGoalDue, goalProgress, goalsWithProgress,
  minPerMonth, missedMonth, monthsBetween, savedFor,
} from '../src/logic/goals.ts';
import {
  addGoal, addGoalContribution, deleteGoal, deleteGoalContribution, editGoal,
  pauseGoal, resumeGoal, withdrawFromGoal,
} from '../src/logic/mutate.ts';
import { pauseSpans } from '../src/logic/budgetPause.ts';
import { noticesFor, goalNotices } from '../src/logic/notify.ts';
import { toStored, fromStored, parseStored } from '../src/logic/store.ts';

const TODAY = new Date(2026, 10, 6); // 2026-11-06

const goal = (over = {}) => ({
  id: 'g1', name: 'Emergency fund', emoji: '🛟', target: 6000, currency: 'GBP',
  due: '2027-06-01', created: '2026-06-01', ...over,
});

const contribution = (over = {}) => ({ id: 'c1', goalId: 'g1', amount: 100, date: '2026-09-05', ...over });

/** A LoadedData with only the fields the mutations touch. */
function data(over = {}) {
  return {
    wallets: [], accounts: [], holdings: [], categories: [], transactions: [],
    transfers: [], trades: [], budgets: [], planned: [], invoices: [],
    goals: [], goalContributions: [],
    displayCurrency: 'GBP', rates: { gbpPerUnit: { GBP: 1 } }, today: TODAY,
    ...over,
  };
}

/* ---------------- the saved total is the sum of the top-ups ---------------- */

test('savedFor adds up only the goal\'s own top-ups', () => {
  const all = [
    contribution({ id: 'c1', amount: 100 }),
    contribution({ id: 'c2', amount: 250 }),
    contribution({ id: 'c3', goalId: 'g2', amount: 999 }),
  ];
  assert.equal(savedFor(all, 'g1'), 350);
  assert.equal(savedFor(all, 'g2'), 999);
  assert.equal(savedFor(all, 'none'), 0);
});

test('a goal with no top-ups has saved nothing', () => {
  assert.equal(savedFor([], 'g1'), 0);
});

test('contributionsFor returns the goal\'s own top-ups, oldest first', () => {
  const all = [
    contribution({ id: 'c3', date: '2026-11-05' }),
    contribution({ id: 'c1', date: '2026-09-05' }),
    contribution({ id: 'c2', date: '2026-10-05' }),
    contribution({ id: 'x', goalId: 'g2', date: '2026-01-01' }),
  ];
  assert.deepEqual(contributionsFor(all, 'g1').map((c) => c.id), ['c1', 'c2', 'c3']);
});

test('addedInMonth sums only the top-ups dated in the given month', () => {
  const all = [
    contribution({ id: 'c1', amount: 100, date: '2026-11-02' }),
    contribution({ id: 'c2', amount: 50, date: '2026-11-20' }),
    contribution({ id: 'c3', amount: 999, date: '2026-10-31' }),
  ];
  assert.equal(addedInMonth(all, 'g1', TODAY), 150);
});

/* ---------------- monthsBetween ---------------- */

test('monthsBetween rounds a part-month up to a whole month', () => {
  // 6 Nov 2026 -> 1 Jun 2027 is 7 calendar months, and the day (1 < 6) adds one.
  assert.equal(monthsBetween(new Date(2026, 10, 6), new Date(2027, 5, 1)), 7);
  // A date later this month still has a part-month to save in, so it counts as
  // one month rather than none.
  assert.equal(monthsBetween(new Date(2026, 10, 6), new Date(2026, 10, 20)), 1);
  // A date already past is never negative.
  assert.equal(monthsBetween(new Date(2026, 10, 6), new Date(2025, 0, 1)), 0);
});

/* ---------------- minPerMonth ---------------- */

test('minPerMonth spreads what is left over the months left', () => {
  assert.equal(minPerMonth(6000, 2400, 12), 300);
  assert.equal(minPerMonth(1000, 0, 4), 250);
});

test('minPerMonth is zero once the target is reached', () => {
  assert.equal(minPerMonth(1000, 1000, 4), 0);
  assert.equal(minPerMonth(1000, 1200, 4), 0);
});

test('minPerMonth asks for the whole remainder when no month is left', () => {
  assert.equal(minPerMonth(1000, 400, 0), 600);
});

/* ---------------- goalProgress ---------------- */

test('goalProgress derives the bar, the remainder and the monthly figure', () => {
  const g = goal({ target: 6000, due: '2027-06-01' });
  const all = [contribution({ amount: 2400, date: '2026-09-05' })];
  const p = goalProgress(g, all, TODAY);
  assert.equal(p.saved, 2400);
  assert.equal(p.remaining, 3600);
  assert.equal(p.fraction, 0.4);
  assert.equal(p.reached, false);
  assert.equal(p.minPerMonth, minPerMonth(6000, 2400, p.monthsLeft));
});

test('a reached goal is complete: nothing remaining, nothing to add', () => {
  const p = goalProgress(goal({ target: 1000 }), [contribution({ amount: 1000 })], TODAY);
  assert.equal(p.reached, true);
  assert.equal(p.remaining, 0);
  assert.equal(p.fraction, 1);
  assert.equal(p.minPerMonth, 0);
});

test('an over-saved goal fills the bar rather than overrunning it, and never goes negative', () => {
  const p = goalProgress(goal({ target: 1000 }), [contribution({ amount: 1500 })], TODAY);
  assert.equal(p.reached, true);
  assert.equal(p.remaining, 0);
  assert.equal(p.fraction, 1);
});

test('a goal past its date with money still to save is overdue', () => {
  const p = goalProgress(goal({ target: 1000, due: '2026-10-01' }), [], TODAY);
  assert.equal(p.daysLeft < 0, true);
  assert.equal(p.due, true);
  assert.equal(p.overdue, true);
});

test('a goal reached before its date is not overdue', () => {
  const p = goalProgress(goal({ target: 1000, due: '2026-10-01' }), [contribution({ amount: 1000 })], TODAY);
  assert.equal(p.overdue, false);
});

test('goalsWithProgress keeps the order the goals are held in', () => {
  const goals = [goal({ id: 'a' }), goal({ id: 'b' })];
  assert.deepEqual(goalsWithProgress(goals, [], TODAY).map((p) => p.goal.id), ['a', 'b']);
});

/* ---------------- describeGoalDue ---------------- */

test('describeGoalDue says what the date means in words', () => {
  assert.equal(describeGoalDue(goalProgress(goal({ due: '2026-11-06' }), [], TODAY)), 'Due today');
  assert.equal(describeGoalDue(goalProgress(goal({ due: '2026-11-07' }), [], TODAY)), 'Due tomorrow');
  assert.equal(describeGoalDue(goalProgress(goal({ due: '2026-11-20' }), [], TODAY)), 'Due in 14 days');
  assert.equal(describeGoalDue(goalProgress(goal({ due: '2026-10-01' }), [], TODAY)), 'Due date passed');
  assert.equal(describeGoalDue(goalProgress(goal({ target: 100 }), [contribution({ amount: 100 })], TODAY)), 'Goal reached');
});

/* ---------------- missedMonth ---------------- */

test('a month that passed with no top-up is the missed month', () => {
  // Created in June, funded in September, nothing in October: October is missed.
  const g = goal({ created: '2026-06-01' });
  const all = [contribution({ date: '2026-09-05' })];
  assert.equal(missedMonth(g, all, TODAY), '2026-10');
});

test('the current month is never the missed one — it is still in progress', () => {
  const g = goal({ created: '2026-06-01' });
  // Nothing at all since June, but November (this month) is not yet missed.
  const all = [contribution({ date: '2026-06-05' })];
  assert.equal(missedMonth(g, all, TODAY), '2026-10');
});

test('a month with a top-up in it is not missed', () => {
  const g = goal({ created: '2026-06-01' });
  const all = [contribution({ date: '2026-10-05' })];
  assert.equal(missedMonth(g, all, TODAY), null);
});

test('a goal created after the previous month had ended has not missed it', () => {
  // Created 3 November; the previous month (October) ended before it existed.
  const g = goal({ created: '2026-11-03' });
  assert.equal(missedMonth(g, [], TODAY), null);
});

test('a reached goal has missed nothing', () => {
  const g = goal({ target: 100, created: '2026-06-01' });
  const all = [contribution({ amount: 100, date: '2026-06-05' })];
  assert.equal(missedMonth(g, all, TODAY), null);
});

/* ---------------- goal notices ---------------- */

const notifyData = (over = {}) => data({ goals: [goal({ created: '2026-06-01' })], ...over });

test('a missed month raises one notice, keyed to that month', () => {
  const notices = noticesFor(
    notifyData({ goalContributions: [contribution({ date: '2026-09-05' })] }),
    { budgetAlerts: false, plannedAlerts: false, goalAlerts: true, leadTime: '1 day before' },
    TODAY,
  );
  const goalNotice = notices.find((n) => n.type === 'goal');
  assert.ok(goalNotice, 'a goal notice is raised');
  assert.equal(goalNotice.key, 'goal:g1:missed:2026-10');
});

test('the missed-month key changes when the month does, so it re-arms', () => {
  const missed = goalNotices(goal({ created: '2026-06-01' }), [], TODAY);
  const nextMonth = new Date(2026, 11, 6);
  const later = goalNotices(goal({ created: '2026-06-01' }), [], nextMonth);
  assert.equal(missed.find((n) => n.key.includes('missed')).key, 'goal:g1:missed:2026-10');
  assert.equal(later.find((n) => n.key.includes('missed')).key, 'goal:g1:missed:2026-11');
});

test('a goal whose date has arrived raises a due notice, keyed to the date', () => {
  const notices = goalNotices(goal({ due: '2026-11-06' }), [], TODAY);
  assert.equal(notices.find((n) => n.key.includes(':due:'))?.key, 'goal:g1:due:2026-11-06');
});

test('a goal whose date went by while the app was shut says nothing on the next open', () => {
  // The date is a day, not a state: the OS raises it on the day, and once the
  // day is past the open-app path stays quiet rather than announcing it late.
  const notices = goalNotices(goal({ due: '2026-10-01' }), [], TODAY);
  assert.equal(notices.find((n) => n.key.includes(':due:')), undefined);
});

test('a debt’s picked date gone by is not announced on the next open', () => {
  const debt = goal({
    id: 'd1', due: '2026-11-04',
    debt: { rate: 0, rateType: 'Simple', everyDays: 0, payment: 250, frequency: 'Monthly' },
  });
  const notices = noticesFor(
    notifyData({ goals: [debt] }),
    { budgetAlerts: false, plannedAlerts: false, goalAlerts: true, leadTime: '1 day before' },
    TODAY,
  );
  assert.equal(notices.filter((n) => n.key === 'debt:d1:due:2026-11-04').length, 0);
});

test('a reached goal raises no notice at all', () => {
  const notices = goalNotices(goal({ target: 100, created: '2026-06-01' }), [contribution({ amount: 100, date: '2026-06-05' })], TODAY);
  assert.equal(notices.length, 0);
});

test('goal alerts are silent when the user has switched them off', () => {
  const notices = noticesFor(
    notifyData(),
    { budgetAlerts: false, plannedAlerts: false, goalAlerts: false, leadTime: '1 day before' },
    TODAY,
  );
  assert.equal(notices.filter((n) => n.type === 'goal').length, 0);
});

/* ---------------- mutations ---------------- */

test('addGoal stores a goal with its top-ups starting empty', () => {
  const result = addGoal(data(), { name: 'Japan trip', emoji: '🗾', target: 3000, currency: 'GBP', due: '2027-03-01', created: '2026-11-06' });
  assert.equal(result.ok, true);
  assert.equal(result.data.goals.length, 1);
  assert.equal(result.data.goals[0].name, 'Japan trip');
  assert.equal(result.data.goalContributions.length, 0);
});

test('addGoal refuses a target of zero or less', () => {
  const zero = addGoal(data(), { name: 'Nothing', emoji: '🎯', target: 0, currency: 'GBP', due: '2027-01-01', created: '2026-11-06' });
  assert.equal(zero.ok, false);
  const neg = addGoal(data(), { name: 'Negative', emoji: '🎯', target: -5, currency: 'GBP', due: '2027-01-01', created: '2026-11-06' });
  assert.equal(neg.ok, false);
});

test('addGoal refuses a goal with no name', () => {
  const result = addGoal(data(), { name: '   ', emoji: '🎯', target: 100, currency: 'GBP', due: '2027-01-01', created: '2026-11-06' });
  assert.equal(result.ok, false);
});

test('addGoal refuses a due date before the start date or not a real calendar day', () => {
  const beforeStart = addGoal(data(), { name: 'Trip', emoji: '🎯', target: 100, currency: 'GBP', due: '2026-05-01', created: '2026-06-01' });
  assert.equal(beforeStart.ok, false);
  const impossible = addGoal(data(), { name: 'Trip', emoji: '🎯', target: 100, currency: 'GBP', due: '2027-02-31', created: '2026-11-06' });
  assert.equal(impossible.ok, false);
  const sameDay = addGoal(data(), { name: 'Trip', emoji: '🎯', target: 100, currency: 'GBP', due: '2026-11-06', created: '2026-11-06' });
  assert.equal(sameDay.ok, true, 'the start day itself is allowed');
});

test('editGoal keeps an overdue date valid when it is still after the start', () => {
  // A goal whose date has passed is overdue, not invalid: editing its name or
  // target must not be blocked by the date guard.
  const overdue = goal({ created: '2026-01-01', due: '2026-10-01' });
  const base = data({ goals: [overdue] });
  const result = editGoal(base, 'g1', { target: 9000 });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.data.goals[0].due, '2026-10-01');
});

test('addGoal defaults the icon rather than storing a blank one', () => {
  const result = addGoal(data(), { name: 'Trip', emoji: '', target: 100, currency: 'GBP', due: '2027-01-01', created: '2026-11-06' });
  assert.equal(result.data.goals[0].emoji, '🎯');
});

test('editGoal changes the target but never the day the goal began', () => {
  const base = data({ goals: [goal({ created: '2026-06-01' })] });
  const result = editGoal(base, 'g1', { target: 8000 });
  assert.equal(result.ok, true);
  assert.equal(result.data.goals[0].target, 8000);
  assert.equal(result.data.goals[0].created, '2026-06-01');
});

test('editGoal refuses an edit that would make the target invalid', () => {
  const base = data({ goals: [goal()] });
  const result = editGoal(base, 'g1', { target: 0 });
  assert.equal(result.ok, false);
});

test('editGoal refuses an id that is not there', () => {
  const result = editGoal(data(), 'nope', { target: 100 });
  assert.equal(result.ok, false);
});

test('addGoalContribution adds a top-up to the goal', () => {
  const base = data({ goals: [goal()] });
  const result = addGoalContribution(base, { goalId: 'g1', amount: 250, date: '2026-11-06' });
  assert.equal(result.ok, true);
  assert.equal(result.data.goalContributions.length, 1);
  assert.equal(savedFor(result.data.goalContributions, 'g1'), 250);
});

test('addGoalContribution refuses an amount of zero or less', () => {
  const base = data({ goals: [goal()] });
  assert.equal(addGoalContribution(base, { goalId: 'g1', amount: 0, date: '2026-11-06' }).ok, false);
  assert.equal(addGoalContribution(base, { goalId: 'g1', amount: -10, date: '2026-11-06' }).ok, false);
});

test('addGoalContribution refuses a goal that is not there', () => {
  assert.equal(addGoalContribution(data(), { goalId: 'nope', amount: 10, date: '2026-11-06' }).ok, false);
});

test('deleteGoalContribution takes exactly the amount it added back out', () => {
  const base = data({ goals: [goal()], goalContributions: [contribution({ id: 'c1', amount: 100 }), contribution({ id: 'c2', amount: 250 })] });
  const result = deleteGoalContribution(base, 'c1');
  assert.equal(result.ok, true);
  assert.equal(savedFor(result.data.goalContributions, 'g1'), 250);
});

test('deleteGoal removes the goal and its top-ups together', () => {
  const base = data({ goals: [goal()], goalContributions: [contribution({ id: 'c1' }), contribution({ id: 'c2' })] });
  const result = deleteGoal(base, 'g1');
  assert.equal(result.ok, true);
  assert.equal(result.data.goals.length, 0);
  assert.equal(result.data.goalContributions.length, 0);
});

test('deleteGoal leaves other goals and their top-ups alone', () => {
  const base = data({
    goals: [goal({ id: 'g1' }), goal({ id: 'g2' })],
    goalContributions: [contribution({ id: 'c1', goalId: 'g1' }), contribution({ id: 'c2', goalId: 'g2' })],
  });
  const result = deleteGoal(base, 'g1');
  assert.equal(result.data.goals.length, 1);
  assert.equal(result.data.goalContributions.length, 1);
  assert.equal(result.data.goalContributions[0].goalId, 'g2');
});

/* ---------------- store round trip ---------------- */

test('a goal and its top-ups survive a stored round trip', () => {
  const base = data({ goals: [goal()], goalContributions: [contribution({ id: 'c1', amount: 100.5, date: '2026-09-05' })] });
  const back = fromStored(toStored(base));
  assert.equal(back.goals.length, 1);
  assert.equal(back.goals[0].target, 6000);
  assert.equal(back.goalContributions.length, 1);
  assert.equal(back.goalContributions[0].amount, 100.5);
});

test('a top-up whose goal has gone is dropped on the way in', () => {
  const stored = toStored(data({ goals: [goal()], goalContributions: [contribution({ id: 'c1' })] }));
  // Hand-edit the blob so the contribution points at a goal that is not there.
  stored.goalContributions[0].goalId = 'gone';
  const back = fromStored(stored);
  assert.equal(back.goalContributions.length, 0);
});

test('a goal with no note stores no note key', () => {
  const stored = toStored(data({ goals: [goal()] }));
  assert.equal('note' in stored.goals[0], false);
});

test('an amount is stored in minor units and read back exact', () => {
  const stored = toStored(data({ goals: [goal()] }));
  assert.equal(stored.goals[0].targetMinor, 600000);
});

/* ---------------- pausing a goal ---------------- */

const ok = (r) => {
  assert.equal(r.ok, true, r.ok ? '' : r.error);
  return r;
};

test('pausing and resuming a goal records a span with both ends', () => {
  const d = ok(addGoal(data(), { name: 'Trip', emoji: '✈️', target: 900, currency: 'GBP', due: '2027-01-01', created: '2026-06-01' })).data;
  const id = d.goals[0].id;

  const paused = ok(pauseGoal(d, id, '2026-03-01')).data;
  assert.equal(paused.goals[0].pausedAt, '2026-03-01');
  assert.deepEqual(paused.goals[0].pauses, [{ from: '2026-03-01' }], 'an open span');

  // A second pause while one is open would leave two open spans, and the resume
  // would close only the last — the first would stay open for ever.
  assert.equal(pauseGoal(paused, id, '2026-03-02').ok, false);

  const resumed = ok(resumeGoal(paused, id, '2026-03-20')).data;
  assert.deepEqual(resumed.goals[0].pauses, [{ from: '2026-03-01', to: '2026-03-20' }]);
  assert.equal('pausedAt' in resumed.goals[0], false, 'the flag is removed, not set undefined');

  assert.equal(resumeGoal(resumed, id, '2026-03-21').ok, false, 'a resume with no pause is a refusal');
  assert.equal(pauseGoal(data(), 'nope', '2026-03-01').ok, false, 'and an unknown goal too');
});

test('a resume earlier than its pause is pinned to the pause, never negative', () => {
  const d = ok(addGoal(data(), { name: 'Trip', emoji: '✈️', target: 900, currency: 'GBP', due: '2027-01-01', created: '2026-06-01' })).data;
  const id = d.goals[0].id;
  const paused = ok(pauseGoal(d, id, '2026-03-10')).data;
  const out = ok(resumeGoal(paused, id, '2026-03-01')).data;
  assert.deepEqual(out.goals[0].pauses, [{ from: '2026-03-10', to: '2026-03-10' }]);
  assert.equal(pauseSpans(out.goals[0], '2026-11-06')[0].days, 0);
});

test('a paused goal asks for no monthly figure and raises no reminder', () => {
  const g = goal({ pausedAt: '2026-11-02', pauses: [{ from: '2026-11-02' }] });
  const p = goalProgress(g, [], TODAY);
  assert.equal(p.paused, true);
  assert.equal(describeGoalDue(p), 'Paused since 2 Nov 2026');
  assert.equal(goalNotices(g, [], TODAY).length, 0, 'no missed-month and no due notice');

  // Unpaused, the same goal does ask — so the silence is the pause, not the date.
  assert.ok(goalNotices(goal(), [], TODAY).length > 0);
});

test('a goal pause survives a save and a load, and an unpaused goal writes no keys', () => {
  const d = ok(addGoal(data(), { name: 'Trip', emoji: '✈️', target: 900, currency: 'GBP', due: '2027-01-01', created: '2026-06-01' })).data;
  const id = d.goals[0].id;
  const paused = ok(pauseGoal(d, id, '2026-03-01')).data;
  const again = fromStored(parseStored(toStored(paused)));
  assert.equal(again.goals[0].pausedAt, '2026-03-01');
  assert.deepEqual(again.goals[0].pauses, [{ from: '2026-03-01' }]);
  const plain = fromStored(parseStored(toStored(data({ goals: [goal()] }))));
  assert.equal('pauses' in plain.goals[0], false);
  assert.equal('pausedAt' in plain.goals[0], false);
});

/* ---------------- sharing a goal, and the people on it ---------------- */

import { shareGoal } from '../src/logic/mutate.ts';
import { goalSlices } from '../src/logic/sharedGoal.ts';

/** A shared goal with people on it, built the way the editor builds one: the
    goal's own fields plus a `shared` block. */
const withPeople = (...people) => ({
  ...goal({ shared: { people: people.map((p, i) => ({ id: `gp${i + 1}`, ...p })) } }),
});

const sharedData = (...people) => data({ goals: [withPeople(...people)] });

test('sharing a goal keeps its target and its money', () => {
  const d = ok(shareGoal(data({ goals: [goal()] }), 'g1')).data;
  const g = d.goals[0];
  assert.equal(g.target, 6000);
  // Sharing makes the invite code the link carries; everything else is untouched.
  assert.deepEqual(g.shared.people, []);
  assert.match(g.shared.invite, /^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
  assert.equal(g.pausedAt, undefined);
});

test('a goal cannot be shared twice', () => {
  const d = ok(shareGoal(data({ goals: [goal()] }), 'g1')).data;
  const again = shareGoal(d, 'g1');
  assert.equal(again.ok, false);
  assert.match(again.error, /already shared/);
});

test('sharing an unknown goal is refused by name', () => {
  const out = shareGoal(data(), 'nope');
  assert.equal(out.ok, false);
  assert.match(out.error, /no longer exists/);
});

test('a top-up can be attributed to a person on the goal, and to nobody else', () => {
  const d = sharedData({ name: 'Ada' });
  const id = d.goals[0].shared.people[0].id;

  const mine = ok(addGoalContribution(d, { goalId: 'g1', amount: 100, date: '2026-11-01' })).data;
  assert.equal(mine.goalContributions[0].by, undefined);

  const hers = ok(addGoalContribution(mine, { goalId: 'g1', amount: 250, date: '2026-11-02', by: id })).data;
  assert.equal(hers.goalContributions[1].by, id);

  const stranger = addGoalContribution(hers, { goalId: 'g1', amount: 50, date: '2026-11-03', by: 'gp_nope' });
  assert.equal(stranger.ok, false);
  assert.match(stranger.error, /not on this goal/);
});

test('a personal goal refuses a top-up attributed to anybody', () => {
  const out = addGoalContribution(data({ goals: [goal()] }), {
    goalId: 'g1', amount: 50, date: '2026-11-03', by: 'gp1',
  });
  assert.equal(out.ok, false);
  assert.match(out.error, /not on this goal/);
});

test('the split counts each person\'s own money, and your own with no by', () => {
  const d0 = sharedData({ name: 'Ada' });
  const id = d0.goals[0].shared.people[0].id;
  const d1 = ok(addGoalContribution(d0, { goalId: 'g1', amount: 100, date: '2026-11-01' })).data;
  const d2 = ok(addGoalContribution(d1, { goalId: 'g1', amount: 300, date: '2026-11-02', by: id })).data;

  const slices = goalSlices(d2.goals[0], d2.goalContributions);
  const mine = slices.find((s) => s.isYou);
  const hers = slices.find((s) => !s.isYou);
  assert.equal(mine.amount, 100);
  assert.equal(hers.amount, 300);
  assert.equal(hers.share, 0.75);
});

/* ---------------- money can leave a goal ---------------- */

test('a withdrawal is a negative contribution, so the saved total drops by it', () => {
  const d = data({
    goals: [goal()],
    goalContributions: [contribution({ id: 'c1', amount: 400 }), contribution({ id: 'c2', amount: 100 })],
  });
  const r = withdrawFromGoal(d, { goalId: 'g1', amount: 250, date: '2026-11-06' });
  assert.equal(r.ok, true);
  const written = r.data.goalContributions.at(-1);
  assert.equal(written.amount, -250);
  assert.equal(written.goalId, 'g1');
  assert.equal(written.by, undefined, 'it is your own money, never someone else’s');
  assert.equal(savedFor(r.data.goalContributions, 'g1'), 250, 'the one sum still tells the truth');
});

test('a withdrawal cannot take out more than your own money in the goal', () => {
  const d = data({
    goals: [goal()],
    goalContributions: [contribution({ id: 'c1', amount: 100 })],
  });
  const r = withdrawFromGoal(d, { goalId: 'g1', amount: 150, date: '2026-11-06' });
  assert.equal(r.ok, false);
  assert.match(r.error, /100\.00/);
});

test('the whole of your own money can come out, and a second try is refused', () => {
  const d = data({ goals: [goal()], goalContributions: [contribution({ id: 'c1', amount: 100 })] });
  const first = withdrawFromGoal(d, { goalId: 'g1', amount: 100, date: '2026-11-06' });
  assert.equal(first.ok, true);
  assert.equal(savedFor(first.data.goalContributions, 'g1'), 0);
  assert.equal(withdrawFromGoal(first.data, { goalId: 'g1', amount: 1, date: '2026-11-06' }).ok, false);
});

test('a withdrawal needs a positive amount, a date and a goal that still exists', () => {
  const d = data({ goals: [goal()], goalContributions: [contribution({ id: 'c1', amount: 100 })] });
  assert.equal(withdrawFromGoal(d, { goalId: 'g1', amount: 0, date: '2026-11-06' }).ok, false);
  assert.equal(withdrawFromGoal(d, { goalId: 'g1', amount: -5, date: '2026-11-06' }).ok, false);
  assert.equal(withdrawFromGoal(d, { goalId: 'g1', amount: 5, date: '  ' }).ok, false);
  assert.equal(withdrawFromGoal(d, { goalId: 'gone', amount: 5, date: '2026-11-06' }).ok, false);
});
