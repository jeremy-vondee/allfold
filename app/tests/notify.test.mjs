/* Allfold — notification rules tests.

   The rules decide *what* the app announces and *when*, so they are the part
   worth testing away from the browser. The cases that matter: the three budget
   states and their boundaries, a reminder that opens inside the lead time and
   closes once the day is past, and the property that a notice's key changes only
   when the underlying state does — which is what makes "once on amber, again on
   red" true without a timer.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

import {
  budgetState, dueDividend, duePlanned, noticesFor, leadMs, LEAD_TIMES, WARN_AT, toldAfterScheduling,
} from '../src/logic/notify.ts';

/* A minimal FinanceData. Only the fields the rules read are populated. */
function data(over = {}) {
  return {
    wallets: [], accounts: [], holdings: [], categories: [], transactions: [],
    budgets: [], planned: [], displayCurrency: 'GBP',
    rates: { gbpPerUnit: { GBP: 1 } }, today: new Date(2026, 10, 6),
    ...over,
  };
}

const cat = (id, name) => ({ id, name, emoji: '🏷️', color: '#999' });

const settings = (over = {}) => ({
  budgetAlerts: true, plannedAlerts: true, leadTime: '1 day before', ...over,
});

/* ---------------- budget state ---------------- */

test('a budget under the warn line is ok', () => {
  assert.equal(budgetState(10, 100), 'ok');
  assert.equal(budgetState(84.99, 100), 'ok');
});

test('a budget at the warn line is amber, and stays amber up to the limit', () => {
  assert.equal(budgetState(85, 100), 'amber');
  assert.equal(budgetState(100, 100), 'amber');
});

test('a budget past its limit is red, even by a penny', () => {
  assert.equal(budgetState(100.01, 100), 'red');
  assert.equal(budgetState(200, 100), 'red');
});

test('the warn line is the one the bar uses', () => {
  assert.equal(WARN_AT, 0.85);
  assert.equal(budgetState(WARN_AT * 100, 100), 'amber');
});

test('a budget with no limit is never amber or red', () => {
  assert.equal(budgetState(50, 0), 'ok');
  assert.equal(budgetState(50, -10), 'ok');
});

/* ---------------- lead times ---------------- */

test('the lead times run from the moment to a week before', () => {
  assert.deepEqual([...LEAD_TIMES], [
    'At the time', '30 minutes before', '1 hour before',
    '1 day before', '3 days before', '1 week before',
  ]);
});

test('lead times are the number of milliseconds they name', () => {
  assert.equal(leadMs('At the time'), 0);
  assert.equal(leadMs('1 hour before'), 3_600_000);
  assert.equal(leadMs('1 day before'), 86_400_000);
  assert.equal(leadMs('1 week before'), 7 * 86_400_000);
});

/* ---------------- due planned payments ---------------- */

const payment = (next, over = {}) =>
  ({ id: 'p1', payee: 'Rent', amount: -1250, currency: 'GBP', cat: 'c_bills', next, freq: 'Monthly', ...over });

test('a payment a day away is due when the lead time is a day', () => {
  const d = data({ planned: [payment('2026-11-07')] });
  const now = new Date(2026, 10, 6, 12, 0);
  assert.equal(duePlanned(d, '1 day before', now).length, 1);
});

test('a payment a day away is not due when the lead time is only an hour', () => {
  const d = data({ planned: [payment('2026-11-07')] });
  const now = new Date(2026, 10, 6, 12, 0);
  assert.equal(duePlanned(d, '1 hour before', now).length, 0);
});

test('a payment stays due through the whole of its own day', () => {
  const d = data({ planned: [payment('2026-11-06')] });
  assert.equal(duePlanned(d, 'At the time', new Date(2026, 10, 6, 0, 0)).length, 1);
  assert.equal(duePlanned(d, 'At the time', new Date(2026, 10, 6, 23, 59)).length, 1);
});

test('a payment stops being due once its day has passed', () => {
  const d = data({ planned: [payment('2026-11-06')] });
  assert.equal(duePlanned(d, 'At the time', new Date(2026, 10, 7, 0, 0)).length, 0);
});

test('a payment that is only a template is never due', () => {
  const d = data({ planned: [payment('2026-11-06', { unused: true })] });
  assert.equal(duePlanned(d, '1 day before', new Date(2026, 10, 6, 9, 0)).length, 0);
});

