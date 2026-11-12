/* Allfold — automatic interest posting.

   A fixed deposit, a money-market fund or a savings pot earns interest on a
   schedule: monthly, weekly or yearly. This is the arithmetic that says, for a
   term, which posting dates have fallen due and how much each one is worth. It is
   kept out of the screen and out of the store so both lean on the same figures
   and a test can pin them without a browser.

   Two ideas do the work:

   - **a schedule** — the dates interest is posted, from the start date forward at
     the chosen step, stopping at maturity. Stepped from the start date, not the
     first of a month, so a deposit opened on the 15th posts on the 15th: the
     anniversary of the money going in, which is what a saver expects.
   - **an amount per posting** — simple interest on the principal for the days in
     the period. Over a full year that is exactly `principal × rate`, whatever the
     frequency, so weekly, monthly and yearly postings of one term agree.

   Interest is simple, not compounded, to match how the term's own value accrues
   (see logic/term.ts): a fixed deposit's stated rate is quoted on the principal,
   and the two must not disagree. The rate's *type* — AER, gross, and so on — is
   recorded on the term and shown to the user, so what they were quoted is not
   lost; it does not change the simple arithmetic here.

   Postings are not stored on the term. The transactions they create *are* the
   record, so the app posts any date that has fallen due and has no entry yet, and
   stays correct even if it was closed for a while. */

import type { AutoPostFrequency, Holding, HoldingKind, RateType } from '../types.ts';
import { addDays, parseYmd, ymd } from './finance.ts';

/** The kinds that earn a yield rather than only moving with a quote: a fund and a
    money-market line. A stock is bought for growth and has no rate to record, so
    the rate fields are offered for these kinds and not for the rest. */
export const INCOME_KINDS: readonly HoldingKind[] = ['Fund', 'Money market'];

/** True when a kind is bought to earn income, so the editor offers a rate. */
export function isIncomeKind(kind: HoldingKind): boolean {
  return INCOME_KINDS.includes(kind);
}

/** What the interest arithmetic needs, from either a fixed-term holding (a
    `Term`) or an open-ended income holding (a fund or money-market line): an
    amount earning a rate from a date, on a posting schedule. A `Term` fits as it
    stands; an income holding is measured from its invested cost. */
export interface InterestPlan {
  principal: number;
  rate?: number;
  rateType?: RateType;
  start: string;
  /** The date accrual stops. Absent means open-ended — a fund with no maturity —
      so postings run up to the as-of date instead. */
  maturity?: string;
  autoPost?: AutoPostFrequency;
}

/** How many postings there are in a year at each frequency. */
export const POSTINGS_PER_YEAR: Record<AutoPostFrequency, number> = {
  daily: 365,
  weekly: 52,
  monthly: 12,
  yearly: 1,
};

/** The amount posted on one date: the principal at the stated annual rate for the
    days since the previous posting. Simple interest over the period, so a weekly
    posting pays a fifty-second of the year and a monthly one a twelfth. Returns
    zero when the plan has no usable rate, principal or dates. */
export function interestForPeriod(plan: InterestPlan, periodStart: string, periodEnd: string): number {
  if (!plan.autoPost || plan.rate === undefined || plan.principal <= 0) return 0;
  const span = daysBetween(periodStart, periodEnd);
  if (span === undefined || span <= 0) return 0;
  return plan.principal * (plan.rate / 100) * (span / 365);
}

/** The interest earned from the start up to `asOf`, capped at maturity — what the
    holding has earned on paper so far, whether or not it has been posted to the
    account. Simple interest over the whole span, so it agrees with the sum of the
    individual postings (see `interestForPeriod`) rather than compounding on top
    of them. Zero before the start date or when there is no rate or principal. */
export function accruedInterest(plan: InterestPlan, asOf: string): number {
  if (plan.rate === undefined || plan.principal <= 0) return 0;
  const end = plan.maturity && plan.maturity < asOf ? plan.maturity : asOf;
  const span = daysBetween(plan.start, end);
  if (span === undefined || span <= 0) return 0;
  return plan.principal * (plan.rate / 100) * (span / 365);
}

/** The interest earned in one day: the principal at the annual rate over a single
    day. This is the figure the "per day" line shows, and it is the same whether
    the posting schedule is daily, weekly or monthly — the schedule says when the
    money lands, not how fast it accrues. Zero when there is no rate or principal. */
