/* Allfold — order sizing tests.

   The arithmetic a trade form does is the easiest place in the app to be quietly
   wrong, so it is tested away from the screen. The cases that matter: the three
   ways of deriving the third field, and the rule that an underivable field is
   left exactly as typed rather than blanked.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { resolveSize, resolvePosition, reconcilePosition, derivePrice, fxFee, qtyText } from '../src/logic/orderSize.ts';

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

test('a buy derives its price from the amount and the shares', () => {
  // The two facts a buy is entered with: what was spent and what was got. The
  // price is what those imply, so typing the shares moves the price.
  assert.equal(derivePrice('500', '40'), '12.5');
});

test('the buy price falls with more shares and rises with fewer', () => {
  assert.equal(derivePrice('500', '20'), '25');
  assert.equal(derivePrice('500', '80'), '6.25');
});

test('a cross-currency buy divides the price by the rate too', () => {
  // £200 for 2 units at 0.7475 (instrument→account): each unit costs £74.75, so
  // the price in the instrument's currency is $133.7793, not $100.
  assert.equal(derivePrice('200', '2', 0.7475), '133.7793');
});

test('a buy price with no amount or no shares is blank, not invented', () => {
  assert.equal(derivePrice('', '40'), '');
  assert.equal(derivePrice('500', ''), '');
  assert.equal(derivePrice('500', '0'), '');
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
  // £200 of a $100 share at 0.7475: the unit costs £74.75, so 2.67558528 units.
  const r = resolveSize({ amount: '200', qty: '', price: '100' }, 'amount', 0.7475);
  assert.equal(r.qty, '2.67558528');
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

test('the FX fee is what the user sets, and nothing is assumed before they do', () => {
  // The app asks for the rate and remembers the answer. It never invents one:
  // before the user has said, the fee is zero, not some broker's 0.15%.
  assert.equal(fxFee(1000, 0.0015), 1.5);
  assert.equal(fxFee(500, 0.0015), 0.75);
  assert.equal(fxFee(1000, 0), 0, 'no rate set means no fee, not a default');
  assert.equal(fxFee(1000), 0, 'the rate is required — there is no hidden default');
});

test('the FX fee is a cost whether the amount is positive or negative', () => {
  assert.equal(fxFee(-1000, 0.0015), 1.5);
});

test('the FX fee rounds to the penny', () => {
  // 333.33 * 0.0015 = 0.499995 -> 0.5
  assert.equal(fxFee(333.33, 0.0015), 0.5);
});

test('a non-finite amount has no fee', () => {
  assert.equal(fxFee(NaN, 0.0015), 0);
  assert.equal(fxFee(Infinity, 0.0015), 0);
});

/* ---- position sizing: the holding form ------------------------------------

   The bug these cover: the holding form reused the trade triangle, which derives
   the quantity from the *current* price and never fills the *average paid*, so an
   amount on its own could not complete the cost basis and the save was refused
   with "Enter a quantity greater than zero". A holding has a cost and a market
   value at once, so the pair that must agree is amount/quantity/average, and the
   current price stands apart. */

const pblank = { amount: '', qty: '', avg: '', price: '' };

test('an amount with a quantity derives the average paid', () => {
  const r = resolvePosition({ ...pblank, amount: '500', qty: '40' }, 'amount');
  assert.equal(r.avg, '12.5');
});

test('an amount with an average derives the quantity', () => {
  const r = resolvePosition({ ...pblank, amount: '500', avg: '12.50' }, 'amount');
  assert.equal(r.qty, '40');
});

test('a quantity with an average derives the amount', () => {
  const r = resolvePosition({ ...pblank, qty: '40', avg: '12.50' }, 'qty');
  assert.equal(r.amount, '500');
});

test('an average with a quantity derives the amount', () => {
  const r = resolvePosition({ ...pblank, qty: '40', avg: '12.50' }, 'avg');
  assert.equal(r.amount, '500');
});

test('an average with an amount derives the quantity', () => {
  const r = resolvePosition({ ...pblank, amount: '500', avg: '12.50' }, 'avg');
  assert.equal(r.qty, '40');
});

test('typing a current price never moves the cost basis', () => {
  // The price is what the position is worth, not what it cost: correcting it must
  // leave the amount, quantity and average exactly as they were.
  const r = resolvePosition({ amount: '500', qty: '40', avg: '12.5', price: '14' }, 'amount');
  assert.deepEqual(r, { amount: '500', qty: '40', avg: '12.5', price: '14' });
});

test('an amount and a current price, no quantity, split into units at that price', () => {
  // The only cost an amount and a current price can agree on is the price itself.
  const r = resolvePosition({ ...pblank, amount: '500', price: '12.50' }, 'amount');
  assert.equal(r.avg, '12.5');
  assert.equal(r.qty, '40');
});

test('a quantity and a current price, no average, cost at that price', () => {
  const r = resolvePosition({ ...pblank, qty: '40', price: '12.50' }, 'qty');
  assert.equal(r.avg, '12.5');
  assert.equal(r.amount, '500');
});

test('a field with no partner to derive from is left as typed', () => {
  const r = resolvePosition({ ...pblank, amount: '500' }, 'amount');
  assert.deepEqual(r, { amount: '500', qty: '', avg: '', price: '' });
});

