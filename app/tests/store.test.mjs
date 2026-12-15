/* Allfold — store tests.

   The store is where money becomes integers and where a corrupt blob must not
   take the app down. Both are the type of rule that is easy to break by accident
   and expensive to notice later, so they are pinned here.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { memoryStore } from '../src/logic/storage.ts';
import {
  DATA_KEY,
  DEMO_VERSION,
  SAVE_FAILED,
  applySave,
  clearData,
  emptyData,
  fromStored,
  loadData,
  parseStored,
  saveData,
  seedData,
  startEmpty,
  toStored,
} from '../src/logic/store.ts';
import { fromMinor, toMinor } from '../src/logic/money.ts';
import { INVOICE_DETAIL_FIELDS } from '../src/types.ts';
import { demoData } from '../src/data/demo.ts';
import { netWorth } from '../src/logic/finance.ts';
import { DEMO_TODAY } from '../src/logic/finance.ts';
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
  // …and it is still the sample, so the banner keeps saying so: the stamp, not
  // "was it written a moment ago", is what answers that. Reading it the other way
  // hid the banner from the second open and let the launch-time interest posting
  // rewrite the demo (a write drops the stamp, and the demo could then never be
  // refreshed by a `DEMO_VERSION` bump).
  const second = loadData(kv);
  assert.equal(second.seeded, true, 'a stamped blob is still the sample');
});

test('the seed round-trips to the same totals', () => {
  const kv = memoryStore();
  const { data } = loadData(kv);
  // The figures a screen shows must not move because the data took a trip
  // through minor units. `today` is attached here because the loaded blob does
  // not carry it — a term holding accrues to the day, so a valuation without a
  // date cannot run at all, and a real screen always has one from `withContext`.
  const before = netWorth(demoData('GBP'));
  const after = netWorth({ ...data, displayCurrency: 'GBP', rates: seedRates(), today: DEMO_TODAY });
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

test('a deleted category survives a save and load as a tombstone', () => {
  const kv = memoryStore();
  const { data } = loadData(kv);
  data.categories[0] = { ...data.categories[0], deleted: true };
  saveData(kv, data);

  const reloaded = loadData(kv);
  // The flag round-trips: a tombstone that came back live would reappear in the
  // pickers and look like the delete silently failed.
  assert.equal(reloaded.data.categories[0].deleted, true);
});

test('a blob with a non-boolean deleted flag keeps the category, live', () => {
  const kv = memoryStore();
  const { data } = loadData(kv);
  saveData(kv, data);
  const raw = JSON.parse(kv.get(DATA_KEY));
  // A hand-edited blob: `deleted` should be a boolean. The category is still
  // usable, so the row is kept — only a real `true` counts as a tombstone.
  raw.categories[0].deleted = 'yes';
  kv.set(DATA_KEY, JSON.stringify(raw));

  const reloaded = loadData(kv);
  const kept = reloaded.data.categories.find((c) => c.id === raw.categories[0].id);
  assert.ok(kept, 'the category is kept');
  assert.notEqual(kept.deleted, true);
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
  const empty = startEmpty(kv).data;
  assert.equal(empty.wallets.length, 0);
  const reloaded = loadData(kv);
  assert.equal(reloaded.data.wallets.length, 0);
  assert.equal(reloaded.seeded, false);
});

test('a fresh start carries the whole catalogue, so the picker is never blank', () => {
  const kv = memoryStore();
  const fresh = startEmpty(kv).data;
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
  const fresh = startEmpty(memoryStore()).data;
  const ids = new Set(fresh.categories.map((c) => c.id));
  assert.equal(ids.size, fresh.categories.length, 'seeded category ids collide');
  const byId = new Map(fresh.categories.map((c) => [c.id, c]));
  for (const c of fresh.categories) {
    assert.ok(c.name.trim().length > 0, 'a seeded category has no name');
    assert.ok(c.emoji.trim().length > 0, `${c.name} has no emoji`);
    // A parent must exist; the tree may be any depth, so a parent being a child
    // itself is fine. A dangling parent would break every roll-up.
    if (c.parentId !== undefined) {
      const parent = byId.get(c.parentId);
      assert.ok(parent, `${c.name} names a parent that is not in the catalogue`);
    }
  }
  // Names are unique among siblings — the rule `addCategory` enforces. A
  // name-only check would wrongly flag "Coffee" under two different parents.
  const siblingKeys = fresh.categories.map((c) => `${c.parentId ?? ''}\u0000${c.name.toLowerCase()}`);
  assert.equal(new Set(siblingKeys).size, siblingKeys.length, 'two seeded siblings share a name');
});

test('the investment categories are subcategories of Investments', () => {
  // The request that produced these: investment income and charges belong under
  // Investments, not loose at the top level beside it.
  const fresh = startEmpty(memoryStore()).data;
  const investments = fresh.categories.find((c) => c.name === 'Investments');
  assert.ok(investments, 'there is an Investments category');
  assert.equal(investments.parentId, undefined, 'Investments is top-level');
  for (const name of ['Dividends', 'Capital Gains', 'Investment Fees', 'Brokerage Fees']) {
    const child = fresh.categories.find((c) => c.name === name);
    assert.ok(child, `${name} is seeded`);
    assert.equal(child.parentId, investments.id, `${name} nests under Investments`);
  }
});

test('a catalogue that gained entries tops up an existing blob', () => {
  // The bug this fixes: new categories shipped in the catalogue never reached a
  // saved blob, so the picker kept showing the old list. A blob with no
  // catalogueVersion is from before the field existed, so it is topped up.
  const kv = memoryStore({
    [DATA_KEY]: JSON.stringify({
      version: 1,
      wallets: [{ id: 'w1', name: 'Everyday', emoji: '💳', tint: '#2f6bff', note: '', currency: 'GBP' }],
      // The user has two of their own and none of the investment ones.
      categories: [
        { id: 'c_mine', name: 'My Own Label', emoji: '🏷️', color: '#000000' },
        { id: 'c_food_dining', name: 'Food & Dining', emoji: '🍽️', color: '#f5a524' },
      ],
      accounts: [], holdings: [], transactions: [], transfers: [], trades: [], budgets: [], planned: [], invoices: [],
    }),
  });
  const { data } = loadData(kv);
  assert.ok(data.categories.some((c) => c.name === 'My Own Label'), 'the user\'s own category survives');
  assert.ok(data.categories.some((c) => c.name === 'Dividends'), 'a new catalogue entry is added');
  assert.equal(
    data.categories.filter((c) => c.name === 'Food & Dining').length,
    1,
    'a category the user already has is not duplicated',
  );
});

test('a user\'s edits to a seeded category are not overwritten by the top-up', () => {
  const kv = memoryStore({
    [DATA_KEY]: JSON.stringify({
      version: 1,
      wallets: [{ id: 'w1', name: 'Everyday', emoji: '💳', tint: '#2f6bff', note: '', currency: 'GBP' }],
      categories: [{ id: 'c_groceries', name: 'Groceries', emoji: '🥕', color: '#123456' }],
      accounts: [], holdings: [], transactions: [], transfers: [], trades: [], budgets: [], planned: [], invoices: [],
    }),
  });
  const { data } = loadData(kv);
  const groceries = data.categories.find((c) => c.name === 'Groceries');
  assert.equal(groceries.emoji, '🥕', 'the user\'s emoji is kept');
  assert.equal(groceries.color, '#123456', 'the user\'s colour is kept');
});

test('a blob already on the current catalogue is not topped up, so deletions stick', () => {
  // A user who deletes a seeded category must not have it come back on the next
  // load. Once the blob carries the current catalogueVersion, nothing is added.
  const kv = memoryStore();
  startEmpty(kv);
  // Delete a category the way the app would, then reload.
  const blob = JSON.parse(kv.get(DATA_KEY));
  blob.categories = blob.categories.filter((c) => c.name !== 'Dividends');
  kv.set(DATA_KEY, JSON.stringify(blob));
  const { data } = loadData(kv);
  assert.equal(data.categories.some((c) => c.name === 'Dividends'), false, 'the deletion stuck');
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

test('an internal movement round-trips, and a plain entry stores no flag', () => {
  const seed = seedData();
  const acct = seed.accounts[0];
  seed.transactions = [
    { id: 't_move', accountId: acct.id, date: '2026-11-02', amount: 5000, cat: '', payee: 'FD — cashed out', internal: true },
    { id: 't_plain', accountId: acct.id, date: '2026-11-03', amount: -5, cat: '', payee: 'Coffee' },
  ];
  const stored = toStored(seed).transactions;
  assert.equal(stored.find((t) => t.id === 't_move').internal, true);
  assert.equal('internal' in stored.find((t) => t.id === 't_plain'), false, 'absent, not false');
  const back = fromStored(toStored(seed)).transactions;
  assert.equal(back.find((t) => t.id === 't_move').internal, true);
  assert.equal(back.find((t) => t.id === 't_plain').internal, undefined);
});

test('a fixed-term holding round-trips its terms through minor units', () => {
  // The seed carries fixed-term holdings, so the exact round-trip above already
  // covers the happy path. This pins the shape directly: the two money figures
  // are stored in the holding's own currency's minor units and come back as the
  // same numbers, and the dates and rate survive untouched.
  const seed = seedData();
  const termHolding = seed.holdings.find((h) => h.term);
  assert.ok(termHolding, 'the seed needs a fixed-term holding');
  const back = fromStored(toStored(seed)).holdings.find((h) => h.id === termHolding.id);
  assert.deepEqual(back.term, termHolding.term);
});

test('an income holding round-trips its rate and schedule', () => {
  const seed = seedData();
  const income = {
    id: 'h_income', accountId: seed.accounts[0].id, type: 'Money market', symbol: 'MM',
    name: 'Money Market', qty: 100, avg: 1, price: 1.02, currency: 'GBP',
    rate: 4.5, rateType: 'AER', rateStart: '2026-02-01', autoPost: 'monthly',
    rateChanges: [
      { from: '2026-02-01', rate: 4.0 },
      { from: '2026-05-01', rate: 4.5 },
    ],
  };
  const back = fromStored(toStored({ ...seed, holdings: [...seed.holdings, income] }))
    .holdings.find((h) => h.id === 'h_income');
  assert.deepEqual(back, income);
});

test('an invoice round-trips its optional details', () => {
  const seed = seedData();
  const inv = {
    id: 'inv_1', payee: 'Acme Design Co', amount: 1250.5, currency: 'GBP', due: '2026-12-01',
    note: 'November retainer', details: { number: 'INV-0042', email: 'accounts@acme.co', terms: 'Due within 30 days' },
  };
  const back = fromStored(toStored({ ...seed, invoices: [inv] })).invoices.find((i) => i.id === 'inv_1');
  assert.deepEqual(back, inv);
});

test('a simple invoice stores no details key at all', () => {
  const seed = seedData();
  const inv = { id: 'inv_2', payee: 'Acme', amount: 10, currency: 'GBP', due: '2026-12-01', note: '' };
  const stored = toStored({ ...seed, invoices: [inv] });
  assert.ok(!('details' in stored.invoices[0]), 'an invoice with no details has no details key');
  const back = fromStored(stored).invoices.find((i) => i.id === 'inv_2');
  assert.equal(back.details, undefined);
});

test('the demo carries one invoice with a full details block, and it round-trips', () => {
  const data = demoData('GBP');
  const full = data.invoices.find((i) => i.details);
  assert.ok(full, 'the demo shows a fuller invoice, not only simple ones');
  // Every field the editor offers is filled in the demo, so a user opening it sees
  // the whole section rather than a partly-filled example.
  assert.equal(Object.keys(full.details).length, INVOICE_DETAIL_FIELDS.length);
  const back = fromStored(toStored({ ...seedData(), invoices: data.invoices })).invoices.find((i) => i.id === full.id);
  assert.deepEqual(back.details, full.details);
});

test('an invoice whose details are not strings is dropped, not printed as junk', () => {
  // A hand-edited blob is the only way to get here; the invoice is refused rather
  // than half-read, so a number can never reach the PDF.
  const bad = {
    version: 1, wallets: [{ id: 'w', name: 'n', emoji: 'e', tint: 't', currency: 'GBP' }],
    categories: [], accounts: [], holdings: [], transactions: [], transfers: [], trades: [], budgets: [], planned: [],
    invoices: [
      { id: 'inv_bad', payee: 'X', amountMinor: 100, currency: 'GBP', due: '2026-01-01', note: '', details: { number: 42 } },
      { id: 'inv_ok', payee: 'Y', amountMinor: 100, currency: 'GBP', due: '2026-01-01', note: '', details: { number: 'INV-1' } },
    ],
  };
  const parsed = parseStored(bad);
  assert.equal(parsed.invoices.length, 1, 'the malformed invoice is dropped');
  assert.equal(parsed.invoices[0].id, 'inv_ok');
});

test('a holding with a malformed term is dropped, and the rest survive', () => {
  // The store's rule is that one bad row cannot discard the rest. A term whose
  // money figures are not numbers cannot be read, so that holding is dropped
  // while every other row in the blob is kept.
  const seed = seedData();
  const stored = toStored(seed);
  const bad = stored.holdings.find((h) => h.term);
  delete bad.term.faceValueMinor;
  const parsed = parseStored(stored);
  assert.ok(parsed, 'the blob as a whole still parses');
  assert.equal(parsed.holdings.some((h) => h.id === bad.id), false, 'the bad holding was dropped');
  assert.equal(parsed.holdings.length, seed.holdings.length - 1, 'the others survived');
});

/* ---------------- one currency per wallet ---------------- */

