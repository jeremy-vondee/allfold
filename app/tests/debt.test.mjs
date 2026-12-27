/* Allfold — the debt arithmetic.

   What is pinned here is the set of rules a debt's figures stand on: the
   interest added on its schedule, a payment stopping that money earning from its
   own day, Simple never compounding, the status, the next interest and payment,
   the missed count, and the curve that runs observed history into a projection.
   None of it reads the clock — `today` is passed in. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  debtFigures, debtPaymentRows, debtPayments, debtsOf, nextPaymentDate, periodInterest, paymentSchedule,
} from '../src/logic/debt.ts';

const goal = (patch = {}) => ({
  id: 'g1',
  name: 'Credit card',
  emoji: '💳',
  target: 3000,
  currency: 'GBP',
  due: '2027-12-01',
  created: '2026-01-01',
  debt: { rate: 22.9, rateType: 'APR', everyDays: 30, payment: 250, frequency: 'Monthly' },
  ...patch,
});

const pay = (date, amount) => ({ date, amount });

test('a debt with no interest and no payments is what it says', () => {
  const d = goal({ debt: { rate: 0, rateType: 'Simple', everyDays: 0, payment: 250, frequency: 'Monthly' } });
  const f = debtFigures(d, [], '2026-03-01');
  assert.equal(f.owed, 3000);
  assert.equal(f.interest, 0);
  assert.equal(f.paid, 0);
  assert.equal(f.status, 'active');
});

test('interest is added every N days and compounds on the balance', () => {
  const d = goal({ debt: { rate: 12, rateType: 'APR', everyDays: 30, payment: 0, frequency: 'Monthly' } });
  // A nominal 12% folded in twelve times a year yields 12.68%, so a year costs
  // more than 12% of the balance — which is the point of compounding.
  const one = debtFigures(d, [], '2027-01-01');
  assert.ok(one.interest > 375 && one.interest < 385, `one year of 12% APR, added monthly: ${one.interest}`);
  const two = debtFigures(d, [], '2028-01-01');
  // A second year earns on the grown balance, so it is more than the first.
  assert.ok(two.interest - one.interest > one.interest, 'the second year compounds');
});

test('Simple never compounds, and AER is effective', () => {
  const simple = goal({ debt: { rate: 10, rateType: 'Simple', everyDays: 30, payment: 0, frequency: 'Monthly' } });
  const f = debtFigures(simple, [], '2027-01-01');
  assert.ok(Math.abs(f.interest - 300) < 0.5, `simple: ${f.interest}`);

  const aer = goal({ debt: { rate: 10, rateType: 'AER', everyDays: 30, payment: 0, frequency: 'Monthly' } });
  const g = debtFigures(aer, [], '2027-01-01');
  assert.ok(Math.abs(g.interest - 300) < 1.5, `a year at 10% AER yields 10%: ${g.interest}`);

  const apr = goal({ debt: { rate: 10, rateType: 'APR', everyDays: 30, payment: 0, frequency: 'Monthly' } });
  const h = debtFigures(apr, [], '2027-01-01');
  assert.ok(h.interest > g.interest + 2, 'nominal 10% compounded daily beats effective 10%');
});

test('a payment reduces the balance and stops that money earning from its own day', () => {
  const d = goal({ debt: { rate: 0, rateType: 'Simple', everyDays: 0, payment: 250, frequency: 'Monthly' } });
  const f = debtFigures(d, [pay('2026-02-01', 500)], '2026-03-01');
  assert.equal(f.owed, 2500);
  assert.equal(f.paid, 500);

  const withInterest = goal({ debt: { rate: 12, rateType: 'Simple', everyDays: 30, payment: 0, frequency: 'Monthly' } });
  const early = debtFigures(withInterest, [pay('2026-01-01', 1500)], '2027-01-01');
  const late = debtFigures(withInterest, [pay('2026-07-01', 1500)], '2027-01-01');
  assert.ok(early.interest < late.interest, 'paid early costs less than paid late');
});

test('status: active, paused and completed', () => {
  const d = goal({ debt: { rate: 0, rateType: 'Simple', everyDays: 0, payment: 250, frequency: 'Monthly' } });
  assert.equal(debtFigures(d, [], '2026-02-01').status, 'active');
  assert.equal(debtFigures(goal({ ...d, pausedAt: '2026-02-01' }), [], '2026-03-01').status, 'paused');
  assert.equal(debtFigures(d, [pay('2026-02-01', 3000)], '2026-03-01').status, 'completed');
});

test('next interest is the next boundary, with what it will add', () => {
  const d = goal({ debt: { rate: 12, rateType: 'APR', everyDays: 30, payment: 0, frequency: 'Monthly' } });
  const f = debtFigures(d, [], '2026-01-30');
  assert.equal(f.nextInterest?.date, '2026-01-31');
  assert.ok((f.nextInterest?.amount ?? 0) > 29 && (f.nextInterest?.amount ?? 0) < 31);
});

test('next payment is one period after the last one, and a missed payment is counted', () => {
  const d = goal({ debt: { rate: 0, rateType: 'Simple', everyDays: 0, payment: 250, frequency: 'Monthly' } });
  const f = debtFigures(d, [pay('2026-03-01', 250)], '2026-03-15');
  assert.equal(f.nextPayment?.date, '2026-04-01');
  assert.equal(f.missed, 1, 'February went by unpaid');

  const onTime = debtFigures(d, [pay('2026-02-01', 250), pay('2026-03-01', 250)], '2026-03-02');
  assert.equal(onTime.missed, 0);
});

test('a monthly schedule is calendar months, not thirty days', () => {
  assert.equal(nextPaymentDate('2026-01-31', 'Monthly'), '2026-02-28');
  assert.equal(nextPaymentDate('2026-03-31', 'Monthly'), '2026-04-30');
  assert.equal(nextPaymentDate('2026-01-31', 'Weekly'), '2026-02-07');
  assert.equal(nextPaymentDate('2026-01-31', 'Every 2 weeks'), '2026-02-14');
});

test('the schedule starts one period after the debt did', () => {
  const d = goal({ debt: { rate: 0, rateType: 'Simple', everyDays: 0, payment: 250, frequency: 'Monthly' } });
  assert.deepEqual(paymentSchedule(d, '2026-04-01'), ['2026-02-01', '2026-03-01', '2026-04-01']);
});

test('the curve runs observed history into a projection that reaches zero', () => {
  const d = goal({ debt: { rate: 0, rateType: 'Simple', everyDays: 0, payment: 250, frequency: 'Monthly' } });
  const f = debtFigures(d, [pay('2026-02-01', 250)], '2026-03-01');
  const past = f.points.filter((p) => !p.future);
  const future = f.points.filter((p) => p.future);
  assert.ok(past.length > 1 && future.length > 1);
  assert.ok(past.every((p) => p.value > 0));
  assert.ok(future[future.length - 1].value < 250, 'the plan clears it by the due date');
});

test('a debt with nothing paid shows a rising curve, all the way', () => {
  const d = goal({ debt: { rate: 22.9, rateType: 'APR', everyDays: 30, payment: 250, frequency: 'Monthly' } });
  const f = debtFigures(d, [], '2026-06-01');
  const past = f.points.filter((p) => !p.future);
  assert.ok(past[past.length - 1].value > past[0].value, 'interest alone grows the balance');
  // No payment has ever been made, so the plan is not drawn as a fall: the
  // projection keeps climbing too, which is what a forgotten debt looks like.
  const future = f.points.filter((p) => p.future);
  assert.ok(future.length > 0);
  assert.ok(future[future.length - 1].value > past[past.length - 1].value);
});

test('payments come off the ledger, by debt id', () => {
  const tx = (id, debtId, amount) => ({
    id, accountId: 'a1', date: '2026-02-01', amount, cat: '', payee: 'Credit card',
    ...(debtId ? { debtId } : {}),
  });
  const list = [tx('t1', 'g1', -250), tx('t2', undefined, -99), tx('t3', 'g1', -100)];
  assert.deepEqual(debtPayments(list, 'g1'), [pay('2026-02-01', 250), pay('2026-02-01', 100)]);
});

test('only goals carrying terms are debts', () => {
  const savings = { ...goal(), debt: undefined };
  assert.deepEqual(debtsOf([savings, goal()]).map((g) => g.id), ['g1']);
});

test('a zero-rate debt adds no interest, whatever the period', () => {
  assert.equal(periodInterest(1000, 0, 30, 'APR'), 0);
  assert.equal(periodInterest(1000, 10, 0, 'APR'), 0);
});

/* ---- the mutation layer ---- */

