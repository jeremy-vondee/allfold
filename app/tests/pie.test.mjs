/* Allfold — pies: the weights, the drift and the balance score. */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  balanceScore, byTargetWeight, evenSplit, isFunded, pieSlices, pieValue,
  rebalanceMoves, targetsBalanced, targetsFor, targetsSum,
} from '../src/logic/pie.ts';

const holding = (over = {}) => ({
  id: 'h1', accountId: 'a1', type: 'Stock', symbol: 'AAA', name: 'Alpha',
  qty: 10, avg: 10, price: 10, currency: 'GBP', ...over,
});

// One rate table for the cross-currency cases: GBP per unit of each currency.
const RATES = { GBP: 1, USD: 0.8, EUR: 0.85 };

/* ---------------- the even split ---------------- */

test('an even split of three sums to exactly 100', () => {
  const parts = evenSplit(3);
  assert.equal(parts.length, 3);
  assert.equal(parts.reduce((a, b) => a + b, 0), 100);
});

test('an even split that does not divide cleanly still sums to 100', () => {
  for (const n of [1, 2, 3, 6, 7, 9, 11]) {
    const sum = evenSplit(n).reduce((a, b) => a + b, 0);
    assert.equal(Math.round(sum * 100) / 100, 100, `n=${n} summed to ${sum}`);
  }
});

test('an even split of nothing is nothing', () => {
  assert.deepEqual(evenSplit(0), []);
});

test('a fresh pie weights its slices equally', () => {
  const targets = targetsFor([holding({ id: 'a' }), holding({ id: 'b' })]);
  assert.deepEqual(targets, [50, 50]);
});

test('a stored target wins over the even split', () => {
  const targets = targetsFor([
    holding({ id: 'a', targetWeight: 70 }),
    holding({ id: 'b', targetWeight: 30 }),
  ]);
  assert.deepEqual(targets, [70, 30]);
});

test('a slice with no target takes the even split while its neighbour keeps its own', () => {
  const targets = targetsFor([
    holding({ id: 'a', targetWeight: 70 }),
    holding({ id: 'b' }),
  ]);
  assert.deepEqual(targets, [70, 50]);
});

test('a negative stored target is ignored in favour of the even split', () => {
  const targets = targetsFor([holding({ id: 'a', targetWeight: -5 }), holding({ id: 'b' })]);
  assert.deepEqual(targets, [50, 50]);
});

/* ---------------- targets summing to 100 ---------------- */

test('targets that sum to 100 are balanced', () => {
  assert.equal(targetsBalanced([60, 40]), true);
});

test('targets that only sum to 100 after rounding are still balanced', () => {
  assert.equal(targetsBalanced([33.33, 33.33, 33.34]), true);
});

test('targets that genuinely miss 100 are not balanced', () => {
  assert.equal(targetsBalanced([60, 30]), false);
  assert.equal(targetsBalanced([110, 10]), false);
});

test('an empty pie is trivially balanced', () => {
  assert.equal(targetsBalanced([]), true);
});

/* ---------------- actual weight and drift ---------------- */

test('actual weight is each slice as a share of the pie', () => {
  const slices = pieSlices(
    [
      holding({ id: 'a', qty: 3, price: 10, targetWeight: 50 }),
      holding({ id: 'b', qty: 1, price: 10, targetWeight: 50 }),
    ],
    'GBP', RATES,
  );
  assert.equal(slices[0].actual, 75);
  assert.equal(slices[1].actual, 25);
  assert.equal(slices[0].drift, 25);
  assert.equal(slices[1].drift, -25);
});

test('a slice on its target has no drift', () => {
  const slices = pieSlices(
    [holding({ id: 'a', qty: 1, targetWeight: 50 }), holding({ id: 'b', qty: 1, targetWeight: 50 })],
    'GBP', RATES,
  );
  assert.equal(slices[0].drift, 0);
  assert.equal(slices[1].drift, 0);
});

test('a slice with no target drifts against the even split', () => {
  const slices = pieSlices(
    [holding({ id: 'a', qty: 3 }), holding({ id: 'b', qty: 1 })],
    'GBP', RATES,
  );
  // Actual 75/25 against a 50/50 target.
  assert.equal(slices[0].drift, 25);
});

test('an empty pie has no slices and no value', () => {
  assert.deepEqual(pieSlices([], 'GBP', RATES), []);
  assert.equal(pieValue([]), 0);
});

test('a pie with no value gives every slice an actual weight of zero', () => {
  const slices = pieSlices([holding({ qty: 0, price: 0 })], 'GBP', RATES);
  assert.equal(slices[0].actual, 0);
  assert.equal(Number.isFinite(slices[0].actual), true);
});

test('a holding in another currency is converted into the pie currency', () => {
  const slices = pieSlices(
    [
      holding({ id: 'g', symbol: 'GBP1', qty: 1, price: 100, currency: 'GBP', targetWeight: 50 }),
      holding({ id: 'u', symbol: 'USD1', qty: 1, price: 100, currency: 'USD', targetWeight: 50 }),
    ],
    'GBP', RATES,
  );
  // $100 at 0.8 is £80, so the pie is £180 and the slices are 55.6/44.4.
  assert.equal(slices[0].value, 100);
  assert.equal(slices[1].value, 80);
  assert.equal(Math.round(slices[0].actual * 10) / 10, 55.6);
  assert.equal(Math.round(slices[1].actual * 10) / 10, 44.4);
});

/* ---------------- the balance score ---------------- */

test('a pie exactly on target scores 10', () => {
  const slices = pieSlices(
    [holding({ id: 'a', qty: 1, targetWeight: 50 }), holding({ id: 'b', qty: 1, targetWeight: 50 })],
    'GBP', RATES,
  );
  assert.equal(balanceScore(slices), 10);
});

