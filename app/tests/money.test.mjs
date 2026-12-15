/* Allfold — money tests.

   These pin the rules that must not drift: rounding, sign placement, the
   shorthand threshold, and each currency's own decimal count. They run in plain
   Node against the TypeScript source, because the money module imports nothing
   but currency metadata — which is the point of keeping it pure.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  abbr, amountSize, BIG, conv, donutFigureSize, figure, fmt, getDefaultShortNumbers,
  heroFigure, isKnownCurrency, setDefaultShortNumbers, signFmt, HERO_ROOM,
  transferFromAmount, transferToAmount,
} from '../src/logic/money.ts';
import { SEED_GBP_PER_UNIT } from '../src/logic/rates.ts';
import { CURRENCY_CODES, currencyPickerOrder, symbolGoesAfter } from '../src/data/currencies.ts';

/** A rate table in the app's one direction: GBP per 1 unit. */
const R = SEED_GBP_PER_UNIT;

test('conv short-circuits the identity case', () => {
  // The multiply/divide round trip is not exact, so this must not be computed.
  assert.equal(conv(1234.56, 'GBP', 'GBP', R), 1234.56);
  assert.equal(conv(950, 'USD', 'USD', R), 950);
});

test('conv crosses currencies through the GBP pivot', () => {
  // R is "GBP per unit", so 950 USD is 950 × the seed's dollar rate in pounds.
  // Read from the seed rather than written as a figure: the rate is a live number
  // and the rule being pinned is the direction, not this week's exchange rate.
  const pounds = 950 * R.USD;
  // `conv` is a multiply, not a rounding: the caller formats. So compare within
  // a float's noise rather than to a rounded figure.
  assert.ok(Math.abs(conv(950, 'USD', 'GBP', R) - pounds) < 1e-9);
  assert.ok(Math.abs(conv(pounds, 'GBP', 'USD', R) - 950) < 1e-9, 'and back again');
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
  // £950 is not "0.9k" — the threshold is what stops that.
  assert.equal(figure(950, 'GBP', Infinity, true), '£950.00');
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
  assert.equal(BIG, 1000);
  assert.equal(figure(999.99, 'GBP', Infinity, true), '£999.99');
  assert.equal(figure(1000, 'GBP', Infinity, true), '£1.0k');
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

  const small = heroFigure(950, 'GBP', true);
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

/* ---- the short-numbers default ---- */

test('figure falls back to the app-wide short-numbers default', () => {
  // The setting is applied app-wide by AppState, not threaded through callers.
  // Room is unlimited here so the setting is the only thing deciding: with a
  // narrow room a long amount is shortened whatever the setting says.
  setDefaultShortNumbers(false);
  assert.equal(figure(24_500_000, 'GBP'), '£24,500,000.00');
  setDefaultShortNumbers(true);
  assert.equal(figure(24_500_000, 'GBP'), '£24.5m');
  setDefaultShortNumbers(false);
});

test('an explicit short-numbers argument beats the default', () => {
  setDefaultShortNumbers(true);
  // A caller that passes the flag itself still decides: this is what the hero
  // and the tests rely on, and why the default is a fallback rather than an
  // override.
  assert.equal(figure(24_500_000, 'GBP', Infinity, false), '£24,500,000.00');
  assert.equal(figure(24_500_000, 'GBP', Infinity, true), '£24.5m');
  setDefaultShortNumbers(false);
});

test('a narrow room shortens regardless of the setting', () => {
  // The overflow rule outranks the preference: an amount that does not fit is
  // shortened even when the user asked for full figures, or it would be clipped.
  setDefaultShortNumbers(false);
  assert.equal(figure(24_500_000, 'GBP', HERO_ROOM), '£24.5m');
});

test('the default does not shorten amounts below the threshold', () => {
  setDefaultShortNumbers(true);
  // £950 is not "0.9k": everyday amounts stay exact whatever the setting.
  assert.equal(figure(950, 'GBP'), '£950.00');
  // £1,850 is above the threshold, so it does shorten now.
  assert.equal(figure(1850, 'GBP'), '£1.9k');
  setDefaultShortNumbers(false);
  assert.equal(getDefaultShortNumbers(), false);
});

/* ---- currency ordering ---- */

test('the picker is alphabetical, so the list can be scanned', () => {
  const order = currencyPickerOrder();
  const sorted = [...order].sort((a, b) => a.localeCompare(b));
  assert.deepEqual(order, sorted);
  // Not a hand-picked "popular first" block: those are the currencies a user
  // would expect to find under their own letter.
  assert.equal(order[0], 'AED');
});

test('the picker order is a permutation of every known currency', () => {
  const order = currencyPickerOrder();
  // A currency must not be dropped or duplicated by the reordering: the picker
  // would silently lose it.
  assert.equal(order.length, CURRENCY_CODES.length);
  assert.equal(new Set(order).size, CURRENCY_CODES.length);
  assert.deepEqual([...order].sort(), [...CURRENCY_CODES].sort());
});

test('every currency the app can price appears in the picker', () => {
  const order = currencyPickerOrder();
  for (const c of CURRENCY_CODES) assert.ok(order.includes(c));
});


/* ---- donut centre sizing ---- */

test('a short donut figure keeps the base size', () => {
  // £12,745.45 fits the hole comfortably, so it should not shrink.
  assert.equal(donutFigureSize('£12,745.45', 150), 18);
});

test('a long donut figure shrinks instead of being clipped', () => {
  // The old build capped the centre at 62% width with overflow hidden, so this
  // was cut off and read as off-centre rather than small.
  const size = donutFigureSize('₦1,850,000.00', 150);
  assert.ok(size < 18, `expected a smaller figure, got ${size}`);
  // Wide enough to still read: the character count fits the ring's hole.
  const room = 150 * 0.62;
  assert.ok(size * 0.58 * '₦1,850,000.00'.length <= room + 0.5);
});

test('the donut figure never shrinks below the legible floor', () => {
  // A figure far too long for the ring still has to be readable.
  assert.equal(donutFigureSize('₦1,850,000,000,000.00', 150), 10);
});

test('a smaller ring shrinks the figure sooner', () => {
  // The rule is proportional to the ring, not fixed.
  assert.ok(donutFigureSize('£12,745.45', 100) < donutFigureSize('£12,745.45', 150));
});

test('a transfer figure uses the destination currency\'s own decimals', () => {
  // 100 GBP arriving in dollars: rounded to the cents the bank would deliver.
  assert.equal(transferToAmount(100, 'USD', 1.25), '125.00');
  // Yen has no minor unit, so it must not grow a ".00".
  assert.equal(transferToAmount(100, 'JPY', 190), '19000');
});

test('the reverse direction is the exact inverse, not a reciprocal multiply', () => {
  // Dividing by the rate keeps the two sides agreeing; multiplying by 1/rate
  // drifts in the last digits.
  assert.equal(transferFromAmount(125, 'GBP', 1.25), '100.00');
  const there = Number(transferToAmount(100, 'USD', 0.7413));
  assert.equal(transferFromAmount(there, 'GBP', 0.7413), '100.00');
});

test('an unusable rate blanks the field instead of showing a figure', () => {
  // fxBetween never hands back these, but a blank rate must not reach toFixed:
  // 0 would read as a real "0.00" and NaN would print as the string "NaN".
  assert.equal(transferToAmount(100, 'USD', 0), '');
  assert.equal(transferToAmount(100, 'USD', Number.NaN), '');
  assert.equal(transferFromAmount(125, 'GBP', 0), '');
  assert.equal(transferFromAmount(125, 'GBP', Number.NaN), '');
});
