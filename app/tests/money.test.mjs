/* Allfold — money tests.

   These pin the rules that must not drift: rounding, sign placement, the
   shorthand threshold, and each currency's own decimal count. They run in plain
   Node against the TypeScript source, because the money module imports nothing
   but currency metadata — which is the point of keeping it pure.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  abbr, amountSize, BIG, conv, figure, fmt, heroFigure, isKnownCurrency, signFmt,
} from '../src/logic/money.ts';
import { SEED_GBP_PER_UNIT } from '../src/logic/rates.ts';
import { CURRENCY_CODES, symbolGoesAfter } from '../src/data/currencies.ts';

/** A rate table in the app's one direction: GBP per 1 unit. */
const R = SEED_GBP_PER_UNIT;

test('conv short-circuits the identity case', () => {
  // The multiply/divide round trip is not exact, so this must not be computed.
  assert.equal(conv(1234.56, 'GBP', 'GBP', R), 1234.56);
  assert.equal(conv(950, 'USD', 'USD', R), 950);
});

test('conv crosses currencies through the GBP pivot', () => {
  // R is "GBP per unit", so 1 USD is 0.74 GBP.
  assert.equal(conv(950, 'USD', 'GBP', R), 703);
  assert.equal(conv(703, 'GBP', 'USD', R), 950);
});

test('conv uses the rates it is given, not a baked-in table', () => {
  // A caller that fetched fresh rates must see them take effect immediately.
  const live = { ...R, USD: 0.8 };
  assert.equal(conv(100, 'USD', 'GBP', live), 80);
  assert.notEqual(conv(100, 'USD', 'GBP', live), conv(100, 'USD', 'GBP', R));
});

test('conv does not invert the rate direction', () => {
  // The provider quotes "units per GBP" and rates.ts inverts once. If that
  // inversion were applied twice, 950 USD would come out near £1,284.
  assert.ok(conv(950, 'USD', 'GBP', R) < 950, 'a dollar is worth less than a pound here');
});

test('fmt puts the symbol before the amount', () => {
  assert.equal(fmt(1234.5, 'GBP'), '£1,234.50');
  assert.equal(fmt(950, 'USD'), '$950.00');
});

test('fmt puts the symbol after the amount for NGN', () => {
  assert.equal(fmt(1850000, 'NGN'), '₦1,850,000.00');
});

test('fmt uses each currency own decimal count', () => {
  // The yen has no minor unit, so a trailing .00 would be wrong.
  assert.equal(fmt(52000, 'JPY'), '¥52,000');
  // The Kuwaiti dinar has three.
  assert.equal(fmt(52000.5, 'KWD'), 'KWD 52,000.500');
  // Sterling has two.
  assert.equal(fmt(1234.5, 'GBP'), '£1,234.50');
});

test('fmt shows a negative sign before the symbol', () => {
  assert.equal(fmt(-418.3, 'GBP'), '-£418.30');
});

test('fmt falls back to the code for a currency it does not know', () => {
  // Better an odd-looking label than a figure with no currency at all.
  assert.match(fmt(10, 'XYZ'), /XYZ/);
});

test('abbr shortens at k, m and b', () => {
  assert.equal(abbr(45_100, 'GBP'), '£45.1k');
  assert.equal(abbr(24_500_000, 'GBP'), '£24.5m');
  assert.equal(abbr(3_200_000_000, 'GBP'), '£3.2b');
});

test('abbr keeps the symbol after the amount for NGN', () => {
  assert.equal(abbr(1_850_000, 'NGN'), '₦1.9m');
});

test('figure leaves everyday amounts exact even when shorthand is on', () => {
  // £1,850 is not "1.9k" — the threshold is what stops that.
  assert.equal(figure(1850, 'GBP', Infinity, true), '£1,850.00');
});

test('figure shortens a large amount only when the setting is on', () => {
  assert.equal(figure(24_500_000, 'GBP', Infinity, true), '£24.5m');
  assert.equal(figure(24_500_000, 'GBP', Infinity, false), '£24,500,000.00');
});

test('figure shortens regardless of the setting when it would overflow', () => {
  // A clipped number is worse than a short one, so room wins over preference.
  assert.equal(figure(24_500_000, 'GBP', 8, false), '£24.5m');
});

test('figure keeps the full form when shorthand would not be shorter', () => {
  assert.equal(figure(0, 'GBP', Infinity, true), '£0.00');
});

test('BIG is the documented threshold', () => {
  assert.equal(BIG, 10000);
  assert.equal(figure(9999.99, 'GBP', Infinity, true), '£9,999.99');
  assert.equal(figure(10000, 'GBP', Infinity, true), '£10.0k');
});

test('signFmt always marks the direction', () => {
  assert.equal(signFmt(300, 'GBP'), '+£300.00');
  assert.equal(signFmt(-300, 'GBP'), '-£300.00');
});

test('symbol placement follows ICU, not a hard-coded list', () => {
  // Regression guard. An earlier version hard-coded naira and yen as
  // symbol-after, so the two most visible currencies in the demo were the two
  // that were wrong. ICU puts the symbol first for all 166 currencies in en-GB.
  assert.equal(fmt(1850000, 'NGN'), '₦1,850,000.00');
  assert.equal(fmt(52000, 'JPY'), '¥52,000');
  assert.equal(fmt(950, 'USD'), '$950.00');
  // A letter-like symbol keeps its space so it does not read as one word.
  assert.equal(fmt(52000.5, 'KWD'), 'KWD 52,000.500');
  // No currency in the table writes its symbol last in en-GB.
  const after = CURRENCY_CODES.filter((c) => symbolGoesAfter(c));
  assert.deepEqual(after, []);
});

test('heroFigure reports whether it abbreviated', () => {
  const big = heroFigure(24_500_000, 'GBP', true);
  assert.equal(big.abbreviated, true);
  assert.equal(big.shown, '£24.5m');
  assert.equal(big.full, '£24,500,000.00');

  const small = heroFigure(1234.5, 'GBP', true);
  assert.equal(small.abbreviated, false);
  assert.equal(small.shown, small.full);
});

test('amountSize grows with the formatted length', () => {
  assert.equal(amountSize(12, 'GBP'), 'normal');
  assert.equal(amountSize(1_850_000, 'NGN'), 'long');
  assert.equal(amountSize(1_850_000_000, 'NGN'), 'xlong');
});

test('isKnownCurrency rejects a code the app cannot label', () => {
  assert.equal(isKnownCurrency('GBP'), true);
  assert.equal(isKnownCurrency('XYZ'), false);
});