test('a legacy blob with no wallet currency is given one, and the accounts stay', () => {
  // Written before wallets had a currency: a GBP wallet with a GBP account.
  const kv = memoryStore({
    [DATA_KEY]: JSON.stringify({
      version: 1,
      wallets: [{ id: 'w1', name: 'Everyday', emoji: '💳', tint: '#2f6bff', note: '' }],
      accounts: [{ id: 'a1', walletId: 'w1', name: 'Current', emoji: '🏦', type: 'Bank', currency: 'GBP', balanceMinor: 10000 }],
      categories: [],
      transactions: [],
      transfers: [],
      budgets: [],
      planned: [],
      invoices: [],
    }),
  });
  const { data } = loadData(kv);
  assert.equal(data.wallets.length, 1);
  assert.equal(data.wallets[0].currency, 'GBP', 'the wallet took a currency');
  assert.equal(data.accounts.length, 1, 'the account was not dropped');
  assert.equal(data.accounts[0].walletId, 'w1', 'the account stayed where it was');
});

test('a legacy multi-currency wallet is split, and no account is lost', () => {
  // The old shape this rule replaced: one wallet holding GBP and USD.
  const kv = memoryStore({
    [DATA_KEY]: JSON.stringify({
      version: 1,
      wallets: [{ id: 'w1', name: 'Everyday', emoji: '💳', tint: '#2f6bff', note: '' }],
      accounts: [
        { id: 'a1', walletId: 'w1', name: 'Current', emoji: '🏦', type: 'Bank', currency: 'GBP', balanceMinor: 10000 },
        { id: 'a2', walletId: 'w1', name: 'Dollars', emoji: '💵', type: 'Bank', currency: 'USD', balanceMinor: 5000 },
      ],
      categories: [],
      transactions: [],
      transfers: [],
      budgets: [],
      planned: [],
      invoices: [],
    }),
  });
  const { data } = loadData(kv);
  assert.equal(data.wallets.length, 2, 'the wallet was split in two');
  const gbp = data.wallets.find((w) => w.currency === 'GBP');
  const usd = data.wallets.find((w) => w.currency === 'USD');
  assert.ok(gbp && usd, 'both currencies got a wallet');
  assert.equal(data.accounts.length, 2, 'no account was dropped');
  assert.equal(data.accounts.find((a) => a.id === 'a1').walletId, gbp.id);
  assert.equal(data.accounts.find((a) => a.id === 'a2').walletId, usd.id);
});

