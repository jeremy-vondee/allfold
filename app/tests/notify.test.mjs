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

import {
  budgetState, duePlanned, noticesFor, leadMs, LEAD_TIMES, WARN_AT,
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
