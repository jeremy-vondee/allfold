/* Allfold — planned payments that actually repeat.

   A plan is one record standing for a repeating obligation, so "what is owed"
   is worked out from its dates rather than stored. Three rules make the feature
   honest, and each has been a bug elsewhere in the app before:

   1. `next` is the **oldest open** occurrence, so three forgotten months are
      three rows and confirming one leaves two.
   2. A changed amount applies **forward only** — a month already owed keeps the
      figure it was due at, and a settled occurrence keeps its own amount.
   3. Confirming posts the money on the day it was **due**, not the day the user
      got round to tapping, and a transfer moves both legs.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  addPlanned, confirmPlanned, deletePlanned, dismissPlanned, editPlanned, postponePlanned,
} from '../src/logic/mutate.ts';
import {
  amountAt,
  amountChangesSince,
  nextPlan,
  plannedNextDue,
  plannedOpen,
  previousAmount,
  stepPlannedDate,
} from '../src/logic/planned.ts';
import { fromStored, toStored } from '../src/logic/store.ts';
import { ymd } from '../src/logic/finance.ts';

const TODAY = '2026-12-08';

function fixture() {
  return {
    wallets: [{ id: 'w_gbp', name: 'Everyday', emoji: '💳', tint: '#2f6bff', note: '', currency: 'GBP' }],
    accounts: [
      { id: 'a_gbp', walletId: 'w_gbp', name: 'Starling', emoji: '🟣', type: 'Bank', currency: 'GBP', balance: 1000 },
      { id: 'a_gbp2', walletId: 'w_gbp', name: 'Monzo', emoji: '🟠', type: 'Bank', currency: 'GBP', balance: 200 },
      { id: 'a_eur', walletId: 'w_eur', name: 'Revolut', emoji: '🔵', type: 'Bank', currency: 'EUR', balance: 100 },
    ],
    categories: [{ id: 'c_home', name: 'Housing', emoji: '🏠', color: '#2f6bff' }],
    transactions: [],
    holdings: [],
    transfers: [],
    trades: [],
    budgets: [],
    planned: [
      {
        id: 'p_rent', payee: 'Rent', amount: -1550, currency: 'GBP', cat: 'c_home',
        next: '2026-10-01', freq: 'Monthly', kind: 'out', accountId: 'a_gbp',
        amountChanges: [{ on: '0000-01-01', amount: -1450 }, { on: '2026-11-15', amount: -1550 }],
      },
    ],
    invoices: [],
  };
}

const ok = (r) => {
  assert.equal(r.ok, true, `expected success, got: ${JSON.stringify(r)}`);
  return r.data;
};
const plan = (d) => d.planned.find((p) => p.id === 'p_rent');

/* ---------------- dates ---------------- */

test('a month keeps the day and clamps to the month it lands in', () => {
  assert.equal(stepPlannedDate('2026-01-31', 'Monthly'), '2026-02-28');
  assert.equal(stepPlannedDate('2028-01-31', 'Monthly'), '2028-02-29', 'a leap year keeps the 29th');
  assert.equal(stepPlannedDate('2026-02-28', 'Monthly'), '2026-03-28', 'and does not invent a 31st back');
  assert.equal(stepPlannedDate('2026-01-01', 'Quarterly'), '2026-04-01');
  assert.equal(stepPlannedDate('2028-02-29', 'Yearly'), '2029-02-28');
  assert.equal(stepPlannedDate('2026-01-01', 'Weekly'), '2026-01-08');
  assert.equal(stepPlannedDate('2026-01-01', 'Once'), '2026-01-01', 'a one-off has nothing after it');
});

test('a one-off owes exactly one occurrence, then nothing', () => {
  const one = { ...plan(fixture()), freq: 'Once', next: '2026-10-01' };
  assert.deepEqual(plannedOpen(one, TODAY).map((o) => o.date), ['2026-10-01']);
  assert.equal(plannedNextDue(one, TODAY), '2026-10-01', 'it does not step, so it never moves on its own');
  // Once settled it is closed, so it stops being owed.
  const closed = { ...one, unused: true };
  assert.deepEqual(plannedOpen(closed, TODAY), []);
});

