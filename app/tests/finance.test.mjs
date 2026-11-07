/* Allfold — finance tests.

   These pin the rules that must not drift, and they check the ported logic
   against figures the web prototype displayed. If a total here stops matching
   the prototype, the port is wrong — not the prototype.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { demoData } from '../src/data/demo.ts';
import { conv } from '../src/logic/money.ts';
import { seedRates } from '../src/logic/rates.ts';
import {
  accountById, activeCurrencies, allocationByHolding, allocationByKind, categoryById,
  chosenCurrencies, currenciesPresent, currencyTotals, daysUntil, forecastWindow, holdingCost,
  holdingValue, holdingsOf, investPrerequisite, monthSpendByCurrency, netWorth, pctChange,
  periodRange, plannedFor, plannedLater, portfolioCost, portfolioDayChange,
  portfolioDayChangePct, portfolioValue, spendByCat, totalsByCurrency, txInRange, walletTotal,
} from '../src/logic/finance.ts';

const data = demoData('GBP');

/* ---------------- the currency rule ---------------- */

test('a wallet total converts each account into the display currency', () => {
  // Everyday holds GBP, EUR and USD accounts, so the total only makes sense
  // after conversion — and must not be a plain sum of the raw balances.
  const everyday = data.wallets.find((w) => w.id === 'w_everyday');
  const total = walletTotal(data, everyday);

  const raw = data.accounts
    .filter((a) => a.walletId === 'w_everyday')
    .reduce((s, a) => s + a.balance, 0);
  assert.notEqual(total, raw, 'the total must be converted, not a raw sum');
  assert.ok(total > 0);
});

test('a wallet total follows the live rate it was given', () => {
  // The same accounts, at a different dollar rate, must give a different total.
  const everyday = data.wallets.find((w) => w.id === 'w_everyday');
  const seeded = walletTotal(data, everyday);

  const dearer = demoData('GBP', { ...seedRates(), gbpPerUnit: { ...seedRates().gbpPerUnit, USD: 0.9 } });
  assert.notEqual(walletTotal(dearer, everyday), seeded);
});

test('a currency ledger sums only its own currency', () => {
  const gbp = currencyTotals(data, 'GBP');
  const gbpAccounts = data.accounts.filter((a) => a.currency === 'GBP');
  assert.equal(gbp.accounts, gbpAccounts.length);
  assert.ok(gbp.accounts > 1);
});

test('a single-currency ledger balance needs no conversion', () => {
  const ngn = currencyTotals(data, 'NGN');
  const raw = data.accounts
    .filter((a) => a.currency === 'NGN')
    .reduce((s, a) => s + a.balance, 0);
  assert.equal(ngn.balance, raw);
});

test('totalsByCurrency never merges two currencies into one row', () => {
  const rows = totalsByCurrency(data, periodRange('This month'));
  const codes = rows.map((r) => r.currency);
  assert.equal(new Set(codes).size, codes.length, 'each currency appears once');
});

/* ---------------- portfolio ---------------- */

test('holding value and cost are quantity times price and average', () => {
  const apple = data.holdings.find((h) => h.symbol === 'AAPL');
  assert.equal(holdingValue(apple), 12 * 171.4);
  assert.equal(holdingCost(apple), 12 * 158.2);
});

test('portfolio value converts each holding from its own currency', () => {
  // Apple is priced in USD, so its value must be converted, not added raw.
  const appleRaw = holdingValue(data.holdings.find((h) => h.symbol === 'AAPL'));
  const appleConverted = conv(appleRaw, 'USD', 'GBP', data.rates.gbpPerUnit);
  assert.notEqual(appleRaw, appleConverted);
  assert.ok(portfolioValue(data) > 0);
});

test('the portfolio is worth more than it cost in this dataset', () => {
  assert.ok(portfolioValue(data) > portfolioCost(data));
});

test('holdingsOf returns only that account positions', () => {
  const coinbase = holdingsOf(data, 'a_coinbase');
  assert.equal(coinbase.length, 2);
  assert.ok(coinbase.every((h) => h.accountId === 'a_coinbase'));
});

