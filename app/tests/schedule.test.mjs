/* Allfold — the reminders a phone can hold while the app is shut.

   `noticesFor` answers "what is due now", which is all a browser can act on. On
   a device the useful half is the opposite: what is due *later*, handed to the
   OS at the moment the app last had the ledger, so a payment reminder arrives on
   the day rather than the next time the app happens to be opened.

   These tests pin the boundary between the two, because it is easy to get wrong
   in a way that is invisible until it matters: a reminder that fires twice (once
   scheduled, once observed), a reminder scheduled for a payment the user already
   deleted, or a term that has been redeemed still announcing its maturity.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { IDLE_DAYS, leadMs, noticesFor, scheduledFor, splitStale } from '../src/logic/notify.ts';

function data(over = {}) {
  return {
    wallets: [], accounts: [], holdings: [], categories: [], transactions: [],
    budgets: [], planned: [], displayCurrency: 'GBP',
    rates: { gbpPerUnit: { GBP: 1 } }, today: new Date(2026, 10, 6),
    ...over,
  };
}

const settings = (over = {}) => ({
  budgetAlerts: true, plannedAlerts: true, goalAlerts: false, leadTime: '1 day before', ...over,
});

const payment = (next, over = {}) =>
  ({ id: 'p1', payee: 'Rent', amount: -1250, currency: 'GBP', cat: 'c_bills', next, freq: 'Monthly', ...over });

const termHolding = (term, over = {}) => ({
  id: 'h_dep', accountId: 'a1', type: 'Fixed deposit', symbol: 'DEP', name: 'One year deposit',
  qty: 1, avg: 10000, price: 10450, currency: 'GBP', term, ...over,
});

const NOW = new Date(2026, 10, 6, 9, 0);

/* The two "come back" nudges are scheduled on every plan, so a test about
   payments would otherwise have to name them in every assertion. They have their
   own test at the foot of this file, which is where they belong: what is being
   pinned here is the ledger's own reminders. */
const dated = (plan) => plan.filter((n) => n.type !== 'comeback');

test('a payment beyond its lead time is scheduled for the moment its lead starts', () => {
  const d = data({ planned: [payment('2026-11-20')] });
  const [n] = dated(scheduledFor(d, settings(), NOW));
  assert.equal(n.type, 'planned');
  assert.equal(n.at, new Date(2026, 10, 19, 9, 0).getTime(), 'one day before, at 09:00');
  assert.match(n.title, /Rent is due 20 Nov/, 'the date travels in the text, not "in 14 days"');
  assert.equal(n.key, 'planned:p1:2026-11-20');
});

test('a payment already inside its lead window is left to the open-app path', () => {
  // Due tomorrow, lead is a day: the reminder is due *now*, so scheduling it
  // would deliver it a second time on top of `noticesFor`.
  const d = data({ planned: [payment('2026-11-07')] });
  assert.equal(dated(scheduledFor(d, settings(), NOW)).length, 0);
  assert.equal(noticesFor(d, settings(), NOW).length, 1, 'and the open-app path does have it');
});

test('a payment that has fallen behind schedules its next date, and the overdue one is noticed now', () => {
  // A past `next` means an occurrence is owed, not that the plan is finished:
  // the overdue one belongs to the open-app path, and the OS is given the next
  // date the plan falls on.
  const d = data({ planned: [payment('2026-10-01')] });
  const scheduled = dated(scheduledFor(d, settings(), NOW));
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].key, 'planned:p1:2026-12-01', 'the first date not already overdue');
  const notices = noticesFor(d, settings(), NOW);
  assert.ok(
    notices.some((n) => n.key === 'planned:p1:overdue:2026-10-01'),
    'and the month that went past is raised now',
  );
});

test('a template payment with no date schedules nothing', () => {
  const d = data({ planned: [payment('2026-12-01', { unused: true })] });
  assert.equal(dated(scheduledFor(d, settings(), NOW)).length, 0);
});

test('turning planned reminders off schedules nothing', () => {
  const d = data({ planned: [payment('2026-11-20')] });
  assert.equal(dated(scheduledFor(d, settings({ plannedAlerts: false }), NOW)).length, 0);
});

test('a term that is still running gets a maturity reminder, a closed one does not', () => {
  const running = data({ holdings: [termHolding({ principal: 10000, faceValue: 10450, start: '2026-01-01', maturity: '2027-01-01' })] });
  const [n] = dated(scheduledFor(running, settings(), NOW));
  assert.equal(n.type, 'maturity');
  assert.equal(n.at, new Date(2026, 11, 31, 9, 0).getTime());
  assert.match(n.title, /matures 1 Jan/);

  const redeemed = data({ holdings: [termHolding({ principal: 10000, faceValue: 10450, start: '2026-01-01', maturity: '2027-01-01', redeemed: '2026-06-01' })] });
  assert.equal(dated(scheduledFor(redeemed, settings(), NOW)).length, 0, 'the money already came back');

  const rolled = data({ holdings: [termHolding({ principal: 10000, faceValue: 10450, start: '2026-01-01', maturity: '2027-01-01', rolledInto: 'h_next' })] });
  assert.equal(dated(scheduledFor(rolled, settings(), NOW)).length, 0);
});

