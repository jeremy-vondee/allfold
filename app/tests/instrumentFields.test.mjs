/* Allfold — the hand-entry form's shape, per type.

   The user's complaint was that "the add by hand form is showing stock
   entries" — a crypto or a fixed deposit opened on the same fields a share
   does. The form is meant to follow the type: a fixed-term investment is named
   and its terms typed, a fund or money-market line earns a rate, and a coin is
   not an equity so it is not filed under an industry sector.

   The rule that decides this is one pure function (`instrumentFields`), and
   these tests pin it for every type, so a new type cannot quietly inherit the
   stock shape. Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { DIVIDEND_TYPES, QUOTED_TYPES, SECTOR_TYPES, hasSector, hasSymbol, holdingLabel, holdingSubtitle, instrumentFields, isQuotedType, paysDividends, typeLabel, typeTitleCase, unitNoun } from '../src/logic/instrumentFields.ts';
import { setAmbientLanguage } from '../src/logic/i18n.ts';

const TYPES = ['Stock', 'ETF', 'Fund', 'Money market', 'Crypto', 'Commodity', 'Fixed deposit', 'Treasury bill'];

test('a fixed-term investment is named and its terms typed, not tickered', () => {
  for (const type of ['Fixed deposit', 'Treasury bill']) {
    const f = instrumentFields(type);
    assert.equal(f.terms, true, `${type} has terms`);
    assert.equal(f.symbol, false, `${type} has no ticker`);
    assert.equal(f.sector, false, `${type} has no sector`);
    assert.equal(f.position, false, `${type} has no quantity-and-price to size`);
    assert.equal(f.income, false, `${type} is not an income type`);
  }
});

test('a fund and a money-market line earn a rate, and are still quoted positions', () => {
  for (const type of ['Fund', 'Money market']) {
    const f = instrumentFields(type);
    assert.equal(f.income, true, `${type} earns a rate`);
    assert.equal(f.position, true, `${type} is still a quoted position`);
    assert.equal(f.terms, false, `${type} has no fixed term`);
  }
  // A money-market line is bought and sold by the unit and is tickered; a mutual
  // fund is entered by the amount put in and is named, not tickered — see the
  // dedicated test below.
  assert.equal(instrumentFields('Money market').symbol, true, 'a money-market line has a ticker');
});

test('a mutual fund is named, not tickered — no Symbol field', () => {
  // The user's instruction: "remove the symbols for the mutual funds". A saver
  // knows what they put in, not the fund's ticker, so the Symbol field is not
  // asked for. The complement — every other quoted type keeps its ticker.
  assert.equal(instrumentFields('Fund').symbol, false, 'a mutual fund has no Symbol field');
  assert.equal(hasSymbol('Fund'), false);
  for (const type of ['Stock', 'ETF', 'Money market', 'Crypto', 'Commodity']) {
    assert.equal(instrumentFields(type).symbol, true, `${type} still has a ticker`);
    assert.equal(hasSymbol(type), true);
  }
  // A fixed-term investment is named too, so it has no ticker either.
  for (const type of ['Fixed deposit', 'Treasury bill']) {
    assert.equal(hasSymbol(type), false, `${type} has no ticker`);
  }
});

test('a holding reads as its ticker, or its name when it is not tickered', () => {
  // A quoted instrument reads as its symbol; a fund and a fixed-term investment
  // read as their name, so no list shows a ticker the user never gave.
  assert.equal(holdingLabel({ type: 'Stock', symbol: 'AAPL', name: 'Apple Inc.' }), 'AAPL');
  assert.equal(holdingLabel({ type: 'Fund', symbol: 'HSBC-G', name: 'HSBC Global Strategy' }), 'HSBC Global Strategy');
  assert.equal(holdingLabel({ type: 'Fixed deposit', symbol: 'My deposit', name: 'My deposit' }), 'My deposit');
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

  // Every other quoted type keeps its unit fields: a share, an ETF, a
  // money-market line and a coin are all bought and sold by the unit.
  for (const type of ['Stock', 'ETF', 'Money market', 'Crypto', 'Commodity']) {
    assert.equal(instrumentFields(type).units, true, `${type} is sized by the unit`);
  }
  // A term type has neither the unit fields nor the sizing group at all.
  for (const type of ['Fixed deposit', 'Treasury bill']) {
    assert.equal(instrumentFields(type).units, false, `${type} has no unit fields`);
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
  assert.equal(isQuotedType('Commodity'), true, 'so a trade can be recorded against it');
  assert.equal(unitNoun('Commodity'), 'Units');
});

test('only an equity is filed under an industry sector', () => {
  for (const type of TYPES) {
    const expected = ['Stock', 'ETF', 'Fund'].includes(type);
    assert.equal(instrumentFields(type).sector, expected, `${type} sector = ${expected}`);
    assert.equal(hasSector(type), expected);
  }
  // A coin and a money-market line have no industry: their "sector" would only
  // restate their type, which is the stock shape the complaint named.
  assert.equal(instrumentFields('Crypto').sector, false);
  assert.equal(instrumentFields('Money market').sector, false);
});

test('a quoted instrument is sized by quantity and price; a term is not', () => {
  for (const type of TYPES) {
    const f = instrumentFields(type);
    assert.equal(f.position, !f.terms, `${type}: position is the inverse of terms`);
  }
});

test('the sector types are exactly the equity types', () => {
  assert.deepEqual([...SECTOR_TYPES].sort(), ['ETF', 'Fund', 'Stock']);
});

test('a dividend applies to a share and an ETF, and nothing else', () => {
  // The card used to be gated on `type === 'Stock'`, which hid it for every
  // distributing ETF — VUSA and the rest pay a dividend like a share does.
  assert.deepEqual([...DIVIDEND_TYPES], ['Stock', 'ETF']);
  for (const type of TYPES) {
    assert.equal(paysDividends(type), ['Stock', 'ETF'].includes(type), type);
  }
});

test('a title names the type, keeping an acronym upper-case', () => {
  assert.equal(typeTitleCase('Fixed deposit'), 'fixed deposit');
  assert.equal(typeTitleCase('Mutual fund'), 'mutual fund');
  assert.equal(typeTitleCase('ETF'), 'ETF');
  assert.equal(typeTitleCase('Stock'), 'stock');
});

test('a trade is a unit-price buy or sell, so only quoted types are offered', () => {
  assert.deepEqual([...QUOTED_TYPES], ['Stock', 'ETF', 'Fund', 'Money market', 'Crypto', 'Commodity']);
  for (const type of TYPES) {
    assert.equal(isQuotedType(type), !['Fixed deposit', 'Treasury bill'].includes(type), type);
  }
  // Every quoted type can be sized by quantity and price; a term type cannot.
  for (const type of QUOTED_TYPES) {
    assert.equal(instrumentFields(type).position, true, `${type} is sized by quantity`);
    assert.equal(instrumentFields(type).terms, false, `${type} has no fixed term`);
  }
});

/* ---------------- the line under the name on the holding screen ----------------

   The complaint was `MONEY MARKET · LSE · GBP` where a ticker belongs: the type
   and the currency answered questions nobody asked, and the identifier the user
   actually uses — CSH2 — was missing. A quoted instrument now reads as its
   ticker and its venue; an instrument that is not quoted keeps its type. */