/* ---------------- the notices ---------------- */

test('an amber budget produces one notice, naming the category', () => {
  const d = data({ budgets: [{ id: 'b1', cat: 'c_food', limit: 200, spent: 180 }], categories: [cat('c_food', 'Food')] });
  const n = noticesFor(d, settings(), new Date(2026, 10, 6));
  assert.equal(n.length, 1);
  assert.equal(n[0].kind, 'budget');
  assert.equal(n[0].title, 'Food is nearing its limit');
});

test('a red budget says how far over it is', () => {
  const d = data({ budgets: [{ id: 'b1', cat: 'c_food', limit: 200, spent: 230 }], categories: [cat('c_food', 'Food')] });
  const n = noticesFor(d, settings(), new Date(2026, 10, 6));
  assert.equal(n[0].title, 'Food is over budget');
  assert.match(n[0].body, /30\.00 over/);
});

test('a budget notice says what is left, or how far over, and the share used', () => {
  const cats = [cat('c_food', 'Food')];
  const amber = noticesFor(
    data({ budgets: [{ id: 'b1', cat: 'c_food', limit: 200, spent: 180 }], categories: cats }),
    settings(), new Date(2026, 10, 6),
  );
  assert.match(amber[0].body, /left/);
  assert.match(amber[0].body, /90% used/);

  const red = noticesFor(
    data({ budgets: [{ id: 'b1', cat: 'c_food', limit: 200, spent: 230 }], categories: cats }),
    settings(), new Date(2026, 10, 6),
  );
  assert.match(red[0].body, /30\.00 over/);
  assert.match(red[0].body, /115% used/);
});

test('there is no in-app notice sheet: the OS notification is the one channel', () => {
  const root = readFileSync(new URL('../src/ui/Root.tsx', import.meta.url), 'utf8');
  assert.equal(/NoticeSheet/.test(root), false);
  assert.equal(existsSync(new URL('../src/ui/NoticeSheet.tsx', import.meta.url)), false);
});

test('the key changes from amber to red, so both are announced', () => {
  const cats = [cat('c_food', 'Food')];
  const amber = noticesFor(data({ budgets: [{ id: 'b1', cat: 'c_food', limit: 200, spent: 180 }], categories: cats }), settings(), new Date(2026, 10, 6));
  const red = noticesFor(data({ budgets: [{ id: 'b1', cat: 'c_food', limit: 200, spent: 230 }], categories: cats }), settings(), new Date(2026, 10, 6));
  assert.equal(amber[0].key, 'budget:b1:amber');
  assert.equal(red[0].key, 'budget:b1:red');
  assert.notEqual(amber[0].key, red[0].key);
});

test('a budget that does not move keeps the same key, so it is announced once', () => {
  const d = data({ budgets: [{ id: 'b1', cat: 'c_food', limit: 200, spent: 180 }], categories: [cat('c_food', 'Food')] });
  const a = noticesFor(d, settings(), new Date(2026, 10, 6));
  const b = noticesFor(d, settings(), new Date(2026, 10, 7));
  assert.equal(a[0].key, b[0].key);
});

test('the switches turn each kind off', () => {
  const d = data({
    budgets: [{ id: 'b1', cat: 'c_food', limit: 200, spent: 230 }],
    categories: [cat('c_food', 'Food')],
    planned: [payment('2026-11-06')],
  });
  assert.equal(noticesFor(d, settings({ budgetAlerts: false }), new Date(2026, 10, 6)).length, 1);
  assert.equal(noticesFor(d, settings({ plannedAlerts: false }), new Date(2026, 10, 6)).length, 1);
  assert.equal(noticesFor(d, settings({ budgetAlerts: false, plannedAlerts: false }), new Date(2026, 10, 6)).length, 0);
});

test('an upcoming payment reads as due today or in N days', () => {
  const today = data({ planned: [payment('2026-11-06')] });
  const soon = data({ planned: [payment('2026-11-09')] });
  const now = new Date(2026, 10, 6, 9, 0);
  assert.match(noticesFor(today, settings({ leadTime: 'At the time' }), now)[0].title, /is due today/);
  assert.match(noticesFor(soon, settings({ leadTime: '1 week before' }), now)[0].title, /is due in 3 days/);
});