test('everything is ordered by when it will arrive', () => {
  const d = data({
    planned: [payment('2026-12-01'), payment('2026-11-10', { id: 'p2', payee: 'Council' })],
    holdings: [termHolding({ principal: 10000, faceValue: 10450, start: '2026-01-01', maturity: '2027-01-01' })],
  });
  const plan = dated(scheduledFor(d, settings(), NOW));
  assert.deepEqual(plan.map((n) => n.at), [...plan.map((n) => n.at)].sort((a, b) => a - b));
  assert.equal(plan[0].key, 'planned:p2:2026-11-10', 'the soonest first');
});

test('a dividend reminder is scheduled only for the event it was set for', () => {
  const dividend = { exDate: '2026-11-20', amount: 0.42, currency: 'GBP' };
  const input = (reminder) => [{ holdingId: 'h1', name: 'Vodafone', dividend, reminder }];

  const [n] = dated(scheduledFor(data(), settings(), NOW, input({ exDate: '2026-11-20', lead: '1 week before' })));
  assert.equal(n.type, 'dividend');
  assert.equal(n.at, new Date(2026, 10, 13, 9, 0).getTime());
  assert.equal(n.key, 'dividend:h1:2026-11-20:upcoming');

  // The reminder names a different event — the old one has gone ex — so the
  // user's choice no longer applies to what the feed now reports.
  assert.equal(dated(scheduledFor(data(), settings(), NOW, input({ exDate: '2026-08-01', lead: '1 week before' }))).length, 0);
  assert.equal(dated(scheduledFor(data(), settings(), NOW, input(undefined))).length, 0);
});

test('the lead time a schedule uses is the same one the open-app path uses', () => {
  const d = data({ planned: [payment('2026-11-20')] });
  for (const lead of ['At the time', '1 hour before', '3 days before']) {
    const [n] = dated(scheduledFor(d, settings({ leadTime: lead }), NOW));
    assert.equal(new Date(2026, 10, 20, 9, 0).getTime() - n.at, leadMs(lead), lead);
  }
});

test('a live streak turns the evening nudge into a streak warning', () => {
  const tx = (id, date) => ({ id, accountId: 'a1', date, amount: -320, payee: 'Coffee', cat: 'c' });

  // Two days logged up to yesterday, nothing today: the run is alive and ends
  // tonight if nothing is recorded.
  const running = data({ transactions: [tx('t1', '2026-11-04'), tx('t2', '2026-11-05')] });
  const [n] = scheduledFor(running, settings(), NOW).filter((x) => x.type === 'streak');
  assert.equal(n.key, 'streak:2026-11-06:2');
  assert.equal(n.at, new Date(2026, 10, 6, 18, 0).getTime());
  assert.equal(n.title, 'Your 2-day streak ends tonight');
  // The generic evening nudge is replaced, not added to.
  assert.equal(
    scheduledFor(running, settings(), NOW).filter((x) => x.key.startsWith('comeback:today')).length,
    0,
  );

  // A single day reads as a streak with no number to state.
  const one = data({ transactions: [tx('t1', '2026-11-05')] });
  assert.equal(
    scheduledFor(one, settings(), NOW).find((x) => x.type === 'streak').title,
    'Your streak ends tonight',
  );

  // Logged today: nothing to warn about, and no generic nudge either.
  const done = data({ transactions: [tx('t1', '2026-11-05'), tx('t2', '2026-11-06')] });
  assert.equal(scheduledFor(done, settings(), NOW).filter((x) => x.type === 'streak').length, 0);

  // No streak at all keeps the old wording.
  const cold = data({ transactions: [tx('t1', '2026-11-01')] });
  assert.equal(scheduledFor(cold, settings(), NOW).find((x) => x.key.startsWith('comeback:today')).title,
    'Nothing logged today');
});

