/* Allfold — fixed-term investment tests.

   A fixed deposit and a treasury bill accrue rather than move with a quote, and
   the arithmetic that does it is the one thing a form, a screen and a total all
   lean on. These pin it, and pin that the money path and the price path agree:
   if they drifted, a wallet's hero and its pie would print different figures.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  TERM_TYPES, customTermDays, daysBetween, faceValueFromRate, isTermType, pricePctFromFaceValue,
  rateFromFaceValue, termAccruedInterest, termAccruedValue, termInterest, termMatured,
  termPricePct, termRate,
} from '../src/logic/term.ts';

const deposit = { principal: 1000, faceValue: 1100, start: '2026-01-01', maturity: '2027-01-01' };

/* ---------------- which types carry terms ---------------- */

test('only the fixed-term types carry terms', () => {
  assert.ok(isTermType('Fixed deposit'));
  assert.ok(isTermType('Treasury bill'));
  for (const k of ['Stock', 'ETF', 'Fund', 'Money market', 'Crypto']) {
    assert.equal(isTermType(k), false, `${k} must not be a term type`);
  }
  assert.deepEqual([...TERM_TYPES], ['Fixed deposit', 'Treasury bill']);
});

/* ---------------- the two figures ---------------- */

test('interest is face value minus principal', () => {
  assert.equal(termInterest(deposit), 100);
  assert.equal(termInterest({ ...deposit, faceValue: 900 }), -100, 'a loss is not hidden');
});

test('accrued value runs from the principal to the face value across the term', () => {
  assert.equal(termAccruedValue(deposit, '2026-01-01'), 1000, 'on day one it is the principal');
  assert.equal(termAccruedValue(deposit, '2027-01-01'), 1100, 'at maturity it is the face value');
  // Half-way through a year is half the interest — simple, not compounding.
  const mid = termAccruedValue(deposit, '2026-07-02');
  assert.ok(Math.abs(mid - 1050) < 1, `mid-term is about the half-way point, got ${mid}`);
});

test('accrual is floored before the start and capped after maturity', () => {
  assert.equal(termAccruedValue(deposit, '2025-06-01'), 1000, 'before it starts, only the principal');
  assert.equal(termAccruedValue(deposit, '2030-01-01'), 1100, 'after maturity, the full face value');
  assert.equal(termAccruedInterest(deposit, '2030-01-01'), 100);
});

test('maturity is reached on and after the maturity date', () => {
  assert.equal(termMatured(deposit, '2026-12-31'), false);
  assert.equal(termMatured(deposit, '2027-01-01'), true);
  assert.equal(termMatured(deposit, '2027-06-01'), true);
});

/* ---------------- the rate ---------------- */

test('a stated rate is reported as given', () => {
  assert.equal(termRate({ ...deposit, rate: 4.5 }), 4.5);
});

test('a bill with no stated rate still reports a yield from its discount', () => {
  // Bought at 98, redeemed at 100 over a year: about 2.04% simple.
  const bill = { principal: 98, faceValue: 100, start: '2026-01-01', maturity: '2027-01-01' };
  const r = termRate(bill);
  assert.ok(r !== undefined && Math.abs(r - 2.0408) < 0.01, `got ${r}`);
});

test('the rate is undefined rather than a confident zero when it cannot be derived', () => {
  assert.equal(termRate({ principal: 0, faceValue: 100, start: '2026-01-01', maturity: '2027-01-01' }), undefined);
  assert.equal(termRate({ principal: 100, faceValue: 110, start: '2027-01-01', maturity: '2026-01-01' }), undefined);
});

test('the price percent is principal over face value', () => {
  assert.equal(termPricePct({ principal: 98, faceValue: 100, start: '', maturity: '' }), 98);
  assert.equal(termPricePct({ principal: 1, faceValue: 0, start: '', maturity: '' }), undefined);
});

/* ---------------- the form's rate-to-face-value helper ---------------- */

test('a rate grows the principal to a face value over the term', () => {
  // 1,000 at 5% for a full year is 1,050; for half a year, about 1,025.
  assert.ok(Math.abs(faceValueFromRate(1000, 5, '2026-01-01', '2027-01-01') - 1050) < 0.1);
  assert.ok(Math.abs(faceValueFromRate(1000, 5, '2026-01-01', '2026-07-02') - 1025) < 1);
});

test('an unusable rate or date range falls back to the principal, not a wild figure', () => {
  assert.equal(faceValueFromRate(1000, 5, '2026-01-01', '2025-01-01'), 1000);
  assert.equal(faceValueFromRate(1000, 5, 'nonsense', '2027-01-01'), 1000);
});

test('daysBetween counts calendar days exactly', () => {
  assert.equal(daysBetween('2026-01-01', '2026-01-31'), 30);
  assert.equal(daysBetween('2026-01-01', '2027-01-01'), 365);
  assert.equal(daysBetween('nonsense', '2027-01-01'), undefined);
});

/* ---------------- the coupled form figures, both ways ---------------- */

test('a rate and a face value are inverses over the same term', () => {
  // The form lets a deposit be entered by its rate or its maturity amount; each
  // must reproduce the other, or the box the user typed in would disagree with
  // the box that follows it.
  const face = faceValueFromRate(10000, 4.5, '2026-01-01', '2027-01-01');
  const rate = rateFromFaceValue(10000, face, '2026-01-01', '2027-01-01');
  assert.ok(rate !== undefined && Math.abs(rate - 4.5) < 1e-6, `got ${rate}`);
});

test('a rate is undefined rather than confident when the dates cannot price it', () => {
  assert.equal(rateFromFaceValue(10000, 10500, '2027-01-01', '2026-01-01'), undefined);
  assert.equal(rateFromFaceValue(0, 10500, '2026-01-01', '2027-01-01'), undefined);
});

test('a discount price and a face value are inverses, and agree with termPricePct', () => {
  // A bill bought at 98 redeems at 100; entering either figure must recover the
  // other, and the price path must agree with the stored-term helper.
  assert.equal(pricePctFromFaceValue(980, 1000), 98);
  assert.ok(Math.abs((980 * 100) / 98 - 1000) < 1e-9);
  const pct = pricePctFromFaceValue(980, 1000);
  assert.ok(pct !== undefined);
  assert.equal(termPricePct({ principal: 980, faceValue: 1000, start: '', maturity: '' }), pct);
  assert.equal(pricePctFromFaceValue(980, 0), undefined);
});

/* ---------------- a custom maturity must run forward ---------------- */

test('a custom maturity after the rollover day is its own length', () => {
  assert.equal(customTermDays('2026-11-01', '2027-11-01'), 365);
  assert.equal(customTermDays('2026-11-01', '2026-11-02'), 1, 'one day is a real term');
});

test('a custom maturity on or before the rollover day makes no term', () => {
  // The reported bug: picking a past date recorded a maturity one day later.
  // The screen floored the span at 1, so a date before the rollover silently
  // became a one-day term instead of being refused.
  assert.equal(customTermDays('2026-11-01', '2026-11-01'), undefined, 'same day');
  assert.equal(customTermDays('2026-11-01', '2026-10-31'), undefined, 'the day before');
  assert.equal(customTermDays('2026-11-01', '2025-11-01'), undefined, 'a year before');
});

test('an unreadable date makes no term rather than a guessed one', () => {
  assert.equal(customTermDays('', '2027-01-01'), undefined);
  assert.equal(customTermDays('2026-11-01', 'not-a-date'), undefined);
});