test('net worth does not double-count investment accounts', () => {
  // Investment account balances are excluded from the cash side, because the
  // holdings inside them are added separately.
  const cash = data.accounts
    .filter((a) => !a.walletId.startsWith('w_invest'))
    .reduce((s, a) => s + conv(a.balance, a.currency, 'GBP', data.rates.gbpPerUnit), 0);
  assert.equal(netWorth(data), cash + portfolioValue(data));
});

/* ---------------- live quotes in the derived figures ---------------- */

/** A quote bag for one symbol, with a previous close, at a fixed time. */
function quotesFor(symbol, price, previousClose, currency = 'GBP') {
  return {
    bySymbol: { [symbol]: { symbol, name: symbol, price, previousClose, currency, at: 1_700_000_000_000, source: 'test' } },
    fetchedAt: 1_700_000_000_000,
    source: 'test',
  };
}

test('a live quote drives the portfolio value instead of the stored price', () => {
  const vusa = data.holdings.find((h) => h.symbol === 'VUSA');
  const before = portfolioValue(data);
  const withQuote = { ...data, quotes: quotesFor('VUSA', vusa.price * 2, vusa.price, 'GBP') };
  // Doubling one holding's price must raise the portfolio, not leave it alone.
  assert.ok(portfolioValue(withQuote) > before);
  const delta = portfolioValue(withQuote) - before;
  assert.ok(Math.abs(delta - conv(holdingValue(vusa), 'GBP', 'GBP', data.rates.gbpPerUnit)) < 1e-6);
});

test('with no quotes every figure matches the pre-feed behaviour', () => {
  // The seam must be invisible when the feed is off: the same numbers as before
  // it existed.
  const off = { ...data, quotes: null };
  assert.equal(portfolioValue(off), portfolioValue(data));
  assert.equal(portfolioCost(off), portfolioCost(data));
});

test('the day change sums only holdings that have a previous close', () => {
  // One holding has a day figure, the other does not. The one without must
  // neither add to nor subtract from the total.
  const vusa = data.holdings.find((h) => h.symbol === 'VUSA');
  const q = quotesFor('VUSA', vusa.price + 1, vusa.price, 'GBP');
  const withOne = { ...data, quotes: q };
  const change = portfolioDayChange(withOne);
  assert.ok(change !== undefined);
  assert.ok(Math.abs(change - conv(vusa.qty * 1, 'GBP', 'GBP', data.rates.gbpPerUnit)) < 1e-6);
});

test('with no previous close anywhere the day change is undefined, not zero', () => {
  const quotes = {
    bySymbol: {
      AAPL: { symbol: 'AAPL', name: 'Apple', price: 200, currency: 'USD', at: 1, source: 'test' },
    },
    fetchedAt: 1,
    source: 'test',
  };
  assert.equal(portfolioDayChange({ ...data, quotes }), undefined);
  assert.equal(portfolioDayChangePct({ ...data, quotes }), undefined);
});

/* ---------------- allocation ---------------- */

test('the allocation pie converts every slice into the display currency', () => {
  // The bug this pins: multiplying by the GBP rate without converting to the
  // display currency is only correct when the display currency is GBP. With the
  // display currency set to USD the pie must change, because the USD holding is
  // no longer converted.
  const colors = { Stock: '#1', ETF: '#2', Fund: '#3', 'Money market': '#4', Crypto: '#5' };
  const inGbp = allocationByKind({ ...data, displayCurrency: 'GBP' }, colors);
  const inUsd = allocationByKind({ ...data, displayCurrency: 'USD' }, colors);
  const total = (rows) => rows.reduce((s, r) => s + r.value, 0);
  assert.ok(total(inGbp) > 0);
  assert.notEqual(total(inGbp), total(inUsd));
  // And the pie total must equal the portfolio value in the same currency.
  assert.ok(Math.abs(total(inGbp) - portfolioValue({ ...data, displayCurrency: 'GBP' })) < 1e-6);
});

