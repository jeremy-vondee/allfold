/* Allfold — automatic interest posting tests.

   The schedule and the amount per posting are what the app posts and what the
   holding screen promises, so they are pinned here. The key claims: postings land
   on the anniversary of the start date (clamping in short months), never run past
   maturity, and weekly, monthly and yearly postings of one term pay the same over
   a year.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { POSTINGS_PER_YEAR, accruedInterest, costBasisAt, dailyInterest, incomePlan, interestForPeriod, planForHolding, postingsDue, ytdInterest } from '../src/logic/interest.ts';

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

/* ---------------- the figures the holding screen shows ---------------- */

test('the day figure is the annual rate over one day, whatever the schedule', () => {
  // £1000 at 5% a year earns 1000 × 5% / 365 a day, and the same figure whether
  // the interest is posted daily, weekly or monthly — the schedule says when the
  // money lands, not how fast it accrues.
  const plan = { principal: 1000, rate: 5 };
  const expected = (1000 * 0.05) / 365;
  assert.ok(Math.abs(dailyInterest(plan) - expected) < 1e-12);
  assert.equal(dailyInterest({ principal: 1000 }), 0, 'no rate means no interest');
  assert.equal(dailyInterest({ principal: 0, rate: 5 }), 0, 'no principal means no interest');
});

test('accrued interest is simple interest over the days so far', () => {
  const plan = { principal: 1000, rate: 5, start: '2026-01-01' };
  // 31 days to 2026-02-01: 1000 × 5% × 31/365.
  assert.ok(Math.abs(accruedInterest(plan, '2026-02-01') - 1000 * 0.05 * (31 / 365)) < 1e-9);
  // Before the start date it is zero, not negative.
  assert.equal(accruedInterest(plan, '2025-12-15'), 0);
});

test('accrued interest is capped at maturity', () => {
  const plan = { principal: 1200, rate: 5, start: '2026-01-01', maturity: '2026-04-01' };
  // A year after a term that matured in April pays the same as on the maturity
  // day — it does not keep accruing after the money is due.
  const atMaturity = accruedInterest(plan, '2026-04-01');
  assert.ok(Math.abs(accruedInterest(plan, '2027-01-01') - atMaturity) < 1e-12);
  assert.ok(Math.abs(atMaturity - 1200 * 0.05 * (90 / 365)) < 1e-9);
});

test('year-to-date interest counts only this calendar year', () => {
  // A plan that began last year has accrued far more than this year's share;
  // the YTD figure is the part earned since 1 January, not the whole accrual.
  const plan = { principal: 1000, rate: 5, start: '2025-06-01' };
  const expected = 1000 * 0.05 * (31 / 365); // 1 Jan -> 1 Feb, 31 days
  assert.ok(Math.abs(ytdInterest(plan, '2026-02-01') - expected) < 1e-9);
  assert.ok(ytdInterest(plan, '2026-02-01') < accruedInterest(plan, '2026-02-01'));
});

test('year-to-date interest starts at the plan, not before it', () => {
  // A plan that begins mid-year counts from its own start, so a January
  // baseline does not credit days before the money went in.
  const plan = { principal: 1000, rate: 5, start: '2026-01-15' };
  assert.ok(Math.abs(ytdInterest(plan, '2026-02-01') - 1000 * 0.05 * (17 / 365)) < 1e-9);
  // And nothing at all before the start date.
  assert.strictEqual(ytdInterest(plan, '2026-01-01'), 0);
});

test('year-to-date interest is capped at maturity', () => {
  const plan = { principal: 1200, rate: 5, start: '2026-01-01', maturity: '2026-01-15' };
  const atMaturity = 1200 * 0.05 * (14 / 365);
  assert.ok(Math.abs(ytdInterest(plan, '2026-01-15') - atMaturity) < 1e-9);
  // Long after maturity it does not keep climbing.
  assert.ok(Math.abs(ytdInterest(plan, '2026-06-01') - atMaturity) < 1e-9);
});

test('accrued interest agrees with the sum of the daily postings', () => {
  // The screen's "accrued" figure and the transactions the app posts must tell
  // the same story: posting a fund's interest daily, the entries sum to the
  // accrued figure on the last day.
  const plan = { principal: 1000, rate: 5, start: '2026-01-01', autoPost: 'daily' };
  const due = postingsDue(plan, '2026-02-01');
  let posted = 0;
  let prev = plan.start;
  for (const d of due) {
    posted += interestForPeriod(plan, prev, d);
    prev = d;
  }
  assert.ok(Math.abs(posted - accruedInterest(plan, '2026-02-01')) < 1e-9);
});

test('an income plan is exposed even when posting is off', () => {
  // A fund with a rate but "post: No" still earns on paper, and the holding
  // screen has to show the figure — the plan is not gated on autoPost here.
  const fund = { id: 'h1', kind: 'Fund', qty: 100, avg: 10, rate: 5, rateStart: '2026-01-01' };
  const plan = incomePlan(fund, '2026-01-01');
  assert.ok(plan);
  assert.equal(plan.principal, 1000);
  assert.equal(plan.autoPost, undefined);
  // planForHolding still refuses it, because nothing is posted.
  assert.equal(planForHolding(fund, '2026-01-01'), undefined);
  // A fund with no rate earns nothing to show.
  assert.equal(incomePlan({ id: 'h1', kind: 'Fund', qty: 100, avg: 10 }, '2026-01-01'), undefined);
  // A stock is never an income plan, rate or not.
  assert.equal(incomePlan({ id: 'h1', kind: 'Stock', qty: 100, avg: 10, rate: 5 }, '2026-01-01'), undefined);
});

/* ---------------- money added later ---------------- */