import { recordDebtPayment } from '../src/logic/mutate.ts';

const data = () => ({
  wallets: [{ id: 'w1', name: 'Everyday', emoji: '👛', color: '#000', currency: 'GBP', investment: false }],
  accounts: [
    { id: 'a1', walletId: 'w1', name: 'Monzo', emoji: '🟠', type: 'Bank', currency: 'GBP', balance: 1000 },
    { id: 'a2', walletId: 'w1', name: 'Euro', emoji: '🔵', type: 'Bank', currency: 'EUR', balance: 500 },
  ],
  transactions: [],
  transfers: [],
  budgets: [],
  categories: [],
  planned: [],
  goals: [goal({ id: 'd1', debt: { rate: 0, rateType: 'Simple', everyDays: 0, payment: 250, frequency: 'Monthly' } })],
  goalContributions: [],
  holdings: [],
  trades: [],
  invoices: [],
  today: new Date(2026, 10, 6),
});

test('a payment is a transaction carrying the debt id, and it moves the cash', () => {
  const before = data();
  const r = recordDebtPayment(before, { debtId: 'd1', accountId: 'a1', date: '2026-11-01', amount: 250 });
  assert.equal(r.ok, true);
  const after = r.data;
  const tx = after.transactions[0];
  assert.equal(tx.amount, -250);
  assert.equal(tx.debtId, 'd1');
  assert.equal(tx.payee, 'Credit card');
  assert.equal(after.accounts.find((a) => a.id === 'a1').balance, 750);
  assert.equal(debtFigures(after.goals[0], debtPayments(after.transactions, 'd1'), '2026-11-06').owed, 2750);
});

