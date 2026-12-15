/* Allfold — dataset mutation tests.

   Phase 3 is "real data entry": the user adds, edits and deletes their own
   wallets, accounts, holdings, transactions and categories.

   The rule these pin down is the one that is easiest to get wrong and worst to
   miss: **an account balance is a stored running total, not a figure derived
   from its transactions.** So editing or deleting a transaction has to undo the
   old amount and apply the new one. Recompute the balance from scratch instead,
   or apply a delta of the wrong sign, and the money silently drifts — the screen
   still renders, the number is just wrong. That is the failure this file exists
   to catch.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  addAccount, addAccountWithWallet, addCategory, addHolding, addInvoice, addPlanned, addTransaction, addTransfer, addWallet,
  createPie, deleteAccount, deleteCategory, deleteCurrency, deleteHolding, deleteInvoice, deletePlanned, deleteTransaction, deleteTransfer, deleteWallet,
  editInvoice, editPlanned, editTrade, deleteTrade, editTransaction, editTransfer, recordTrade, restoreCategory, purgeCategory, pauseBudget, resumeBudget, setBudget, setPieTargets, setTransferToAmount, settleInvoice, updateAccount,
  updateCategory, updateHolding, updateWallet,
  postDueInterest,
  importTransactions,
  redeemTerm, rolloverTermInto, withdrawTerm,
  shareGoal, editGoal, joinGoal, ensureGoalInvite,
} from '../src/logic/mutate.ts';
import {
  DATA_KEY,
  fromStored,
  loadData,
  parseStored,
  saveData,
  starterData,
  toStored,
  withContext,
} from '../src/logic/store.ts';
import { demoData } from '../src/data/demo.ts';
import { SEED_GBP_PER_UNIT } from '../src/logic/rates.ts';
import { countedHoldings, fxBetween, netWorth, portfolioValue, totalsByCurrency } from '../src/logic/finance.ts';
import { memoryStore } from '../src/logic/storage.ts';

/* ---------------- a small, exact fixture ---------------- */

function fixture() {
  const wallets = [
    { id: 'w_a', name: 'Everyday', emoji: '💳', tint: '#2f6bff', note: '', currency: 'GBP' },
    { id: 'w_b', name: 'Savings', emoji: '🏦', tint: '#12a150', note: '', currency: 'GBP' },
    { id: 'w_usd', name: 'Dollars', emoji: '🏛️', tint: '#12a150', note: '', currency: 'USD' },
    { id: 'w_inv', name: 'Investments', emoji: '📈', tint: '#00c805', note: '', investment: true, currency: 'GBP' },
  ];
  const accounts = [
    { id: 'a_gbp', walletId: 'w_a', name: 'Current', emoji: '🏦', type: 'Bank', currency: 'GBP', balance: 100 },
    { id: 'a_gbp2', walletId: 'w_a', name: 'Second current', emoji: '🏦', type: 'Bank', currency: 'GBP', balance: 0 },
    { id: 'a_usd', walletId: 'w_usd', name: 'Dollars', emoji: '💵', type: 'Bank', currency: 'USD', balance: 50 },
    { id: 'a_inv', walletId: 'w_inv', name: 'Stocks', emoji: '📈', type: 'Investment', currency: 'GBP', balance: 0 },
  ];
  const categories = [
    { id: 'c_food', name: 'Food', emoji: '🍽️', color: '#f5a524' },
    { id: 'c_pay', name: 'Salary', emoji: '💷', color: '#12a150' },
  ];
  const transactions = [
    { id: 't_1', accountId: 'a_gbp', date: '2026-01-02', amount: -10, cat: 'c_food', payee: 'Cafe' },
    { id: 't_2', accountId: 'a_gbp', date: '2026-01-05', amount: -4.5, cat: 'c_food', payee: 'Bakery' },
  ];
  const holdings = [
    { id: 'h_1', accountId: 'a_inv', type: 'Stock', symbol: 'AAPL', name: 'Apple', qty: 2, avg: 100, price: 120, currency: 'GBP' },
  ];
  return { wallets, accounts, categories, transactions, holdings, transfers: [], trades: [], budgets: [], planned: [], invoices: [] };
}

const bal = (d, id) => d.accounts.find((a) => a.id === id).balance;

/** Unwrap an ok result, failing loudly on a refusal. */
function ok(r) {
  assert.equal(r.ok, true, `expected success, got: ${JSON.stringify(r)}`);
  return r;
}

/* ---------------- add: the balance moves ---------------- */

test('adding an expense moves the balance down by exactly the amount', () => {
  const d = fixture();
  const next = ok(addTransaction(d, { accountId: 'a_gbp', date: '2026-01-06', amount: -12.34, cat: 'c_food', payee: 'Tesco' })).data;
  assert.equal(bal(next, 'a_gbp'), 87.66);
});

test('adding income moves the balance up', () => {
  const d = fixture();
  const next = ok(addTransaction(d, { accountId: 'a_gbp', date: '2026-01-06', amount: 250, cat: 'c_pay', payee: 'Work' })).data;
  assert.equal(bal(next, 'a_gbp'), 350);
});

test('a transaction against an unknown account is refused, not silently dropped', () => {
  const d = fixture();
  const r = addTransaction(d, { accountId: 'a_nope', date: '2026-01-06', amount: -1, cat: 'c_food', payee: 'x' });
  assert.equal(r.ok, false);
  // The original is untouched, so a refused write cannot half-apply.
  assert.equal(bal(d, 'a_gbp'), 100);
  assert.equal(d.transactions.length, 2);
});

/* ---------------- edit: undo the old, apply the new ---------------- */

test('editing an amount applies the difference, not the new amount again', () => {
  const d = fixture();
  // The balance is a running total that already reflects t_1 (-10). Editing it
  // to -25 reverses the old amount (100 -> 110) and then applies the new one
  // (110 -> 85). Applying the new amount *without* reversing the old would give
  // 75, and applying it twice would give 60; 85 is the only correct figure.
  const next = ok(editTransaction(d, 't_1', { amount: -25 })).data;
  assert.equal(bal(next, 'a_gbp'), 85);
  assert.equal(next.transactions.find((t) => t.id === 't_1').amount, -25);
});

test('editing an expense into income moves the balance the other way', () => {
  const d = fixture();
  // t_2 was -4.5; flipping it to +4.5 must add 9 back, giving 109.
  const next = ok(editTransaction(d, 't_2', { amount: 4.5 })).data;
  assert.equal(bal(next, 'a_gbp'), 109);
});

test('editing the amount to the same value changes nothing', () => {
  const d = fixture();
  const next = ok(editTransaction(d, 't_1', { amount: -10 })).data;
  assert.equal(bal(next, 'a_gbp'), 100);
});

test('editing a non-amount field leaves the balance alone', () => {
  const d = fixture();
  const next = ok(editTransaction(d, 't_1', { payee: 'Pret', cat: 'c_pay' })).data;
  assert.equal(bal(next, 'a_gbp'), 100);
  assert.equal(next.transactions.find((t) => t.id === 't_1').payee, 'Pret');
});

test('moving a transaction to another account in the same currency moves the money', () => {
  const d = fixture();
  // A second GBP account, so the move stays inside one ledger.
  d.accounts.push({ id: 'a_gbp2', walletId: 'w_a', name: 'Second', emoji: '🏦', type: 'Bank', currency: 'GBP', balance: 30 });
  const next = ok(editTransaction(d, 't_1', { accountId: 'a_gbp2' })).data;
  // -10 leaves the first GBP account (back to 110) and lands on the second (30 - 10 = 20).
  assert.equal(bal(next, 'a_gbp'), 110);
  assert.equal(bal(next, 'a_gbp2'), 20);
});

test('moving a transaction to another account in the same currency and changing its amount does both', () => {
  const d = fixture();
  d.accounts.push({ id: 'a_gbp2', walletId: 'w_a', name: 'Second', emoji: '🏦', type: 'Bank', currency: 'GBP', balance: 30 });
  const next = ok(editTransaction(d, 't_1', { accountId: 'a_gbp2', amount: -3 })).data;
  assert.equal(bal(next, 'a_gbp'), 110);   // the old -10 reversed
  assert.equal(bal(next, 'a_gbp2'), 27);   // the new -3 applied
});

test('moving a transaction to an account in another currency is refused', () => {
  const d = fixture();
  const r = editTransaction(d, 't_1', { accountId: 'a_usd' });
  assert.equal(r.ok, false);
  // Nothing moved: both balances are untouched.
  assert.equal(bal(r.ok ? r.data : d, 'a_gbp'), 100);
  assert.equal(bal(r.ok ? r.data : d, 'a_usd'), 50);
});

test('changing the amount without changing the account is still allowed', () => {
  const d = fixture();
  const next = ok(editTransaction(d, 't_1', { amount: -25 })).data;
  assert.equal(bal(next, 'a_gbp'), 85);
});

test('editing a transaction that does not exist is refused', () => {
  const d = fixture();
  assert.equal(editTransaction(d, 't_nope', { amount: -1 }).ok, false);
});

/* ---------------- delete: reverse exactly ---------------- */

test('deleting an expense puts the money back', () => {
  const d = fixture();
  const next = ok(deleteTransaction(d, 't_1')).data;
  assert.equal(bal(next, 'a_gbp'), 110);
  assert.equal(next.transactions.length, 1);
});

test('deleting income takes the money back out', () => {
  const d = fixture();
  const withIncome = ok(addTransaction(d, { accountId: 'a_gbp', date: '2026-01-07', amount: 30, cat: 'c_pay', payee: 'Refund' })).data;
  const next = ok(deleteTransaction(withIncome, withIncome.transactions[0].id)).data;
  assert.equal(bal(next, 'a_gbp'), 100);
});

test('adding then deleting the same transaction leaves the balance exactly where it was', () => {
  const d = fixture();
  // The round-trip that a sign error breaks: add -7, delete it, expect the
  // original 100 back — not 93 and not 107.
  const added = ok(addTransaction(d, { accountId: 'a_gbp', date: '2026-01-08', amount: -7, cat: 'c_food', payee: 'Kiosk' })).data;
  assert.equal(bal(added, 'a_gbp'), 93);
  const removed = ok(deleteTransaction(added, added.transactions[0].id)).data;
  assert.equal(bal(removed, 'a_gbp'), 100);
});

test('a hundred add/delete cycles do not drift the balance', () => {
  // 0.10 is the classic value that will not round-trip through a float. If the
  // balance were rebuilt from decimals rather than adjusted by delta, this is
  // where the missing penny would show up.
  let d = fixture();
  for (let i = 0; i < 100; i++) {
    const added = ok(addTransaction(d, { accountId: 'a_gbp', date: '2026-01-09', amount: -0.1, cat: 'c_food', payee: 'x' })).data;
    d = ok(deleteTransaction(added, added.transactions[0].id)).data;
  }
  assert.equal(bal(d, 'a_gbp'), 100);
});

/* ---------------- accounts ---------------- */

test('adding an account puts it in the wallet and starts it at zero', () => {
  const d = fixture();
  const next = ok(addAccount(d, { walletId: 'w_a', name: 'Monzo', emoji: '💳', type: 'Bank', currency: 'GBP' })).data;
  assert.equal(next.accounts.length, 5);
  const made = next.accounts.find((a) => a.name === 'Monzo');
  assert.equal(made.balance, 0);
  assert.equal(made.walletId, 'w_a');
});

test('an account with an unknown currency is refused', () => {
  const d = fixture();
  assert.equal(addAccount(d, { walletId: 'w_a', name: 'X', emoji: '💳', type: 'Bank', currency: 'NOTACURRENCY' }).ok, false);
});

test('an account in a wallet that does not exist is refused', () => {
  const d = fixture();
  assert.equal(addAccount(d, { walletId: 'w_nope', name: 'X', emoji: '💳', type: 'Bank', currency: 'GBP' }).ok, false);
});

/* ---------------- accounts in a currency with no wallet yet ---------------- */

test('an account in a currency with no wallet creates the wallet it needs', () => {
  const d = fixture();
  const next = ok(addAccountWithWallet(d, { name: 'Emirates', emoji: '🏦', type: 'Bank', currency: 'AED' })).data;
  const made = next.accounts.find((a) => a.name === 'Emirates');
  const wallet = next.wallets.find((w) => w.id === made.walletId);
  assert.equal(wallet.currency, 'AED');
  assert.equal(made.currency, 'AED');
  assert.equal(made.balance, 0);
});

test('an account reuses an existing wallet in its currency rather than making another', () => {
  const d = fixture();
  const next = ok(addAccountWithWallet(d, { name: 'Second GBP', emoji: '🏦', type: 'Bank', currency: 'GBP' })).data;
  assert.equal(next.wallets.length, d.wallets.length);
  assert.equal(next.accounts.find((a) => a.name === 'Second GBP').walletId, 'w_a');
});

test('an explicit wallet of the wrong currency is refused, not honoured', () => {
  const d = fixture();
  const r = addAccountWithWallet(d, { walletId: 'w_a', name: 'Emirates', emoji: '🏦', type: 'Bank', currency: 'AED' });
  assert.equal(r.ok, false);
});

test('an account with no wallet and an unknown currency is refused', () => {
  const d = fixture();
  assert.equal(addAccountWithWallet(d, { name: 'X', emoji: '🏦', type: 'Bank', currency: 'NOTACURRENCY' }).ok, false);
});

test('an account with no name is refused even when a wallet would be created', () => {
  const d = fixture();
  const r = addAccountWithWallet(d, { name: '  ', emoji: '🏦', type: 'Bank', currency: 'AED' });
  assert.equal(r.ok, false);
  assert.equal(d.wallets.some((w) => w.currency === 'AED'), false);
});

test('updating an account changes its fields but never its balance by accident', () => {
  const d = fixture();
  const next = ok(updateAccount(d, 'a_gbp', { name: 'Main current', emoji: '🏛️' })).data;
  assert.equal(next.accounts.find((a) => a.id === 'a_gbp').name, 'Main current');
  assert.equal(bal(next, 'a_gbp'), 100);
});

test('deleting an account removes its transactions and holdings with it', () => {
  const d = fixture();
  const next = ok(deleteAccount(d, 'a_inv')).data;
  assert.equal(next.accounts.find((a) => a.id === 'a_inv'), undefined);
  // h_1 belonged to a_inv; leaving it would be a holding with no account.
  assert.equal(next.holdings.length, 0);
});

test('deleting an account takes its transactions out of the ledger too', () => {
  const d = fixture();
  const next = ok(deleteAccount(d, 'a_gbp')).data;
  assert.equal(next.transactions.length, 0);
});

test('deleting a currency takes its accounts, transactions, holdings and trades', () => {
  const d = fixture();
  const next = ok(deleteCurrency(d, 'GBP')).data;
  assert.equal(next.accounts.some((a) => a.currency === 'GBP'), false);
  assert.equal(next.holdings.length, 0);
  assert.equal(next.trades.length, 0);
  assert.equal(next.transactions.length, 0);
  // The wallets that only held GBP go with it; the others stay.
  assert.equal(next.wallets.some((w) => w.currency === 'GBP'), false);
  assert.ok(next.wallets.length > 0);
});

test('deleting a currency leaves every other currency untouched', () => {
  const d = fixture();
  const before = d.accounts.filter((a) => a.currency !== 'GBP').length;
  const next = ok(deleteCurrency(d, 'GBP')).data;
  assert.equal(next.accounts.length, before);
});

test('deleting a currency nothing is filed in is refused, not a silent no-op', () => {
  const d = fixture();
  const r = deleteCurrency(d, 'JPY');
  assert.equal(r.ok, false);
});

/* ---------------- wallets ---------------- */

test('adding a wallet adds it, with its currency', () => {
  const d = fixture();
  const next = ok(addWallet(d, { name: 'Travel', emoji: '✈️', tint: '#7b5cff', currency: 'EUR' })).data;
  assert.equal(next.wallets.length, 5);
  assert.equal(next.wallets.at(-1).currency, 'EUR');
});

test('a wallet cannot be added without a currency', () => {
  const d = fixture();
  const r = addWallet(d, { name: 'Travel', emoji: '✈️', tint: '#7b5cff' });
  assert.equal(r.ok, false);
  assert.match(r.ok === false ? r.error : '', /currency/i);
});

test('a wallet still holding accounts is not deleted', () => {
  const d = fixture();
  const r = deleteWallet(d, 'w_a');
  // Deleting a group must not silently delete the money inside it. The caller
  // is told why so the screen can say what to do first.
  assert.equal(r.ok, false);
  assert.match(r.ok === false ? r.error : '', /account/i);
});

test('an empty wallet is deleted', () => {
  const d = fixture();
  const emptied = ok(deleteAccount(d, 'a_gbp')).data;
  const emptied2 = ok(deleteAccount(emptied, 'a_gbp2')).data;
  const r = deleteWallet(emptied2, 'w_a');
  assert.equal(r.ok, true);
  assert.equal(r.ok === true ? r.data.wallets.find((w) => w.id === 'w_a') : null, undefined);
});