test('an app gone quiet is nudged every evening it stays shut, not on day three', () => {
  // 09:00 with nothing recorded: tonight's nudge at 18:00, then one for each of
  // the next days — the app cannot know it was opened, so the whole fortnight is
  // handed to the OS now and each day's is cancelled by the next launch.
  const plan = scheduledFor(data(), settings(), NOW).filter((n) => n.type === 'comeback');
  const idle = plan.filter((n) => n.key.startsWith('comeback:idle'));
  assert.equal(plan[0].key, 'comeback:today:2026-11-06');
  assert.equal(plan[0].at, new Date(2026, 10, 6, 18, 0).getTime());
  assert.equal(idle.length, IDLE_DAYS, 'one per day, no gaps');
  assert.equal(idle[0].key, 'comeback:idle:2026-11-07', 'tomorrow is the first');
  for (const [i, n] of idle.entries()) {
    assert.equal(n.at, new Date(2026, 10, 7 + i, 18, 0).getTime(), `day ${i + 1} at 18:00`);
  }
  assert.match(idle[2].body, /^3 days/, 'the copy counts the days');
  assert.match(idle[0].body, /quiet/i, 'the first day is not yet "a few days"');

  // Something recorded today: no evening nudge — the app has nothing to ask for.
  // The daily idle series is unaffected, because logging is not the same as being
  // open.
  const logged = data({ transactions: [{ id: 't1', accountId: 'a1', date: '2026-11-06', amount: -320, payee: 'Coffee', cat: 'c' }] });
  assert.equal(
    scheduledFor(logged, settings(), NOW).filter((n) => n.key === 'comeback:today:2026-11-06').length,
    0,
  );
  assert.equal(
    scheduledFor(logged, settings(), NOW).filter((n) => n.key.startsWith('comeback:idle')).length,
    IDLE_DAYS,
  );

  // After the hour has passed the evening nudge is not scheduled for a moment
  // already gone; `noticesFor` is what speaks then.
  const late = new Date(2026, 10, 6, 21, 0);
  assert.equal(
    scheduledFor(data(), settings(), late).filter((n) => n.key === 'comeback:today:2026-11-06').length,
    0,
  );

  // With the one Notifications switch off, none of them is handed to the OS.
  assert.equal(
    scheduledFor(data(), settings({ budgetAlerts: false, plannedAlerts: false, goalAlerts: false }), NOW)
      .filter((n) => n.type === 'comeback').length,
    0,
  );
});

test('a savings goal’s date is handed to the OS, so it is raised on the day and never after it', () => {
  const g = { id: 'g1', name: 'Japan', emoji: '🗾', target: 3000, currency: 'GBP', due: '2026-11-20', created: '2026-06-01' };
  const d = data({ goals: [g] });
  const [n] = scheduledFor(d, settings({ goalAlerts: true }), NOW).filter((x) => x.type === 'goal');
  assert.equal(n.key, 'goal:g1:due:2026-11-20', 'the key is the one the open-app path uses');
  assert.equal(n.at, new Date(2026, 10, 20, 9, 0).getTime(), 'on the day, at 09:00 rather than midnight');
  assert.equal(n.title, 'Japan is due');

  // On the day the open-app path speaks, so nothing is scheduled on top of it.
  assert.equal(
    scheduledFor(d, settings({ goalAlerts: true }), new Date(2026, 10, 20, 9)).filter((x) => x.type === 'goal').length,
    0,
  );
});

test('the open-app backlog split silences only notices whose day has passed', () => {
  const notices = [
    { key: 'old', day: '2026-10-01' },
    { key: 'today', day: '2026-11-06' },
    { key: 'future', day: '2026-11-20' },
    { key: 'state' }, // a budget alert carries no day and stays live
  ];
  const { live, stale } = splitStale(notices, '2026-11-06');
  assert.deepEqual(stale.map((n) => n.key), ['old']);
  assert.deepEqual(live.map((n) => n.key), ['today', 'future', 'state']);
});

test('an overdue planned notice carries the oldest owed day, so a later launch silences it', () => {
  const d = data({ planned: [payment('2026-10-01')] });
  const overdue = noticesFor(d, settings(), NOW).find((n) => n.key === 'planned:p1:overdue:2026-10-01');
  assert.equal(overdue.day, '2026-10-01');
  const { stale } = splitStale([overdue], '2026-11-06');
  assert.equal(stale.length, 1, 'a month-old overdue notice is backlog, not a fresh banner');
  const sameDay = splitStale([overdue], '2026-10-01');
  assert.equal(sameDay.live.length, 1, 'on the day itself it still posts');
});

test('a matured-term notice carries its maturity day', () => {
  const matured = termHolding({
    principal: 10000, faceValue: 10450, start: '2025-11-01', maturity: '2026-10-01',
  });
  const d = data({ holdings: [matured] });
  const n = noticesFor(d, settings(), NOW).find((x) => x.key === 'maturity:h_dep:2026-10-01');
  assert.ok(n, 'the matured term is noticed');
  assert.equal(n.day, '2026-10-01');
});

test('a debt’s picked date is scheduled for 09:00 on the day, like a goal’s', () => {
  const debt = {
    id: 'd1', name: 'Card', emoji: '💳', target: 3000, currency: 'GBP', due: '2026-11-20', created: '2026-01-01',
    debt: { rate: 0, rateType: 'Simple', everyDays: 0, payment: 250, frequency: 'Monthly' },
  };
  const [n] = scheduledFor(data({ goals: [debt] }), settings({ goalAlerts: true }), NOW)
    .filter((x) => x.key === 'debt:d1:due:2026-11-20');
  assert.equal(n.at, new Date(2026, 10, 20, 9, 0).getTime());
});