test('settling a one-off closes the plan', () => {
  const d = fixture();
  const one = ok(addPlanned(d, {
    payee: 'Car insurance', amount: -24000, currency: 'GBP', accountId: 'a_gbp',
    kind: 'out', cat: 'c_home', freq: 'Once', next: '2026-11-20',
  }));
  const id = one.planned.find((p) => p.payee === 'Car insurance').id;
  const after = ok(confirmPlanned(one, id, '2026-11-20'));
  const closed = after.planned.find((p) => p.id === id);
  assert.equal(closed.unused, true);
  assert.deepEqual(plannedOpen(closed, new Date(2026, 11, 20)), []);
});

test('an unknown frequency leaves the date alone rather than guessing a period', () => {
  assert.equal(stepPlannedDate('2026-01-01', 'Sometimes'), '2026-01-01');
});

/* ---------------- what is owed ---------------- */

test('every month that has gone past is one open occurrence, oldest first', () => {
  const open = plannedOpen(plan(fixture()), TODAY);
  assert.deepEqual(open.map((o) => o.date), ['2026-10-01', '2026-11-01', '2026-12-01']);
  assert.deepEqual(open.map((o) => o.amount), [-1450, -1450, -1550], 'the raise applies from 15 Nov, not backwards');
  assert.equal(plannedNextDue(plan(fixture()), TODAY), '2027-01-01');
});

test('a changed amount never restates a month already owed', () => {
  const p = plan(fixture());
  assert.equal(amountAt(p, '2026-10-01'), -1450);
  assert.equal(amountAt(p, '2026-11-01'), -1450, 'the change is dated 15 Nov, after the 1st');
  assert.equal(amountAt(p, '2026-12-01'), -1550);
  assert.equal(amountAt(p, '2027-01-01'), -1550);
});

test('editing the amount writes a dated change rather than overwriting the figure', () => {
  const d = ok(editPlanned(fixture(), 'p_rent', { amount: -1600 }, '2026-12-08'));
  const p = plan(d);
  assert.equal(p.amount, -1600);
  assert.deepEqual(p.amountChanges, [
    { on: '0000-01-01', amount: -1450 },
    { on: '2026-11-15', amount: -1550 },
    { on: '2026-12-08', amount: -1600 },
  ]);
  assert.equal(amountAt(p, '2026-10-01'), -1450, 'September and October still owe the old figure');
  assert.equal(amountAt(p, '2026-12-01'), -1550);
});

/* ---------------- confirming ---------------- */

test('confirming posts the money on the day it was due, at that day’s amount', () => {
  const d = ok(confirmPlanned(fixture(), 'p_rent', TODAY));
  const tx = d.transactions[0];
  assert.equal(tx.date, '2026-10-01', 'the due date, not the day the user tapped');
  assert.equal(tx.amount, -1450, 'the figure that occurrence was owed at');
  assert.equal(d.accounts.find((a) => a.id === 'a_gbp').balance, 1000 - 1450);
  assert.equal(plan(d).next, '2026-11-01', 'and the plan moves on by one month');
  assert.deepEqual(plan(d).settled, [{ date: '2026-10-01', status: 'confirmed', amount: -1450 }]);
});

test('confirming three times clears the backlog, one month at a time', () => {
  let d = fixture();
  for (const expected of ['2026-10-01', '2026-11-01', '2026-12-01']) {
    d = ok(confirmPlanned(d, 'p_rent', TODAY));
    assert.equal(d.transactions[0].date, expected, 'newest entry first');
  }
  assert.equal(plannedOpen(plan(d), TODAY).length, 0);
  assert.equal(plan(d).next, '2027-01-01');
  assert.equal(d.transactions.length, 3);
});

test('a plan with no account is refused, and nothing is written', () => {
  const d = fixture();
  d.planned[0].accountId = undefined;
  const r = confirmPlanned(d, 'p_rent', TODAY);
  assert.equal(r.ok, false);
  assert.match(r.error, /account/i);
  assert.equal(d.transactions.length, 0);
});