test('a wallet can be changed to a currency its accounts are already in', () => {
  const d = fixture();
  // w_b holds nothing, so changing its currency is uncontested.
  const next = ok(updateWallet(d, 'w_b', { currency: 'EUR' })).data;
  assert.equal(next.wallets.find((w) => w.id === 'w_b').currency, 'EUR');
});

test('a wallet cannot be changed to a currency its accounts are not in', () => {
  const d = fixture();
  // w_a holds GBP accounts, so moving it to EUR would strand them.
  const r = updateWallet(d, 'w_a', { currency: 'EUR' });
  assert.equal(r.ok, false);
  assert.match(r.ok === false ? r.error : '', /another currency/);
});

test('a wallet cannot be changed to an unknown currency', () => {
  const d = fixture();
  const r = updateWallet(d, 'w_b', { currency: 'XXX' });
  assert.equal(r.ok, false);
});

test('an account cannot be added to a wallet in another currency', () => {
  const d = fixture();
  const r = addAccount(d, { walletId: 'w_b', name: 'Dollars', emoji: '💵', type: 'Bank', currency: 'USD' });
  assert.equal(r.ok, false);
  assert.match(r.ok === false ? r.error : '', /only GBP/);
});

/* ---------------- the investment-wallet carve-out ---------------- */

test('an account in another currency IS accepted by an investment wallet', () => {
  // The carve-out: a plain wallet holds one currency, an investment wallet may
  // hold several — a broker funds a US position and a euro fund from separate
  // balances. w_inv is the investment wallet and is GBP; a USD account belongs.
  const d = fixture();
  const next = ok(addAccount(d, { walletId: 'w_inv', name: 'US Brokerage', emoji: '🏛️', type: 'Investment', currency: 'USD' })).data;
  const made = next.accounts.find((a) => a.name === 'US Brokerage');
  assert.equal(made.currency, 'USD');
  assert.equal(made.walletId, 'w_inv');
  // And the wallet still reports in its own currency; nothing was renamed.
  assert.equal(next.wallets.find((w) => w.id === 'w_inv').currency, 'GBP');
});

test('a plain wallet still refuses a second currency after the carve-out', () => {
  // The carve-out must not have opened the rule for everyone: w_a is not an
  // investment wallet, so its single-currency rule stands.
  const d = fixture();
  assert.equal(addAccount(d, { walletId: 'w_a', name: 'Dollars', emoji: '💵', type: 'Bank', currency: 'USD' }).ok, false);
});

test('an investment wallet can move a holding into it from another currency', () => {
  // Moving an existing account into the investment wallet is the other half of
  // the carve-out — the same rule read through `updateAccount`.
  const d = fixture();
  const next = ok(updateAccount(d, 'a_usd', { walletId: 'w_inv' })).data;
  assert.equal(next.accounts.find((a) => a.id === 'a_usd').walletId, 'w_inv');
});

test('an investment wallet\'s reporting currency can change under its accounts', () => {
  // A plain wallet cannot change to a currency its accounts are not in, because
  // that would strand them. An investment wallet's currency is only what it
  // *reports* in — every figure is converted from each account's own currency —
  // so moving it strands nothing and is allowed.
  const d = fixture();
  const withUsd = ok(addAccount(d, { walletId: 'w_inv', name: 'US Brokerage', emoji: '🏛️', type: 'Investment', currency: 'USD' })).data;
  const next = ok(updateWallet(withUsd, 'w_inv', { currency: 'USD' })).data;
  assert.equal(next.wallets.find((w) => w.id === 'w_inv').currency, 'USD');
});

test('a plain wallet still refuses a currency change that would strand an account', () => {
  const d = fixture();
  assert.equal(updateWallet(d, 'w_a', { currency: 'EUR' }).ok, false);
});

test('an account in the wallet\'s currency is accepted', () => {
  const d = fixture();
  const next = ok(addAccount(d, { walletId: 'w_b', name: 'Rainy day', emoji: '🏦', type: 'Savings', currency: 'GBP' })).data;
  assert.equal(next.accounts.length, 5);
});

test('an account cannot be moved into a wallet in another currency', () => {
  const d = fixture();
  const r = updateAccount(d, 'a_gbp', { walletId: 'w_usd' });
  assert.equal(r.ok, false);
  assert.match(r.ok === false ? r.error : '', /only USD/);
});

/* ---------------- holdings ---------------- */

test('adding a holding puts it in the account', () => {
  const d = fixture();
  const next = ok(addHolding(d, { accountId: 'a_inv', type: 'ETF', symbol: 'VUSA', name: 'Vanguard S&P 500', qty: 3, avg: 60, price: 72, currency: 'GBP' })).data;
  assert.equal(next.holdings.length, 2);
  assert.equal(next.holdings.find((h) => h.symbol === 'VUSA').qty, 3);
});

test('a holding with a zero or negative quantity is refused', () => {
  const d = fixture();
  assert.equal(addHolding(d, { accountId: 'a_inv', type: 'Stock', symbol: 'X', name: 'X', qty: 0, avg: 1, price: 1, currency: 'GBP' }).ok, false);
});

test('a holding in a non-investment account is refused', () => {
  const d = fixture();
  // a_gbp is a Bank account; a position belongs in an Investment account.
  assert.equal(addHolding(d, { accountId: 'a_gbp', type: 'Stock', symbol: 'X', name: 'X', qty: 1, avg: 1, price: 1, currency: 'GBP' }).ok, false);
});

test('updating a holding changes the price without touching the quantity', () => {
  const d = fixture();
  const next = ok(updateHolding(d, 'h_1', { price: 150 })).data;
  const h = next.holdings.find((x) => x.id === 'h_1');
  assert.equal(h.price, 150);
  assert.equal(h.qty, 2);
});

test('deleting a holding removes it', () => {
  const d = fixture();
  const next = ok(deleteHolding(d, 'h_1')).data;
  assert.equal(next.holdings.length, 0);
});

/* ---------------- trades ---------------- */

test('a buy adds to a position, re-averages the cost, and takes cash', () => {
  const d = fixture();
  // Buy 2 more at 140. The cost basis becomes the weighted average of 2@100 and
  // 2@140 = 120, and the cash falls by 280 plus the 1.50 commission.
  const next = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-01', side: 'Buy',
    qty: 2, price: 140, fee: 1.5,
  })).data;
  const h = next.holdings.find((x) => x.id === 'h_1');
  assert.equal(h.qty, 4);
  assert.equal(h.avg, 120);
  assert.equal(bal(next, 'a_inv'), -281.5);
  assert.equal(next.trades.length, 1);
  assert.equal(next.trades[0].cash, -281.5);
});

test('a buy of a new instrument opens a position', () => {
  const d = fixture();
  const next = ok(recordTrade(d, {
    accountId: 'a_inv', date: '2026-02-01', side: 'Buy', qty: 3, price: 50,
    instrument: { type: 'ETF', symbol: 'vusa', name: 'Vanguard S&P 500', currency: 'GBP' },
  })).data;
  assert.equal(next.holdings.length, 2);
  const opened = next.holdings.find((h) => h.symbol === 'VUSA');
  assert.equal(opened.qty, 3);
  assert.equal(opened.avg, 50);
  assert.equal(opened.price, 50);
  assert.equal(bal(next, 'a_inv'), -150);
});

test('a partial sell reduces the quantity, keeps the average, and adds cash', () => {
  const d = fixture();
  const next = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-02', side: 'Sell', qty: 1, price: 150, fee: 1,
  })).data;
  const h = next.holdings.find((x) => x.id === 'h_1');
  assert.equal(h.qty, 1);
  assert.equal(h.avg, 100, 'a sale does not move the average cost');
  assert.equal(bal(next, 'a_inv'), 149, 'proceeds less the commission');
  // Realised: (150 - 100) * 1 unit - 1 commission.
  assert.equal(next.trades[0].realised, 49);
});

test('selling everything removes the position but keeps the trade history', () => {
  const d = fixture();
  const next = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-02', side: 'Sell', qty: 2, price: 150,
  })).data;
  assert.equal(next.holdings.length, 0, 'a zero-unit position is not a position');
  assert.equal(next.trades.length, 1, 'the sale is still recorded');
  assert.equal(bal(next, 'a_inv'), 300);
});

test('the FX conversion fee is charged on top of the commission and recorded apart', () => {
  const d = fixture();
  // A USD instrument in a GBP account. 2 x 100 USD at 0.8 = 160 GBP converted;
  // commission 1.50 and an FX fee of 0.24 (0.15% of 160).
  const next = ok(recordTrade(d, {
    accountId: 'a_inv', date: '2026-02-01', side: 'Buy', qty: 2, price: 100,
    fee: 1.5, fxFee: 0.24, fxRate: 0.8,
    instrument: { type: 'Stock', symbol: 'AAPL', name: 'Apple', currency: 'USD' },
  })).data;
  assert.equal(next.trades[0].cash, -161.74, 'converted cost plus both charges');
  assert.equal(next.trades[0].fee, 1.5, 'commission recorded on its own');
  assert.equal(next.trades[0].fxFee, 0.24, 'the FX fee is a separate charge, not folded in');
});

test('a trade with no FX fee omits the field rather than storing a zero', () => {
  const d = fixture();
  const next = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-01', side: 'Buy', qty: 1, price: 10,
  })).data;
  assert.equal(next.trades[0].fxFee, undefined);
});

test('a sell takes the FX fee off the proceeds and the realised gain', () => {
  const d = fixture();
  const next = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-02', side: 'Sell', qty: 1, price: 150,
    fee: 1, fxFee: 0.5,
  })).data;
  assert.equal(bal(next, 'a_inv'), 148.5, 'proceeds less both charges');
  // (150 - 100) * 1 - 1.5 in charges.
  assert.equal(next.trades[0].realised, 48.5);
});

test('a negative FX fee is refused', () => {
  const d = fixture();
  assert.equal(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-01', side: 'Buy', qty: 1, price: 10,
    fxFee: -1,
  }).ok, false);
});

test('a sell cannot exceed what is held', () => {
  const d = fixture();
  const r = recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-02', side: 'Sell', qty: 5, price: 150,
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /only hold 2/);
});

test('a trade in a non-investment account is refused', () => {
  const d = fixture();
  const r = recordTrade(d, {
    accountId: 'a_gbp', date: '2026-02-01', side: 'Buy', qty: 1, price: 10,
    instrument: { type: 'Stock', symbol: 'X', name: 'X', currency: 'GBP' },
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /investment account/i);
});

test('a trade with no quantity or price is refused', () => {
  const d = fixture();
  assert.equal(recordTrade(d, { accountId: 'a_inv', date: '2026-02-01', side: 'Buy', qty: 0, price: 10, instrument: { type: 'Stock', symbol: 'X', name: 'X', currency: 'GBP' } }).ok, false);
  assert.equal(recordTrade(d, { accountId: 'a_inv', date: '2026-02-01', side: 'Buy', qty: 1, price: -1, instrument: { type: 'Stock', symbol: 'X', name: 'X', currency: 'GBP' } }).ok, false);
});

test('a cross-currency buy takes cash in the account currency', () => {
  const d = fixture();
  // A USD stock in a GBP account, at the seed rate of 0.74 GBP per dollar. The
  // cash leaves in sterling, so the account's balance is the sterling cost.
  const next = ok(recordTrade(d, {
    accountId: 'a_inv', date: '2026-02-01', side: 'Buy', qty: 10, price: 20,
    fxRate: SEED_GBP_PER_UNIT.USD,
    instrument: { type: 'Stock', symbol: 'MSFT', name: 'Microsoft', currency: 'USD' },
  })).data;
  assert.equal(bal(next, 'a_inv'), -(10 * 20 * SEED_GBP_PER_UNIT.USD));
  const h = next.holdings.find((x) => x.symbol === 'MSFT');
  assert.equal(h.currency, 'USD', 'the position keeps the instrument currency');
  assert.equal(next.trades[0].currency, 'USD');
  assert.equal(next.trades[0].fxRate, SEED_GBP_PER_UNIT.USD);
});

test('a trade survives a save and load round-trip', () => {
  const d = fixture();
  const traded = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-01', side: 'Buy', qty: 1, price: 130,
  })).data;
  const back = fromStored(toStored(traded));
  assert.equal(back.trades.length, 1);
  assert.equal(back.trades[0].qty, 1);
  assert.equal(back.trades[0].price, 130);
  assert.equal(back.trades[0].cash, -130);
  assert.equal(back.holdings.find((h) => h.id === 'h_1').qty, 3);
});

test('deleting a holding takes its trades with it', () => {
  const d = fixture();
  const traded = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-01', side: 'Buy', qty: 1, price: 130,
  })).data;
  const next = ok(deleteHolding(traded, 'h_1')).data;
  assert.equal(next.holdings.length, 0);
  assert.equal(next.trades.length, 0);
});

/* ---- editing and removing a recorded trade ---- */

test('editing a buy moves the cash by the difference and re-averages the position', () => {
  const d = fixture();
  // A trade that bought 2 at 100 (cash -200), corrected to 2 at 130 (cash -260).
  const traded = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-01', side: 'Buy', qty: 2, price: 100,
  })).data;
  assert.equal(bal(traded, 'a_inv'), -200);
  const id = traded.trades[0].id;
  const next = ok(editTrade(traded, id, { price: 130 })).data;
  assert.equal(bal(next, 'a_inv'), -260, 'only the 60 difference moves');
  const h = next.holdings.find((x) => x.id === 'h_1');
  // 2 pre-existing @100 plus 2 @130 = 4 @ 115.
  assert.equal(h.qty, 4);
  assert.equal(h.avg, 115);
  assert.equal(next.trades[0].cash, -260);
});

test('editing a quantity rebuilds the position from the trades', () => {
  const d = fixture();
  const traded = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-01', side: 'Buy', qty: 2, price: 100,
  })).data;
  const id = traded.trades[0].id;
  const next = ok(editTrade(traded, id, { qty: 4 })).data;
  const h = next.holdings.find((x) => x.id === 'h_1');
  assert.equal(h.qty, 6, '2 held before plus 4 bought');
  assert.equal(h.avg, (200 + 400) / 6);
  assert.equal(bal(next, 'a_inv'), -400);
});

test('editing a sell recomputes its realised gain', () => {
  const d = fixture();
  const traded = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-02', side: 'Sell', qty: 1, price: 150, fee: 1,
  })).data;
  assert.equal(traded.trades[0].realised, 49);
  const id = traded.trades[0].id;
  const next = ok(editTrade(traded, id, { price: 160 })).data;
  // (160 - 100) * 1 - 1 commission.
  assert.equal(next.trades[0].realised, 59);
  assert.equal(bal(next, 'a_inv'), 159);
});

test('an edited sell cannot exceed what was held before it', () => {
  const d = fixture();
  // h_1 holds 2. Sell 1 (the position is now 1), then edit that same sale.
  const traded = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-02', side: 'Sell', qty: 1, price: 150,
  })).data;
  const id = traded.trades[0].id;
  // 2 were held *before* the sale, so raising it to 2 is allowed...
  assert.equal(editTrade(traded, id, { qty: 2 }).ok, true);
  // ...but 3 is not, and the ceiling is the pre-sale figure, not the current one.
  const r = editTrade(traded, id, { qty: 3 });
  assert.equal(r.ok, false);
  assert.match(r.error, /only hold 2/);
});

test('editing a trade to the other side moves the cash the other way', () => {
  const d = fixture();
  const traded = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-01', side: 'Buy', qty: 1, price: 100,
  })).data;
  assert.equal(bal(traded, 'a_inv'), -100);
  const id = traded.trades[0].id;
  const next = ok(editTrade(traded, id, { side: 'Sell' })).data;
  assert.equal(next.trades[0].side, 'Sell');
  assert.equal(next.trades[0].cash, 100);
  assert.equal(bal(next, 'a_inv'), 100, 'the buy is reversed and the sale applied');
});

test('an edit that clears the FX fee removes the field', () => {
  const d = fixture();
  const traded = ok(recordTrade(d, {
    accountId: 'a_inv', date: '2026-02-01', side: 'Buy', qty: 2, price: 100,
    fxFee: 0.24, fxRate: 0.8,
    instrument: { type: 'Stock', symbol: 'AAPL', name: 'Apple', currency: 'USD' },
  })).data;
  const id = traded.trades[0].id;
  const next = ok(editTrade(traded, id, { fxFee: null })).data;
  assert.equal(next.trades[0].fxFee, undefined, 'cleared, not stored as zero');
});

test('editing a trade to a bad quantity is refused and changes nothing', () => {
  const d = fixture();
  const traded = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-01', side: 'Buy', qty: 1, price: 100,
  })).data;
  const id = traded.trades[0].id;
  const r = editTrade(traded, id, { qty: 0 });
  assert.equal(r.ok, false);
  assert.match(r.error, /quantity/i);
  assert.equal(bal(traded, 'a_inv'), -100, 'the fixture is untouched');
});