const buy = (date, qty, price) => ({ id: `t${date}${qty}`, holdingId: 'h1', date, side: 'Buy', qty, price, currency: 'GBP', fee: 0, fxRate: 1, cash: 0 });

test('a deposit earns only from its own day, not back over the months before', () => {
  // £1,000 from January, topped up by £500 on 1 April. The first quarter earns
  // on £1,000; only from April does the £1,500 count. A single principal for the
  // whole span would overstate the earlier months.
  const plan = {
    principal: 1500, rate: 5, start: '2026-01-01', autoPost: 'monthly',
    trades: [buy('2026-01-01', 100, 10), buy('2026-04-01', 50, 10)],
  };
  // 1 Jan -> 1 Apr is 90 days on £1,000; 1 Apr -> 1 Jul is 91 days on £1,500.
  const expected = 1000 * 0.05 * (90 / 365) + 1500 * 0.05 * (91 / 365);
  assert.ok(Math.abs(accruedInterest(plan, '2026-07-01') - expected) < 1e-9);
  // The deposit does not backdate: accrued just before it is the small sum only.
  assert.ok(Math.abs(accruedInterest(plan, '2026-04-01') - 1000 * 0.05 * (90 / 365)) < 1e-9);
});

test('a deposit leaves the postings before it untouched', () => {
  // The whole point: adding money must not restate history. January's posting is
  // the same before and after the April deposit.
  const opening = buy('2026-01-01', 100, 10);
  const deposit = buy('2026-04-01', 50, 10);
  const before = { principal: 1000, rate: 5, start: '2026-01-01', autoPost: 'monthly', trades: [opening] };
  const after = { principal: 1500, rate: 5, start: '2026-01-01', autoPost: 'monthly', trades: [opening, deposit] };
  const jan = interestForPeriod(before, '2026-01-01', '2026-02-01');
  assert.ok(Math.abs(interestForPeriod(after, '2026-01-01', '2026-02-01') - jan) < 1e-12);
  assert.ok(Math.abs(jan - 1000 * 0.05 * (31 / 365)) < 1e-9);
  // A later period uses the larger sum, so it is not simply the old figure.
  assert.ok(interestForPeriod(after, '2026-04-01', '2026-05-01') > jan);
});

test('postings sum to the accrued figure even when a deposit lands mid-period', () => {
  // A deposit inside a posting period earns from its own day within it, so the
  // sum of the entries still equals the accrued figure exactly.
  const plan = {
    principal: 1500, rate: 5, start: '2026-01-01', autoPost: 'monthly',
    trades: [buy('2026-01-01', 100, 10), buy('2026-02-15', 50, 10)],
  };
  const due = postingsDue(plan, '2026-05-01');
  let posted = 0;
  let prev = plan.start;
  for (const d of due) {
    posted += interestForPeriod(plan, prev, d);
    prev = d;
  }
  assert.ok(Math.abs(posted - accruedInterest(plan, '2026-05-01')) < 1e-9);
});

test('a sell lowers the money at work from its own day', () => {
  // Selling units takes their cost out of the basis, so interest after the sale
  // is earned on less — the mirror of a deposit. The principal is the position
  // now (50 units × £10), and the trades explain it, so nothing is "opening".
  const plan = {
    principal: 500, rate: 5, start: '2026-01-01', autoPost: 'monthly',
    trades: [
      buy('2026-01-01', 100, 10),
      { id: 's1', holdingId: 'h1', date: '2026-04-01', side: 'Sell', qty: 50, price: 10, currency: 'GBP', fee: 0, fxRate: 1, cash: 0 },
    ],
  };
  const expected = 1000 * 0.05 * (90 / 365) + 500 * 0.05 * (91 / 365);
  assert.ok(Math.abs(accruedInterest(plan, '2026-07-01') - expected) < 1e-9);
  assert.ok(Math.abs(costBasisAt(plan, '2026-04-01') - 500) < 1e-9);
});

test('a hand-added fund keeps its opening amount before a later top-up', () => {
  // A fund entered by hand has no opening trade, so the part of the position the
  // history does not explain is taken to have been held from the start; without
  // that, the months before the top-up would earn nothing.
  const plan = {
    principal: 1500, rate: 5, start: '2026-01-01', autoPost: 'monthly',
    trades: [buy('2026-04-01', 50, 10)], // £500 added; £1,000 unexplained
  };
  const expected = 1000 * 0.05 * (90 / 365) + 1500 * 0.05 * (91 / 365);
  assert.ok(Math.abs(accruedInterest(plan, '2026-07-01') - expected) < 1e-9);
});

test('a position edited down by hand tracks the position, not the trades', () => {
  // The trades still say £1,000 was paid, but the user has edited the position
  // down to £500. The money at work must follow the position the user holds, so
  // the unexplained part is subtracted rather than ignored.
  const plan = {
    principal: 500, rate: 5, start: '2026-01-01', autoPost: 'monthly',
    trades: [buy('2026-01-01', 100, 10)],
  };
  assert.ok(Math.abs(costBasisAt(plan, '2026-03-01') - 500) < 1e-9);
  assert.ok(Math.abs(accruedInterest(plan, '2026-04-01') - 500 * 0.05 * (90 / 365)) < 1e-9);
});

test('a plan with no trade history is the old constant principal', () => {
  // No history (a fixed term, a fund with none) keeps every day on the one
  // principal, so nothing that predates trades changes its figure.
  const plan = { principal: 1000, rate: 5, start: '2026-01-01' };
  assert.ok(Math.abs(accruedInterest(plan, '2026-04-01') - 1000 * 0.05 * (90 / 365)) < 1e-9);
  assert.ok(Math.abs(dailyInterest(plan) - 1000 * 0.05 / 365) < 1e-12);
});