test('a payment’s key carries its date, so a new occurrence is announced again', () => {
  const nov = data({ planned: [payment('2026-11-06')] });
  const dec = data({ planned: [payment('2026-12-06')] });
  const inNov = new Date(2026, 10, 6, 9, 0);
  const inDec = new Date(2026, 11, 6, 9, 0);
  assert.equal(noticesFor(nov, settings({ leadTime: 'At the time' }), inNov)[0].key, 'planned:p1:2026-11-06');
  assert.equal(noticesFor(dec, settings({ leadTime: 'At the time' }), inDec)[0].key, 'planned:p1:2026-12-06');
});

/* ---------------- dividend reminders ---------------- */

const dividend = (exDate, over = {}) => ({ exDate, amount: 0.27, currency: 'GBP', ...over });
const reminder = (exDate, lead) => ({ exDate, lead });

test('a dividend with no reminder is silent', () => {
  const input = { holdingId: 'h1', name: 'Apple', dividend: dividend('2026-11-12') };
  assert.equal(dueDividend(input, new Date(2026, 10, 10, 9, 0)), undefined);
});

test('a reminder with no dividend is silent', () => {
  const input = { holdingId: 'h1', name: 'Apple', reminder: reminder('2026-11-12', '1 day before') };
  assert.equal(dueDividend(input, new Date(2026, 10, 10, 9, 0)), undefined);
});

test('a reminder for a different ex-date is silent — the event it named has moved', () => {
  const input = {
    holdingId: 'h1', name: 'Apple',
    dividend: dividend('2027-02-12'),
    reminder: reminder('2026-11-12', '1 day before'),
  };
  assert.equal(dueDividend(input, new Date(2026, 10, 10, 9, 0)), undefined);
});

test('a reminder opens inside its lead window and closes once the day is past', () => {
  const input = {
    holdingId: 'h1', name: 'Apple',
    dividend: dividend('2026-11-12'),
    reminder: reminder('2026-11-12', '1 day before'),
  };
  // A day before the ex-date, inside the window.
  const notice = dueDividend(input, new Date(2026, 10, 11, 9, 0));
  assert.ok(notice);
  assert.equal(notice.kind, 'dividend');
  // Before the window opens, and after the ex-date's day has passed, silent.
  assert.equal(dueDividend(input, new Date(2026, 10, 9, 9, 0)), undefined);
  assert.equal(dueDividend(input, new Date(2026, 10, 13, 9, 0)), undefined);
});

test('the dividend key moves from upcoming to today, so it fires once on each', () => {
  const input = {
    holdingId: 'h1', name: 'Apple',
    dividend: dividend('2026-11-12'),
    reminder: reminder('2026-11-12', '1 week before'),
  };
  const upcoming = dueDividend(input, new Date(2026, 10, 10, 9, 0));
  const today = dueDividend(input, new Date(2026, 10, 12, 9, 0));
  assert.equal(upcoming.key, 'dividend:h1:2026-11-12:upcoming');
  assert.equal(today.key, 'dividend:h1:2026-11-12:today');
  assert.notEqual(upcoming.key, today.key);
  // The same state twice keeps the same key, so it is announced only once.
  assert.equal(dueDividend(input, new Date(2026, 10, 10, 10, 0)).key, upcoming.key);
});

test('the dividend notice names the amount per share and the event', () => {
  const input = {
    holdingId: 'h1', name: 'Apple',
    dividend: dividend('2026-11-12'),
    reminder: reminder('2026-11-12', '1 day before'),
  };
  const notice = dueDividend(input, new Date(2026, 10, 11, 9, 0));
  assert.match(notice.title, /Apple goes ex-dividend tomorrow/);
  assert.match(notice.body, /0\.27 a share/);
});

test('noticesFor keeps its old behaviour for a three-argument call', () => {
  const d = data({ budgets: [{ id: 'b1', cat: 'c_food', limit: 200, spent: 230 }], categories: [cat('c_food', 'Food')] });
  const n = noticesFor(d, settings(), new Date(2026, 10, 6));
  assert.equal(n.length, 1);
  assert.equal(n[0].kind, 'budget');
});