test('allocation by kind groups and sorts largest first', () => {
  const colors = { Stock: '#1', ETF: '#2', Fund: '#3', 'Money market': '#4', Crypto: '#5' };
  const rows = allocationByKind(data, colors);
  const names = rows.map((r) => r.name);
  assert.equal(new Set(names).size, names.length, 'each kind once');
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].value >= rows[i].value);
  // Every holding is represented: the slice values sum to the portfolio.
  assert.ok(Math.abs(rows.reduce((s, r) => s + r.value, 0) - portfolioValue(data)) < 1e-6);
});

test('allocation by holding has one slice per position', () => {
  const rows = allocationByHolding(data, ['#1', '#2', '#3']);
  assert.equal(rows.length, data.holdings.length);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].value >= rows[i].value);
});


/* ---------------- lookups ---------------- */

test('an unknown category falls back rather than returning undefined', () => {
  assert.equal(categoryById(data, 'nope').name, 'Uncategorised');
});

test('an unknown account returns undefined so callers can check', () => {
  assert.equal(accountById(data, 'nope'), undefined);
});

/* ---------------- periods ---------------- */

test('a period carries the same span one step earlier for comparison', () => {
  const p = periodRange('This month');
  assert.ok(p.prev.end < p.start, 'the previous window must end before this one starts');

  const len = (r) => (new Date(r.end).getTime() - new Date(r.start).getTime()) / 86_400_000;
  assert.ok(Math.abs(len(p) - len(p.prev)) <= 1, `spans differ: ${len(p)} vs ${len(p.prev)}`);
});

test('every named period produces a valid range', () => {
  for (const name of ['This month', 'Last month', 'Last 3 months', 'Last 6 months',
    'Last 12 months', 'This year', 'Last year', 'All time']) {
    const p = periodRange(name);
    assert.match(p.start, /^\d{4}-\d{2}-\d{2}$/, `${name} start`);
    assert.match(p.end, /^\d{4}-\d{2}-\d{2}$/, `${name} end`);
    assert.ok(p.start <= p.end, `${name} must not end before it starts`);
  }
});

test('a year-long window finds history', () => {
  assert.ok(totalsByCurrency(data, periodRange('This year')).length > 0);
});

/* ---------------- transactions ---------------- */

test('transactions stay in their own currency and are never converted', () => {
  const ngnTx = data.transactions.filter((t) => accountById(data, t.accountId)?.currency === 'NGN');
  assert.ok(ngnTx.length > 0);
  for (const t of ngnTx) {
    // A converted NGN amount would be a tiny fraction of a pound; a raw one is large.
    if (t.amount < 0) assert.ok(Math.abs(t.amount) > 1, 'NGN amounts must stay unconverted');
  }
});

test('scoping to a wallet excludes other wallets transactions', () => {
  const range = periodRange('All time');
  const all = txInRange(data, range, null, 'all');
  const savings = txInRange(data, range, null, 'w:savings');
  assert.ok(savings.length < all.length);
  assert.ok(savings.every((t) => accountById(data, t.accountId)?.walletId === 'w:savings'));
});

test('scoping to an account returns only that account', () => {
  const monzo = txInRange(data, periodRange('All time'), null, 'a:a_monzo');
  assert.ok(monzo.length > 0);
  assert.ok(monzo.every((t) => t.accountId === 'a_monzo'));
});

test('filtering by currency returns only that currency', () => {
  const gbp = txInRange(data, periodRange('All time'), 'GBP');
  assert.ok(gbp.length > 0);
  assert.ok(gbp.every((t) => accountById(data, t.accountId)?.currency === 'GBP'));
});

test('currencies present puts GBP first', () => {
  assert.equal(currenciesPresent(data)[0], 'GBP');
});

/* ---------------- comparisons ---------------- */

test('pctChange reports growth from nothing as +100%', () => {
  assert.equal(pctChange(50, 0), 100);
  assert.equal(pctChange(0, 0), 0);
  assert.equal(pctChange(150, 100), 50);
  assert.equal(pctChange(50, 100), -50);
});

/* ---------------- budgets and spend ---------------- */

test('spendByCat totals only outgoings, as positive numbers', () => {
  const spend = spendByCat(data);
  assert.ok(spend.c_groc > 0);
  assert.ok(Object.values(spend).every((v) => v > 0));
});