test('a payment is refused across currencies, over the balance, or on a paused debt', () => {
  const d = data();
  const wrongCurrency = recordDebtPayment(d, { debtId: 'd1', accountId: 'a2', date: '2026-11-01', amount: 10 });
  assert.equal(wrongCurrency.ok, false);

  const tooMuch = recordDebtPayment(d, { debtId: 'd1', accountId: 'a1', date: '2026-11-01', amount: 3000.01 });
  assert.equal(tooMuch.ok, false);

  const paused = { ...d, goals: [{ ...d.goals[0], pausedAt: '2026-10-01' }] };
  const r = recordDebtPayment(paused, { debtId: 'd1', accountId: 'a1', date: '2026-11-01', amount: 10 });
  assert.equal(r.ok, false);

  const nothing = recordDebtPayment(d, { debtId: 'd1', accountId: 'a1', date: '2026-11-01', amount: 0 });
  assert.equal(nothing.ok, false);
});

test('the payment history is the ledger rows for that debt, newest first', () => {
  const tx = (id, date, amount, debtId) => ({ id, accountId: 'a1', date, amount, cat: '', payee: 'Credit card', ...(debtId ? { debtId } : {}) });
  const rows = debtPaymentRows(
    [
      tx('t1', '2026-08-01', -100, 'g1'),
      tx('t2', '2026-09-01', -250, 'g1'),
      tx('t3', '2026-09-02', -80, 'g2'),
      tx('t4', '2026-08-15', -40),
    ],
    'g1',
  );
  assert.deepEqual(rows.map((r) => r.id), ['t2', 't1'], 'newest first, only this debt, and nothing unrelated');
  assert.equal(rows[0].amount, -250, 'the row keeps the money-out amount the ledger recorded');
  assert.equal(debtPaymentRows([], 'g1').length, 0);
});
