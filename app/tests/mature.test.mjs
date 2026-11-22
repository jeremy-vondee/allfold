/* Fixed-term maturity: redemption, rollover, and the income rule.

   The rule that matters: redeeming a term moves cash into the account and books
   only the *interest* as income. The principal was the user's own money moved
   into a term and back out again — counting it as income would make a £10,000
   deposit report £10,450 of earnings. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  redeemSplit, rolloverTerm, termIsDue, termIsActive, hasMatured, addYears,
} from '../src/logic/mature.ts';

const deposit = {
  principal: 10000,
  faceValue: 10450,
  start: '2026-03-01',
  maturity: '2027-03-01',
  rate: 4.5,
};

const bill = {
  principal: 9800,
  faceValue: 10000,
  start: '2026-01-15',
  maturity: '2026-07-15',
};

test('redeeming splits the face value into principal and income', () => {
  const s = redeemSplit(deposit);
  assert.equal(s.principal, 10000, 'the money that went in comes back as itself');
  assert.equal(s.interest, 450, 'only the gain is income');
  assert.equal(s.total, 10450, 'what lands in the account is the face value');
  assert.equal(s.principal + s.interest, s.total, 'the split always sums to the total');
});

test('redeeming a bill reports its discount as income', () => {
  const s = redeemSplit(bill);
  assert.equal(s.principal, 9800);
  assert.equal(s.interest, 200);
  assert.equal(s.total, 10000);
});

test('a term that lost money reports a negative gain, not a hidden one', () => {
  const loss = { principal: 1000, faceValue: 950, start: '2026-01-01', maturity: '2027-01-01' };
  const s = redeemSplit(loss);
  assert.equal(s.interest, -50, 'a loss is a real loss and is shown as one');
  assert.equal(s.principal + s.interest, s.total, 'the split still sums to the face value');
});

test('a term is due on its maturity date, not before', () => {
  assert.equal(termIsDue(deposit, '2027-02-28'), false, 'the day before is not due');
  assert.equal(termIsDue(deposit, '2027-03-01'), true, 'the maturity date is due');
  assert.equal(termIsDue(deposit, '2027-06-01'), true, 'still due while unredeemed');
});

test('a redeemed term is never due again', () => {
  const done = { ...deposit, redeemed: '2027-03-01' };
  assert.equal(termIsDue(done, '2027-03-01'), false, 'a redeemed term cannot be redeemed twice');
  assert.equal(termIsDue(done, '2028-03-01'), false);
  assert.equal(hasMatured(done), true);
});

test('a rolled-over term is closed and not due', () => {
  const rolled = { ...deposit, rolledInto: 'h_new' };
  assert.equal(termIsDue(rolled, '2027-03-01'), false);
  assert.equal(hasMatured(rolled), true);
  assert.equal(termIsActive(rolled, '2026-06-01'), false, 'a closed term is not active either');
});

test('active and due partition a running term', () => {
  assert.equal(termIsActive(deposit, '2026-06-01'), true);
  assert.equal(termIsDue(deposit, '2026-06-01'), false);
  assert.equal(termIsActive(deposit, '2027-03-01'), false);
  assert.equal(termIsDue(deposit, '2027-03-01'), true);
});

test('a rollover compounds when the user asks it to', () => {
  const r = rolloverTerm(deposit, 'principal+interest', '2027-03-01');
  assert.equal(r.principal, 10450, 'the whole face value rolls');
  assert.equal(r.payout, 0, 'nothing is paid out');
  assert.equal(r.interest, 450);
});

test('a principal-only rollover pays the interest out', () => {
  const r = rolloverTerm(deposit, 'principal', '2027-03-01');
  assert.equal(r.principal, 10000, 'only what was put in rolls');
  assert.equal(r.payout, 450, 'the interest goes to the account');
});

test('both bases put the same money to work', () => {
  for (const basis of ['principal', 'principal+interest']) {
    const r = rolloverTerm(deposit, basis, '2027-03-01');
    assert.equal(r.principal + r.payout, 10450, `${basis}: principal + payout is the face value`);
  }
});

test('a rollover recorded at maturity starts on that day', () => {
  const r = rolloverTerm(deposit, 'principal+interest', '2027-03-01');
  assert.equal(r.start, '2027-03-01');
  assert.equal(r.maturity, '2028-03-01', 'a one-year term rolls into another one-year term');
});

test('a rollover uses the calendar anniversary, not +365 days', () => {
  // 2027-03-01 -> 2028-03-01 is 366 days: 2028 is a leap year. Adding 365 would
  // land on 29 February and drift the anniversary.
  const r = rolloverTerm(deposit, 'principal+interest', '2027-03-01');
  assert.equal(r.maturity, '2028-03-01');
});

test('a rollover recorded late starts on the day it is recorded, not the maturity', () => {
  // The app cannot know whether the bank auto-renewed or the cash sat idle, so
  // it does not credit interest for a span it has no evidence of.
  const r = rolloverTerm(deposit, 'principal+interest', '2027-04-15');
  assert.equal(r.start, '2027-04-15', 'the term starts the day the user records it');
  assert.equal(r.maturity, '2028-04-15', 'and runs a full year from there');
});

test('addYears keeps the anniversary across a leap year', () => {
  assert.equal(addYears('2027-03-01', 1), '2028-03-01');
  assert.equal(addYears('2026-07-15', 1), '2027-07-15');
});

test('addYears clamps 29 February to the target month', () => {
  assert.equal(addYears('2028-02-29', 1), '2029-02-28', 'a common year has no 29 February');
  assert.equal(addYears('2028-02-29', 4), '2032-02-29', 'a leap year keeps it');
});

test('a losing term pays nothing out on a principal-only rollover', () => {
  const loss = { principal: 1000, faceValue: 950, start: '2026-01-01', maturity: '2027-01-01' };
  const r = rolloverTerm(loss, 'principal', '2027-01-01');
  assert.equal(r.payout, 0, 'a negative payout is floored — a rollover cannot conjure the loss back');
  assert.equal(r.principal, 950, 'what is left rolls');
});
