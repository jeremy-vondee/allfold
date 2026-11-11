/* Allfold — automatic interest posting tests.

   The schedule and the amount per posting are what the app posts and what the
   holding screen promises, so they are pinned here. The key claims: postings land
   on the anniversary of the start date (clamping in short months), never run past
   maturity, and weekly, monthly and yearly postings of one term pay the same over
   a year.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { POSTINGS_PER_YEAR, interestForPeriod, planForHolding, postingsDue } from '../src/logic/interest.ts';

const base = { principal: 1200, faceValue: 1260, start: '2026-01-01', maturity: '2027-01-01' };

/* ---------------- the schedule ---------------- */

test('no auto-post means no postings', () => {
  assert.deepEqual(postingsDue(base, '2027-01-01'), []);
});

test('monthly postings land on the start day each month', () => {
  const term = { ...base, autoPost: 'monthly' };
  assert.deepEqual(postingsDue(term, '2026-04-01'), ['2026-02-01', '2026-03-01', '2026-04-01']);
});

test('a mid-month start posts on that day number, clamping in short months', () => {
  const term = { ...base, start: '2026-01-31', maturity: '2026-12-31', autoPost: 'monthly' };
  // February has no 31st, so the February posting is its last day; March returns
  // to the 31st, so the schedule does not drift.
  const due = postingsDue(term, '2026-04-30');
  assert.deepEqual(due, ['2026-02-28', '2026-03-31', '2026-04-30']);
});

test('weekly postings step seven days at a time', () => {
  const term = { ...base, autoPost: 'weekly' };
  const due = postingsDue(term, '2026-01-29');
  assert.deepEqual(due, ['2026-01-08', '2026-01-15', '2026-01-22', '2026-01-29']);
});

test('daily postings step one day at a time', () => {
  const term = { ...base, autoPost: 'daily' };
  const due = postingsDue(term, '2026-01-05');
  assert.deepEqual(due, ['2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05']);
});

test('daily postings still stop at maturity', () => {
  const term = { ...base, maturity: '2026-01-04', autoPost: 'daily' };
  assert.deepEqual(postingsDue(term, '2027-01-01'), ['2026-01-02', '2026-01-03', '2026-01-04']);
});

test('postings never run past maturity', () => {
  const term = { ...base, maturity: '2026-03-01', autoPost: 'monthly' };
  assert.deepEqual(postingsDue(term, '2027-01-01'), ['2026-02-01', '2026-03-01']);
});

/* ---------------- the amount per posting ---------------- */

test('a yearly posting is the whole year of interest', () => {
  const term = { ...base, rate: 5, autoPost: 'yearly' };
  // 1200 × 5% × 365/365.
  assert.ok(Math.abs(interestForPeriod(term, '2026-01-01', '2027-01-01') - 60) < 1e-9);
});

test('a monthly posting is a month of interest', () => {
  const term = { ...base, rate: 6, autoPost: 'monthly' };
  const jan = interestForPeriod(term, '2026-01-01', '2026-02-01');
  // 1200 × 6% × 31/365 — a January has thirty-one days.
  assert.ok(Math.abs(jan - 1200 * 0.06 * (31 / 365)) < 1e-9);
});

test('weekly, monthly and yearly postings agree to the day count', () => {
  const total = (autoPost) => {
    const term = { ...base, rate: 5, autoPost };
    let prev = term.start;
    let sum = 0;
    for (const d of postingsDue(term, term.maturity)) {
      sum += interestForPeriod(term, prev, d);
      prev = d;
    }
    return sum;
  };
  // Monthly and yearly cover all 365 days, so both pay 1200 × 5% = 60. Weekly
  // covers 52 × 7 = 364 days, one day short of the year, so it pays that much
  // less — the arithmetic is per-day, so the frequencies cannot disagree.
  assert.ok(Math.abs(total('yearly') - 60) < 1e-9);
  assert.ok(Math.abs(total('monthly') - 60) < 1e-9);
  assert.ok(Math.abs(total('weekly') - 60 * (364 / 365)) < 1e-9, `weekly paid ${total('weekly')}`);
});

test('a term with no rate posts nothing', () => {
  const term = { ...base, autoPost: 'monthly' };
  assert.equal(interestForPeriod(term, '2026-01-01', '2026-02-01'), 0);
});

test('the frequency table is the plain count', () => {
  assert.deepEqual(POSTINGS_PER_YEAR, { daily: 365, weekly: 52, monthly: 12, yearly: 1 });
});

/* ---------------- the plan a holding earns ---------------- */

test('a fund plan is measured from its invested cost, with no maturity', () => {
  const fund = { id: 'h1', kind: 'Fund', qty: 100, avg: 10, rate: 5, autoPost: 'monthly' };
  const plan = planForHolding(fund, '2026-01-01');
  assert.ok(plan);
  assert.equal(plan.principal, 1000); // 100 units × £10 paid
  assert.equal(plan.start, '2026-01-01'); // no rateStart, so the fallback
  assert.equal(plan.maturity, undefined); // open-ended
});

test('a fund with a start date uses it, and earns from it', () => {
  const fund = { id: 'h1', kind: 'Fund', qty: 100, avg: 10, rate: 6, autoPost: 'monthly', rateStart: '2026-03-15' };
  const plan = planForHolding(fund, '2026-01-01');
  assert.equal(plan.start, '2026-03-15');
  // Open-ended: postings run up to the as-of date, never past it.
  assert.deepEqual(postingsDue(plan, '2026-05-20'), ['2026-04-15', '2026-05-15']);
});

test('a fund with no auto-post earns nothing posted', () => {
  const fund = { id: 'h1', kind: 'Fund', qty: 100, avg: 10, rate: 5 };
  assert.equal(planForHolding(fund, '2026-01-01'), undefined);
});

test('a stock is never an income plan', () => {
  const stock = { id: 'h1', kind: 'Stock', qty: 100, avg: 10, rate: 5, autoPost: 'monthly' };
  assert.equal(planForHolding(stock, '2026-01-01'), undefined);
});

test('a fixed-term holding takes its plan from its terms', () => {
  const dep = { id: 'h1', kind: 'Fixed deposit', qty: 1, avg: 1000, term: { ...base, autoPost: 'monthly' } };
  const plan = planForHolding(dep, '2026-01-01');
  assert.equal(plan.principal, 1200);
  assert.equal(plan.maturity, '2027-01-01');
});