test('a legacy multi-currency INVESTMENT wallet is left whole, not split', () => {
  // The carve-out applied to the migration: a plain multi-currency wallet is
  // split (above), but an investment wallet is the one wallet allowed to hold
  // several currencies, so splitting it would break the pie it exists to hold.
  const kv = memoryStore({
    [DATA_KEY]: JSON.stringify({
      version: 1,
      wallets: [{ id: 'w1', name: 'Investments', emoji: '📈', tint: '#7b5cff', note: '', investment: true }],
      accounts: [
        { id: 'a1', walletId: 'w1', name: 'Stocks', emoji: '📈', type: 'Investment', currency: 'GBP', balanceMinor: 10000 },
        { id: 'a2', walletId: 'w1', name: 'US Brokerage', emoji: '🏛️', type: 'Investment', currency: 'USD', balanceMinor: 5000 },
      ],
      categories: [], transactions: [], transfers: [], budgets: [], planned: [], invoices: [],
    }),
  });
  const { data } = loadData(kv);
  assert.equal(data.wallets.length, 1, 'the investment wallet was not split');
  assert.equal(data.wallets[0].id, 'w1');
  assert.equal(data.wallets[0].investment, true);
  assert.equal(data.wallets[0].currency, 'GBP', 'it took the first currency it holds as its reporting one');
  assert.equal(data.accounts.length, 2, 'no account was dropped');
  assert.ok(data.accounts.every((a) => a.walletId === 'w1'), 'both accounts stayed in it');
});

