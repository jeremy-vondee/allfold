/* Allfold — the holding screen's dividend card, pinned as rules.

   `backend-dev`'s dividends.test.mjs pins the feed seam; this file pins the
   claims that sit either side of it and that no unit test covers on its own:

   1. The card shows the ex-date, the amount per share and the payout, and every
      money figure on it goes through `Figure` — a bare money string would escape
      the hide-figures blur (AGENTS.md, "Figures and privacy"). There is no React
      render harness here, so this is scanned the way scrollTaps.test.mjs scans
      the source.
   2. The feed carries no payment date and the app never derives one — not in the
      parser (whose objects have exactly three keys) and not in `logic/`. The card
      says `DIVIDEND_NOTE` rather than a computed date.
   3. A per-event reminder survives `mutate` → `store` and back, a `null` clears
      it, and it fires only for the event it names.
   4. A blob written before dividends existed loads unchanged and is not rewritten
      to gain the new keys.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { latestDividend, payoutFor } from '../src/logic/dividends.ts';
import { parseYahooDividends } from '../src/logic/yahooQuotes.ts';
import { dueDividend } from '../src/logic/notify.ts';
import { updateHolding } from '../src/logic/mutate.ts';
import { fromStored, parseStored, toStored } from '../src/logic/store.ts';
import { demoData } from '../src/data/demo.ts';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'src');

const readSrc = (...parts) => readFileSync(join(src, ...parts), 'utf8');

/** The `DividendCard` body, from its declaration to the next top-level function.
    Sliced rather than regexed so an assertion about "the card" cannot be
    satisfied by some other part of the file. */
function dividendCardBody() {
  const text = readSrc('screens', 'HoldingScreen.tsx');
  const start = text.indexOf('function DividendCard(');
  assert.ok(start >= 0, 'DividendCard still exists');
  const end = text.indexOf('\nfunction Stat(', start);
  assert.ok(end > start, 'the card ends before the next component');
  return text.slice(start, end);
}

/* ---------------- the card shows the event and the figures ---------------- */

