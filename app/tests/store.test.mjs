/* Allfold — store tests.

   The store is where money becomes integers and where a corrupt blob must not
   take the app down. Both are the kind of rule that is easy to break by accident
   and expensive to notice later, so they are pinned here.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { memoryStore } from '../src/logic/storage.ts';
import {
  DATA_KEY, clearData, emptyData, fromStored, loadData, parseStored, saveData, seedData, startEmpty, toStored,
} from '../src/logic/store.ts';
import { fromMinor, toMinor } from '../src/logic/money.ts';
import { demoData } from '../src/data/demo.ts';
import { netWorth } from '../src/logic/finance.ts';
import { seedRates } from '../src/logic/rates.ts';

/* ---------------- minor units ---------------- */

test('an amount round-trips through minor units exactly', () => {
  for (const v of [0, 1, 0.01, 0.1, 0.29, 12.34, 2841.62, -418.3, 1_850_000]) {
    assert.equal(fromMinor(toMinor(v, 'GBP'), 'GBP'), v, `${v} did not round-trip`);
  }
});

test('minor units follow the currency’s own decimal count', () => {
  // The yen has no minor unit, so 52,000 stores as 52000, not 5,200,000.
  assert.equal(toMinor(52000, 'JPY'), 52000);
  // The dinar has three, so 1.234 stores as 1234.
  assert.equal(toMinor(1.234, 'KWD'), 1234);
  assert.equal(toMinor(12.34, 'GBP'), 1234);
});

test('a balance built from minor units does not drift', () => {
  // The failure this exists to prevent: ten stored decimals of 0.10 sum to
  // 0.9999999999999999, which is less than 1.
  let minor = 0;
  for (let i = 0; i < 10; i++) minor += toMinor(0.1, 'GBP');
  assert.equal(fromMinor(minor, 'GBP'), 1);
  assert.ok(minor === 100);
});

/* ---------------- seed and first run ---------------- */

test('a first run seeds the store and reports that it did', () => {
  const kv = memoryStore();
  const { data, seeded } = loadData(kv);
  assert.equal(seeded, true);
  assert.ok(data.accounts.length > 0);
  // The seed is written back, so the next load is a real read.
  assert.ok(kv.get(DATA_KEY));
  const second = loadData(kv);
  assert.equal(second.seeded, false);
});

test('the seed round-trips to the same totals', () => {
  const kv = memoryStore();
  const { data } = loadData(kv);
  // The figures a screen shows must not move because the data took a trip
  // through minor units.
  const before = netWorth(demoData('GBP'));
  const after = netWorth({ ...data, displayCurrency: 'GBP', rates: seedRates(), today: data.today });
  assert.equal(after.toFixed(2), before.toFixed(2));
});

/* ---------------- save and load ---------------- */

test('saved data survives a reload', () => {
  const kv = memoryStore();
  const { data } = loadData(kv);
  data.accounts[0].balance = 1234.56;
  saveData(kv, data);

  const reloaded = loadData(kv);
  assert.equal(reloaded.seeded, false);
  assert.equal(reloaded.data.accounts[0].balance, 1234.56);
});

test('clearData empties the store so the next load reseeds', () => {
  const kv = memoryStore();
  loadData(kv);
  clearData(kv);
  const { seeded } = loadData(kv);
  assert.equal(seeded, true);
});

/* ---------------- corrupt and hostile input ---------------- */

test('a corrupt blob falls back to the seed rather than throwing', () => {
  const kv = memoryStore({ [DATA_KEY]: '{not json' });
  const { data, seeded } = loadData(kv);
  assert.equal(seeded, true);
  assert.ok(data.wallets.length > 0);
});

test('a wrong version is refused', () => {
  assert.equal(parseStored({ version: 99, wallets: [{ id: 'w', name: 'n', emoji: 'e', tint: 't' }] }), null);
});

test('a blob with no wallets key at all is corrupt, not empty', () => {
  // Absent or non-list `wallets` is a blob we cannot trust; only an empty *list*
  // is a real empty ledger.
  assert.equal(parseStored({ version: 1 }), null);
  assert.equal(parseStored({ version: 1, wallets: 'nope' }), null);
});

test('an empty wallet list is a valid empty ledger, not a corrupt blob', () => {
  // The distinction matters: treating empty as corrupt is what made a deleted
  // ledger come back as demo data on the next load.
  const parsed = parseStored({ version: 1, wallets: [] });
  assert.ok(parsed);
  assert.deepEqual(parsed.wallets, []);
});

test('an empty ledger round-trips without reseeding', () => {
  const kv = memoryStore({ [DATA_KEY]: JSON.stringify(toStored(emptyData())) });
  const { data, seeded } = loadData(kv);
  assert.equal(seeded, false, 'an empty ledger must not be reported as seeded');
  assert.equal(data.wallets.length, 0);
  // And it stays empty on the next load, rather than the seed reappearing.
  const again = loadData(kv);
  assert.equal(again.data.wallets.length, 0);
});