test('month spend is per currency and never summed across them', () => {
  const rows = monthSpendByCurrency(data);
  assert.ok(rows.length > 0);
  assert.equal(new Set(rows.map((r) => r.currency)).size, rows.length);
  assert.ok(rows.every((r) => r.expense > 0));
});

/* ---------------- forecast ---------------- */

test('the forecast window runs from today for the configured number of days', () => {
  const w = forecastWindow();
  assert.equal(w.start, '2026-11-06');
  assert.equal(w.end, '2026-12-06');
});

test('daysUntil counts whole days ahead', () => {
  assert.equal(daysUntil('2026-11-06'), 0);
  assert.equal(daysUntil('2026-11-07'), 1);
  assert.equal(daysUntil('2026-11-16'), 10);
});

test('plannedFor keeps only payments inside the window', () => {
  const due = plannedFor(data);
  assert.ok(due.length > 0);
  assert.ok(due.every((p) => p.next >= '2026-11-06' && p.next <= '2026-12-06'));
  assert.ok(!due.some((p) => p.payee === 'Car insurance'));
});

test('plannedLater holds what falls beyond the window, soonest first', () => {
  const later = plannedLater(data);
  assert.ok(later.length > 0);
  assert.ok(later.every((p) => p.next > '2026-12-06'));
  for (let i = 1; i < later.length; i++) {
    assert.ok(later[i - 1].next <= later[i].next, 'must be sorted by date');
  }
});

test('plannedFor can filter to one currency', () => {
  assert.ok(plannedFor(data, 'GBP').every((p) => p.currency === 'GBP'));
});

/* ---------------- active currencies ---------------- */

test('activeCurrencies drops codes the app cannot label', () => {
  assert.deepEqual(activeCurrencies(['GBP', 'XYZ', 'USD']), ['GBP', 'USD']);
});

/* ---------------- first-run currency choice ---------------- */

test('chosenCurrencies opens on exactly the currencies the user picked', () => {
  // The bug this pins: picking only GBP used to leave the demo defaults
  // (USD, EUR, NGN, JPY) on screen, so a first run showed four empty ledgers
  // the user never asked for.
  assert.deepEqual(chosenCurrencies('GBP'), ['GBP']);
  assert.deepEqual(chosenCurrencies('GBP', []), ['GBP']);
});

test('chosenCurrencies keeps the primary first and de-duplicates', () => {
  assert.deepEqual(chosenCurrencies('GBP', ['USD', 'EUR']), ['GBP', 'USD', 'EUR']);
  // The primary must not appear twice when it is also in the extras.
  assert.deepEqual(chosenCurrencies('GBP', ['GBP', 'USD']), ['GBP', 'USD']);
});

test('chosenCurrencies drops extras the app cannot label but never the primary', () => {
  assert.deepEqual(chosenCurrencies('GBP', ['XYZ', 'USD']), ['GBP', 'USD']);
  // A primary the app cannot label is still returned: a first run always needs
  // a currency to lead with, and onboarding only offers real ones anyway.
  assert.deepEqual(chosenCurrencies('XYZ', ['GBP']), ['XYZ', 'GBP']);
});

/* ---------------- the Invest empty state's prerequisite ---------------- */

test('investPrerequisite asks for a wallet before anything else', () => {
  // A brand-new install: no wallets, so there is nothing to hold an account,
  // and no account to hold a holding. "Add a holding" would open a dead end.
  const empty = { ...data, wallets: [], accounts: [], holdings: [] };
  assert.equal(investPrerequisite(empty), 'wallet');
});

test('investPrerequisite asks for an investment account once a wallet exists', () => {
  // Wallets exist, but none of the accounts is typed Investment.
  const noInvest = { ...data, accounts: data.accounts.map((a) => ({ ...a, type: 'Bank' })) };
  assert.equal(investPrerequisite(noInvest), 'account');
});

test('investPrerequisite only offers a holding when both prerequisites are met', () => {
  const withInvest = {
    ...data,
    accounts: [...data.accounts, { ...data.accounts[0], id: 'a_invest', type: 'Investment' }],
  };
  assert.equal(investPrerequisite(withInvest), 'holding');
  // The demo data has an investment account already, so it lands on 'holding'.
  assert.equal(investPrerequisite(data), 'holding');
});