test('the split is stable, so reloading does not keep creating wallets', () => {
  const blob = JSON.stringify({
    version: 1,
    wallets: [{ id: 'w1', name: 'Everyday', emoji: '💳', tint: '#2f6bff', note: '' }],
    accounts: [
      { id: 'a1', walletId: 'w1', name: 'Current', emoji: '🏦', type: 'Bank', currency: 'GBP', balanceMinor: 10000 },
      { id: 'a2', walletId: 'w1', name: 'Dollars', emoji: '💵', type: 'Bank', currency: 'USD', balanceMinor: 5000 },
    ],
    categories: [], transactions: [], transfers: [], budgets: [], planned: [], invoices: [],
  });
  const first = loadData(memoryStore({ [DATA_KEY]: blob })).data;
  const second = loadData(memoryStore({ [DATA_KEY]: blob })).data;
  assert.deepEqual(second.wallets.map((w) => w.id), first.wallets.map((w) => w.id));
});

test('a wallet already in one currency is left exactly as it was', () => {
  const kv = memoryStore({
    [DATA_KEY]: JSON.stringify({
      version: 1,
      wallets: [{ id: 'w1', name: 'Everyday', emoji: '💳', tint: '#2f6bff', note: 'mine', currency: 'GBP' }],
      accounts: [{ id: 'a1', walletId: 'w1', name: 'Current', emoji: '🏦', type: 'Bank', currency: 'GBP', balanceMinor: 10000 }],
      categories: [], transactions: [], transfers: [], budgets: [], planned: [], invoices: [],
    }),
  });
  const { data } = loadData(kv);
  assert.equal(data.wallets.length, 1);
  assert.deepEqual(data.wallets[0], { id: 'w1', name: 'Everyday', emoji: '💳', tint: '#2f6bff', note: 'mine', currency: 'GBP' });
});