export function dailyInterest(plan: InterestPlan): number {
  if (plan.rate === undefined || plan.principal <= 0) return 0;
  return plan.principal * (plan.rate / 100) / 365;
}

/** The interest earned so far in the calendar year `asOf` falls in — from 1
    January, or the plan's own start when that is later, up to `asOf`, capped at
    maturity. The year-to-date figure a saver reads against the quoted rate when
    the frame is the calendar year rather than the term. Measured as the
    difference of two accruals, so it never counts a day before the plan began
    and never runs past maturity, and it agrees with `accruedInterest`.

    The baseline is 1 January itself, not 31 December: a day's interest accrues
    over the span up to that date, so subtracting the accrual at 1 January leaves
    exactly the days of this year. */
export function ytdInterest(plan: InterestPlan, asOf: string): number {
  const year = parseYmd(asOf).getFullYear();
  return accruedInterest(plan, asOf) - accruedInterest(plan, `${year}-01-01`);
}

/** The dates interest is posted on, from `start` forward at the plan's frequency,
    up to and including any date on or before `asOf` and never past maturity (or,
    for an open-ended plan, never past `asOf`).

    The schedule is stepped from the start date rather than the first of a month,
    so a deposit opened on the 15th posts on the 15th — the anniversary of the
    money going in, which is what a saver expects. */
export function postingsDue(plan: InterestPlan, asOf: string): string[] {
  if (!plan.autoPost) return [];
  const start = parseYmd(plan.start);
  const end = plan.maturity ?? asOf;
  const cap = asOf < end ? asOf : end;
  // A daily plan over many years is a lot of dates, so the loop is bounded by the
  // days from start to the cap, plus one for the endpoint — enough for any
  // frequency, and still finite for a bad input.
  const span = daysBetween(plan.start, cap);
  if (span === undefined || span <= 0) return [];
  const due: string[] = [];
  for (let i = 1; i <= span + 1; i++) {
    const date = ymd(step(start, plan.autoPost, i));
    if (date > end || date > asOf) break;
    due.push(date);
  }
  return due;
}

/** The posting date before the first one — the day the plan started, so the first
    period's interest is measured from the money going in. */
export function firstPeriodStart(plan: InterestPlan): string {
  return plan.start;
}

/** The interest plan a holding earns, or undefined when it earns nothing posted:
    a fixed-term holding uses its terms, an income holding (a fund, a money-market
    line) is measured from its invested cost — `qty × avg` — from the date income
    began, or the fallback when the user gave none. */
export function planForHolding(h: Holding, fallbackStart: string): InterestPlan | undefined {
  if (h.term) {
    if (!h.term.autoPost) return undefined;
    return {
      principal: h.term.principal,
      rate: h.term.rate,
      rateType: h.term.rateType,
      start: h.term.start,
      maturity: h.term.maturity,
      autoPost: h.term.autoPost,
    };
  }
  if (isIncomeKind(h.kind) && h.autoPost) {
    return incomePlan(h, fallbackStart);
  }
  return undefined;
}

/** The plan an income holding earns *on paper*, whether or not its interest is
    posted to the account. The holding screen reads this so a fund with a rate but
    posting turned off still shows what it has earned — the editor promises it
    "still earns on paper", and a promise with no figure behind it is the
    calculation that "isn't showing". Undefined for a kind that is not an income
    holding, or one with no rate to accrue. */
export function incomePlan(h: Holding, fallbackStart: string): InterestPlan | undefined {
  if (!isIncomeKind(h.kind) || h.rate === undefined) return undefined;
  return {
    principal: h.qty * h.avg,
    rate: h.rate,
    rateType: h.rateType,
    start: h.rateStart ?? fallbackStart,
    autoPost: h.autoPost,
  };
}

/** Advance a date by `n` whole steps of the frequency. Daily is one day, weekly
    seven; monthly and yearly are calendar months and years, so a posting lands
    on the same day number each time (the last day of a short month when the start
    day does not exist there). */
function step(start: Date, freq: AutoPostFrequency, n: number): Date {
  if (freq === 'daily') return addDays(start, n);
  if (freq === 'weekly') return addDays(start, n * 7);
  const months = freq === 'monthly' ? n : n * 12;
  const y = start.getFullYear();
  const m = start.getMonth();
  const d = start.getDate();
  const target = new Date(y, m + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d, lastDay));
  return target;
}

function daysBetween(from: string, to: string): number | undefined {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return undefined;
  return Math.round((b - a) / 86_400_000);
}