test('a quoted holding reads as its ticker and venue, not its type', () => {
  const line = (type, symbol, exchange, currency = 'GBP') => holdingSubtitle({ type, symbol, exchange, currency });
  assert.equal(line('Money market', 'CSH2', 'LSE'), 'CSH2 · LSE');
  assert.equal(line('Stock', 'AAPL', 'NASDAQ', 'USD'), 'AAPL · NASDAQ');
  assert.equal(line('ETF', 'VUSA', 'LSE'), 'VUSA · LSE');
  assert.equal(line('Crypto', 'BTC', 'Coinbase', 'GBP'), 'BTC · Coinbase');
  // The type and the currency are gone: they are the name above and the figure below.
  // Every type that carries a ticker — a fund is quoted but named, not tickered.
  for (const type of QUOTED_TYPES.filter((k) => hasSymbol(k))) {
    const text = line(type, 'XYZ', 'LSE', 'GBP');
    assert.doesNotMatch(text, /GBP/, `${type} should not repeat the currency`);
    assert.ok(!text.startsWith(`${type.toUpperCase()} ·`), `${type} should not lead with its type`);
    assert.match(text, /^XYZ/);
  }
});

test('a venue the app does not record is shown as it was stored, or not at all', () => {
  assert.equal(holdingSubtitle({ type: 'Stock', symbol: 'XYZ', currency: 'USD' }), 'XYZ');
  assert.equal(holdingSubtitle({ type: 'Stock', symbol: 'XYZ', exchange: '—', currency: 'USD' }), 'XYZ');
  // XETRA is the provider's spelling; the app shows one spelling per venue.
  assert.equal(holdingSubtitle({ type: 'Stock', symbol: 'SAP', exchange: 'XETRA', currency: 'EUR' }), 'SAP · XETR');
});

test('a type name follows the chosen language, in every place it is drawn', () => {
  // A donut slice, a picker row and a subtitle all read `typeLabel`, so one seam
  // switches the word everywhere. The English label is the fallback.
  assert.equal(typeLabel('Stock'), 'Stock');
  setAmbientLanguage('nl');
  assert.equal(typeLabel('Stock'), 'Aandeel');
  assert.equal(typeLabel('Commodity'), 'Grondstof');
  assert.equal(holdingSubtitle({ type: 'Fixed deposit', symbol: '', currency: 'GBP' }), 'DEPOSITO · GBP');
  setAmbientLanguage('ja');
  assert.equal(typeLabel('Treasury bill'), '短期国債');
  // A cash slice is not a type, so it is passed through untouched.
  assert.equal(typeLabel('Cash'), 'Cash');
  setAmbientLanguage('en');
});

test('a term keeps its type and currency', () => {
  assert.equal(holdingSubtitle({ type: 'Fixed deposit', symbol: '', currency: 'GBP' }), 'FIXED DEPOSIT · GBP');
  assert.equal(holdingSubtitle({ type: 'Treasury bill', symbol: '', currency: 'NGN' }), 'TREASURY BILL · NGN');
});

test('a fund reads as the symbol the user gave it, or its name', () => {
  // A fund is named rather than tickered, so its type was all this line said —
  // and one fund looked like another. The symbol identifies it when there is one.
  assert.equal(holdingSubtitle({ type: 'Fund', symbol: 'HSBC-G', name: 'HSBC Global', currency: 'GBP' }), 'HSBC-G · GBP');
  // No symbol: the name it was entered under stands in.
  assert.equal(holdingSubtitle({ type: 'Fund', symbol: '', name: 'HSBC Global', currency: 'GBP' }), 'HSBC Global · GBP');
  // A hand-entered fund stores its name as the symbol, which reads the same way.
  assert.equal(holdingSubtitle({ type: 'Fund', symbol: 'HSBC Global', name: 'HSBC Global', currency: 'GBP' }), 'HSBC Global · GBP');
  // Nothing at all still says what it is rather than printing an empty line.
  assert.equal(holdingSubtitle({ type: 'Fund', symbol: '', currency: 'GBP' }), 'MUTUAL FUND · GBP');
});