test('a currency-less wallet falls back to the primary currency, not hardcoded GBP', () => {
  // A legacy wallet with no accounts and no currency. Its owner's primary is
  // USD, so the migrated wallet must be USD — a hardcoded GBP would silently
  // put a pound wallet in front of a dollar user.
  const kv = memoryStore({
    [DATA_KEY]: JSON.stringify({
      version: 1,
      wallets: [{ id: 'w1', name: 'Empty', emoji: '💼', tint: '#2f6bff', note: '' }],
      accounts: [],
      categories: [], transactions: [], transfers: [], budgets: [], planned: [], invoices: [],
    }),
  });
  const { data } = loadData(kv, 'USD');
  assert.equal(data.wallets[0].currency, 'USD');
});

test('a transaction with no account is dropped, not stored as GBP', () => {
  // The old code kept such a row and wrote its amount as GBP minor units, so a
  // euro transaction whose account had gone was stored as a pound figure. The
  // comment claimed it was dropped; this pins that it now is.
  const kv = memoryStore({
    [DATA_KEY]: JSON.stringify({
      version: 1,
      wallets: [{ id: 'w1', name: 'Everyday', emoji: '💳', tint: '#2f6bff', note: '', currency: 'EUR' }],
      accounts: [{ id: 'a1', walletId: 'w1', name: 'Bank', emoji: '🏦', type: 'Bank', currency: 'EUR', balanceMinor: 0 }],
      categories: [{ id: 'c1', name: 'Food', emoji: '🍔', color: '#000' }],
      transactions: [
        { id: 't1', accountId: 'a1', date: '2026-01-01', cat: 'c1', payee: 'Kept', amountMinor: 500 },
        { id: 't2', accountId: 'gone', date: '2026-01-02', cat: 'c1', payee: 'Orphan', amountMinor: 999 },
      ],
      transfers: [], budgets: [], planned: [], invoices: [],
    }),
  });
  const { data } = loadData(kv);
  assert.deepEqual(data.transactions.map((t) => t.id), ['t1'], 'the orphaned row is dropped');
  assert.equal(data.transactions[0].amount, 5, 'the kept row keeps its own currency scale');
});

/* ---------------- the demo's own trades ---------------- */

test('every demo holding is exactly the sum of its trades', () => {
  // The demo shows holdings *and* a trade history, and the two have to agree:
  // the position is what the trades left behind, not a separate made-up figure.
  // If someone edits a holding without touching its trades, the history screen
  // and the position disagree, and one of them is lying to the user.
  //
  // The cost is walked the way the app walks it — average cost, so a buy adds
  // what it paid and a sell removes the running average for the units it takes
  // out. A sell therefore leaves the average where it was, which is the rule a
  // naive "signed quantity × price" sum gets wrong the moment a demo holds a
  // position it has partly sold.
  const data = demoData('GBP');
  for (const h of data.holdings) {
    // A fixed-term investment is entered directly, not traded: nothing quotes it
    // and nothing buys or sells it after the start, so it has no trade history
    // and the rule below does not apply to it.
    if (h.term) continue;
    const trades = data.trades
      .filter((t) => t.holdingId === h.id)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    assert.ok(trades.length > 0, `${h.symbol} has no trade history`);
    let qty = 0;
    let cost = 0;
    for (const t of trades) {
      if (t.side === 'Buy') {
        qty += t.qty;
        cost += t.qty * t.price;
      } else if (qty > 0) {
        const sold = Math.min(t.qty, qty);
        cost -= (cost / qty) * sold;
        qty -= sold;
      }
    }
    assert.ok(Math.abs(qty - h.qty) < 1e-9, `${h.symbol} quantity is the trades' net`);
    assert.ok(Math.abs(cost / qty - h.avg) < 0.01, `${h.symbol} average is the trades' weighted cost`);
  }
});

test('every demo trade stores the cash its own formula implies', () => {
  // The stored `cash` is what moves the account balance, so it must be the same
  // figure recordTrade would compute from the trade's own inputs — otherwise the
  // history and the balance were built by two different rules.
  const data = demoData('GBP');
  for (const t of data.trades) {
    const gross = t.qty * t.price * t.fxRate;
    const charges = t.fee + (t.fxFee ?? 0);
    const expected = t.side === 'Buy' ? -(gross + charges) : gross - charges;
    assert.ok(Math.abs(expected - t.cash) < 0.01, `${t.id} cash is ${t.cash}, formula gives ${expected}`);
  }
});

