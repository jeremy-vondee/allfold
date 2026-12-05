/* Allfold — the hand-entry form's shape, per kind.

   The user's complaint was that "the add by hand form is showing stock
   entries" — a crypto or a fixed deposit opened on the same fields a share
   does. The form is meant to follow the kind: a fixed-term investment is named
   and its terms typed, a fund or money-market line earns a rate, and a coin is
   not an equity so it is not filed under an industry sector.

   The rule that decides this is one pure function (`instrumentFields`), and
   these tests pin it for every kind, so a new kind cannot quietly inherit the
   stock shape. Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { DIVIDEND_KINDS, QUOTED_KINDS, SECTOR_KINDS, hasSector, hasSymbol, holdingLabel, holdingSubtitle, instrumentFields, isQuotedKind, kindTitleCase, paysDividends, unitNoun } from '../src/logic/instrumentFields.ts';

const KINDS = ['Stock', 'ETF', 'Fund', 'Money market', 'Crypto', 'Commodity', 'Fixed deposit', 'Treasury bill'];

test('a fixed-term investment is named and its terms typed, not tickered', () => {
  for (const kind of ['Fixed deposit', 'Treasury bill']) {
    const f = instrumentFields(kind);
    assert.equal(f.terms, true, `${kind} has terms`);
    assert.equal(f.symbol, false, `${kind} has no ticker`);
    assert.equal(f.sector, false, `${kind} has no sector`);
    assert.equal(f.position, false, `${kind} has no quantity-and-price to size`);
    assert.equal(f.income, false, `${kind} is not an income kind`);
  }
});

test('a fund and a money-market line earn a rate, and are still quoted positions', () => {
  for (const kind of ['Fund', 'Money market']) {
    const f = instrumentFields(kind);
    assert.equal(f.income, true, `${kind} earns a rate`);
    assert.equal(f.position, true, `${kind} is still a quoted position`);
    assert.equal(f.terms, false, `${kind} has no fixed term`);
  }
  // A money-market line is bought and sold by the unit and is tickered; a mutual
  // fund is entered by the amount put in and is named, not tickered — see the
  // dedicated test below.
  assert.equal(instrumentFields('Money market').symbol, true, 'a money-market line has a ticker');
});

test('a mutual fund is named, not tickered — no Symbol field', () => {
  // The user's instruction: "remove the symbols for the mutual funds". A saver
  // knows what they put in, not the fund's ticker, so the Symbol field is not
  // asked for. The complement — every other quoted kind keeps its ticker.
  assert.equal(instrumentFields('Fund').symbol, false, 'a mutual fund has no Symbol field');
  assert.equal(hasSymbol('Fund'), false);
  for (const kind of ['Stock', 'ETF', 'Money market', 'Crypto', 'Commodity']) {
    assert.equal(instrumentFields(kind).symbol, true, `${kind} still has a ticker`);
    assert.equal(hasSymbol(kind), true);
  }
  // A fixed-term investment is named too, so it has no ticker either.
  for (const kind of ['Fixed deposit', 'Treasury bill']) {
    assert.equal(hasSymbol(kind), false, `${kind} has no ticker`);
  }
});

test('a holding reads as its ticker, or its name when it is not tickered', () => {
  // A quoted instrument reads as its symbol; a fund and a fixed-term investment
  // read as their name, so no list shows a ticker the user never gave.
  assert.equal(holdingLabel({ kind: 'Stock', symbol: 'AAPL', name: 'Apple Inc.' }), 'AAPL');
  assert.equal(holdingLabel({ kind: 'Fund', symbol: 'HSBC-G', name: 'HSBC Global Strategy' }), 'HSBC Global Strategy');
  assert.equal(holdingLabel({ kind: 'Fixed deposit', symbol: 'My deposit', name: 'My deposit' }), 'My deposit');
});

test('a position counts in shares when it is an equity, units otherwise', () => {
  // The form label the user reads. A share and an ETF are both "Shares" — the
  // word a holder uses for either — while a coin and a money-market line are
  // "Units". The label lives in one function so the holding form, the trade form
  // and the holding screen cannot drift apart about what the figure counts.
  assert.equal(unitNoun('Stock'), 'Shares');
  assert.equal(unitNoun('ETF'), 'Shares');
  assert.equal(unitNoun('Crypto'), 'Units');
  assert.equal(unitNoun('Money market'), 'Units');
});

test('a mutual fund is entered by amount alone, with no unit fields', () => {
  // A saver knows what they put in, not how many units it bought, so the
  // quantity and the two prices are not asked for. The amount and the rate are.
  const f = instrumentFields('Fund');
  assert.equal(f.units, false, 'a mutual fund has no unit fields');
  assert.equal(f.position, true, 'it is still sized — by the amount invested');
  assert.equal(f.income, true, 'and it still earns a rate');

  // Every other quoted kind keeps its unit fields: a share, an ETF, a
  // money-market line and a coin are all bought and sold by the unit.
  for (const kind of ['Stock', 'ETF', 'Money market', 'Crypto', 'Commodity']) {
    assert.equal(instrumentFields(kind).units, true, `${kind} is sized by the unit`);
  }
  // A term kind has neither the unit fields nor the sizing group at all.
  for (const kind of ['Fixed deposit', 'Treasury bill']) {
    assert.equal(instrumentFields(kind).units, false, `${kind} has no unit fields`);
  }
});

test('a commodity is a quoted, unit-priced position with no sector and no dividend', () => {
  // Gold and oil are bought by the unit and tickered, like a coin — but unlike a
  // coin they are neither a pie slice (a pie is a stock mix) nor a dividend
  // payer, and like a coin they have no industry to be filed under.
  const f = instrumentFields('Commodity');
  assert.equal(f.symbol, true, 'a commodity has a ticker');
  assert.equal(f.units, true, 'and is sized by the unit');
  assert.equal(f.position, true);
  assert.equal(f.sector, false, 'a commodity has no industry sector');
  assert.equal(f.income, false, 'and no stated rate');
  assert.equal(f.terms, false);
  assert.equal(paysDividends('Commodity'), false);
  assert.equal(isQuotedKind('Commodity'), true, 'so a trade can be recorded against it');
  assert.equal(unitNoun('Commodity'), 'Units');
});

test('only an equity is filed under an industry sector', () => {
  for (const kind of KINDS) {
    const expected = ['Stock', 'ETF', 'Fund'].includes(kind);
    assert.equal(instrumentFields(kind).sector, expected, `${kind} sector = ${expected}`);
    assert.equal(hasSector(kind), expected);
  }
  // A coin and a money-market line have no industry: their "sector" would only
  // restate their kind, which is the stock shape the complaint named.
  assert.equal(instrumentFields('Crypto').sector, false);
  assert.equal(instrumentFields('Money market').sector, false);
});

test('a quoted instrument is sized by quantity and price; a term is not', () => {
  for (const kind of KINDS) {
    const f = instrumentFields(kind);
    assert.equal(f.position, !f.terms, `${kind}: position is the inverse of terms`);
  }
});

test('the sector kinds are exactly the equity kinds', () => {
  assert.deepEqual([...SECTOR_KINDS].sort(), ['ETF', 'Fund', 'Stock']);
});

test('a dividend applies to a share and an ETF, and nothing else', () => {
  // The card used to be gated on `kind === 'Stock'`, which hid it for every
  // distributing ETF — VUSA and the rest pay a dividend like a share does.
  assert.deepEqual([...DIVIDEND_KINDS], ['Stock', 'ETF']);
  for (const kind of KINDS) {
    assert.equal(paysDividends(kind), ['Stock', 'ETF'].includes(kind), kind);
  }
});

test('a title names the kind, keeping an acronym upper-case', () => {
  assert.equal(kindTitleCase('Fixed deposit'), 'fixed deposit');
  assert.equal(kindTitleCase('Mutual fund'), 'mutual fund');
  assert.equal(kindTitleCase('ETF'), 'ETF');
  assert.equal(kindTitleCase('Stock'), 'stock');
});

test('a trade is a unit-price buy or sell, so only quoted kinds are offered', () => {
  assert.deepEqual([...QUOTED_KINDS], ['Stock', 'ETF', 'Fund', 'Money market', 'Crypto', 'Commodity']);
  for (const kind of KINDS) {
    assert.equal(isQuotedKind(kind), !['Fixed deposit', 'Treasury bill'].includes(kind), kind);
  }
  // Every quoted kind can be sized by quantity and price; a term kind cannot.
  for (const kind of QUOTED_KINDS) {
    assert.equal(instrumentFields(kind).position, true, `${kind} is sized by quantity`);
    assert.equal(instrumentFields(kind).terms, false, `${kind} has no fixed term`);
  }
});

/* ---------------- the line under the name on the holding screen ----------------

   The complaint was `MONEY MARKET · LSE · GBP` where a ticker belongs: the kind
   and the currency answered questions nobody asked, and the identifier the user
   actually uses — CSH2 — was missing. A quoted instrument now reads as its
   ticker and its venue; an instrument that is not quoted keeps its kind. */