test('deleting a trade gives the cash back and rebuilds the position', () => {
  const d = fixture();
  const traded = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-01', side: 'Buy', qty: 2, price: 130,
  })).data;
  assert.equal(bal(traded, 'a_inv'), -260);
  const id = traded.trades[0].id;
  const next = ok(deleteTrade(traded, id)).data;
  assert.equal(next.trades.length, 0);
  assert.equal(bal(next, 'a_inv'), 0, 'the cash the buy took is returned');
  const h = next.holdings.find((x) => x.id === 'h_1');
  assert.equal(h.qty, 2, 'back to the position the trades no longer explain');
  assert.equal(h.avg, 100);
});

test('deleting a sale restores the units it took', () => {
  const d = fixture();
  const traded = ok(recordTrade(d, {
    accountId: 'a_inv', holdingId: 'h_1', date: '2026-02-02', side: 'Sell', qty: 1, price: 150,
  })).data;
  assert.equal(traded.holdings[0].qty, 1);
  const id = traded.trades[0].id;
  const next = ok(deleteTrade(traded, id)).data;
  assert.equal(next.trades.length, 0);
  const h = next.holdings.find((x) => x.id === 'h_1');
  assert.equal(h.qty, 2, 'the sold unit is back');
  assert.equal(h.avg, 100);
  assert.equal(bal(next, 'a_inv'), 0, 'the proceeds are taken back');
});

/* ---------------- categories ---------------- */

test('adding a category adds it', () => {
  const d = fixture();
  const next = ok(addCategory(d, { name: 'Coffee', emoji: '☕', color: '#8b5e3c' })).data;
  assert.equal(next.categories.length, 3);
});

test('deleting a category a transaction still names keeps it as a tombstone', () => {
  const d = fixture();
  const next = ok(deleteCategory(d, 'c_food')).data;
  // The label is kept, not dropped and not re-pointed: the transactions keep
  // naming it, so the row still reads "Food" rather than a category the user
  // never chose.
  const food = next.categories.find((c) => c.id === 'c_food');
  assert.equal(food.deleted, true);
  assert.equal(next.transactions.length, 2);
  assert.ok(next.transactions.every((t) => t.cat === 'c_food'));
});