test('startEmpty persists a fresh ledger that survives a reload', () => {
  const kv = memoryStore();
  loadData(kv); // first run seeds
  const empty = startEmpty(kv);
  assert.equal(empty.wallets.length, 0);
  const reloaded = loadData(kv);
  assert.equal(reloaded.data.wallets.length, 0);
  assert.equal(reloaded.seeded, false);
});

test('a fresh start carries the core categories, so the picker is never blank', () => {
  const kv = memoryStore();
  const fresh = startEmpty(kv);
  assert.ok(fresh.categories.length > 0, 'a fresh start must have categories to label with');
  // But nothing that could be mistaken for the user's money.
  assert.equal(fresh.wallets.length, 0);
  assert.equal(fresh.accounts.length, 0);
  assert.equal(fresh.transactions.length, 0);
  // And the categories survive a reload rather than reseeding.
  const reloaded = loadData(kv);
  assert.equal(reloaded.data.categories.length, fresh.categories.length);
});

test('the seeded categories are all unique and usable', () => {
  const fresh = startEmpty(memoryStore());
  const ids = new Set(fresh.categories.map((c) => c.id));
  assert.equal(ids.size, fresh.categories.length, 'seeded category ids collide');
  for (const c of fresh.categories) {
    assert.ok(c.name.trim().length > 0, 'a seeded category has no name');
    assert.ok(c.emoji.trim().length > 0, `${c.name} has no emoji`);
    assert.equal(c.parentId, undefined, 'a seeded category should be top-level');
  }
});

test('one bad row is dropped without discarding the rest', () => {
  const stored = {
    version: 1,
    wallets: [{ id: 'w1', name: 'W', emoji: '👛', tint: '#000' }],
    accounts: [
      { id: 'a1', walletId: 'w1', name: 'Good', emoji: '🏦', type: 'Bank', currency: 'GBP', balanceMinor: 100 },
      { id: 'a2', walletId: 'w1', name: 'Bad type', emoji: '🏦', type: 'Nonsense', currency: 'GBP', balanceMinor: 100 },
      { id: 'a3', walletId: 'w1', name: 'Bad currency', emoji: '🏦', type: 'Bank', currency: 'XXX', balanceMinor: 100 },
      { id: 'a4', walletId: 'w1', name: 'Bad balance', emoji: '🏦', type: 'Bank', currency: 'GBP', balanceMinor: 'lots' },
    ],
  };
  const parsed = parseStored(stored);
  assert.ok(parsed);
  assert.deepEqual(parsed.accounts.map((a) => a.id), ['a1']);
});

test('a transaction whose account is missing is dropped, not shown in the wrong currency', () => {
  const stored = {
    version: 1,
    wallets: [{ id: 'w1', name: 'W', emoji: '👛', tint: '#000' }],
    accounts: [{ id: 'a1', walletId: 'w1', name: 'A', emoji: '🏦', type: 'Bank', currency: 'GBP', balanceMinor: 100 }],
    transactions: [
      { id: 't1', accountId: 'a1', date: '2026-11-01', amountMinor: -500, cat: 'c_food', payee: 'Good' },
      { id: 't2', accountId: 'gone', date: '2026-11-01', amountMinor: -500, cat: 'c_food', payee: 'Orphan' },
    ],
  };
  const loaded = fromStored(parseStored(stored));
  assert.deepEqual(loaded.transactions.map((t) => t.payee), ['Good']);
});

test('a transaction keeps the currency of its own account', () => {
  const stored = {
    version: 1,
    wallets: [{ id: 'w1', name: 'W', emoji: '👛', tint: '#000' }],
    accounts: [
      { id: 'gbp', walletId: 'w1', name: 'GBP', emoji: '🏦', type: 'Bank', currency: 'GBP', balanceMinor: 0 },
      { id: 'jpy', walletId: 'w1', name: 'JPY', emoji: '🏦', type: 'Bank', currency: 'JPY', balanceMinor: 0 },
    ],
    transactions: [
      { id: 't1', accountId: 'jpy', date: '2026-11-01', amountMinor: -52000, cat: 'c_food', payee: 'Ramen' },
    ],
  };
  const loaded = fromStored(parseStored(stored));
  // 52,000 minor units of JPY is ¥52,000 — no minor unit to divide by.
  assert.equal(loaded.transactions[0].amount, -52000);
});

/* ---------------- toStored / fromStored are inverse ---------------- */

test('toStored and fromStored round-trip the seed exactly', () => {
  const seed = seedData();
  const back = fromStored(toStored(seed));
  assert.deepEqual(back.accounts, seed.accounts);
  assert.deepEqual(back.holdings, seed.holdings);
  assert.deepEqual(back.transactions, seed.transactions);
  assert.deepEqual(back.budgets, seed.budgets);
  assert.deepEqual(back.planned, seed.planned);
});