test('a quoted holding reads as its ticker and venue, not its kind', () => {
  const line = (kind, symbol, exchange, currency = 'GBP') => holdingSubtitle({ kind, symbol, exchange, currency });
  assert.equal(line('Money market', 'CSH2', 'LSE'), 'CSH2 · LSE');
  assert.equal(line('Stock', 'AAPL', 'NASDAQ', 'USD'), 'AAPL · NASDAQ');
  assert.equal(line('ETF', 'VUSA', 'LSE'), 'VUSA · LSE');
  assert.equal(line('Crypto', 'BTC', 'Coinbase', 'GBP'), 'BTC · Coinbase');
  // The kind and the currency are gone: they are the name above and the figure below.
  // Every kind that carries a ticker — a fund is quoted but named, not tickered.
  for (const kind of QUOTED_KINDS.filter((k) => hasSymbol(k))) {
    const text = line(kind, 'XYZ', 'LSE', 'GBP');
    assert.doesNotMatch(text, /GBP/, `${kind} should not repeat the currency`);
    assert.ok(!text.startsWith(`${kind.toUpperCase()} ·`), `${kind} should not lead with its kind`);
    assert.match(text, /^XYZ/);
  }
});

test('a venue the app does not record is shown as it was stored, or not at all', () => {
  assert.equal(holdingSubtitle({ kind: 'Stock', symbol: 'XYZ', currency: 'USD' }), 'XYZ');
  assert.equal(holdingSubtitle({ kind: 'Stock', symbol: 'XYZ', exchange: '—', currency: 'USD' }), 'XYZ');
  // XETRA is the provider's spelling; the app shows one spelling per venue.
  assert.equal(holdingSubtitle({ kind: 'Stock', symbol: 'SAP', exchange: 'XETRA', currency: 'EUR' }), 'SAP · XETR');
});

test('an instrument that is not quoted keeps its kind and currency', () => {
  assert.equal(holdingSubtitle({ kind: 'Fund', symbol: 'HSBC-G', currency: 'GBP' }), 'FUND · GBP');
  assert.equal(holdingSubtitle({ kind: 'Fixed deposit', symbol: '', currency: 'GBP' }), 'FIXED DEPOSIT · GBP');
  assert.equal(holdingSubtitle({ kind: 'Treasury bill', symbol: '', currency: 'NGN' }), 'TREASURY BILL · NGN');
});