test('the FX fee survives a save and load', () => {
  // The fee moves real cash, so losing it on reload would silently change a
  // balance. Round-trip a trade that carries one, and one that does not.
  const seed = seedData();
  const withFee = {
    ...seed,
    trades: [
      {
        id: 'tr_fee', holdingId: seed.holdings[0].id, date: '2026-02-01', side: 'Buy',
        qty: 2, price: 100, currency: 'USD', fee: 1.5, fxFee: 0.24, fxRate: 0.8,
        cash: -161.74, note: '',
      },
      {
        id: 'tr_plain', holdingId: seed.holdings[0].id, date: '2026-02-01', side: 'Buy',
        qty: 1, price: 10, currency: 'GBP', fee: 0, fxRate: 1, cash: -10, note: '',
      },
    ],
  };
  const back = fromStored(toStored(withFee));
  const fee = back.trades.find((t) => t.id === 'tr_fee');
  const plain = back.trades.find((t) => t.id === 'tr_plain');
  assert.equal(fee.fxFee, 0.24);
  assert.equal(plain.fxFee, undefined, 'a trade that converted nothing carries no fee');
});

/* ---------------- dividend fields round-trip ---------------- */

test('a holding’s dividend payment date and reminder survive a save and load', () => {
  const seed = seedData();
  const withDividend = {
    ...seed,
    holdings: seed.holdings.map((h, i) =>
      i === 0
        ? { ...h, dividendPayDate: '2026-12-05', dividendReminder: { exDate: '2026-11-12', lead: '1 day before' } }
        : h),
  };
  const back = fromStored(parseStored(toStored(withDividend))).holdings.find((h) => h.id === seed.holdings[0].id);
  assert.equal(back.dividendPayDate, '2026-12-05');
  assert.deepEqual(back.dividendReminder, { exDate: '2026-11-12', lead: '1 day before' });
});

test('a holding with neither dividend field stores no such keys, and loads them absent', () => {
  const seed = seedData();
  const stored = toStored(seed);
  // The seed's holdings never touched a dividend, so no key is written at all —
  // an absent field and a cleared one read the same.
  for (const h of stored.holdings) {
    assert.ok(!('dividendPayDate' in h), 'no payment date key');
    assert.ok(!('dividendReminder' in h), 'no reminder key');
  }
  const back = fromStored(stored).holdings[0];
  assert.equal(back.dividendPayDate, undefined);
  assert.equal(back.dividendReminder, undefined);
});

test('an old stored holding with neither dividend field loads unchanged', () => {
  // Written literally, as a blob from before dividends existed: the loader must
  // accept it as-is rather than rejecting or inventing the new fields.
  const stored = {
    version: 1,
    wallets: [{ id: 'w1', name: 'W', emoji: '👛', tint: '#000' }],
    accounts: [{ id: 'a1', walletId: 'w1', name: 'Invest', emoji: '📈', type: 'Investment', currency: 'GBP', balanceMinor: 0 }],
    holdings: [
      { id: 'h1', accountId: 'a1', type: 'Stock', symbol: 'AAPL', name: 'Apple Inc.', qty: 1000, avgMinor: 12000, priceMinor: 13000, currency: 'GBP' },
    ],
    transactions: [], transfers: [], trades: [], budgets: [], planned: [], invoices: [],
  };
  const parsed = parseStored(stored);
  assert.ok(parsed, 'the old blob still parses');
  const loaded = fromStored(parsed);
  assert.equal(loaded.holdings.length, 1);
  assert.equal(loaded.holdings[0].dividendPayDate, undefined);
  assert.equal(loaded.holdings[0].dividendReminder, undefined);
});

test('a holding with a malformed dividend reminder is dropped, not half-read', () => {
  const seed = seedData();
  const stored = toStored(seed);
  stored.holdings[0].dividendReminder = { exDate: '2026-11-12', lead: 'whenever' };
  const parsed = parseStored(stored);
  assert.equal(parsed.holdings.some((h) => h.id === seed.holdings[0].id), false, 'the bad reminder dropped the holding');
  assert.equal(parsed.holdings.length, seed.holdings.length - 1, 'the others survived');
});

/* ---------------- a save that fails is reported, not swallowed ---------------- */

/** A store that accepts reads but rejects every write, the way a full
    localStorage quota (or Safari in private mode) does. */
function fullStore(initial = {}) {
  const held = { ...initial };
  return {
    get: (k) => (k in held ? held[k] : null),
    set: () => {
      throw new Error('QuotaExceededError');
    },
  };
}

test('a mutation that saves cleanly is adopted and persisted', () => {
  const kv = memoryStore();
  const before = seedData();
  const result = applySave(kv, before, (d) => ({ ok: true, data: { ...d, goals: [] } }));
  assert.equal(result.ok, true, 'the change succeeded');
  // The write really landed: reading it back gives the changed dataset.
  assert.equal(loadData(kv).data.goals.length, 0, 'the change is on disk');
});

