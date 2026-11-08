/* Allfold — order sizing tests.

   The arithmetic a trade form does is the easiest place in the app to be quietly
   wrong, so it is tested away from the screen. The cases that matter: the three
   ways of deriving the third field, and the rule that an underivable field is
   left exactly as typed rather than blanked.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { resolveSize, fxFee, T212_FX_FEE_RATE } from '../src/logic/orderSize.ts';

const blank = { amount: '', qty: '', price: '' };

test('an amount with a known price derives the quantity', () => {
  const r = resolveSize({ ...blank, amount: '500', price: '12.50' }, 'amount');
  assert.equal(r.qty, '40');
});

test('an amount with a known quantity derives the price', () => {
  const r = resolveSize({ ...blank, amount: '500', qty: '40' }, 'amount');
  assert.equal(r.price, '12.5');
});

test('a quantity with a known price derives the amount', () => {
  const r = resolveSize({ ...blank, qty: '40', price: '12.50' }, 'qty');
  assert.equal(r.amount, '500');
});

test('a price with a known quantity derives the amount', () => {
  const r = resolveSize({ ...blank, qty: '7', price: '3' }, 'price');
  assert.equal(r.amount, '21');
});

test('fractional shares survive, to six places', () => {
  const r = resolveSize({ ...blank, amount: '100', price: '333.33' }, 'amount');
  assert.equal(r.qty, '0.300003');
});

test('a field that cannot be derived is left exactly as typed', () => {
  // Only an amount: no price and no quantity, so nothing follows from it and the
  // amount must not be cleared.
  const r = resolveSize({ ...blank, amount: '500' }, 'amount');
  assert.deepEqual(r, { amount: '500', qty: '', price: '' });
});

test('editing the quantity with no price leaves the amount alone', () => {
  const r = resolveSize({ amount: '250', qty: '10', price: '' }, 'qty');
  assert.equal(r.amount, '250');
});

test('a zero price never divides, so the quantity is not invented', () => {
  const r = resolveSize({ ...blank, amount: '500', price: '0' }, 'amount');
  assert.equal(r.qty, '');
});

test('a price typed after an amount derives the quantity', () => {
  const r = resolveSize({ amount: '500', qty: '', price: '12.50' }, 'amount');
  assert.equal(r.qty, '40');
});

test('a quantity typed after an amount derives the price', () => {
  const r = resolveSize({ amount: '500', qty: '40', price: '' }, 'qty');
  assert.equal(r.price, '12.5');
});

test('correcting the price keeps a fixed amount and moves the quantity', () => {
  // The user fixed an amount, then corrected the price. The amount is the fact,
  // so the quantity follows it.
  const r = resolveSize({ amount: '500', qty: '40', price: '10' }, 'amount');
  assert.equal(r.qty, '50');
  assert.equal(r.amount, '500');
});

test('correcting the price keeps a fixed quantity and moves the amount', () => {
  const r = resolveSize({ amount: '500', qty: '40', price: '10' }, 'qty');
  assert.equal(r.amount, '400');
  assert.equal(r.qty, '40');
});

test('typing a quantity recomputes the amount, leaving the price alone', () => {
  const r = resolveSize({ amount: '500', qty: '50', price: '10' }, 'qty');
  assert.equal(r.amount, '500');
  assert.equal(r.price, '10');
});

test('the derived amount is money, to two places', () => {
  const r = resolveSize({ ...blank, qty: '3', price: '10.005' }, 'qty');
  assert.equal(r.amount, '30.02');
});

test('a cross-currency amount is divided by the price in the account currency', () => {
  // £200 of a $100 share at 0.7475: the unit costs £74.75, so 2.6756 units.
  const r = resolveSize({ amount: '200', qty: '', price: '100' }, 'amount', 0.7475);
  assert.equal(r.qty, '2.675585');
});

test('a cross-currency price is converted before it is divided out', () => {
  // 2 units at $100 and 0.7475 is £149.50, not £200.
  const r = resolveSize({ amount: '', qty: '2', price: '100' }, 'qty', 0.7475);
  assert.equal(r.amount, '149.5');
});

test('a missing or bad rate falls back to 1 rather than dividing by zero', () => {
  const r = resolveSize({ amount: '200', qty: '', price: '100' }, 'amount', 0);
  assert.equal(r.qty, '2');
});

test('the FX fee is 0.15% of the converted amount', () => {
  assert.equal(fxFee(1000), 1.5);
  assert.equal(fxFee(500), 0.75);
  assert.equal(fxFee(100), 0.15);
  assert.equal(T212_FX_FEE_RATE, 0.0015);
});

test('the FX fee is a cost whether the amount is positive or negative', () => {
  assert.equal(fxFee(-1000), 1.5);
});

test('the FX fee rounds to the penny', () => {
  // 333.33 * 0.0015 = 0.499995 -> 0.5
  assert.equal(fxFee(333.33), 0.5);
});

test('a non-finite amount has no fee', () => {
  assert.equal(fxFee(NaN), 0);
  assert.equal(fxFee(Infinity), 0);
});
