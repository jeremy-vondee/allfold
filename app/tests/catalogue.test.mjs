/* Allfold — the catalogue match used by the search box and the hand-entry
   autocomplete.

   The user's complaint was that entering a stock or an ETF by hand gave no
   suggestions, so a symbol the app already knows had to be retyped. The match is
   one pure function so both doors rank a hit the same way. Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { suggestInstruments } from '../src/logic/catalogue.ts';

const CAT = [
  { symbol: 'AAPL', name: 'Apple Inc.', type: 'Stock', currency: 'USD', exchange: 'NASDAQ', sector: 'Technology' },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', type: 'Stock', currency: 'USD', exchange: 'NASDAQ' },
  { symbol: 'VUSA', name: 'Vanguard S&P 500 UCITS ETF', type: 'ETF', currency: 'GBP', exchange: 'LSE', sector: 'Diversified' },
  { symbol: 'VOD', name: 'Vodafone Group plc', type: 'Stock', currency: 'GBP', exchange: 'LSE' },
];

test('a blank query suggests nothing', () => {
  assert.deepEqual(suggestInstruments(CAT, ''), []);
  assert.deepEqual(suggestInstruments(CAT, '   '), []);
});

test('a symbol-prefix match leads a name match', () => {
  // "A" starts both AAPL and AMZN by symbol, and "Vanguard"/"Vodafone" by name.
  const out = suggestInstruments(CAT, 'a');
  assert.equal(out[0].symbol, 'AAPL');
  assert.ok(out.findIndex((i) => i.symbol === 'VUSA') < out.findIndex((i) => i.name === 'Vodafone Group plc'));
});

test('a symbol hit beats a name hit at the same prefix', () => {
  // "VOD" is the symbol of Vodafone and the name contains it too, but the symbol
  // match wins.
  const out = suggestInstruments(CAT, 'VOD');
  assert.equal(out[0].symbol, 'VOD');
});

test('the name is searched as well as the symbol', () => {
  const out = suggestInstruments(CAT, 'amazon');
  assert.equal(out.length, 1);
  assert.equal(out[0].symbol, 'AMZN');
});

test('matching is case-insensitive', () => {
  assert.equal(suggestInstruments(CAT, 'aapl')[0].symbol, 'AAPL');
  assert.equal(suggestInstruments(CAT, 'APPLE')[0].symbol, 'AAPL');
});

test('the limit caps the result', () => {
  assert.equal(suggestInstruments(CAT, 'a', 2).length, 2);
  assert.equal(suggestInstruments(CAT, 'a', 100).length, 4);
});

test('the order is stable between keystrokes for equal ranks', () => {
  // Both are name hits; the tie breaks on the symbol, so the order does not
  // depend on catalogue order.
  const out = suggestInstruments(CAT, 'inc');
  assert.deepEqual(out.map((i) => i.symbol), ['AAPL', 'AMZN']);
});

test('nothing matching yields nothing', () => {
  assert.deepEqual(suggestInstruments(CAT, 'zzz'), []);
});