test('a refused mutation is returned unchanged and nothing is written', () => {
  const kv = memoryStore();
  const before = seedData();
  const result = applySave(kv, before, () => ({ ok: false, error: 'nope' }));
  assert.deepEqual(result, { ok: false, error: 'nope' }, 'the refusal passes through');
  assert.equal(loadData(kv).data.goals.length, before.goals.length, 'nothing was written');
});

test('a save that storage rejects is reported as a failure, not a success', () => {
  // The bug this pins: the change was shown on screen while the write failed, so
  // it vanished on the next load and the user was never told. Now the failed
  // write comes back as the same { ok: false, error } a refused edit does, which
  // every screen already surfaces.
  const kv = fullStore();
  const before = seedData();
  const result = applySave(kv, before, (d) => ({ ok: true, data: { ...d, goals: [] } }));
  assert.equal(result.ok, false, 'the failed save is a failure');
  assert.equal(result.error, SAVE_FAILED, 'and it says why');
  assert.equal(result.data, undefined, 'no data is adopted on a failed save');
});

test('a storage failure is marked, so it can be told from a validation refusal', () => {
  // A validation refusal ("Enter an amount") is the user's to fix and is shown
  // beside the field; a storage failure is not, and must be raised centrally.
  // The `storage` flag is how a caller tells them apart without matching text.
  const kv = fullStore();
  const failed = applySave(kv, seedData(), (d) => ({ ok: true, data: { ...d, goals: [] } }));
  assert.equal(failed.storage, true, 'a rejected write is marked as a storage failure');

  const refused = applySave(memoryStore(), seedData(), () => ({ ok: false, error: 'Enter an amount.' }));
  assert.equal(refused.storage, undefined, 'a validation refusal carries no storage flag');
});

test('the seed loads unchanged after a rejected save', () => {
  // End to end: a full store, an edit attempted, and the data still what it was.
  const kv = memoryStore();
  const before = seedData();
  saveData(kv, before);
  const full = { get: kv.get, set: () => { throw new Error('QuotaExceededError'); } };
  const result = applySave(full, before, (d) => ({ ok: true, data: { ...d, goals: [] } }));
  assert.equal(result.ok, false);
  assert.equal(loadData(kv).data.goals.length, before.goals.length, 'the stored data is untouched');
});

test('a clear that storage refuses reports failure, rather than claiming the data is gone', () => {
  // "Clear all data" must not say it worked when the write was rejected: the
  // user asked for their data to be gone, and it is still on disk.
  const kv = memoryStore();
  saveData(kv, seedData());
  const full = { get: kv.get, set: () => { throw new Error('QuotaExceededError'); } };
  assert.equal(clearData(full), false, 'a refused erase reports false');
  assert.equal(clearData(kv), true, 'a normal erase reports true');
});

test('a fresh start that storage refuses reports failure, rather than adopting it', () => {
  const kv = memoryStore();
  const full = { get: kv.get, set: () => { throw new Error('QuotaExceededError'); } };
  assert.equal(startEmpty(full).saved, false, 'a refused write is reported');
  assert.equal(startEmpty(kv).saved, true, 'a normal write is reported');
});

test('a damaged stored ledger is reported as lost, not quietly replaced by the seed', () => {
  // The bug this pins: an unreadable blob seeded silently, so the user's ledger
  // vanished and the sample appeared with nothing said. `lost` is what lets the
  // screen warn instead.
  const kv = memoryStore();
  kv.set(DATA_KEY, '{ this is not valid json');
  const loaded = loadData(kv);
  assert.equal(loaded.seeded, true, 'the seed stands in for the bad blob');
  assert.equal(loaded.lost, true, 'and the loss is reported');
});

test('a first run is seeded but not reported as lost data', () => {
  // An empty store is a first run, not a loss. Conflating the two would show a
  // "your data was damaged" warning to every new user.
  const loaded = loadData(memoryStore());
  assert.equal(loaded.seeded, true);
  assert.equal(loaded.lost, false, 'nothing was lost on a first run');
});

test('a ledger the user emptied on purpose is not reported as lost', () => {
  const kv = memoryStore();
  startEmpty(kv);
  const loaded = loadData(kv);
  assert.equal(loaded.seeded, false);
  assert.equal(loaded.lost, false, 'an intentionally empty ledger is not damage');
});

/* ---------------- a ledger written before the rename ---------------- */

test('a holding saved with the old key still loads, with its type', () => {
  // The field was renamed from `kind` to `type`. A blob on a phone was written
  // with the old key, so reading only the new one would load that ledger with no
  // positions at all — the money would simply vanish from Invest.
  const stored = toStored(demoData());
  const legacy = {
    ...stored,
    holdings: stored.holdings.map((h) => {
      const { type, ...rest } = h;
      return { ...rest, kind: type };
    }),
  };
  const parsed = parseStored(JSON.parse(JSON.stringify(legacy)));
  assert.ok(parsed, 'the legacy blob parses');
  assert.equal(parsed.holdings.length, stored.holdings.length, 'every holding survives');
  const data = fromStored(parsed);
  assert.ok(data.holdings.every((h) => typeof h.type === 'string' && h.type.length > 0));
  assert.deepEqual(data.holdings.map((h) => h.type), demoData().holdings.map((h) => h.type));
});