test('noticesFor includes a dividend notice when given the inputs', () => {
  const d = data({});
  const inputs = [{
    holdingId: 'h1', name: 'Apple',
    dividend: dividend('2026-11-12'),
    reminder: reminder('2026-11-12', '1 day before'),
  }];
  const n = noticesFor(d, settings(), new Date(2026, 10, 11, 9, 0), inputs);
  assert.equal(n.length, 1);
  assert.equal(n[0].kind, 'dividend');
  // A dividend reminder carries its own lead, so the global planned switch and
  // lead time do not govern it.
  assert.equal(n[0].key, 'dividend:h1:2026-11-12:upcoming');
});

test('noticesFor announces nothing for a dividend the user did not set a reminder on', () => {
  const d = data({});
  const inputs = [{ holdingId: 'h1', name: 'Apple', dividend: dividend('2026-11-12') }];
  assert.equal(noticesFor(d, settings(), new Date(2026, 10, 11, 9, 0), inputs).length, 0);
});

/* ------------------------- fixed-term maturity ------------------------- */

const termHolding = (term) => ({
  id: 'h_dep', accountId: 'a1', kind: 'Fixed deposit', symbol: 'DEP', name: 'One year deposit',
  qty: 1, avg: 10000, price: 10450, currency: 'GBP', term,
});

test('a matured term raises a notice, an unredeemed running one does not', () => {
  const running = data({ holdings: [termHolding({ principal: 10000, faceValue: 10450, start: '2026-01-01', maturity: '2027-01-01' })] });
  assert.equal(noticesFor(running, settings(), new Date(2026, 10, 6)).length, 0, 'not yet matured');

  const due = data({ holdings: [termHolding({ principal: 10000, faceValue: 10450, start: '2025-10-01', maturity: '2026-10-01' })] });
  const n = noticesFor(due, settings(), new Date(2026, 10, 6));
  assert.equal(n.length, 1);
  assert.equal(n[0].kind, 'maturity');
  assert.match(n[0].title, /has matured/);
  assert.match(n[0].body, /\+.*450/, 'the notice names the interest, which is the gain');
});

test('a matured term is announced once, not every day it waits', () => {
  const due = data({ holdings: [termHolding({ principal: 10000, faceValue: 10450, start: '2025-10-01', maturity: '2026-10-01' })] });
  const a = noticesFor(due, settings(), new Date(2026, 10, 6));
  const b = noticesFor(due, settings(), new Date(2026, 10, 20));
  assert.equal(a[0].key, b[0].key, 'the key carries the maturity date, so it is one notice');
});

test('a redeemed term raises no notice', () => {
  const done = data({ holdings: [termHolding({ principal: 10000, faceValue: 10450, start: '2025-10-01', maturity: '2026-10-01', redeemed: '2026-10-01' })] });
  assert.equal(noticesFor(done, settings(), new Date(2026, 10, 6)).length, 0);
});

test('the maturity notice honours the planned-alerts switch', () => {
  const due = data({ holdings: [termHolding({ principal: 10000, faceValue: 10450, start: '2025-10-01', maturity: '2026-10-01' })] });
  assert.equal(noticesFor(due, settings({ plannedAlerts: false }), new Date(2026, 10, 6)).length, 0);
});

/* ---------------- the OS is told once ---------------- */

test('a reminder handed to the OS counts as told, so it is not posted twice', () => {
  // The duplicate this prevents: `syncScheduled` gives a payment to the OS a day
  // early; the OS fires it; the payment is then due, so `deliver` posts it again.
  const plan = [{ kind: 'planned', key: 'planned:p1:2026-11-07', at: 0, title: 't', body: 'b', route: 'planned:p1' }];
  const told = toldAfterScheduling(['budget:b1:amber'], plan);
  assert.ok(told.has('budget:b1:amber'), 'what was already told is kept');
  assert.ok(told.has('planned:p1:2026-11-07'), 'the plan counts as told');
});

test('nothing is un-told when a reminder leaves the plan', () => {
  // A scheduled reminder leaves the plan the moment it fires. Forgetting it
  // there is exactly what produced two banners a second apart.
  const told = toldAfterScheduling(['planned:p1:2026-11-07'], []);
  assert.ok(told.has('planned:p1:2026-11-07'));
});