test('the dividend card shows the ex-date, the amount per share and the payout', () => {
  const card = dividendCardBody();
  // The ex-date is shown in the spoken date form, never as the raw stored ISO.
  assert.match(card, /value=\{prettyDay\(next\.exDate\)\}/, 'the ex-date is a shown, formatted value');
  assert.doesNotMatch(card, /value=\{next\.exDate\}/, 'the raw ISO date is not rendered');
  // A past-only feed falls back to the latest event and hides the reminder.
  assert.match(card, /const upcoming = nextDividend/);
  assert.match(card, /const latest = latestDividend/);
  assert.match(card, /const next = upcoming \?\? latest/);
  assert.match(card, /past \? 'Last ex-dividend date' : 'Ex-dividend date'/);
  assert.match(card, /\{past \? null : \(/, 'no reminder switch for a past event');
  // The per-share amount and the payout are both formatted by `figure` and handed
  // to a `Stat`, whose `value` is rendered through `Figure`.
  assert.match(card, /figure\(next\.amount, next\.currency, ROW_ROOM\)/, 'the amount per share is a figure');
  assert.match(card, /figure\(payout, holding\.currency, ROW_ROOM\)/, 'the payout is a figure');
});

test('the dividend notice carries the user payout when the caller knows it', () => {
  const at = new Date(2026, 10, 10, 9, 0);
  const base = {
    holdingId: 'h1',
    name: 'Vodafone',
    dividend: { exDate: '2026-11-12', amount: 0.27, currency: 'GBP' },
    reminder: { exDate: '2026-11-12', lead: '1 week before' },
  };
  const perShareOnly = dueDividend(base, at);
  assert.match(perShareOnly.body, /0\.27/, 'the body still names the per-share amount');
  const withPayout = dueDividend(
    { ...base, payout: { amount: 27, currency: 'GBP' } },
    at,
  );
  assert.match(withPayout.body, /27(\.00)?/, 'the body adds the payout for the shares held');
});

test('every money figure on the card goes through Figure, never a bare string', () => {
  const card = dividendCardBody();
  const figures = card.match(/figure\(/g) ?? [];
  const wrapped = card.match(/value=\{figure\(/g) ?? [];
  assert.ok(figures.length >= 2, 'the card shows at least the amount and the payout');
  // Each `figure(...)` is a `Stat` value; none is dropped into a bare `<Text>`,
  // which is the shape that escapes the privacy blur.
  assert.equal(wrapped.length, figures.length, 'every figure is a Stat value');
  // `Stat` is what makes that safe: it wraps its value in `Figure`.
  const text = readSrc('screens', 'HoldingScreen.tsx');
  const statStart = text.indexOf('function Stat(');
  const statEnd = text.indexOf('\nconst s = StyleSheet.create(', statStart);
  assert.match(text.slice(statStart, statEnd), /<Figure text=\{value\}/, 'Stat blurs its value');
});

/* ---------------- the payment date is not invented ---------------- */

const BODY = {
  chart: {
    result: [
      {
        meta: { symbol: 'AAPL', currency: 'USD' },
        events: {
          dividends: {
            a: { amount: 0.27, date: 1794441600 },
            b: { amount: 0.26, date: 1786147200 },
          },
        },
      },
    ],
  },
};

test('a parsed dividend carries exactly the ex-date, the amount and the currency', () => {
  const list = parseYahooDividends(BODY, 'USD');
  assert.equal(list.length, 2);
  for (const d of list) {
    // No fourth field — a payment date would have to be invented, and the feed
    // does not carry one.
    assert.deepEqual(Object.keys(d).sort(), ['amount', 'currency', 'exDate']);
    assert.equal(Object.keys(d).some((k) => /pay/i.test(k)), false, 'no payment-date key');
  }
});

test('logic/dividends.ts has no code path that derives a payment date', () => {
  const text = readSrc('logic', 'dividends.ts');
  // No date arithmetic that could turn the ex-date into a payment date.
  assert.doesNotMatch(text, /new Date\s*\(/, 'no Date is constructed');
  assert.doesNotMatch(text, /\baddDays\b/, 'nothing adds days');
  assert.doesNotMatch(text, /\.setDate\s*\(/, 'nothing shifts a date');
  // And no field to hold a derived one.
  assert.doesNotMatch(text, /\b(payDate|paymentDate|pay_date|payment_date)\b/, 'no payment-date field');
});

test('the card shows the honest note, not a computed payment date', () => {
  const card = dividendCardBody();
  assert.match(card, /DIVIDEND_NOTE/, 'the card says the feed has no payment date');
  // The payment date is the user's own field or a plain "not recorded" — never a
  // date worked out from the ex-date. A recorded date is spoken-formatted.
  assert.match(
    card,
    /holding\.dividendPayDate \? prettyDay\(holding\.dividendPayDate\) : 'Not recorded'/,
    'the payment date falls back, not computes',
  );
  assert.doesNotMatch(card, /new Date\s*\(/, 'the card does no date arithmetic');
});

/* ---------------- payoutFor is qty × amount ---------------- */

test('latestDividend returns the newest event even when every date is past', () => {
  const list = [
    { exDate: '2025-11-10', amount: 0.26, currency: 'USD' },
    { exDate: '2026-11-12', amount: 0.27, currency: 'USD' },
    { exDate: '2026-08-10', amount: 0.27, currency: 'USD' },
  ];
  assert.equal(latestDividend(list).exDate, '2026-11-12');
  assert.equal(latestDividend([]), undefined);
});

test('payoutFor multiplies a fractional quantity, not rounding the amount', () => {
  // The per-share amount is the feed's; the payout is that times the units held,
  // with no rounding of its own (the figure layer formats, it does not store).
  const d = { exDate: '2026-11-12', amount: 0.27, currency: 'GBP' };
  assert.equal(payoutFor(d, 2.5, 'GBP', { gbpPerUnit: { GBP: 1 } }), 0.675);
});

/* ---------------- the reminder is per event, and round-trips ---------------- */

const REMINDER = { exDate: '2026-11-12', lead: '1 week before' };

function roundTrip(data) {
  // Through JSON, as a real blob: the loader must read what the saver wrote.
  const parsed = parseStored(JSON.parse(JSON.stringify(toStored(data))));
  assert.ok(parsed, 'the saved blob parses back');
  return fromStored(parsed);
}

test('a per-event reminder survives updateHolding → store → load', () => {
  const seed = demoData();
  const id = seed.holdings[0].id;
  const updated = updateHolding(seed, id, { dividendReminder: REMINDER });
  assert.equal(updated.ok, true, JSON.stringify(updated));
  const back = roundTrip(updated.data).holdings.find((h) => h.id === id);
  assert.deepEqual(back.dividendReminder, REMINDER, 'the lead time came back with the event');
});

test('a null reminder patch clears it through the store too', () => {
  const seed = demoData();
  const id = seed.holdings[0].id;
  const set = updateHolding(seed, id, { dividendReminder: REMINDER });
  const cleared = updateHolding(set.data, id, { dividendReminder: null });
  assert.equal(cleared.ok, true);
  const back = roundTrip(cleared.data).holdings.find((h) => h.id === id);
  assert.equal(back.dividendReminder, undefined, 'the key is gone, not an empty value');
});

test('a stored reminder fires for its own event and is silent for a moved one', () => {
  const seed = demoData();
  const id = seed.holdings[0].id;
  const set = updateHolding(seed, id, { dividendReminder: REMINDER });
  const holding = roundTrip(set.data).holdings.find((h) => h.id === id);
  const at = new Date(2026, 10, 10, 9, 0); // inside the 1-week lead

  const forItsEvent = dueDividend(
    { holdingId: holding.id, name: holding.name, dividend: { exDate: '2026-11-12', amount: 0.27, currency: 'GBP' }, reminder: holding.dividendReminder },
    at,
  );
  assert.ok(forItsEvent, 'the reminder fires for the event it names');
  assert.equal(forItsEvent.type, 'dividend');

  // The event moved by three days. That new date is *inside* the old reminder's
  // lead window, so only the ex-date check keeps it silent — the window alone
  // would let it fire for a date the user never picked.
  const moved = dueDividend(
    { holdingId: holding.id, name: holding.name, dividend: { exDate: '2026-11-15', amount: 0.27, currency: 'GBP' }, reminder: holding.dividendReminder },
    at,
  );
  assert.equal(moved, undefined, 'a moved event does not fire the old reminder');
});

/* ---------------- an old blob is not rewritten ---------------- */

test('an old holding blob loads unchanged and gains no dividend keys on save', () => {
  // Written literally, as a blob from before dividends existed.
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
  // The holding is otherwise intact, not merely accepted.
  assert.equal(loaded.holdings[0].symbol, 'AAPL');
  assert.equal(loaded.holdings[0].qty, 1000);
  assert.equal(loaded.holdings[0].dividendPayDate, undefined);
  assert.equal(loaded.holdings[0].dividendReminder, undefined);
  // Saving it back must not invent the new keys either.
  const resaved = toStored(loaded).holdings[0];
  assert.equal('dividendPayDate' in resaved, false);
  assert.equal('dividendReminder' in resaved, false);
});