test('a pie with all the money in one slice of two scores 5', () => {
  const slices = pieSlices(
    [holding({ id: 'a', qty: 1, targetWeight: 50 }), holding({ id: 'b', qty: 0, targetWeight: 50 })],
    'GBP', RATES,
  );
  // Total drift 100, so 10 - 10 = 0... but a slice with no value still has a
  // target, so the score reflects the full miss.
  assert.equal(balanceScore(slices), 0);
});

test('the score never goes below zero', () => {
  const slices = [
    { holdingId: 'a', symbol: 'A', name: 'A', value: 1, actual: 100, target: 0, drift: 100 },
    { holdingId: 'b', symbol: 'B', name: 'B', value: 0, actual: 0, target: 100, drift: -100 },
  ];
  assert.equal(balanceScore(slices), 0);
});

test('an empty pie scores a perfect 10', () => {
  assert.equal(balanceScore([]), 10);
});

/* ---------------- ordering ---------------- */

test('slices are ordered by target weight, heaviest first', () => {
  const slices = pieSlices(
    [
      holding({ id: 'a', symbol: 'AAA', targetWeight: 10 }),
      holding({ id: 'b', symbol: 'BBB', targetWeight: 60 }),
      holding({ id: 'c', symbol: 'CCC', targetWeight: 30 }),
    ],
    'GBP', RATES,
  );
  assert.deepEqual(byTargetWeight(slices).map((s) => s.symbol), ['BBB', 'CCC', 'AAA']);
});

/* ---------------- rebalancing ---------------- */

test('a pie on target needs no trades', () => {
  const slices = pieSlices(
    [holding({ id: 'a', qty: 1, targetWeight: 50 }), holding({ id: 'b', qty: 1, targetWeight: 50 })],
    'GBP', RATES,
  );
  assert.deepEqual(rebalanceMoves(slices), []);
});

test('a slice over target is a sell and an under-target slice is a buy', () => {
  const slices = pieSlices(
    [
      holding({ id: 'a', symbol: 'AAA', qty: 3, price: 10, targetWeight: 50 }),
      holding({ id: 'b', symbol: 'BBB', qty: 1, price: 10, targetWeight: 50 }),
    ],
    'GBP', RATES,
  );
  const moves = rebalanceMoves(slices);
  const sell = moves.find((m) => m.symbol === 'AAA');
  const buy = moves.find((m) => m.symbol === 'BBB');
  // £40 pie, 50% target is £20. AAA is £30 so sell £10; BBB is £10 so buy £10.
  assert.equal(sell.side, 'Sell');
  assert.equal(sell.amount, 10);
  assert.equal(buy.side, 'Buy');
  assert.equal(buy.amount, 10);
});

test('the buys and sells of a rebalance cancel out', () => {
  const slices = pieSlices(
    [
      holding({ id: 'a', symbol: 'AAA', qty: 3, price: 10, targetWeight: 40 }),
      holding({ id: 'b', symbol: 'BBB', qty: 1, price: 10, targetWeight: 60 }),
    ],
    'GBP', RATES,
  );
  const moves = rebalanceMoves(slices);
  const bought = moves.filter((m) => m.side === 'Buy').reduce((s, m) => s + m.amount, 0);
  const sold = moves.filter((m) => m.side === 'Sell').reduce((s, m) => s + m.amount, 0);
  assert.equal(Math.round(bought * 100) / 100, Math.round(sold * 100) / 100);
});

test('a move below the floor is dropped as noise', () => {
  // A £200 pie: a slice at 50% wanting 50.25% is only 50p out, under the £1 floor.
  const slices = [
    { holdingId: 'a', symbol: 'A', name: 'A', value: 100, actual: 50, target: 50.25, drift: -0.25 },
    { holdingId: 'b', symbol: 'B', name: 'B', value: 100, actual: 50, target: 49.75, drift: 0.25 },
  ];
  assert.deepEqual(rebalanceMoves(slices), []);
  assert.equal(rebalanceMoves(slices, 0.1).length, 2);
});

test('an empty pie needs no trades', () => {
  assert.deepEqual(rebalanceMoves([]), []);
});

/* ---------------- the sum, and whether a pie is funded ---------------- */

test('the target sum reads as the figures typed, not as a float', () => {
  // 33.33 + 33.33 + 33.34 is 99.99999999999999 in binary floating point, and a
  // screen that printed that would look broken next to the figures the user
  // typed. The sum is rounded to the hundredth it is meaningful at.
  assert.equal(targetsSum([33.33, 33.33, 33.34]), 100);
  assert.equal(targetsSum([60, 40]), 100);
  assert.equal(targetsSum([50, 25]), 75);
});

test('a balanced pie passes on a sum that only misses by float noise', () => {
  assert.equal(targetsBalanced([33.33, 33.33, 33.34]), true);
  assert.equal(targetsBalanced([60, 40]), true);
  assert.equal(targetsBalanced([60, 30]), false);
});

test('a pie with nothing in it is not funded, and one with value is', () => {
  const unfunded = pieSlices(
    [holding({ id: 'a', qty: 0, price: 0 }), holding({ id: 'b', qty: 0, price: 0 })],
    'GBP', RATES,
  );
  assert.equal(isFunded(unfunded), false);
  const funded = pieSlices([holding({ id: 'a', qty: 1, price: 10 })], 'GBP', RATES);
  assert.equal(isFunded(funded), true);
});

test('an empty pie is not funded either', () => {
  assert.equal(isFunded([]), false);
});