test('confirming a plan that is not yet due pays it early rather than refusing', () => {
  const d = fixture();
  d.planned[0].next = '2027-01-01';
  const next = ok(confirmPlanned(d, 'p_rent', TODAY));
  assert.equal(next.transactions[0].date, '2027-01-01');
  assert.equal(plan(next).next, '2027-02-01');
});

/* ---------------- dismissing and postponing ---------------- */

test('dismissing one closes the oldest and leaves the rest owed', () => {
  const d = ok(dismissPlanned(fixture(), 'p_rent', TODAY));
  assert.equal(d.transactions.length, 0, 'nothing is recorded');
  assert.equal(plan(d).next, '2026-11-01');
  assert.equal(plannedOpen(plan(d), TODAY).length, 2);
});

test('dismissing all clears the backlog in one go and resumes at the next date', () => {
  const d = ok(dismissPlanned(fixture(), 'p_rent', TODAY, true));
  assert.equal(plannedOpen(plan(d), TODAY).length, 0);
  assert.equal(plan(d).next, '2027-01-01', 'not left in the past');
  assert.equal(plan(d).settled.length, 3);
});

test('postponing folds the oldest month into the next one, keeping its own amount', () => {
  const d = ok(postponePlanned(fixture(), 'p_rent', TODAY));
  const open = plannedOpen(plan(d), TODAY);
  assert.equal(open.length, 2, 'the two remaining dates');
  assert.equal(open[0].date, '2026-11-01');
  assert.equal(open[0].count, 2, 'one payment plus the month moved onto it');
  assert.equal(open[0].amount, -1450 + -1450, 'both months at the figure each was due at');
  assert.equal(plan(d).settled.at(-1).status, 'moved');
  assert.equal(plan(d).settled.at(-1).to, '2026-11-01');
});

/* ---------------- transfers ---------------- */

function transferPlan(d) {
  d.planned.push({
    id: 'p_save', payee: 'Savings top-up', amount: 300, currency: 'GBP', cat: '',
    next: '2026-12-01', freq: 'Monthly', kind: 'transfer', accountId: 'a_gbp', toAccountId: 'a_eur',
  });
  return d;
}

test('confirming a cross-currency transfer moves both legs at the arriving figure the user gave', () => {
  const d = ok(confirmPlanned(transferPlan(fixture()), 'p_save', TODAY, 345.2));
  assert.equal(d.transfers.at(-1).fromAmount, 300);
  assert.equal(d.transfers.at(-1).toAmount, 345.2);
  assert.equal(d.accounts.find((a) => a.id === 'a_gbp').balance, 700);
  assert.equal(d.accounts.find((a) => a.id === 'a_eur').balance, 445.2);
  assert.equal(d.transactions.length, 0, 'a transfer is not spending');
});

test('a cross-currency transfer refuses to guess what arrives', () => {
  const r = confirmPlanned(transferPlan(fixture()), 'p_save', TODAY);
  assert.equal(r.ok, false);
  assert.match(r.error, /arrives/i);
});

test('a same-currency transfer needs no arrival figure', () => {
  const d = transferPlan(fixture());
  d.planned.at(-1).toAccountId = 'a_gbp2';
  const next = ok(confirmPlanned(d, 'p_save', TODAY));
  assert.equal(next.transfers.at(-1).toAmount, 300);
  assert.equal(next.accounts.find((a) => a.id === 'a_gbp2').balance, 500);
});

/* ---------------- the record survives a save ---------------- */

test('kinds, dated changes and settled history round-trip through the store', () => {
  let d = transferPlan(fixture());
  d = ok(confirmPlanned(d, 'p_save', TODAY, 345.2));
  d = ok(dismissPlanned(d, 'p_rent', TODAY, true));
  const back = fromStored(toStored(d));
  const saved = back.planned.find((p) => p.id === 'p_save');
  assert.equal(saved.kind, 'transfer');
  assert.equal(saved.toAccountId, 'a_eur');
  // The arriving figure is kept in the *destination's* currency: a cross-currency
  // transfer moves two amounts and the one that arrived is the fact.
  assert.deepEqual(saved.settled, [
    { date: '2026-12-01', status: 'confirmed', amount: 300, toAmount: 345.2 },
  ]);
  const rent = back.planned.find((p) => p.id === 'p_rent');
  assert.deepEqual(rent.amountChanges, [
    { on: '0000-01-01', amount: -1450 },
    { on: '2026-11-15', amount: -1550 },
  ]);
  assert.equal(rent.settled.length, 3);
});