test('deleting a subcategory a transaction names keeps it as a tombstone', () => {
  const d = fixture();
  const withSub = ok(addCategory(d, { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' })).data;
  const sub = withSub.categories.find((c) => c.name === 'Coffee');
  const moved = ok(addTransaction(withSub, { accountId: 'a_gbp', date: '2026-01-06', amount: -3, cat: sub.id, payee: 'Cafe' })).data;
  const next = ok(deleteCategory(moved, sub.id)).data;
  assert.equal(next.categories.find((c) => c.id === sub.id).deleted, true);
  assert.equal(next.transactions.find((t) => t.payee === 'Cafe').cat, sub.id);
});

test('a deleted category is restored, clearing the flag', () => {
  const d = ok(deleteCategory(fixture(), 'c_food')).data;
  const next = ok(restoreCategory(d, 'c_food')).data;
  const food = next.categories.find((c) => c.id === 'c_food');
  assert.equal(food.deleted, undefined);
});

test('restoring a category that is not deleted is refused', () => {
  const r = restoreCategory(fixture(), 'c_food');
  assert.equal(r.ok, false);
});

test('purging a deleted category drops it and re-points its transactions', () => {
  const d = ok(deleteCategory(fixture(), 'c_food')).data;
  const next = ok(purgeCategory(d, 'c_food')).data;
  assert.equal(next.categories.find((c) => c.id === 'c_food'), undefined);
  // Both transactions survive and land on the surviving live category.
  assert.equal(next.transactions.length, 2);
  assert.ok(next.transactions.every((t) => t.cat === 'c_pay'));
});

test('purging a live (not-deleted) category is refused', () => {
  const r = purgeCategory(fixture(), 'c_food');
  assert.equal(r.ok, false);
});

test('the demo seed deletes, restores and purges a category cleanly', () => {
  // The fixture above is small and exact, which is what makes it good for pinning
  // a rule — but it also means a rule can pass there and still break on the real
  // seed, where a category is named by 97 transactions and sits beside budgets and
  // subcategories. The demo is what the app opens on, so run the whole tombstone
  // path against it too: delete a used category, bring it back, then purge it, and
  // check the demo's own totals survive each step.
  const base = demoData('GBP');
  const id = 'c_bills_utilities';
  const named = base.transactions.filter((t) => t.cat === id);
  assert.ok(named.length > 0, 'the demo needs a used, budget-free top-level category for this');

  // A category a budget uses is refused, so the seed cannot take this path on one
  // of those — the fixture already pins the refusal, this pins the happy path.
  assert.ok(!base.budgets.some((b) => b.cat === id), 'pick a category no budget uses');

  const deleted = ok(deleteCategory(base, id)).data;
  assert.equal(deleted.categories.find((c) => c.id === id).deleted, true, 'kept as a tombstone');
  assert.equal(deleted.transactions.length, base.transactions.length, 'no transaction is dropped');
  assert.ok(
    deleted.transactions.every((t, i) => t.cat === base.transactions[i].cat),
    'deleting a category re-points nothing — the transactions keep naming it',
  );

  const restored = ok(restoreCategory(deleted, id)).data;
  assert.equal(restored.categories.find((c) => c.id === id).deleted, undefined, 'the flag clears');
  assert.equal(restored.transactions.length, base.transactions.length, 'restore moves nothing');

  const purged = ok(purgeCategory(deleted, id)).data;
  assert.equal(purged.categories.find((c) => c.id === id), undefined, 'the row is gone');
  assert.equal(purged.transactions.length, base.transactions.length, 'the transactions survive the purge');
  assert.ok(purged.transactions.every((t) => t.cat !== id), 'nothing points at the purged category');
  // Everything that named it lands on one *live* category — never on a tombstone,
  // and never scattered. A purged category is not a valid destination.
  const moved = purged.transactions.filter((t, i) => t.cat !== base.transactions[i].cat);
  assert.equal(moved.length, named.length, 'exactly the transactions that named it moved');
  const dest = new Set(moved.map((t) => t.cat));
  assert.equal(dest.size, 1, 'they all land on the same fallback');
  const [destId] = dest;
  const destCat = purged.categories.find((c) => c.id === destId);
  assert.ok(destCat, 'the fallback exists');
  assert.equal(destCat.deleted, undefined, 'the fallback is a live category, not a tombstone');
});

test('an unused category is deleted', () => {
  const d = fixture();
  const next = ok(deleteCategory(d, 'c_pay')).data;
  assert.equal(next.categories.find((c) => c.id === 'c_pay'), undefined);
});

test('the demo opens with a deleted category, so the tombstone is visible', () => {
  // A fresh install is the only view of this feature a user gets before they
  // delete something themselves. The demo keeps one used category as a tombstone
  // so the DELETED section is not empty on first open; this pins that it is
  // there, still named by real transactions, and does not hide any figure.
  const data = demoData('GBP');
  const tombstones = data.categories.filter((c) => c.deleted === true);
  assert.ok(tombstones.length > 0, 'the demo shows at least one deleted category');

  const tomb = tombstones[0];
  const named = data.transactions.filter((t) => t.cat === tomb.id);
  assert.ok(named.length > 0, 'the tombstone is kept because transactions still name it');
  // Nothing was re-pointed to make room for it: every transaction still names the
  // category it always did, so no balance, budget or report figure moved.
  assert.ok(data.transactions.every((t) => t.cat !== undefined && t.cat !== null));
});

test('updating a category renames it in place', () => {
  const d = fixture();
  const next = ok(updateCategory(d, 'c_food', { name: 'Eating out' })).data;
  assert.equal(next.categories.find((c) => c.id === 'c_food').name, 'Eating out');
});

/* ---------------- subcategories ---------------- */

test('a subcategory is added under its parent', () => {
  const d = fixture();
  const next = ok(addCategory(d, { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' })).data;
  const coffee = next.categories.find((c) => c.name === 'Coffee');
  assert.equal(coffee.parentId, 'c_food');
});

test('a subcategory of a subcategory is allowed, to any depth', () => {
  const d = ok(addCategory(fixture(), { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' })).data;
  const coffee = d.categories.find((c) => c.name === 'Coffee');
  // Nesting is a finer label, so a category may hold children at any depth.
  const two = ok(addCategory(d, { name: 'Flat white', emoji: '☕', color: '#8b5e3c', parentId: coffee.id })).data;
  const flat = two.categories.find((c) => c.name === 'Flat white');
  assert.equal(flat.parentId, coffee.id);
  // And a third level under that.
  const three = ok(addCategory(two, { name: 'Oat flat white', emoji: '☕', color: '#8b5e3c', parentId: flat.id })).data;
  assert.equal(three.categories.find((c) => c.name === 'Oat flat white').parentId, flat.id);
});

test('deleting a category takes its subcategories with it', () => {
  const d = ok(addCategory(fixture(), { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' })).data;
  const next = ok(deleteCategory(d, 'c_food')).data;
  // A child left behind would point at a parent nothing can reach.
  assert.equal(next.categories.some((c) => c.name === 'Coffee'), false);
  // The fixture's transactions are filed under the parent, so the parent stays
  // on as a tombstone rather than vanishing from the history.
  assert.equal(next.categories.find((c) => c.id === 'c_food')?.deleted, true);
});

test('a subcategory its transactions still name is kept as a tombstone', () => {
  const withChild = ok(addCategory(fixture(), { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' })).data;
  const child = withChild.categories.find((c) => c.name === 'Coffee');
  const d = {
    ...withChild,
    transactions: withChild.transactions.map((t, i) => (i === 0 ? { ...t, cat: child.id } : t)),
  };
  const next = ok(deleteCategory(d, 'c_food')).data;
  const kept = next.categories.find((c) => c.id === child.id);
  assert.equal(kept?.deleted, true);
  // The money never moved: the transaction still names the label it was filed under.
  assert.equal(next.transactions[0].cat, child.id);
});

test('a budget on a subcategory goes with the subtree', () => {
  const withChild = ok(addCategory(fixture(), { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' })).data;
  const child = withChild.categories.find((c) => c.name === 'Coffee');
  const d = ok(setBudget(withChild, child.id, 50)).data;
  assert.ok(d.budgets.some((b) => b.cat === child.id));
  const next = ok(deleteCategory(d, 'c_food')).data;
  assert.equal(next.budgets.some((b) => b.cat === child.id), false);
});

test('a category cannot be moved under itself', () => {
  const d = fixture();
  const r = updateCategory(d, 'c_food', { parentId: 'c_food' });
  assert.equal(r.ok, false);
});

test('a category may be moved under another, even with children of its own', () => {
  const d = ok(addCategory(fixture(), { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' })).data;
  // Moving c_food (which has the child Coffee) under c_pay is fine now: nesting
  // is to any depth, so the subtree simply travels with it.
  const next = ok(updateCategory(d, 'c_food', { parentId: 'c_pay' })).data;
  assert.equal(next.categories.find((c) => c.id === 'c_food').parentId, 'c_pay');
  // The child still points at its parent, which has only moved.
  assert.equal(next.categories.find((c) => c.name === 'Coffee').parentId, 'c_food');
});

test('a category cannot be moved under one of its own descendants', () => {
  const d = ok(addCategory(fixture(), { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' })).data;
  const coffee = d.categories.find((c) => c.name === 'Coffee');
  // Moving Food under its own child would make a loop.
  const r = updateCategory(d, 'c_food', { parentId: coffee.id });
  assert.equal(r.ok, false);
  assert.match(r.error, /own subcategor/i);
});

test('a subcategory moves back to the top level with parentId null', () => {
  const d = ok(addCategory(fixture(), { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' })).data;
  const coffee = d.categories.find((c) => c.name === 'Coffee');
  const next = ok(updateCategory(d, coffee.id, { parentId: null })).data;
  // Omitted means "leave it"; null means "make it top-level". The key is
  // removed rather than stored as undefined, so the store round-trips exactly.
  assert.equal('parentId' in next.categories.find((c) => c.id === coffee.id), false);
});

test('a subcategory survives a save and load round-trip', () => {
  const store = memoryStore();
  const d = ok(addCategory(fixture(), { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' })).data;
  saveData(store, d);
  const back = loadData(store).data;
  const coffee = back.categories.find((c) => c.name === 'Coffee');
  assert.equal(coffee.parentId, 'c_food');
});

/* ---------------- duplicate names ---------------- */

test('a duplicate top-level category is refused', () => {
  const d = fixture();
  // "Food" already exists at the top level.
  const r = addCategory(d, { name: 'Food', emoji: '🍽️', color: '#8b5e3c' });
  assert.equal(r.ok, false);
  assert.match(r.error, /already exists/);
});

test('the duplicate check ignores case and surrounding space', () => {
  const d = fixture();
  const r = addCategory(d, { name: '  food  ', emoji: '🍽️', color: '#8b5e3c' });
  assert.equal(r.ok, false);
});

test('a duplicate subcategory under the same parent is refused', () => {
  const d = ok(addCategory(fixture(), { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' })).data;
  const r = addCategory(d, { name: 'coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' });
  assert.equal(r.ok, false);
  assert.match(r.error, /already exists under/);
});

test('the same name under two different parents is allowed', () => {
  // "Coffee" under Food is a different thing from "Coffee" under Salary.
  const once = ok(addCategory(fixture(), { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' })).data;
  const twice = addCategory(once, { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_pay' });
  assert.equal(twice.ok, true);
});

test('a top-level name may also exist as a subcategory', () => {
  const d = ok(addCategory(fixture(), { name: 'Food', emoji: '☕', color: '#8b5e3c', parentId: 'c_pay' })).data;
  // Top-level "Food" already exists, but this one is under Salary.
  const coffee = d.categories.filter((c) => c.name === 'Food');
  assert.equal(coffee.length, 2);
});

test('renaming a category onto a sibling name is refused', () => {
  const d = fixture();
  // Renaming Salary to "Food" would leave two of the same at the top.
  const r = updateCategory(d, 'c_pay', { name: 'Food' });
  assert.equal(r.ok, false);
  assert.match(r.error, /already exists/);
});

test('renaming a category to its own name is not a clash with itself', () => {
  const d = fixture();
  // Saving an unchanged form must not report the category as its own duplicate.
  const r = updateCategory(d, 'c_food', { name: 'Food', emoji: '🍽️' });
  assert.equal(r.ok, true);
});

test('moving a category under a parent that already has that name is refused', () => {
  const d = ok(addCategory(fixture(), { name: 'Coffee', emoji: '☕', color: '#8b5e3c', parentId: 'c_food' })).data;
  // Adding a second Coffee at the top level, then trying to move it under Food
  // where the first Coffee lives.
  const two = ok(addCategory(d, { name: 'Coffee', emoji: '☕', color: '#8b5e3c' })).data;
  const topCoffee = two.categories.find((c) => !c.parentId && c.name === 'Coffee');
  const r = updateCategory(two, topCoffee.id, { parentId: 'c_food' });
  assert.equal(r.ok, false);
});

/* ---------------- transfers ---------------- */

test('a same-currency transfer moves both balances by the same amount', () => {
  const d = fixture();
  const next = ok(addTransfer(d, {
    date: '2026-01-07', fromAccountId: 'a_gbp', toAccountId: 'a_gbp2', fromAmount: 25, toAmount: 25,
  })).data;
  assert.equal(bal(next, 'a_gbp'), 75);
  assert.equal(bal(next, 'a_gbp2'), 25);
});

test('a cross-currency transfer stores each leg in its own currency, never converted', () => {
  const d = fixture();
  const next = ok(addTransfer(d, {
    date: '2026-01-07', fromAccountId: 'a_gbp', toAccountId: 'a_usd', fromAmount: 100, toAmount: 130,
  })).data;
  // GBP side falls by pounds, USD side rises by dollars: 50 -> 180, no rate applied.
  assert.equal(bal(next, 'a_gbp'), 0);
  assert.equal(bal(next, 'a_usd'), 180);
  const x = next.transfers[0];
  assert.equal(x.rate, 1.3);
});

test('a transfer to the same account is refused', () => {
  const d = fixture();
  const r = addTransfer(d, {
    date: '2026-01-07', fromAccountId: 'a_gbp', toAccountId: 'a_gbp', fromAmount: 10, toAmount: 10,
  });
  assert.equal(r.ok, false);
});

test('editing a transfer reverses the old legs and applies the new ones', () => {
  const d = ok(addTransfer(fixture(), {
    date: '2026-01-07', fromAccountId: 'a_gbp', toAccountId: 'a_usd', fromAmount: 100, toAmount: 130,
  })).data;
  const next = ok(editTransfer(d, d.transfers[0].id, { fromAmount: 40, toAmount: 52 })).data;
  // 100 -> 0 on GBP then -40 -> 60; 180 on USD then -130 -> 50, then +52 -> 102.
  assert.equal(bal(next, 'a_gbp'), 60);
  assert.equal(bal(next, 'a_usd'), 102);
});

test('deleting a transfer reverses both legs exactly', () => {
  const d = ok(addTransfer(fixture(), {
    date: '2026-01-07', fromAccountId: 'a_gbp', toAccountId: 'a_usd', fromAmount: 100, toAmount: 130,
  })).data;
  const next = ok(deleteTransfer(d, d.transfers[0].id)).data;
  assert.equal(bal(next, 'a_gbp'), 100);
  assert.equal(bal(next, 'a_usd'), 50);
  assert.equal(next.transfers.length, 0);
});

test('deleting an account takes any transfer with a leg in it', () => {
  const d = ok(addTransfer(fixture(), {
    date: '2026-01-07', fromAccountId: 'a_gbp', toAccountId: 'a_usd', fromAmount: 100, toAmount: 130,
  })).data;
  const next = ok(deleteAccount(d, 'a_gbp')).data;
  // Half a transfer would move one balance without the other.
  assert.equal(next.transfers.length, 0);
});

test('transfers survive a save and load round-trip', () => {
  const d = ok(addTransfer(fixture(), {
    date: '2026-01-07', fromAccountId: 'a_gbp', toAccountId: 'a_usd', fromAmount: 100, toAmount: 130,
  })).data;
  const back = fromStored(toStored(d));
  assert.equal(back.transfers.length, 1);
  assert.equal(back.transfers[0].fromAmount, 100);
  assert.equal(back.transfers[0].toAmount, 130);
});

test('setting the arriving amount moves only the destination leg and refixes the rate', () => {
  const d = ok(addTransfer(fixture(), {
    date: '2026-01-07', fromAccountId: 'a_gbp', toAccountId: 'a_usd', fromAmount: 20, toAmount: 26,
  })).data;
  // GBP 100 -> 80, USD 50 -> 76 at first.
  assert.equal(bal(d, 'a_gbp'), 80);
  assert.equal(bal(d, 'a_usd'), 76);

  const next = ok(setTransferToAmount(d, d.transfers[0].id, 40)).data;
  // The source is untouched; the destination moves from what it was to 40.
  assert.equal(bal(next, 'a_gbp'), 80);
  assert.equal(bal(next, 'a_usd'), 90);
  assert.equal(next.transfers[0].toAmount, 40);
  assert.equal(next.transfers[0].fromAmount, 20);
  assert.equal(next.transfers[0].rate, 2);
});

test('setting the arriving amount to zero is refused', () => {
  const d = ok(addTransfer(fixture(), {
    date: '2026-01-07', fromAccountId: 'a_gbp', toAccountId: 'a_usd', fromAmount: 20, toAmount: 26,
  })).data;
  const r = setTransferToAmount(d, d.transfers[0].id, 0);
  assert.equal(r.ok, false);
  // Refusal leaves the data untouched.
  assert.equal(d.transfers[0].toAmount, 26);
});

test('fxBetween reads the rate table in the direction asked, and is exact on the identity', () => {
  const rates = {
    gbpPerUnit: { ...SEED_GBP_PER_UNIT },
    fetchedAt: 0,
    source: 'test',
  };
  // 1 GBP is 1 GBP, taken without arithmetic so no rounding creeps in.
  assert.equal(fxBetween(rates, 'GBP', 'GBP'), 1);
  // GBP -> USD: the inverse of the seed's dollar rate, i.e. more dollars than
  // pounds. Written from the table, so a live rate does not fail the direction.
  assert.equal(fxBetween(rates, 'GBP', 'USD'), 1 / SEED_GBP_PER_UNIT.USD);
  // The reverse cancels back to 1 within a tolerance, since it is a division.
  assert.ok(Math.abs(fxBetween(rates, 'GBP', 'USD') * fxBetween(rates, 'USD', 'GBP') - 1) < 1e-9);
  // USD -> EUR crosses through the GBP pivot: the dollar's pounds over the euro's.
  assert.equal(fxBetween(rates, 'USD', 'EUR'), SEED_GBP_PER_UNIT.USD / SEED_GBP_PER_UNIT.EUR);
});

/* ---------------- budgets ---------------- */

test('setting a budget for a category adds it, then updates it', () => {
  const d = fixture();
  const once = ok(setBudget(d, 'c_food', 200)).data;
  assert.equal(once.budgets.length, 1);
  assert.equal(once.budgets[0].limit, 200);
  const twice = ok(setBudget(once, 'c_food', 250)).data;
  assert.equal(twice.budgets.length, 1);
  assert.equal(twice.budgets[0].limit, 250);
});

test('pausing and resuming a budget records a span with both ends', () => {
  const d = ok(setBudget(fixture(), 'c_food', 200)).data;
  const id = d.budgets[0].id;

  const paused = ok(pauseBudget(d, id, '2026-03-01')).data;
  assert.equal(paused.budgets[0].pausedAt, '2026-03-01');
  assert.deepEqual(paused.budgets[0].pauses, [{ from: '2026-03-01' }], 'an open span');

  // A second pause while one is open would leave two open spans, and the resume
  // would close only the last — the first would stay open for ever.
  assert.equal(pauseBudget(paused, id, '2026-03-02').ok, false);

  const resumed = ok(resumeBudget(paused, id, '2026-03-20')).data;
  assert.deepEqual(resumed.budgets[0].pauses, [{ from: '2026-03-01', to: '2026-03-20' }]);
  assert.equal('pausedAt' in resumed.budgets[0], false, 'the flag is removed, not set undefined');

  // A resume with no pause behind it is a refusal, not a silent no-op.
  assert.equal(resumeBudget(resumed, id, '2026-03-21').ok, false);
});

test('a resume earlier than its pause is pinned to the pause, never negative', () => {
  const d = ok(setBudget(fixture(), 'c_food', 200)).data;
  const id = d.budgets[0].id;
  const paused = ok(pauseBudget(d, id, '2026-03-10')).data;
  const out = ok(resumeBudget(paused, id, '2026-03-01')).data;
  assert.deepEqual(out.budgets[0].pauses, [{ from: '2026-03-10', to: '2026-03-10' }]);
});

test('pausing survives a save and a load, and an unpaused budget writes no keys', () => {
  const d = ok(setBudget(fixture(), 'c_food', 200)).data;
  const id = d.budgets[0].id;
  const paused = ok(pauseBudget(d, id, '2026-03-01')).data;
  const again = fromStored(parseStored(toStored(paused)));
  assert.equal(again.budgets[0].pausedAt, '2026-03-01');
  assert.deepEqual(again.budgets[0].pauses, [{ from: '2026-03-01' }]);
  // A budget that was never paused writes no pause keys at all, so a blob from
  // before pausing existed round-trips byte for byte.
  const plain = fromStored(parseStored(toStored(fixture())));
  assert.equal('pauses' in (plain.budgets[0] ?? {}), false);
});

/* ---------------- planned payments ---------------- */

const planned = { payee: 'Rent', amount: -1250, currency: 'GBP', cat: 'c_food', next: '2026-02-01', freq: 'Monthly' };

test('adding a planned payment keeps its amount and its own currency', () => {
  const d = ok(addPlanned(fixture(), planned)).data;
  assert.equal(d.planned.length, 1);
  assert.equal(d.planned[0].payee, 'Rent');
  assert.equal(d.planned[0].amount, -1250);
  assert.equal(d.planned[0].currency, 'GBP');
});

test('a planned payment may be income as well as expense', () => {
  const d = ok(addPlanned(fixture(), { ...planned, payee: 'Salary', amount: 3000 })).data;
  assert.equal(d.planned[0].amount, 3000);
});

test('a planned payment refuses a zero amount, a missing payee, and an unknown frequency', () => {
  assert.ok(!addPlanned(fixture(), { ...planned, amount: 0 }).ok);
  assert.ok(!addPlanned(fixture(), { ...planned, payee: '   ' }).ok);
  assert.ok(!addPlanned(fixture(), { ...planned, freq: 'Fortnightly-ish' }).ok);
  assert.ok(!addPlanned(fixture(), { ...planned, cat: 'c_missing' }).ok);
});

test('editing a planned payment re-checks every field', () => {
  let d = ok(addPlanned(fixture(), planned)).data;
  const id = d.planned[0].id;
  d = ok(editPlanned(d, id, { amount: -1300 })).data;
  assert.equal(d.planned[0].amount, -1300);
  // A bad patch leaves the payment as it was, not half-applied.
  assert.ok(!editPlanned(d, id, { amount: 0 }).ok);
  assert.equal(d.planned[0].amount, -1300);
});

test('deleting a planned payment removes it', () => {
  let d = ok(addPlanned(fixture(), planned)).data;
  const id = d.planned[0].id;
  d = ok(deletePlanned(d, id)).data;
  assert.equal(d.planned.length, 0);
});

test('a planned payment survives a save and load round-trip in its own currency', () => {
  const store = memoryStore();
  let d = ok(addPlanned(fixture(), { ...planned, payee: 'Rent — Lekki', amount: -450000, currency: 'NGN' })).data;
  saveData(store, d);
  const reloaded = loadData(store).data;
  assert.equal(reloaded.planned[0].amount, -450000);
  assert.equal(reloaded.planned[0].currency, 'NGN');
});

/* ---------------- invoices ---------------- */

const invoice = { payee: 'Acme Design Co', amount: 2400, currency: 'GBP', due: '2026-02-15', note: 'November retainer' };

test('adding an invoice records who owes, how much and when it is due', () => {
  const d = ok(addInvoice(fixture(), invoice)).data;
  assert.equal(d.invoices.length, 1);
  assert.equal(d.invoices[0].payee, 'Acme Design Co');
  assert.equal(d.invoices[0].amount, 2400);
  assert.equal(d.invoices[0].currency, 'GBP');
  assert.equal(d.invoices[0].due, '2026-02-15');
  // A new invoice is owed: `paid` is absent, not a separate status flag.
  assert.equal(d.invoices[0].paid, undefined);
});

test('an invoice refuses a zero or negative amount, a missing name and a missing due date', () => {
  assert.ok(!addInvoice(fixture(), { ...invoice, amount: 0 }).ok);
  // A negative amount is refused in both directions: the amount is the size of
  // the debt and `direction` says which way it runs, so a sign would be a second
  // way of saying the same thing — and two ways can disagree.
  assert.ok(!addInvoice(fixture(), { ...invoice, amount: -100 }).ok);
  assert.ok(!addInvoice(fixture(), { ...invoice, amount: -100, direction: 'out' }).ok);
  assert.ok(!addInvoice(fixture(), { ...invoice, payee: '   ' }).ok);
  assert.ok(!addInvoice(fixture(), { ...invoice, due: '' }).ok);
  assert.ok(!addInvoice(fixture(), { ...invoice, currency: 'XYZ' }).ok);
});

test('an invoice records which way the debt runs, and defaults to incoming', () => {
  // No direction given: money owed to you, stored as no direction key at all, so
  // a new incoming invoice and one written before direction existed are the same
  // shape.
  const incoming = ok(addInvoice(fixture(), invoice)).data;
  assert.equal(incoming.invoices[0].direction, undefined);
  // An explicit 'in' is the same thing, not a second shape.
  const explicitIn = ok(addInvoice(fixture(), { ...invoice, direction: 'in' })).data;
  assert.equal(explicitIn.invoices[0].direction, undefined);
  // 'out' is money you owe someone else, and is the only value stored.
  const outgoing = ok(addInvoice(fixture(), { ...invoice, direction: 'out' })).data;
  assert.equal(outgoing.invoices[0].direction, 'out');
});

test('an invoice refuses a direction that is not in or out', () => {
  assert.ok(!addInvoice(fixture(), { ...invoice, direction: 'sideways' }).ok);
});

test('switching an invoice from money out back to money in drops the direction', () => {
  // The trap: `invoiceFields` omits `direction` for 'in', so a plain spread merge
  // would leave the old 'out' in place and the toggle could never be switched
  // back. The key has to be deleted, like `excluded`.
  let d = ok(addInvoice(fixture(), { ...invoice, direction: 'out' })).data;
  const id = d.invoices[0].id;
  assert.equal(d.invoices[0].direction, 'out');
  d = ok(editInvoice(d, id, { direction: 'in' })).data;
  assert.equal(d.invoices[0].direction, undefined, 'the stale out was not dropped');
  // And it survives a save/load, so the fix is in the data and not only in memory.
  const store = memoryStore();
  saveData(store, d);
  assert.equal(loadData(store).data.invoices[0].direction, undefined);
});

test('an invoice with no details stores none, so a simple invoice is unchanged', () => {
  const d = ok(addInvoice(fixture(), invoice)).data;
  assert.equal(d.invoices[0].details, undefined);
});

test('the optional details are trimmed, blanks dropped and unknown keys ignored', () => {
  const d = ok(addInvoice(fixture(), {
    ...invoice,
    details: { number: '  INV-0042  ', email: '', phone: '   ', po: 'PO-9', nonsense: 'x' },
  })).data;
  assert.deepEqual(d.invoices[0].details, { number: 'INV-0042', po: 'PO-9' });
});

test('all-blank details are dropped rather than stored as an empty object', () => {
  const d = ok(addInvoice(fixture(), { ...invoice, details: { number: '  ', email: '' } })).data;
  assert.equal(d.invoices[0].details, undefined);
});

test('editing an invoice can add and clear details', () => {
  let d = ok(addInvoice(fixture(), invoice)).data;
  const id = d.invoices[0].id;
  d = ok(editInvoice(d, id, { details: { number: 'INV-1', email: 'a@b.co' } })).data;
  assert.deepEqual(d.invoices[0].details, { number: 'INV-1', email: 'a@b.co' });
  // Clearing every field removes the details block entirely, back to a simple invoice.
  d = ok(editInvoice(d, id, { details: { number: '', email: '  ' } })).data;
  assert.equal(d.invoices[0].details, undefined);
});

test('editing an invoice re-checks every field and leaves settlement alone', () => {
  let d = ok(addInvoice(fixture(), invoice)).data;
  const id = d.invoices[0].id;
  d = ok(settleInvoice(d, id, '2026-02-10')).data;
  d = ok(editInvoice(d, id, { amount: 2600 })).data;
  assert.equal(d.invoices[0].amount, 2600);
  // Correcting the amount must not un-settle it.
  assert.equal(d.invoices[0].paid, '2026-02-10');
  // A bad patch leaves the invoice as it was, not half-applied.
  assert.ok(!editInvoice(d, id, { amount: 0 }).ok);
  assert.equal(d.invoices[0].amount, 2600);
});

test('an invoice is marked paid with the day it came in, and unmarked without guessing a date', () => {
  let d = ok(addInvoice(fixture(), invoice)).data;
  const id = d.invoices[0].id;
  d = ok(settleInvoice(d, id, '2026-02-10')).data;
  assert.equal(d.invoices[0].paid, '2026-02-10');
  // Unmarking clears the date rather than inventing one.
  d = ok(settleInvoice(d, id)).data;
  assert.equal(d.invoices[0].paid, undefined);
});

test('deleting an invoice removes it', () => {
  let d = ok(addInvoice(fixture(), invoice)).data;
  const id = d.invoices[0].id;
  d = ok(deleteInvoice(d, id)).data;
  assert.equal(d.invoices.length, 0);
});

test('an invoice survives a save and load round-trip, settled or not', () => {
  const store = memoryStore();
  let d = ok(addInvoice(fixture(), { ...invoice, payee: 'Chidi Okafor', amount: 320000, currency: 'NGN' })).data;
  d = ok(addInvoice(d, invoice)).data;
  const settledId = d.invoices.find((i) => i.payee === 'Acme Design Co').id;
  d = ok(settleInvoice(d, settledId, '2026-02-10')).data;
  saveData(store, d);

  const reloaded = loadData(store).data;
  const owed = reloaded.invoices.find((i) => i.payee === 'Chidi Okafor');
  const paid = reloaded.invoices.find((i) => i.payee === 'Acme Design Co');
  assert.equal(owed.amount, 320000);
  assert.equal(owed.currency, 'NGN');
  assert.equal(owed.paid, undefined, 'an unsettled invoice stays unsettled through the round-trip');
  assert.equal(paid.paid, '2026-02-10', 'a settled invoice keeps its settlement day');
});

test('an outgoing invoice survives a save and load round-trip', () => {
  const store = memoryStore();
  let d = ok(addInvoice(fixture(), { ...invoice, payee: 'City Plumbing', direction: 'out' })).data;
  d = ok(addInvoice(d, invoice)).data;
  saveData(store, d);

  const reloaded = loadData(store).data;
  const outgoing = reloaded.invoices.find((i) => i.payee === 'City Plumbing');
  const incoming = reloaded.invoices.find((i) => i.payee === 'Acme Design Co');
  assert.equal(outgoing.direction, 'out', 'an outgoing invoice keeps its direction through the round-trip');
  assert.equal(incoming.direction, undefined, 'an incoming invoice still stores no direction key');
});

test('a blob written before invoices existed loads with none, rather than failing', () => {
  const store = memoryStore();
  const blob = toStored(fixture());
  delete blob.invoices;
  store.set(DATA_KEY, JSON.stringify(blob));
  const reloaded = loadData(store).data;
  assert.deepEqual(reloaded.invoices, []);
});

/* ---------------- persistence: the edits survive a reload ---------------- */

test('edits survive a save and load round-trip', () => {
  const store = memoryStore();
  let d = fixture();
  d = ok(addTransaction(d, { accountId: 'a_gbp', date: '2026-01-10', amount: -12.34, cat: 'c_food', payee: 'Tesco' })).data;
  d = ok(editTransaction(d, 't_1', { amount: -25 })).data;
  d = ok(addAccount(d, { walletId: 'w_b', name: 'Rainy day', emoji: '☔', type: 'Savings', currency: 'GBP' })).data;
  saveData(store, d);

  const reloaded = loadData(store).data;
  // 100, less the new -12.34, then t_1 moved from -10 to -25 (+10, -25).
  assert.equal(bal(reloaded, 'a_gbp'), 72.66);
  assert.equal(reloaded.accounts.find((a) => a.name === 'Rainy day').balance, 0);
  assert.equal(reloaded.transactions.find((t) => t.id === 't_1').amount, -25);
});

test('a balance adjusted by deltas round-trips through minor units without drift', () => {
  // The balance is a decimal in the domain but minor units on disk. A sequence
  // of edits must not lose a penny when it is written and read back.
  const store = memoryStore();
  let d = fixture();
  for (const amt of [-0.1, -0.2, 0.3, -12.34, 0.04]) {
    d = ok(addTransaction(d, { accountId: 'a_gbp', date: '2026-01-11', amount: amt, cat: 'c_food', payee: 'x' })).data;
  }
  saveData(store, d);
  const reloaded = loadData(store).data;
  assert.equal(bal(reloaded, 'a_gbp'), fromStored(toStored(reloaded)).accounts.find((a) => a.id === 'a_gbp').balance);
});

/* ---------------- pies: creating one, and weighting it ---------------- */

test('creating a pie makes the wallet, the account and the slices together', () => {
  const d = ok(createPie(fixture(), {
    name: 'Dividend income',
    currency: 'GBP',
    slices: [
      { type: 'Stock', symbol: 'SHEL', name: 'Shell plc', currency: 'GBP', sector: 'Energy', targetWeight: 70 },
      { type: 'Stock', symbol: 'BP', name: 'BP plc', currency: 'GBP', sector: 'Energy', targetWeight: 30 },
    ],
  })).data;

  const wallet = d.wallets.find((w) => w.name === 'Dividend income');
  assert.ok(wallet, 'no wallet was created');
  assert.equal(wallet.investment, true);
  assert.equal(wallet.currency, 'GBP');

  const account = d.accounts.find((a) => a.walletId === wallet.id);
  assert.ok(account, 'no account was created for the pie');
  assert.equal(account.type, 'Investment');
  assert.equal(account.currency, 'GBP');

  const slices = d.holdings.filter((h) => h.accountId === account.id);
  assert.equal(slices.length, 2);
  assert.deepEqual(slices.map((h) => h.symbol), ['SHEL', 'BP']);
  assert.deepEqual(slices.map((h) => h.targetWeight), [70, 30]);
});

test('a pie refuses an ETF slice, because a pie is a stock mix', () => {
  // The regression this guards: a pie created with ETF slices, which the pie
  // screen then filtered out of its own display — a pie whose slices were not
  // the slices it had just been given.
  const r = createPie(fixture(), {
    name: 'Global tracker',
    currency: 'GBP',
    slices: [
      { type: 'ETF', symbol: 'VWRL', name: 'Vanguard FTSE All-World', currency: 'GBP', targetWeight: 70 },
      { type: 'Stock', symbol: 'SHEL', name: 'Shell plc', currency: 'GBP', targetWeight: 30 },
    ],
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /Stock/);
});

test('a pie is created unfunded, so no money is invented', () => {
  const d = ok(createPie(fixture(), {
    name: 'Tech growth',
    currency: 'GBP',
    slices: [
      { type: 'Stock', symbol: 'AAPL', name: 'Apple Inc.', currency: 'USD', targetWeight: 50 },
      { type: 'Stock', symbol: 'MSFT', name: 'Microsoft', currency: 'USD', targetWeight: 50 },
    ],
  })).data;

  const wallet = d.wallets.find((w) => w.name === 'Tech growth');
  const account = d.accounts.find((a) => a.walletId === wallet.id);
  const slices = d.holdings.filter((h) => h.accountId === account.id);
  for (const h of slices) {
    assert.equal(h.qty, 0, `${h.symbol} was created with a quantity`);
    assert.equal(h.avg, 0);
    assert.equal(h.price, 0);
  }
  assert.equal(account.balance, 0);
});

test('a pie whose weights do not sum to 100 is refused, and names the sum', () => {
  const r = createPie(fixture(), {
    name: 'Lopsided',
    currency: 'GBP',
    slices: [
      { type: 'Stock', symbol: 'AAPL', name: 'Apple', currency: 'GBP', targetWeight: 70 },
      { type: 'Stock', symbol: 'MSFT', name: 'Microsoft', currency: 'GBP', targetWeight: 40 },
    ],
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /110%/);
});

test('a refused pie leaves nothing behind — not even the wallet', () => {
  const before = fixture();
  const r = createPie(before, {
    name: 'Lopsided',
    currency: 'GBP',
    slices: [
      { type: 'Stock', symbol: 'AAPL', name: 'Apple', currency: 'GBP', targetWeight: 70 },
      { type: 'Stock', symbol: 'MSFT', name: 'Microsoft', currency: 'GBP', targetWeight: 40 },
    ],
  });
  assert.equal(r.ok, false);
  assert.equal(before.wallets.length, 4);
});

test('a pie needs a name, a currency and at least one slice', () => {
  assert.equal(createPie(fixture(), { name: '  ', currency: 'GBP', slices: [] }).ok, false);
  assert.equal(createPie(fixture(), { name: 'X', currency: 'ZZZ', slices: [] }).ok, false);
  assert.equal(createPie(fixture(), { name: 'X', currency: 'GBP', slices: [] }).ok, false);
});

test('a three-way split that only misses by float noise is accepted', () => {
  const r = createPie(fixture(), {
    name: 'Thirds',
    currency: 'GBP',
    slices: [
      { type: 'Stock', symbol: 'AAA', name: 'A', currency: 'GBP', targetWeight: 33.33 },
      { type: 'Stock', symbol: 'BBB', name: 'B', currency: 'GBP', targetWeight: 33.33 },
      { type: 'Stock', symbol: 'CCC', name: 'C', currency: 'GBP', targetWeight: 33.34 },
    ],
  });
  assert.equal(r.ok, true, r.ok ? '' : r.error);
});

test('setting a pie\'s targets rewrites the weights it names and leaves the rest alone', () => {
  const d = ok(createPie(fixture(), {
    name: 'Mix',
    currency: 'GBP',
    slices: [
      { type: 'Stock', symbol: 'AAA', name: 'A', currency: 'GBP', targetWeight: 50 },
      { type: 'Stock', symbol: 'BBB', name: 'B', currency: 'GBP', targetWeight: 50 },
    ],
  })).data;
  const wallet = d.wallets.find((w) => w.name === 'Mix');
  const account = d.accounts.find((a) => a.walletId === wallet.id);
  const [first, second] = d.holdings.filter((h) => h.accountId === account.id);

  const after = ok(setPieTargets(d, { [first.id]: 80, [second.id]: 20 })).data;
  assert.equal(after.holdings.find((h) => h.id === first.id).targetWeight, 80);
  assert.equal(after.holdings.find((h) => h.id === second.id).targetWeight, 20);
  // The holding outside the pie keeps whatever it had.
  assert.equal(after.holdings.find((h) => h.id === 'h_1').targetWeight, undefined);
});

test('weighting a non-stock holding is refused, rather than silently ignored', () => {
  // The pie screen only lists stocks, so a weight saved on an ETF would be
  // written and then never shown — the user's edit would vanish. Refuse it.
  const d = ok(createPie(fixture(), {
    name: 'Mix',
    currency: 'GBP',
    slices: [
      { type: 'Stock', symbol: 'AAA', name: 'A', currency: 'GBP', targetWeight: 50 },
      { type: 'Stock', symbol: 'BBB', name: 'B', currency: 'GBP', targetWeight: 50 },
    ],
  })).data;
  const withEtf = {
    ...d,
    holdings: [
      ...d.holdings,
      { id: 'h_etf', accountId: d.accounts.find((a) => a.walletId === d.wallets.find((w) => w.name === 'Mix').id).id, type: 'ETF', symbol: 'VUSA', name: 'S&P 500', qty: 1, avg: 70, price: 78, currency: 'GBP' },
    ],
  };
  const r = setPieTargets(withEtf, { h_etf: 100 });
  assert.equal(r.ok, false);
  assert.match(r.error, /Stock/);
});

test('a target set that does not sum to 100 is refused', () => {
  const d = fixture();
  const r = setPieTargets(d, { h_1: 60 });
  assert.equal(r.ok, false);
  assert.match(r.error, /60%/);
});

test('weighting a holding that no longer exists is refused', () => {
  const r = setPieTargets(fixture(), { h_gone: 50, h_1: 50 });
  assert.equal(r.ok, false);
  assert.match(r.error, /no longer exists/);
});

test('a negative target weight is refused', () => {
  const r = setPieTargets(fixture(), { h_1: -10, h_2: 110 });
  assert.equal(r.ok, false);
});

test('a holding can be added by hand with a sector and a target weight', () => {
  const d = ok(addHolding(fixture(), {
    accountId: 'a_inv',
    type: 'Fund',
    symbol: 'myfund',
    name: 'My Money Market Fund',
    qty: 10,
    avg: 1,
    price: 1.05,
    currency: 'GBP',
    sector: 'Money market',
    targetWeight: 25,
  })).data;
  const h = d.holdings.find((x) => x.symbol === 'MYFUND');
  assert.ok(h, 'the hand-entered holding was not added');
  assert.equal(h.sector, 'Money market');
  assert.equal(h.targetWeight, 25);
  assert.equal(h.name, 'My Money Market Fund');
});

test('a hand-entered holding with no sector and no target weight stays minimal', () => {
  const d = ok(addHolding(fixture(), {
    accountId: 'a_inv', type: 'Fund', symbol: 'PLAIN', name: 'Plain Fund',
    qty: 1, avg: 1, price: 1, currency: 'GBP',
  })).data;
  const h = d.holdings.find((x) => x.symbol === 'PLAIN');
  assert.equal(h.sector, undefined);
  assert.equal(h.targetWeight, undefined);
});

/* ---------------- fixed-term holdings ---------------- */

const term = { principal: 1000, faceValue: 1050, start: '2026-01-01', maturity: '2027-01-01', rate: 5 };

test('a fixed deposit is added with its terms', () => {
  const d = ok(addHolding(fixture(), {
    accountId: 'a_inv', type: 'Fixed deposit', symbol: 'FD', name: 'One-year deposit',
    qty: 1, avg: 1000, price: 1000, currency: 'GBP', term,
  })).data;
  const h = d.holdings.find((x) => x.symbol === 'FD');
  assert.ok(h, 'the deposit was not added');
  assert.deepEqual(h.term, term);
});

test('a fixed-term type with no terms is refused', () => {
  const r = addHolding(fixture(), {
    accountId: 'a_inv', type: 'Treasury bill', symbol: 'TB', name: 'Bill',
    qty: 1, avg: 1000, price: 1000, currency: 'GBP',
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /terms/i);
});

test('a fixed-term holding with a blank symbol takes its name as the symbol', () => {
  // A deposit is named, not quoted, so the form does not ask for a ticker. The
  // stored symbol is what the rest of the app keys on, so it falls back to the
  // name rather than being left empty.
  const d = ok(addHolding(fixture(), {
    accountId: 'a_inv', type: 'Fixed deposit', symbol: '   ', name: '90-day Bill',
    qty: 1, avg: 1000, price: 1000, currency: 'GBP', term,
  })).data;
  const h = d.holdings.find((x) => x.name === '90-day Bill');
  assert.ok(h, 'the deposit was not added');
  assert.equal(h.symbol, '90-DAY BILL');
});

test('a fund with a blank symbol takes its name as the symbol', () => {
  // A mutual fund is entered by the amount put in, not a ticker, so the form does
  // not ask for one. The stored symbol is what the rest of the app keys on, so it
  // falls back to the name rather than being left empty.
  const d = ok(addHolding(fixture(), {
    accountId: 'a_inv', type: 'Fund', symbol: '', name: 'HSBC Global Strategy',
    qty: 1, avg: 500, price: 500, currency: 'GBP', rate: 5,
  })).data;
  const h = d.holdings.find((x) => x.name === 'HSBC Global Strategy');
  assert.ok(h, 'the fund was not added');
  assert.equal(h.symbol, 'HSBC GLOBAL STRATEGY');
});

test('a stock with a blank symbol is still refused', () => {
  // A stock is found by its ticker, so a blank one is not a holding — the name
  // does not stand in for it, as it does for a fund or a deposit.
  assert.equal(addHolding(fixture(), {
    accountId: 'a_inv', type: 'Stock', symbol: '', name: 'Apple', qty: 1, avg: 10, price: 12, currency: 'GBP',
  }).ok, false);
});

test('a face value below the principal is refused', () => {
  const r = addHolding(fixture(), {
    accountId: 'a_inv', type: 'Fixed deposit', symbol: 'FD', name: 'Deposit',
    qty: 1, avg: 1000, price: 1000, currency: 'GBP',
    term: { ...term, faceValue: 900 },
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /face value/i);
});

test('a maturity before the start is refused', () => {
  const r = addHolding(fixture(), {
    accountId: 'a_inv', type: 'Fixed deposit', symbol: 'FD', name: 'Deposit',
    qty: 1, avg: 1000, price: 1000, currency: 'GBP',
    term: { ...term, maturity: '2025-01-01' },
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /maturity/i);
});

test('a non-term type ignores a stray term rather than carrying it', () => {
  const d = ok(addHolding(fixture(), {
    accountId: 'a_inv', type: 'Stock', symbol: 'AAPL2', name: 'Apple again',
    qty: 1, avg: 100, price: 100, currency: 'GBP', term,
  })).data;
  const h = d.holdings.find((x) => x.symbol === 'AAPL2');
  assert.equal(h.term, undefined, 'a stock must not be given terms it cannot have');
});

test('a term can be edited on an existing fixed-term holding', () => {
  const d = ok(addHolding(fixture(), {
    accountId: 'a_inv', type: 'Fixed deposit', symbol: 'FD', name: 'Deposit',
    qty: 1, avg: 1000, price: 1000, currency: 'GBP', term,
  })).data;
  const h = d.holdings.find((x) => x.symbol === 'FD');
  const next = ok(updateHolding(d, h.id, {
    term: { ...term, faceValue: 1075 },
  })).data;
  assert.equal(next.holdings.find((x) => x.id === h.id).term.faceValue, 1075);
});

test('editing a holding to invalid terms is refused', () => {
  const d = ok(addHolding(fixture(), {
    accountId: 'a_inv', type: 'Fixed deposit', symbol: 'FD', name: 'Deposit',
    qty: 1, avg: 1000, price: 1000, currency: 'GBP', term,
  })).data;
  const h = d.holdings.find((x) => x.symbol === 'FD');
  const r = updateHolding(d, h.id, { term: { ...term, principal: 0 } });
  assert.equal(r.ok, false);
  assert.match(r.error, /principal/i);
});

/* ---------------- import: many rows, one write ---------------- */

test('importing rows books them all and moves the balance by their sum', () => {
  const d = fixture();
  const next = ok(importTransactions(d, 'a_gbp', [
    { date: '2026-02-01', amount: -12.5, payee: 'Coffee', cat: 'c_food' },
    { date: '2026-02-02', amount: 3000, payee: 'Salary', cat: 'c_pay' },
  ])).data;
  assert.equal(next.transactions.length, 4);
  assert.equal(bal(next, 'a_gbp'), 100 - 12.5 + 3000);
});

test('an import with a bad row writes nothing at all', () => {
  const d = fixture();
  const r = importTransactions(d, 'a_gbp', [
    { date: '2026-02-01', amount: -12.5, payee: 'Coffee', cat: 'c_food' },
    { date: '2026-02-02', amount: 0, payee: 'Zero', cat: 'c_food' },
  ]);
  assert.equal(r.ok, false);
  assert.match(r.error, /row 2/i);
  assert.equal(bal(d, 'a_gbp'), 100);
  assert.equal(d.transactions.length, 2);
});

test('importing into an unknown account is refused', () => {
  const d = fixture();
  assert.equal(importTransactions(d, 'a_nope', [{ date: '2026-02-01', amount: -1, payee: 'x', cat: '' }]).ok, false);
});

test('an empty import is refused rather than a no-op', () => {
  const d = fixture();
  assert.equal(importTransactions(d, 'a_gbp', []).ok, false);
});

test('an imported row with no payee is named "Imported", not left blank', () => {
  const d = fixture();
  const next = ok(importTransactions(d, 'a_gbp', [{ date: '2026-02-01', amount: -1, payee: '  ', cat: '' }])).data;
  assert.equal(next.transactions[0].payee, 'Imported');
});

test('importing creates the category names the file uses when asked', () => {
  const d = fixture();
  const next = ok(importTransactions(d, 'a_gbp', [
    { date: '2026-02-01', amount: -3, payee: 'Bus', cat: '', catName: 'Travel' },
    { date: '2026-02-02', amount: -4, payee: 'Train', cat: '', catName: 'Travel' },
  ], true)).data;
  // One category for the two rows, not one per row.
  const travel = next.categories.filter((c) => c.name === 'Travel');
  assert.equal(travel.length, 1);
  assert.equal(next.transactions[0].cat, travel[0].id);
  assert.equal(next.transactions[1].cat, travel[0].id);
});

test('without createMissing an unmatched name lands as Uncategorised', () => {
  const d = fixture();
  const next = ok(importTransactions(d, 'a_gbp', [
    { date: '2026-02-01', amount: -3, payee: 'Bus', cat: '', catName: 'Travel' },
  ], false)).data;
  assert.equal(next.categories.some((c) => c.name === 'Travel'), false);
  assert.equal(next.transactions[0].cat, '');
});

test('a name matching an existing category reuses it rather than duplicating', () => {
  const d = fixture();
  const next = ok(importTransactions(d, 'a_gbp', [
    { date: '2026-02-01', amount: -3, payee: 'Cafe', cat: '', catName: 'food' },
  ], true)).data;
  assert.equal(next.transactions[0].cat, 'c_food');
  assert.equal(next.categories.length, d.categories.length);
});

/* ---------------- automatic interest posting ---------------- */

/** The fixture plus a fixed deposit that posts its interest monthly. */
function withDeposit() {
  const d = fixture();
  d.holdings = [
    ...d.holdings,
    {
      id: 'h_dep', accountId: 'a_inv', type: 'Fixed deposit', symbol: 'DEP', name: '1-year Deposit',
      qty: 1, avg: 1200, price: 1200, currency: 'GBP',
      term: { principal: 1200, faceValue: 1260, start: '2026-01-01', maturity: '2027-01-01', rate: 5, autoPost: 'monthly' },
    },
  ];
  return d;
}

test('posting interest adds an entry per due date and moves the balance', () => {
  const d = withDeposit();
  const before = bal(d, 'a_inv');
  const next = ok(postDueInterest(d, 'h_dep', '2026-03-01', '2026-01-01')).data;
  // Feb and Mar postings (Jan 1 is the start, not a posting).
  const posted = next.transactions.filter((t) => t.auto);
  assert.equal(posted.length, 2);
  assert.equal(posted.map((t) => t.date).sort().join(','), '2026-02-01,2026-03-01');
  // 1200 × 5% for 31 days = 5.0959 → 5.10; 28 days = 4.60.
  const total = posted.reduce((s, t) => s + t.amount, 0);
  assert.ok(Math.abs(total - (5.1 + 4.6)) < 0.02, `posted ${total}`);
  assert.ok(bal(next, 'a_inv') > before, 'the account balance should rise with the interest');
});

test('posting the same day twice does not double-pay', () => {
  const d = withDeposit();
  const once = ok(postDueInterest(d, 'h_dep', '2026-03-01', '2026-01-01')).data;
  const twice = ok(postDueInterest(once, 'h_dep', '2026-03-01', '2026-01-01')).data;
  assert.equal(twice.transactions.length, once.transactions.length);
  // Nothing to post, so the dataset is returned unchanged.
  assert.equal(twice, once);
});

test('a later as-of date posts only the new dates', () => {
  const d = withDeposit();
  const march = ok(postDueInterest(d, 'h_dep', '2026-03-01', '2026-01-01')).data;
  const april = ok(postDueInterest(march, 'h_dep', '2026-04-01', '2026-01-01')).data;
  const dates = april.transactions.filter((t) => t.auto).map((t) => t.date).sort();
  assert.equal(dates.join(','), '2026-02-01,2026-03-01,2026-04-01');
});

test('a holding with no auto-post posts nothing', () => {
  const d = fixture();
  const r = postDueInterest(d, 'h_1', '2026-03-01', '2026-01-01');
  assert.equal(r.ok, true);
  assert.equal(r.data, d);
});

test('a fund posts interest from its invested cost', () => {
  const d = fixture();
  d.holdings = [
    ...d.holdings,
    {
      id: 'h_fund', accountId: 'a_inv', type: 'Fund', symbol: 'FUND', name: 'Income Fund',
      qty: 100, avg: 10, price: 10, currency: 'GBP', rate: 6, rateType: 'AER',
      rateStart: '2026-01-01', autoPost: 'monthly',
    },
  ];
  const next = ok(postDueInterest(d, 'h_fund', '2026-02-01', '2026-01-01')).data;
  const posted = next.transactions.filter((t) => t.auto);
  assert.equal(posted.length, 1);
  // 1000 at 6% AER for 31 days, compounded: the rate is effective, so a year
  // yields exactly 6% and the month is its share of that growth.
  assert.ok(Math.abs(posted[0].amount - 1000 * (Math.pow(1.06, 31 / 365) - 1)) < 0.01,
    `posted ${posted[0].amount}`);
});

test('switching a fund from daily to monthly replaces its daily entries', () => {
  const d = fixture();
  d.holdings = [
    ...d.holdings,
    {
      id: 'h_fund', accountId: 'a_inv', type: 'Fund', symbol: 'FUND', name: 'Income Fund',
      qty: 100, avg: 10, price: 10, currency: 'GBP', rate: 6, rateType: 'AER',
      rateStart: '2026-01-01', autoPost: 'daily',
    },
  ];
  const daily = ok(postDueInterest(d, 'h_fund', '2026-02-01', '2026-01-01')).data;
  const dailyCount = daily.transactions.filter((t) => t.auto).length;
  assert.equal(dailyCount, 31, 'a day per day across January');

  // The user switches to monthly. The old daily entries no longer describe the
  // holding, so posting must reconcile — not just add the monthly ones on top.
  const switched = {
    ...daily,
    holdings: daily.holdings.map((h) => (h.id === 'h_fund' ? { ...h, autoPost: 'monthly' } : h)),
  };
  const next = ok(postDueInterest(switched, 'h_fund', '2026-02-01', '2026-01-01')).data;
  const posted = next.transactions.filter((t) => t.auto);
  assert.equal(posted.length, 1, 'one monthly posting, not the daily ones plus it');
  assert.equal(posted[0].date, '2026-02-01');
  // One month of interest on £1000 at 6% AER over 31 days, compounded: the rate
  // is effective, so a year yields exactly 6% and a month is its share of that
  // growth — 1000 × (1.06^(31/365) − 1), not a straight 31/365 slice.
  assert.ok(Math.abs(posted[0].amount - 1000 * (Math.pow(1.06, 31 / 365) - 1)) < 0.01,
    `posted ${posted[0].amount}`);
});

test('a top-up does not restate the postings made before it', () => {
  // The complaint this whole change answers: adding money to a fund must not
  // rewrite what earlier months earned. Post January on £1,000, then buy £500
  // more in April and reconcile — January's entry is left exactly as it was,
  // and only the periods from the deposit on earn on the larger sum.
  const d = fixture();
  d.holdings = [
    ...d.holdings,
    {
      id: 'h_fund', accountId: 'a_inv', type: 'Fund', symbol: 'FUND', name: 'Income Fund',
      qty: 100, avg: 10, price: 10, currency: 'GBP', rate: 5, rateType: 'AER',
      rateStart: '2026-01-01', autoPost: 'monthly',
    },
  ];
  d.trades = [
    { id: 'tr_open', holdingId: 'h_fund', date: '2026-01-01', side: 'Buy', qty: 100, price: 10, currency: 'GBP', fee: 0, fxRate: 1, cash: -1000 },
  ];
  const jan = ok(postDueInterest(d, 'h_fund', '2026-02-01', '2026-01-01')).data;
  const janEntry = jan.transactions.find((t) => t.auto);
  assert.ok(Math.abs(janEntry.amount - 1000 * (Math.pow(1.05, 31 / 365) - 1)) < 0.01, `jan ${janEntry.amount}`);

  // Buy £500 more on 1 April, through the same path the app uses.
  const topped = ok(recordTrade(jan, {
    accountId: 'a_inv', holdingId: 'h_fund', side: 'Buy', qty: 50, price: 10, date: '2026-04-01',
  })).data;
  // Post up to 1 May: February and March are the small sum, April onward larger.
  const next = ok(postDueInterest(topped, 'h_fund', '2026-05-01', '2026-01-01')).data;
  const posted = next.transactions.filter((t) => t.auto).sort((a, b) => (a.date < b.date ? -1 : 1));
  // January's entry is untouched by the deposit.
  assert.ok(Math.abs(posted[0].amount - janEntry.amount) < 0.01, `jan was ${janEntry.amount}, now ${posted[0].amount}`);
  // April, the month the deposit landed, earns on the larger sum *and* on the
  // interest already left invested: £1,500 cost plus what February and March
  // earned, grown for 30 days at 5% AER.
  const april = posted.find((t) => t.date === '2026-05-01');
  const earned = posted
    .filter((t) => t.date < '2026-05-01')
    .reduce((sum, t) => sum + t.amount, 0);
  const grown = 1500 + earned;
  assert.ok(Math.abs(april.amount - grown * (Math.pow(1.05, 30 / 365) - 1)) < 0.01,
    `april ${april.amount}, expected on ${grown}`);
});

test('changing a fund\'s rate leaves the postings already made alone', () => {
  const d = fixture();
  d.holdings = [
    ...d.holdings,
    {
      id: 'h_fund', accountId: 'a_inv', type: 'Fund', symbol: 'FUND', name: 'Income Fund',
      qty: 100, avg: 10, price: 10, currency: 'GBP', rate: 6, rateType: 'AER',
      rateStart: '2026-01-01', autoPost: 'monthly',
    },
  ];
  const first = ok(postDueInterest(d, 'h_fund', '2026-02-01', '2026-01-01')).data;
  const january = first.transactions.find((t) => t.auto);
  assert.ok(Math.abs(january.amount - 1000 * (Math.pow(1.06, 31 / 365) - 1)) < 0.01, `january ${january.amount}`);

  // Raise the rate on 1 February, through the same path the editor uses. The rate
  // holds from that day on: January was earned at 6%, so its entry must not move.
  const raised = ok(updateHolding(first, 'h_fund', { rate: 12 }, { asOf: '2026-02-01' })).data;
  const next = ok(postDueInterest(raised, 'h_fund', '2026-03-01', '2026-01-01')).data;
  const posted = next.transactions.filter((t) => t.auto).sort((a, b) => (a.date < b.date ? -1 : 1));
  assert.equal(posted.length, 2, 'January and February, no restatement');
  // January is exactly as it was posted.
  assert.ok(Math.abs(posted[0].amount - january.amount) < 0.01, `january was ${january.amount}, now ${posted[0].amount}`);
  // February, the month the change took effect, earns at the new 12% — on the
  // cost plus January's interest, since that interest is left invested.
  const grown = 1000 + january.amount;
  assert.ok(Math.abs(posted[1].amount - grown * (Math.pow(1.12, 28 / 365) - 1)) < 0.01,
    `february ${posted[1].amount}, expected on ${grown}`);
});

test('a rate change is recorded as a dated schedule on the holding', () => {
  const d = fixture();
  d.holdings = [
    ...d.holdings,
    {
      id: 'h_fund', accountId: 'a_inv', type: 'Fund', symbol: 'FUND', name: 'Income Fund',
      qty: 100, avg: 10, price: 10, currency: 'GBP', rate: 6, rateType: 'AER',
      rateStart: '2026-01-01', autoPost: 'monthly',
    },
  ];
  const next = ok(updateHolding(d, 'h_fund', { rate: 12 }, { asOf: '2026-02-01' })).data;
  const fund = next.holdings.find((h) => h.id === 'h_fund');
  assert.equal(fund.rate, 12);
  assert.deepEqual(fund.rateChanges, [
    { from: '2026-01-01', rate: 6 },
    { from: '2026-02-01', rate: 12 },
  ]);
});

test('a rate change on the day income began replaces the rate rather than dating it', () => {
  // Nothing has accrued yet, so there is no earlier span to protect and the rate
  // is simply replaced — no schedule is left behind.
  const d = fixture();
  d.holdings = [
    ...d.holdings,
    {
      id: 'h_fund', accountId: 'a_inv', type: 'Fund', symbol: 'FUND', name: 'Income Fund',
      qty: 100, avg: 10, price: 10, currency: 'GBP', rate: 6, rateType: 'AER',
      rateStart: '2026-02-01', autoPost: 'monthly',
    },
  ];
  const next = ok(updateHolding(d, 'h_fund', { rate: 9 }, { asOf: '2026-02-01' })).data;
  const fund = next.holdings.find((h) => h.id === 'h_fund');
  assert.equal(fund.rate, 9);
  assert.equal(fund.rateChanges, undefined);
});

test('correcting a rate twice in a day leaves one change, not two', () => {
  const d = fixture();
  d.holdings = [
    ...d.holdings,
    {
      id: 'h_fund', accountId: 'a_inv', type: 'Fund', symbol: 'FUND', name: 'Income Fund',
      qty: 100, avg: 10, price: 10, currency: 'GBP', rate: 6, rateType: 'AER',
      rateStart: '2026-01-01', autoPost: 'monthly',
    },
  ];
  const once = ok(updateHolding(d, 'h_fund', { rate: 12 }, { asOf: '2026-02-01' })).data;
  const twice = ok(updateHolding(once, 'h_fund', { rate: 8 }, { asOf: '2026-02-01' })).data;
  const fund = twice.holdings.find((h) => h.id === 'h_fund');
  assert.equal(fund.rate, 8);
  assert.deepEqual(fund.rateChanges, [
    { from: '2026-01-01', rate: 6 },
    { from: '2026-02-01', rate: 8 },
  ]);
});

test('a fund with no rate posts nothing', () => {
  const d = fixture();
  d.holdings = [
    ...d.holdings,
    {
      id: 'h_fund', accountId: 'a_inv', type: 'Fund', symbol: 'FUND', name: 'Income Fund',
      qty: 100, avg: 10, price: 10, currency: 'GBP', rateStart: '2026-01-01', autoPost: 'monthly',
    },
  ];
  const r = postDueInterest(d, 'h_fund', '2026-02-01', '2026-01-01');
  assert.equal(r.ok, true);
  assert.equal(r.data, d);
});

test('addHolding keeps a rate only on an income type', () => {
  const d = fixture();
  const income = ok(addHolding(d, {
    accountId: 'a_inv', type: 'Money market', symbol: 'MM', name: 'Money Market',
    qty: 100, avg: 1, price: 1, currency: 'GBP', rate: 4.5, rateType: 'AER', autoPost: 'monthly',
  })).data;
  const added = income.holdings[income.holdings.length - 1];
  assert.equal(added.rate, 4.5);
  assert.equal(added.rateType, 'AER');
  assert.equal(added.autoPost, 'monthly');
  // A stock with the same fields arrives with none of them stored.
  const stock = ok(addHolding(d, {
    accountId: 'a_inv', type: 'Stock', symbol: 'X', name: 'X', qty: 1, avg: 1, price: 1, currency: 'GBP',
    rate: 4.5, rateType: 'AER', autoPost: 'monthly',
  })).data;
  const s = stock.holdings[stock.holdings.length - 1];
  assert.equal(s.rate, undefined);
  assert.equal(s.autoPost, undefined);
});

test('updateHolding sets a fund rate and clears it with null', () => {
  const d = fixture();
  d.holdings = [{ ...d.holdings[0], type: 'Fund' }];
  const set = ok(updateHolding(d, 'h_1', { rate: 3, rateType: 'Gross', autoPost: 'yearly' })).data;
  assert.equal(set.holdings[0].rate, 3);
  assert.equal(set.holdings[0].rateType, 'Gross');
  assert.equal(set.holdings[0].autoPost, 'yearly');
  const cleared = ok(updateHolding(set, 'h_1', { rate: null, autoPost: null })).data;
  assert.equal(cleared.holdings[0].rate, undefined);
  assert.equal(cleared.holdings[0].autoPost, undefined);
  // rateType was left alone by the patch, so it stays.
  assert.equal(cleared.holdings[0].rateType, 'Gross');
});

/* ---------------- dividend fields on a holding ---------------- */

test('a holding can be added with a recorded payment date and a reminder', () => {
  const d = fixture();
  const input = {
    accountId: 'a_inv', type: 'Stock', symbol: 'MSFT', name: 'Microsoft', qty: 1, avg: 1, price: 1, currency: 'GBP',
    dividendPayDate: '2026-12-05',
    dividendReminder: { exDate: '2026-11-12', lead: '1 day before' },
  };
  const h = ok(addHolding(d, input)).data.holdings.find((x) => x.symbol === 'MSFT');
  assert.equal(h.dividendPayDate, '2026-12-05');
  assert.deepEqual(h.dividendReminder, { exDate: '2026-11-12', lead: '1 day before' });
});

test('a holding added without dividend fields carries neither key', () => {
  const d = fixture();
  const h = ok(addHolding(d, { accountId: 'a_inv', type: 'ETF', symbol: 'VUSA', name: 'V', qty: 1, avg: 1, price: 1, currency: 'GBP' })).data.holdings.find((x) => x.symbol === 'VUSA');
  assert.ok(!('dividendPayDate' in h));
  assert.ok(!('dividendReminder' in h));
});

test('an unreadable dividend payment date is refused by name', () => {
  const d = fixture();
  const r = addHolding(d, { accountId: 'a_inv', type: 'Stock', symbol: 'X', name: 'X', qty: 1, avg: 1, price: 1, currency: 'GBP', dividendPayDate: '5 Dec' });
  assert.equal(r.ok, false);
  assert.match(r.error, /payment date/);
});

test('a reminder with an unknown lead time is refused', () => {
  const d = fixture();
  const r = addHolding(d, {
    accountId: 'a_inv', type: 'Stock', symbol: 'X', name: 'X', qty: 1, avg: 1, price: 1, currency: 'GBP',
    dividendReminder: { exDate: '2026-11-12', lead: 'sometime' },
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /reminder time/);
});

test('a reminder with an unreadable ex-date is refused', () => {
  const d = fixture();
  const r = addHolding(d, {
    accountId: 'a_inv', type: 'Stock', symbol: 'X', name: 'X', qty: 1, avg: 1, price: 1, currency: 'GBP',
    dividendReminder: { exDate: 'soon', lead: '1 day before' },
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /ex-dividend date/);
});

test('updating a holding records the payment date and the reminder', () => {
  const d = fixture();
  const next = ok(updateHolding(d, 'h_1', {
    dividendPayDate: '2026-12-05',
    dividendReminder: { exDate: '2026-11-12', lead: '1 week before' },
  })).data;
  const h = next.holdings.find((x) => x.id === 'h_1');
  assert.equal(h.dividendPayDate, '2026-12-05');
  assert.deepEqual(h.dividendReminder, { exDate: '2026-11-12', lead: '1 week before' });
});

test('a null patch clears a dividend field, an undefined one leaves it', () => {
  const d = fixture();
  const withBoth = ok(updateHolding(d, 'h_1', {
    dividendPayDate: '2026-12-05',
    dividendReminder: { exDate: '2026-11-12', lead: '1 day before' },
  })).data;
  // A patch that says nothing about dividends leaves them alone.
  const untouched = ok(updateHolding(withBoth, 'h_1', { price: 150 })).data.holdings.find((x) => x.id === 'h_1');
  assert.equal(untouched.dividendPayDate, '2026-12-05');
  assert.deepEqual(untouched.dividendReminder, { exDate: '2026-11-12', lead: '1 day before' });
  // A null clears each; the key is gone, not an empty value.
  const cleared = ok(updateHolding(withBoth, 'h_1', { dividendPayDate: null, dividendReminder: null })).data.holdings.find((x) => x.id === 'h_1');
  assert.ok(!('dividendPayDate' in cleared));
  assert.ok(!('dividendReminder' in cleared));
});

/* ------------------------- fixed-term maturity ------------------------- */

/* A matured deposit: £10,000 in, £10,450 out, ended a month ago. */
function termFixture() {
  const d = fixture();
  d.categories.push({ id: 'c_int', name: 'Interest', emoji: '💰', color: '#12a150' });
  d.holdings.push({
    id: 'h_dep', accountId: 'a_inv', type: 'Fixed deposit', symbol: 'DEP', name: 'One year deposit',
    qty: 1, avg: 10000, price: 10450, currency: 'GBP',
    term: { principal: 10000, faceValue: 10450, start: '2025-10-01', maturity: '2026-10-01', rate: 4.5 },
  });
  return d;
}

test('redeeming a term moves the face value into the account', () => {
  const d = termFixture();
  const before = d.accounts.find((a) => a.id === 'a_inv').balance;
  const r = redeemTerm(d, 'h_dep', '2026-10-01');
  assert.equal(r.ok, true);
  const after = r.data.accounts.find((a) => a.id === 'a_inv').balance;
  assert.equal(after, before + 10450, 'the whole face value lands as cash');
});

test('redeeming books only the interest as income, never the principal', () => {
  const r = redeemTerm(termFixture(), 'h_dep', '2026-10-01');
  const interest = r.data.transactions.filter((t) => t.auto === 'maturity:h_dep');
  assert.equal(interest.length, 1, 'one income entry, not two');
  assert.equal(interest[0].amount, 450, 'the gain is £450, not the £10,450 face value');
  assert.equal(interest[0].cat, 'c_int', 'filed under Interest');
  assert.equal(interest[0].accountId, 'a_inv');
});

test('redeeming shows the principal moving into cash, marked as not income', () => {
  // The balance jumps by the whole face value, so the ledger has to say where
  // the £10,000 came from: an internal movement the account list draws, which
  // no income or spending figure counts.
  const r = redeemTerm(termFixture(), 'h_dep', '2026-10-01');
  const move = r.data.transactions.find((t) => t.auto === 'maturity:h_dep:principal');
  assert.ok(move, 'the principal is in the ledger');
  assert.equal(move.amount, 10000, 'the principal, not the interest');
  assert.equal(move.internal, true, 'marked as a movement between the user\'s own pots');
  assert.equal(move.accountId, 'a_inv');
  const interest = r.data.transactions.find((t) => t.auto === 'maturity:h_dep');
  assert.equal(Math.round((move.amount + interest.amount) * 100), 1045000,
    'the two entries add up to what the balance moved');
});

test('the principal movement is not counted as income for the month', () => {
  const d = termFixture();
  const r = redeemTerm(d, 'h_dep', '2026-10-01');
  const range = { start: '2026-10-01', end: '2026-10-31', label: 'This month' };
  const totals = totalsByCurrency(r.data, range);
  const gbp = totals.find((c) => c.currency === 'GBP');
  assert.equal(Math.round(gbp.income * 100), 45000, '£450 of interest, not £10,450');
  assert.equal(Math.round(gbp.net * 100), 45000, 'and the net says the same');
});

test('redeeming marks the term closed and it cannot be redeemed twice', () => {
  const r = redeemTerm(termFixture(), 'h_dep', '2026-10-01');
  const h = r.data.holdings.find((x) => x.id === 'h_dep');
  assert.equal(h.term.redeemed, '2026-10-01');
  const again = redeemTerm(r.data, 'h_dep', '2026-10-02');
  assert.equal(again.ok, false, 'a second redemption would move the same cash twice');
  assert.match(again.error, /already been closed/);
});

test('a redeemed term is not counted as a live position', () => {
  // The double-count guard: the money is now cash in the account, so counting
  // the closed holding too would put £10,450 in the portfolio twice.
  const d = termFixture();
  const ctx = (x) => withContext(x, 'GBP');
  const before = portfolioValue(ctx(d));
  const r = redeemTerm(d, 'h_dep', '2026-10-01');
  const after = portfolioValue(ctx(r.data));
  assert.equal(after, before - 10450, 'the holding leaves the portfolio');
  const counted = countedHoldings(r.data).map((h) => h.id);
  assert.equal(counted.includes('h_dep'), false, 'a closed term is not counted');
});

test('redeeming keeps net worth unchanged: cash replaces the holding', () => {
  const d = termFixture();
  const day = new Date('2026-10-01T00:00:00Z');
  const before = netWorth(withContext(d, 'GBP', undefined, day));
  const after = netWorth(withContext(redeemTerm(d, 'h_dep', '2026-10-01').data, 'GBP', undefined, day));
  assert.equal(Math.round(after * 100), Math.round(before * 100),
    'redeeming moves money between two pockets, it does not create or destroy it');
});

test('a share cannot be redeemed', () => {
  const r = redeemTerm(fixture(), 'h_1', '2026-10-01');
  assert.equal(r.ok, false);
  assert.match(r.error, /not a fixed term/);
});

/* ---------------------- early withdrawal ---------------------- */

/* A running deposit: £10,000 in on 1 Oct 2025, £10,450 due 1 Oct 2026, withdrawn
   half way through. */
function runningTerm() {
  const d = termFixture();
  const h = d.holdings.find((x) => x.id === 'h_dep');
  h.term = { principal: 10000, faceValue: 10450, start: '2025-10-01', maturity: '2026-10-01', rate: 4.5 };
  return d;
}

test('withdrawing early pays the principal plus the interest earned so far', () => {
  const d = runningTerm();
  const before = d.accounts.find((a) => a.id === 'a_inv').balance;
  // 182 of the term's 365 days: £450 × 182/365 = £224.38, not the whole £450.
  const r = withdrawTerm(d, 'h_dep', '2026-04-01', 0);
  assert.equal(r.ok, true, r.error);
  const after = r.data.accounts.find((a) => a.id === 'a_inv').balance;
  assert.equal(Math.round((after - before) * 100), 1022438, '£10,000 + £224.38, not the £10,450 face value');
});

test('the penalty is taken off the deposit, which is where a Ghanaian term deposit charges it', () => {
  const d = runningTerm();
  const before = d.accounts.find((a) => a.id === 'a_inv').balance;
  // 20% of the £10,000 deposit is £2,000 — the interest earned (£224.38) is paid
  // in full beside it, so the account receives £8,224.38, less than went in.
  const r = withdrawTerm(d, 'h_dep', '2026-04-01', 20);
  assert.equal(r.ok, true, r.error);
  const after = r.data.accounts.find((a) => a.id === 'a_inv').balance;
  assert.equal(Math.round((after - before) * 100), 822438, '£10,000 + £224.38 − £2,000');
  const h = r.data.holdings.find((x) => x.id === 'h_dep');
  assert.equal(h.term.penalty, 2000, 'the penalty is stored so the record can say what it cost');
});

test('a penalty of 100% returns the interest and nothing else', () => {
  const d = runningTerm();
  const before = d.accounts.find((a) => a.id === 'a_inv').balance;
  const r = withdrawTerm(d, 'h_dep', '2026-04-01', 100);
  assert.equal(r.ok, true, r.error);
  const h = r.data.holdings.find((x) => x.id === 'h_dep');
  assert.equal(h.term.penalty, 10000, 'the whole deposit, which is the cap');
  const after = r.data.accounts.find((a) => a.id === 'a_inv').balance;
  assert.equal(Math.round((after - before) * 100), 22438, 'only the interest comes back');
  // Both figures are still booked: what was earned, and what the charge took.
  const interest = r.data.transactions.find((t) => t.auto === 'withdrawal:h_dep');
  const penalty = r.data.transactions.find((t) => t.auto === 'withdrawal:h_dep:penalty');
  assert.equal(interest.amount, 224.38);
  assert.equal(penalty.amount, -10000);
});

test('an early withdrawal shows the principal coming back, marked as not income', () => {
  const r = withdrawTerm(runningTerm(), 'h_dep', '2026-04-01', 20);
  const move = r.data.transactions.find((t) => t.auto === 'withdrawal:h_dep:principal');
  assert.ok(move, 'the principal is in the ledger');
  assert.equal(move.amount, 10000);
  assert.equal(move.internal, true);
});

test('an early withdrawal records the interest and the penalty as two entries', () => {
  const d = runningTerm();
  d.categories.push({ id: 'c_fee', name: 'Investment Fees', emoji: '📊', color: '#e5484d' });
  const r = withdrawTerm(d, 'h_dep', '2026-04-01', 20);
  const interest = r.data.transactions.find((t) => t.auto === 'withdrawal:h_dep');
  const penalty = r.data.transactions.find((t) => t.auto === 'withdrawal:h_dep:penalty');
  assert.equal(Math.round(interest.amount * 100), 22438, 'the interest earned is the whole £224.38');
  assert.equal(interest.cat, 'c_int', 'filed under Interest');
  assert.equal(Math.round(penalty.amount * 100), -200000, 'the charge is a negative entry of its own');
  assert.equal(penalty.cat, 'c_fee', 'filed under the fees category, not as a smaller gain');
  assert.match(penalty.payee, /^Penalty · /);
  assert.equal(Math.round((interest.amount + penalty.amount) * 100), -177562,
    'what the two entries leave: the charge is bigger than the interest');
});

test('a charge stated as an amount or as a share of the interest is taken as written', () => {
  const byAmount = withdrawTerm(runningTerm(), 'h_dep', '2026-04-01', { base: 'amount', value: 35 });
  assert.equal(byAmount.ok, true, byAmount.error);
  assert.equal(byAmount.data.holdings.find((h) => h.id === 'h_dep').term.penalty, 35,
    'the fee is the figure on the statement');
  const byInterest = withdrawTerm(runningTerm(), 'h_dep', '2026-04-01', { base: 'interest', value: 100 });
  assert.equal(byInterest.ok, true, byInterest.error);
  assert.equal(byInterest.data.holdings.find((h) => h.id === 'h_dep').term.penalty, 224.38,
    'the whole interest, and not a penny of the deposit');
  const bad = withdrawTerm(runningTerm(), 'h_dep', '2026-04-01', { base: 'amount', value: -5 });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'Enter the penalty as an amount.');
});

test('interest paid upfront is taken back as its own entry, and stored', () => {
  const d = runningTerm();
  // The whole interest credited on day one, the way a discounted deposit pays it.
  d.transactions.unshift({
    id: 't_upfront', accountId: 'a_inv', date: '2025-09-01', amount: 300,
    cat: 'c_int', payee: 'Interest', auto: 'h_dep:2025-09-01',
  });
  const before = d.accounts.find((a) => a.id === 'a_inv').balance;
  const r = withdrawTerm(d, 'h_dep', '2026-04-01', 0);
  assert.equal(r.ok, true, r.error);
  const claw = r.data.transactions.find((t) => t.auto === 'withdrawal:h_dep:clawback');
  assert.ok(claw, 'the unearned interest is a row of its own');
  assert.equal(Math.round(claw.amount * 100), -Math.round((300 - 224.38) * 100), '£75.62 goes back');
  assert.equal(r.data.transactions.find((t) => t.auto === 'withdrawal:h_dep'), undefined,
    'and no interest is booked again at the exit');
  const h = r.data.holdings.find((x) => x.id === 'h_dep');
  assert.equal(h.term.clawback, 75.62, 'the record carries what was recovered');
  assert.equal(h.term.paid, 300, 'and what had already been paid');
  const after = r.data.accounts.find((a) => a.id === 'a_inv').balance;
  assert.equal(Math.round((after - before) * 100), Math.round((10000 - 75.62) * 100),
    'the deposit less the interest taken back');
});

test('a withdrawn term is closed and cannot be withdrawn twice', () => {
  const r = withdrawTerm(runningTerm(), 'h_dep', '2026-04-01', 0);
  const h = r.data.holdings.find((x) => x.id === 'h_dep');
  assert.equal(h.term.redeemed, '2026-04-01');
  assert.equal(countedHoldings(r.data).some((x) => x.id === 'h_dep'), false, 'a closed term is not a position');
  const again = withdrawTerm(r.data, 'h_dep', '2026-04-02', 0);
  assert.equal(again.ok, false);
  assert.match(again.error, /already been closed/);
});

test('a matured term is cashed out, not withdrawn early', () => {
  const r = withdrawTerm(termFixture(), 'h_dep', '2026-10-01', 0);
  assert.equal(r.ok, false);
  assert.match(r.error, /has matured/);
});

test('a withdrawal cannot be dated before the term started', () => {
  const r = withdrawTerm(runningTerm(), 'h_dep', '2025-09-01', 0);
  assert.equal(r.ok, false);
  assert.match(r.error, /on or after the term started/);
});

test('a penalty outside 0–100 is refused by name', () => {
  const r = withdrawTerm(runningTerm(), 'h_dep', '2026-04-01', 120);
  assert.equal(r.ok, false);
  assert.match(r.error, /between 0 and 100/);
});

test('a share cannot be withdrawn from', () => {
  const r = withdrawTerm(fixture(), 'h_1', '2026-04-01', 0);
  assert.equal(r.ok, false);
  assert.match(r.error, /not a fixed term/);
});

test('withdrawing early with no penalty keeps net worth whole', () => {
  const d = runningTerm();
  const day = new Date('2026-04-01T00:00:00Z');
  const before = netWorth(withContext(d, 'GBP', undefined, day));
  const after = netWorth(withContext(withdrawTerm(d, 'h_dep', '2026-04-01', 0).data, 'GBP', undefined, day));
  assert.equal(Math.round(after * 100), Math.round(before * 100),
    'cash replaces the holding, so the money has not moved');
});

test('a penalty is a real loss, and net worth falls by exactly that', () => {
  const d = runningTerm();
  const day = new Date('2026-04-01T00:00:00Z');
  const before = netWorth(withContext(d, 'GBP', undefined, day));
  const after = netWorth(withContext(withdrawTerm(d, 'h_dep', '2026-04-01', 20).data, 'GBP', undefined, day));
  assert.equal(Math.round((before - after) * 100), 200000, 'the £2,000 charge is money gone, not moved');
});

test('a rollover compounds the interest when asked', () => {
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-10-01', 'principal+interest');
  assert.equal(r.ok, true);
  const old = r.data.holdings.find((h) => h.id === 'h_dep');
  assert.ok(old.term.rolledInto, 'the old term points at the new one');
  const next = r.data.holdings.find((h) => h.id === old.term.rolledInto);
  assert.equal(next.term.principal, 10450, 'the whole face value rolls');
  assert.equal(next.term.start, '2026-10-01');
  assert.equal(next.term.maturity, '2027-10-01', 'a one-year term rolls into another');
  assert.equal(r.data.transactions.filter((t) => t.auto === 'rollover:h_dep').length, 0,
    'nothing is paid out when it all rolls');
});

test('a principal-only rollover pays the interest to the account', () => {
  const d = termFixture();
  const before = d.accounts.find((a) => a.id === 'a_inv').balance;
  const r = rolloverTermInto(d, 'h_dep', '2026-10-01', 'principal');
  const after = r.data.accounts.find((a) => a.id === 'a_inv').balance;
  assert.equal(after, before + 450, 'the interest is paid out');
  const next = r.data.holdings.find((h) => h.id !== 'h_dep' && h.term);
  assert.equal(next.term.principal, 10000, 'only the principal rolls');
});

test('a rollover keeps net worth whole at the moment it is made', () => {
  const d = termFixture();
  // Pinned to the rollover day: a term accrues from its start, so comparing at
  // the real clock would measure interest earned since, not money invented.
  const day = new Date('2026-10-01T00:00:00Z');
  const before = netWorth(withContext(d, 'GBP', undefined, day));
  for (const basis of ['principal', 'principal+interest']) {
    const after = netWorth(withContext(rolloverTermInto(d, 'h_dep', '2026-10-01', basis).data, 'GBP', undefined, day));
    assert.equal(Math.round(after * 100), Math.round(before * 100), `${basis}: no money invented or lost`);
  }
});

test('a rollover cannot be dated in the future', () => {
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-10-05', 'principal+interest', { asOf: '2026-10-01' });
  assert.equal(r.ok, false, 'money cannot have come back on a day that has not happened');
  assert.match(r.error, /future/);
});

test('a rollover takes the length the user chose', () => {
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-10-01', 'principal+interest', { days: 91 });
  assert.equal(r.ok, true);
  const old = r.data.holdings.find((h) => h.id === 'h_dep');
  const next = r.data.holdings.find((h) => h.id === old.term.rolledInto);
  assert.equal(next.term.maturity, '2026-12-31', '91 days from 1 October');
});

test('a rollover with no length repeats the old term, in days', () => {
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-10-01', 'principal+interest');
  const old = r.data.holdings.find((h) => h.id === 'h_dep');
  const next = r.data.holdings.find((h) => h.id === old.term.rolledInto);
  assert.equal(next.term.maturity, '2027-10-01', 'the same one-year term');
});

test('a rollover refuses a length that is not a positive number', () => {
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-10-01', 'principal+interest', { days: 0 });
  assert.equal(r.ok, false);
  assert.match(r.error, /how long/);
});

test('the new term carries a backlink to the one it came from', () => {
  // Without this the term the user now holds cannot say it is a renewal — the
  // bug that made a rollover look like it had not happened.
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-10-01', 'principal+interest');
  const old = r.data.holdings.find((h) => h.id === 'h_dep');
  const next = r.data.holdings.find((h) => h.id === old.term.rolledInto);
  assert.equal(next.term.rolledFrom, 'h_dep');
});

test('the new term is named by its own length, not the old name', () => {
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-10-01', 'principal+interest', { days: 91 });
  const old = r.data.holdings.find((h) => h.id === 'h_dep');
  const next = r.data.holdings.find((h) => h.id === old.term.rolledInto);
  assert.equal(next.name, '91 day fixed deposit');
  assert.notEqual(next.name, old.name, 'the two rows are distinguishable');
});

test('a rollover dated today is allowed', () => {
  // The term matures on 2026-10-01, so that is the earliest day it can be
  // rolled over; a day before is refused as not yet matured, which the next
  // test covers.
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-10-01', 'principal+interest', { asOf: '2026-10-01' });
  assert.equal(r.ok, true);
});

test('a rollover before maturity is still refused, and says why', () => {
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-09-30', 'principal+interest', { asOf: '2026-10-01' });
  assert.equal(r.ok, false);
  assert.match(r.error, /not matured yet/);
});

test('the future-date guard is off when no day is supplied', () => {
  // The mutation is clock-free: a caller with no `asOf` (a backfill, a test)
  // keeps the old behaviour rather than being silently refused.
  const r = rolloverTermInto(termFixture(), 'h_dep', '2030-01-01', 'principal+interest');
  assert.equal(r.ok, true);
});

test('a new rate applies to the new term only', () => {
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-10-01', 'principal+interest', { rate: 3.1 });
  assert.equal(r.ok, true);
  const old = r.data.holdings.find((h) => h.id === 'h_dep');
  const next = r.data.holdings.find((h) => h.id === old.term.rolledInto);
  assert.equal(old.term.rate, 4.5, 'the old term keeps the rate it earned at');
  assert.equal(next.term.rate, 3.1, 'the new term carries the rate the user renewed at');
});

test('a new rate reworks the new term face value from that rate', () => {
  const same = rolloverTermInto(termFixture(), 'h_dep', '2026-10-01', 'principal+interest');
  const lower = rolloverTermInto(termFixture(), 'h_dep', '2026-10-01', 'principal+interest', { rate: 1 });
  const faceOf = (r) => {
    const old = r.data.holdings.find((h) => h.id === 'h_dep');
    return r.data.holdings.find((h) => h.id === old.term.rolledInto).term.faceValue;
  };
  assert.ok(faceOf(lower) < faceOf(same), 'a lower rate earns less over the same span');
});

test('a blank rate keeps the old one, so the common renewal changes nothing', () => {
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-10-01', 'principal+interest');
  const old = r.data.holdings.find((h) => h.id === 'h_dep');
  const next = r.data.holdings.find((h) => h.id === old.term.rolledInto);
  assert.equal(next.term.rate, 4.5, 'the rate carries over');
});

test('a negative rate is refused', () => {
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-10-01', 'principal+interest', { rate: -1 });
  assert.equal(r.ok, false);
  assert.match(r.error, /rate/);
});

test('a rolled-over term is closed and its successor is counted', () => {
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-10-01', 'principal+interest');
  const counted = countedHoldings(r.data).map((h) => h.id);
  assert.equal(counted.includes('h_dep'), false, 'the old term is closed');
  assert.equal(counted.length, 2, 'the new term joins the share');
});

test('the redeemed flag round-trips through storage', () => {
  const r = redeemTerm(termFixture(), 'h_dep', '2026-10-01');
  const stored = toStored(r.data);
  const back = fromStored(stored);
  const h = back.holdings.find((x) => x.id === 'h_dep');
  assert.equal(h.term.redeemed, '2026-10-01', 'a redeemed term survives a save and load');
  // And the round trip is byte-for-byte, so an unrelated field cannot drift.
  assert.deepEqual(toStored(back), stored);
});

test('a blob written before maturity existed still loads', () => {
  const d = termFixture();
  const stored = toStored(d);
  // Remove the new keys, as a blob from an older build would not have them.
  for (const h of stored.holdings) if (h.term) { delete h.term.redeemed; delete h.term.rolledInto; }
  const back = fromStored(stored);
  const h = back.holdings.find((x) => x.id === 'h_dep');
  assert.equal(h.term.redeemed, undefined);
  assert.equal(h.term.principal, 10000);
});

test('a term whose closure dates are the wrong type is dropped, not trusted', () => {
  const stored = JSON.parse(JSON.stringify(toStored(termFixture())));
  const term = stored.holdings.find((h) => h.id === 'h_dep').term;
  // A hand-edited blob: `redeemed` as a number would make every later
  // `redeemed` check truthy-but-unreadable. `parseStored` is the validating
  // path a real load takes, so the bad row is what has to be dropped.
  term.redeemed = 20261001;
  const parsed = parseStored(stored);
  assert.ok(parsed, 'the rest of the blob still loads');
  assert.equal(parsed.holdings.find((h) => h.id === 'h_dep'), undefined, 'the bad row is dropped');
});

/* ---------------- bugs the first pass missed ---------------- */

test('a term cannot be redeemed before it matures', () => {
  // The screen only shows the maturity card once the date has passed, but the
  // mutation is the guard: an early redemption would credit interest the term
  // has not earned yet, as if the bank had already paid it.
  const r = redeemTerm(termFixture(), 'h_dep', '2026-01-01');
  assert.equal(r.ok, false);
  assert.match(r.error, /has not matured/);
});

test('a term cannot be rolled over before it matures', () => {
  const r = rolloverTermInto(termFixture(), 'h_dep', '2026-01-01', 'principal');
  assert.equal(r.ok, false);
  assert.match(r.error, /has not matured/);
});

test('interest the poster already paid is not paid a second time on redemption', () => {
  // A term with autoPost credits its interest to cash monthly. By maturity the
  // whole gain is already in the account, so redemption must add only what the
  // term is still worth — crediting the face value would pay the interest twice.
  const d = termFixture();
  d.holdings.find((h) => h.id === 'h_dep').term.autoPost = 'monthly';
  const posted = postDueInterest(d, 'h_dep', '2026-10-01', '2025-10-01');
  const paid = posted.data.transactions
    .filter((t) => t.auto && t.auto.startsWith('h_dep:'))
    .reduce((s, t) => s + t.amount, 0);
  assert.ok(paid > 400, `the poster paid the interest (${paid})`);

  const before = posted.data.accounts.find((a) => a.id === 'a_inv').balance;
  const r = redeemTerm(posted.data, 'h_dep', '2026-10-01');
  assert.equal(r.ok, true);
  const after = r.data.accounts.find((a) => a.id === 'a_inv').balance;

  // The invariant: cash already posted plus what redemption credits equals the
  // face value, to the penny. Monthly rounding overshoots by a couple of pence,
  // so it is the total that has to be exact, not the principal alone.
  assert.equal(Math.round((paid + (after - before)) * 100), Math.round(10450 * 100));

  // The income recorded is what the term earned, no more. Monthly postings round
  // to the penny and overshoot by a couple of pence, so the redemption books the
  // difference — including a small negative one — rather than leaving income
  // overstated.
  const income = r.data.transactions
    .filter((t) => t.accountId === 'a_inv' && /^(h_dep:|maturity:h_dep$)/.test(t.auto ?? ''))
    .reduce((s, t) => s + t.amount, 0);
  assert.equal(Math.round(income * 100), Math.round(450 * 100), `income booked is ${income}, term earned 450`);
});

test('an autoPost term does not gain value twice while it runs', () => {
  // The bug this pins: the holding is counted at its accrued value *and* the
  // posted interest sits in cash, so the account reads high by the interest.
  // The term's value must be net of what has already been paid out, so the two
  // together still sum to the face value.
  const d = termFixture();
  d.holdings.find((h) => h.id === 'h_dep').term.autoPost = 'monthly';
  const day = new Date('2026-10-01T00:00:00Z');
  const before = netWorth(withContext(d, 'GBP', undefined, day));
  const posted = postDueInterest(d, 'h_dep', '2026-10-01', '2025-10-01');
  const after = netWorth(withContext(posted.data, 'GBP', undefined, day));
  // Posting interest moves value from the term into cash; it creates none. If
  // the term were still counted at its full accrued value the total would rise
  // by the interest, which is the double count this pins.
  assert.equal(Math.round(after * 100), Math.round(before * 100), `before ${before}, after ${after}`);
});

/* ---- Invite links --------------------------------------------------------- */

test('sharing a goal makes an invite code, and an edit keeps it', () => {
  const d = demoData();
  const personal = d.goals.find((g) => !g.shared);
  const shared = shareGoal(d, personal.id);
  assert.ok(shared.ok);
  const goal = shared.data.goals.find((g) => g.id === personal.id);
  assert.match(goal.shared.invite, /^[2-9A-Z]{4}-[2-9A-Z]{4}$/);

  const edited = editGoal(shared.data, personal.id, { name: 'Renamed' });
  assert.ok(edited.ok);
  const after = edited.data.goals.find((g) => g.id === personal.id);
  assert.equal(after.shared.invite, goal.shared.invite, 'the link survives an edit');
});

test('a goal shared with nobody is still shared, so its link is not lost', () => {
  const d = demoData();
  const personal = d.goals.find((g) => !g.shared);
  const shared = shareGoal(d, personal.id);
  assert.ok(shared.ok);
  // The editor sends no `shared` at all when nobody is named; the goal must not
  // quietly become personal again, which is what dropped the invite before.
  const edited = editGoal(shared.data, personal.id, { name: 'Renamed' });
  assert.ok(edited.ok);
  assert.ok(edited.data.goals.find((g) => g.id === personal.id).shared);
});

test('a shared goal with no code is given one, and only once', () => {
  const d = demoData();
  const goal = d.goals.find((g) => g.shared);
  const legacy = {
    ...d,
    goals: d.goals.map((g) =>
      g.id === goal.id ? { ...g, shared: { ...g.shared, invite: undefined } } : g,
    ),
  };
  const fixed = ensureGoalInvite(legacy, goal.id);
  assert.ok(fixed.ok);
  const code = fixed.data.goals.find((g) => g.id === goal.id).shared.invite;
  assert.match(code, /^[2-9A-Z]{4}-[2-9A-Z]{4}$/);

  const again = ensureGoalInvite(fixed.data, goal.id);
  assert.ok(again.ok);
  assert.equal(again.data.goals.find((g) => g.id === goal.id).shared.invite, code);
});

test('joining from an invite creates the goal with the sender on it', () => {
  const d = demoData();
  const invite = {
    code: 'AB34-CD67',
    goal: { name: 'Iceland 2028', target: 4500, currency: 'GBP', due: '2028-02-01', from: 'Sam' },
  };
  const joined = joinGoal(d, invite, '2026-11-29');
  assert.ok(joined.ok);
  const goal = joined.data.goals.find((g) => g.shared?.invite === 'AB34-CD67');
  assert.ok(goal, 'the goal is in the ledger');
  assert.equal(goal.name, 'Iceland 2028');
  assert.equal(goal.target, 4500);
  assert.equal(goal.currency, 'GBP');
  assert.equal(goal.shared.people.length, 1);
  assert.equal(goal.shared.people[0].name, 'Sam');
  assert.equal(goal.created, '2026-11-29');
});

test('joining the same goal twice is refused', () => {
  const d = demoData();
  const invite = {
    code: 'AB34-CD67',
    goal: { name: 'Iceland 2028', target: 4500, currency: 'GBP', due: '2028-02-01', from: 'Sam' },
  };
  const once = joinGoal(d, invite, '2026-11-29');
  assert.ok(once.ok);
  const twice = joinGoal(once.data, invite, '2026-11-29');
  assert.equal(twice.ok, false);
  assert.match(twice.error, /already on this goal/);
});

test('an invite that will not validate creates nothing', () => {
  const d = demoData();
  const bad = {
    code: 'AB34-CD67',
    goal: { name: '  ', target: 0, currency: 'GBP', due: '2028-02-01', from: 'Sam' },
  };
  assert.equal(joinGoal(d, bad, '2026-11-29').ok, false);
});

test('a balance is rounded to its currency, and the record says the same figure', () => {
  // A yen has no hundredths. An account opened at 4895.78 survived in memory and
  // came back from the next load as 4896, and a half-yen entry moved the balance
  // by one while the record said nought — so deleting it could not undo it.
  let d = starterData();
  d = addWallet(d, { name: 'Yen', emoji: '👛', tint: '#123456', note: '', currency: 'JPY' }).data;
  const wallet = d.wallets[d.wallets.length - 1];
  d = addAccount(d, {
    walletId: wallet.id, name: 'Cash', emoji: '🏦', type: 'Bank', currency: 'JPY', balance: 4895.78,
  }).data;
  const account = d.accounts[d.accounts.length - 1];
  assert.equal(account.balance, 4896, 'the opening balance is a whole yen');
  assert.deepEqual(
    fromStored(parseStored(toStored(d))).accounts.find((a) => a.id === account.id).balance,
    account.balance,
    'and a save and load do not move it',
  );

  const added = addTransaction(d, { accountId: account.id, date: '2026-01-01', amount: 0.5, cat: '', payee: 'Half' });
  assert.ok(added.ok);
  const tx = added.data.transactions[0];
  assert.equal(tx.amount, 1, 'the entry stores what moved');
  const afterAdd = added.data.accounts.find((a) => a.id === account.id).balance;
  assert.equal(afterAdd, account.balance + 1);

  const removed = deleteTransaction(added.data, tx.id);
  assert.equal(
    removed.data.accounts.find((a) => a.id === account.id).balance,
    account.balance,
    'deleting it puts the balance back exactly',
  );
});