test('an amount alone reconciles to one unit costing the amount', () => {
  // No way to split an amount into units without a price; one unit that cost the
  // amount keeps the cost basis exact rather than inventing a share count.
  const r = reconcilePosition({ ...pblank, amount: '500' });
  assert.deepEqual(r, { ok: true, qty: 1, avg: 500, price: 500 });
});

test('a quantity keeps eight decimal places, not six', () => {
  // Trading 212 sells a fractional share to eight, and a coin is divisible to a
  // satoshi. Six turned £100 of a £3 share into 33.333333 — a rounded position.
  const r = resolveSize({ amount: '100', qty: '', price: '3' }, 'amount');
  assert.equal(r.qty, '33.33333333');
  const h = reconcilePosition({ ...pblank, amount: '100', avg: '3' });
  assert.equal(h.ok, true);
  assert.equal(h.qty, 33.33333333);
});

test('a satoshi-sized quantity is not rounded away', () => {
  const r = resolveSize({ amount: '1', qty: '', price: '30000' }, 'amount');
  assert.equal(r.qty, '0.00003333');
});

test('a blank price takes the live quote, so an amount buys shares rather than one unit', () => {
  // "I put £500 in" of a £50 share is ten shares. Without a quote the single-unit
  // shape below still stands, which is what a hand-entered fund needs.
  const r = reconcilePosition({ ...pblank, amount: '500' }, 50);
  assert.deepEqual(r, { ok: true, qty: 10, avg: 50, price: 50 });
});

test('a typed price beats the quote', () => {
  const r = reconcilePosition({ ...pblank, amount: '500', price: '25' }, 50);
  assert.deepEqual(r, { ok: true, qty: 20, avg: 25, price: 25 });
});

test('a quote of zero or nothing changes nothing', () => {
  assert.deepEqual(reconcilePosition({ ...pblank, amount: '500' }, 0), reconcilePosition({ ...pblank, amount: '500' }));
  assert.deepEqual(reconcilePosition({ ...pblank, amount: '500' }), { ok: true, qty: 1, avg: 500, price: 500 });
});

test('an amount and a quantity reconcile the average', () => {
  const r = reconcilePosition({ ...pblank, amount: '500', qty: '40' });
  assert.deepEqual(r, { ok: true, qty: 40, avg: 12.5, price: 12.5 });
});

test('an amount and an average reconcile the quantity', () => {
  const r = reconcilePosition({ ...pblank, amount: '500', avg: '12.50' });
  assert.deepEqual(r, { ok: true, qty: 40, avg: 12.5, price: 12.5 });
});

test('an amount and a current price reconcile to bought-at-that-price', () => {
  const r = reconcilePosition({ ...pblank, amount: '500', price: '12.50' });
  assert.deepEqual(r, { ok: true, qty: 40, avg: 12.5, price: 12.5 });
});

test('a quantity and a current price reconcile the average to the price', () => {
  const r = reconcilePosition({ ...pblank, qty: '40', price: '12.50' });
  assert.deepEqual(r, { ok: true, qty: 40, avg: 12.5, price: 12.5 });
});

test('a blank current price falls back to the average, so a fresh position shows no invented gain', () => {
  const r = reconcilePosition({ ...pblank, qty: '40', avg: '12.50' });
  assert.deepEqual(r, { ok: true, qty: 40, avg: 12.5, price: 12.5 });
});

test('a quantity, average and current price keep all three distinct', () => {
  const r = reconcilePosition({ amount: '500', qty: '40', avg: '12.5', price: '14' });
  assert.deepEqual(r, { ok: true, qty: 40, avg: 12.5, price: 14 });
});

test('an empty position is refused with a message naming what is missing', () => {
  const r = reconcilePosition(pblank);
  assert.equal(r.ok, false);
  assert.match(r.error, /amount invested/);
});

test('an amount with a zero quantity still saves as one unit at the amount', () => {
  const r = reconcilePosition({ ...pblank, amount: '500', qty: '0' });
  assert.deepEqual(r, { ok: true, qty: 1, avg: 500, price: 500 });
});

test('the cost basis survives an amount split across fractional units', () => {
  // £100 of a £333.33 unit: 0.300003 units. amount ≈ quantity × average, to the
  // penny — the reconciliation must not lose the amount.
  const r = reconcilePosition({ ...pblank, amount: '100', avg: '333.33' });
  assert.equal(r.ok, true);
  assert.ok(Math.abs(r.qty * r.avg - 100) < 0.01);
});

/* ---- a quantity as text --------------------------------------------------

   `String(0.00000001)` is "1e-8", and the holding screen's Units stat read
   exactly that on the build that introduced eight-decimal quantities. A
   quantity the user reads is written out in full. */

test('a small quantity is written in full, never as an exponent', () => {
  assert.equal(qtyText(0.00000001), '0.00000001');
  assert.equal(qtyText(0.0000001), '0.0000001');
  assert.equal(qtyText(0.0125), '0.0125');
});

test('a whole quantity carries no decimals, and eight places survive', () => {
  assert.equal(qtyText(10), '10');
  assert.equal(qtyText(0), '0');
  assert.equal(qtyText(2.67558528), '2.67558528');
  assert.equal(qtyText(1000), '1000');
});