test('a real save drops the demo stamp, so an untouched sample can be refreshed', () => {
  const kv = memoryStore();
  loadData(kv);
  const written = JSON.parse(kv.get(DATA_KEY));
  assert.equal(typeof written.demo, 'number', 'the seed is stamped');

  // Any real save rewrites the blob from `toStored`, which carries no stamp.
  saveData(kv, demoData());
  assert.equal(JSON.parse(kv.get(DATA_KEY)).demo, undefined);
});

test('an untouched sample from an older build is replaced by the current one', () => {
  const kv = memoryStore();
  const stored = toStored(demoData());
  // The v2 demo — stamped, so nothing the user typed is in here, but carrying the
  // invented prices and the old quantities. Bumping `DEMO_VERSION` with a seed
  // edit is what reaches a phone that already had the sample; forgetting the bump
  // leaves the old figures on screen while the code is new, which reads as "the
  // change did not land" — reported as "why didn't the ETF shares change".
  kv.set(DATA_KEY, JSON.stringify({ ...stored, demo: 2 }));
  const { data, seeded } = loadData(kv);
  assert.equal(seeded, true, 'it is still the sample, and the banner says so');
  assert.ok(data.holdings.some((h) => h.type === 'Commodity'), 'the new demo reaches the phone');
  const fresh = demoData();
  const qty = (d, sym) => d.holdings.find((h) => h.symbol === sym).qty;
  assert.equal(qty(data, 'VUSA'), qty(fresh, 'VUSA'), 'an ETF is the current one, not the old one');
  assert.equal(qty(data, 'AAPL'), qty(fresh, 'AAPL'));
  assert.equal(JSON.parse(kv.get(DATA_KEY)).demo, DEMO_VERSION, 'and is stamped as current');
});

test('a ledger without the stamp is never replaced, however old', () => {
  const kv = memoryStore();
  const own = { ...demoData(), holdings: [] };
  kv.set(DATA_KEY, JSON.stringify(toStored(own)));
  const { data, seeded } = loadData(kv);
  assert.equal(seeded, false, 'the user’s own ledger, not the sample');
  assert.equal(data.holdings.length, 0, 'an empty investment list is left empty');
});

test('the demo carries a commodity, with the trade that opened it', () => {
  // The seed is what a first install (and a refreshed sample) shows, so the new
  // type has to be in it — not only in a fixture.
  const d = demoData();
  const commodities = d.holdings.filter((h) => h.type === 'Commodity');
  assert.ok(commodities.length >= 2, 'more than one, in more than one currency');
  assert.deepEqual([...new Set(commodities.map((h) => h.currency))].sort(), ['GBP', 'USD']);
  for (const h of commodities) {
    assert.ok(d.trades.some((t) => t.holdingId === h.id), `${h.symbol} has its opening trade`);
  }
});

test('a price keeps its own decimals, not the currency’s', () => {
  // A price is not an amount of money: a penny stock trades at 0.0012, which a
  // two-decimal currency cannot hold. Stored in minor units it came back as zero,
  // so a position worth £34 reloaded worth nothing — and its cost basis with it.
  const d = demoData();
  const penny = {
    ...d.holdings[0],
    id: 'h-penny',
    qty: 10000,
    avg: 0.0012,
    price: 0.0034,
    currency: 'GBP',
  };
  const round = fromStored(parseStored(toStored({ ...d, holdings: [penny] })));
  assert.equal(round.holdings[0].avg, 0.0012);
  assert.equal(round.holdings[0].price, 0.0034);
  assert.equal(Math.round(round.holdings[0].qty * round.holdings[0].price * 100), 3400);
});

test('a holding written before prices were raw still loads', () => {
  // The older shape carries `avgMinor`/`priceMinor`; the reader has to accept
  // both, or every ledger saved before this change would lose its holdings.
  const d = demoData();
  const stored = toStored(d);
  const legacy = {
    ...stored,
    holdings: stored.holdings.map((h) => ({
      ...h,
      avgMinor: Math.round(h.avg * 100),
      priceMinor: Math.round(h.price * 100),
      avg: undefined,
      price: undefined,
    })),
  };
  const back = fromStored(parseStored(JSON.parse(JSON.stringify(legacy))));
  assert.equal(back.holdings.length, d.holdings.length);
  for (const h of back.holdings) {
    const original = d.holdings.find((x) => x.id === h.id);
    assert.ok(Math.abs(h.price - original.price) < 0.005, `${h.symbol} kept its price`);
  }
});