test('a plan written before any of this loads unchanged', () => {
  const d = fixture();
  d.planned = [{ id: 'p_old', payee: 'Old rent', amount: -900, currency: 'GBP', cat: 'c_home', next: '2026-12-20', freq: 'Monthly' }];
  const back = fromStored(toStored(d)).planned[0];
  assert.equal(back.kind, undefined);
  assert.equal(back.accountId, undefined);
  assert.equal(back.settled, undefined);
  assert.equal(plannedNextDue(back, TODAY), '2026-12-20');
  assert.equal(plannedOpen(back, TODAY).length, 0);
});

test('deleting a plan removes it and nothing else', () => {
  const d = ok(deletePlanned(fixture(), 'p_rent'));
  assert.equal(d.planned.length, 0);
});

test('today is not overdue: an occurrence dated today is the next due one', () => {
  const d = fixture();
  d.planned[0].next = ymd(new Date(2026, 11, 8));
  assert.equal(plannedOpen(plan(d), TODAY).length, 0);
  assert.equal(plannedNextDue(plan(d), TODAY), '2026-12-08');
});

test('a new plan takes its direction from the kind it was given', () => {
  const d = ok(addPlanned(fixture(), {
    payee: 'Savings', amount: 300, currency: 'GBP', cat: '', next: '2026-12-20',
    freq: 'Monthly', kind: 'transfer', accountId: 'a_gbp', toAccountId: 'a_gbp2',
  }));
  const added = d.planned.find((p) => p.payee === 'Savings');
  assert.equal(added.kind, 'transfer');
  assert.equal(added.amount, 300);
  assert.equal(added.cat, '', 'a transfer carries no category');
});

test('the baseline entry is not a change, and the hero can name the figure it replaced', () => {
  const d = fixture();
  const rent = d.planned.find((p) => p.id === 'p_rent');
  // A first change writes the old figure down, dated from the beginning, so a
  // month older than the change still reads at the amount it was due at.
  assert.deepEqual(amountChangesSince(rent), [{ on: '2026-11-15', amount: -1550 }]);
  assert.equal(previousAmount(rent), -1450);
  // A plan nobody has edited has neither.
  const untouched = { ...rent, amountChanges: undefined };
  assert.deepEqual(amountChangesSince(untouched), []);
  assert.equal(previousAmount(untouched), undefined);
});

test('the streak card is told which plan comes first, and when', () => {
  const d = fixture();
  const soon = ok(addPlanned(d, {
    payee: 'Gym', amount: -2499, currency: 'GBP', accountId: 'a_gbp', kind: 'out',
    cat: 'c_home', freq: 'Monthly', next: '2026-11-10',
  }));
  const later = ok(addPlanned(soon, {
    payee: 'Insurance', amount: -9900, currency: 'GBP', accountId: 'a_gbp', kind: 'out',
    cat: 'c_home', freq: 'Yearly', next: '2027-02-01',
  }));
  const next = nextPlan(later.planned, TODAY);
  assert.equal(next.plan.payee, 'Gym');
  assert.equal(next.due, '2026-12-10');
  // A settled one-off owes nothing, so it is never the next plan.
  const one = ok(addPlanned(later, {
    payee: 'Car insurance', amount: -24000, currency: 'GBP', accountId: 'a_gbp', kind: 'out',
    cat: 'c_home', freq: 'Once', next: '2026-11-01',
  }));
  const id = one.planned.find((p) => p.payee === 'Car insurance').id;
  assert.equal(nextPlan(one.planned, TODAY).plan.payee, 'Car insurance');
  const closed = ok(confirmPlanned(one, id, '2026-11-01'));
  assert.equal(nextPlan(closed.planned, TODAY).plan.payee, 'Gym');
});

test('no plan at all says so rather than inventing one', () => {
  assert.equal(nextPlan([], TODAY), undefined);
});
