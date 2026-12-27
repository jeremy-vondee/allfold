/* Allfold — the arithmetic of a debt.

   A debt is a `Goal` with `debt` terms on it (see types.ts): the target is what
   is owed, the due date is the day it should be clear, and the terms carry the
   rate, the rate type, how often the interest is added, and what the user plans
   to pay. This module is the only place that turns those into figures.

   **Payments are transactions.** A payment recorded against a debt is an expense
   in the account it came from, carrying `debtId`; the debt's "paid so far" is
   the sum of the transactions that carry its id. That is deliberate — one
   record, so the money leaving the account and the balance coming down cannot
   drift apart, and deleting the entry in the account reduces the debt again.

   **The interest is added, it is not charged continuously.** The user says how
   often it lands (every 30 days, say). Between additions it accrues — the card
   shows it, because that is what the lender will charge — and at each boundary
   it is folded into the balance so the next stretch earns on the larger figure.
   A rate typed as Simple never folds in, which is the promise the label makes;
   AER/APY are effective, Gross/APR nominal, exactly as the fixed term reads them
   (`logic/interest.ts#compoundOver`, shared rather than copied).

   **A payment earns from its own day.** A payment inside a period stops that
   money accruing from the day it was made, so the interest for the period is the
   sum of the days either side of it — the same convention a top-up on a fund
   follows, and the reason the walk below is split by every event rather than
   computed once for the whole span.

   Nothing here reads the clock: `today` is passed in, so a screen and its test
   agree about what "now" means. */

import type { DebtFrequency, DebtTerms, Goal, RateType, Transaction } from '../types.ts';
import { addDaysIso } from './mature.ts';
import { daysBetween } from './term.ts';

export type DebtStatus = 'active' | 'paused' | 'completed';

/** One sample on the payoff curve. `future` marks the part the app is
    projecting rather than observing, so a screen can draw it quieter. */
export interface DebtPoint {
  date: string;
  value: number;
  future: boolean;
}

export interface DebtFigures {
  /** What was owed when the debt was entered. */
  original: number;
  /** What is owed today: the principal left, plus every interest addition, plus
      the interest accrued since the last one. */
  owed: number;
  /** Interest accrued since the start, added or not. */
  interest: number;
  /** The sum of the payments recorded against it. */
  paid: number;
  /** `paid / (paid + owed)` — the share of the debt that has been settled. */
  progress: number;
  status: DebtStatus;
  /** The next interest addition, and what it will be. */
  nextInterest?: { date: string; amount: number };
  /** The next payment the plan expects. */
  nextPayment?: { date: string; amount: number };
  /** Scheduled payments that went by with nothing recorded against them. */
  missed: number;
  /** The balance, sampled month by month: history up to today, then the plan. */
  points: DebtPoint[];
}

/** A payment as the walk needs it: a date and a positive amount. */
export interface DebtPayment {
  date: string;
  amount: number;
}

/** Days in one payment period. `Monthly` is handled by calendar month in
    `nextPaymentDate`, so this is only used for the fixed-length ones. */
export function frequencyDays(frequency: DebtFrequency): number {
  if (frequency === 'Weekly') return 7;
  if (frequency === 'Every 2 weeks') return 14;
  return 0;
}

/** The date one period after `from`. A month is a calendar month, not 30 days,
    so a payment on the 31st lands on the 31st where that day exists and on the
    month's last day where it does not. */
export function nextPaymentDate(from: string, frequency: DebtFrequency): string {
  const days = frequencyDays(frequency);
  if (days > 0) return addDaysIso(from, days);
  const [y, m, d] = from.split('-').map(Number);
  if (!y || !m || !d) return from;
  const nextMonth = m === 12 ? 1 : m + 1;
  const nextYear = m === 12 ? y + 1 : y;
  const lastDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The interest on `basis` over `days`, in the debt's own money.

    Compound types use `compoundOver`'s convention — effective rates grow by the
    365th root a day, nominal ones by the stated rate a day — so a debt and a
    fund at the same rate read the same. Simple interest is linear and is never
    folded into the balance, which is what makes it simple. */
export function periodInterest(basis: number, rate: number, days: number, type: RateType): number {
  if (basis <= 0 || rate <= 0 || days <= 0) return 0;
  if (type === 'Simple') return basis * (rate / 100) * (days / 365);
  const nominal = type === 'Gross' || type === 'APR';
  const growth = nominal
    ? Math.pow(1 + rate / 100 / 365, days)
    : Math.pow(1 + rate / 100, days / 365);
  return basis * (growth - 1);
}

interface Walk {
  owed: number;
  interest: number;
  paid: number;
}

/** Walk the debt from its start to `until`, applying payments and interest
    additions in date order. Payments on the same day as an addition come first,
    so the money paid stops earning from that day rather than the next one. */
function walk(goal: Goal, terms: DebtTerms, payments: DebtPayment[], until: string): Walk {
  const every = Math.max(0, Math.round(terms.everyDays));
  const events: { date: string; kind: 'pay' | 'add'; amount: number }[] = [];
  for (const p of payments) {
    if (p.date >= goal.created && p.date <= until) events.push({ date: p.date, kind: 'pay', amount: p.amount });
  }
  if (every > 0 && terms.rate > 0) {
    for (let d = addDaysIso(goal.created, every); d <= until; d = addDaysIso(d, every)) {
      events.push({ date: d, kind: 'add', amount: 0 });
    }
  }
  events.sort((a, b) => (a.date === b.date ? (a.kind === 'pay' ? -1 : 1) : a.date < b.date ? -1 : 1));

  let principal = goal.target;
  let added = 0;
  let accrued = 0;
  let interest = 0;
  let paid = 0;
  let cursor = goal.created;
  for (const e of events) {
    const days = daysBetween(cursor, e.date) ?? 0;
    if (days > 0) accrued += periodInterest(principal + added, terms.rate, days, terms.rateType);
    if (e.kind === 'pay') {
      principal -= e.amount;
      paid += e.amount;
    } else {
      interest += accrued;
      if (terms.rateType !== 'Simple') added += accrued;
      accrued = 0;
    }
    cursor = e.date;
  }
  const tail = daysBetween(cursor, until) ?? 0;
  if (tail > 0) accrued += periodInterest(principal + added, terms.rate, tail, terms.rateType);
  return { owed: principal + added + accrued, interest: interest + accrued, paid };
}

/** The scheduled payment dates from the start to `until`, at the user's
    frequency. The first one is one period after the start, which is what "pay
    monthly" means to someone entering a debt they already have. */
export function paymentSchedule(goal: Goal, until: string): string[] {
  if (!goal.debt) return [];
  const out: string[] = [];
  let d = nextPaymentDate(goal.created, goal.debt.frequency);
  // A debt older than a few years would otherwise build an unbounded list; the
  // figures only ever need the recent past, and a cap keeps a 2010 debt cheap.
  for (let i = 0; d <= until && i < 500; i++) {
    out.push(d);
    d = nextPaymentDate(d, goal.debt.frequency);
  }
  return out;
}

/** Everything a debt screen shows, worked out once. */
export function debtFigures(goal: Goal, payments: DebtPayment[], today: string): DebtFigures {
  const terms: DebtTerms = goal.debt ?? { rate: 0, rateType: 'Simple', everyDays: 0, payment: 0, frequency: 'Monthly' };
  const now = walk(goal, terms, payments, today);
  const owed = Math.max(0, now.owed);
  const paid = now.paid;
  const status: DebtStatus = owed <= 0.005 ? 'completed' : goal.pausedAt ? 'paused' : 'active';

  const every = Math.max(0, Math.round(terms.everyDays));
  let nextInterest: DebtFigures['nextInterest'];
  if (every > 0 && terms.rate > 0 && status !== 'completed') {
    // The first boundary strictly after today. Walking from the start keeps one
    // rule for where the boundaries fall, so the date shown is the date the
    // walk will actually fold the interest in on.
    let d = addDaysIso(goal.created, every);
    for (let i = 0; d <= today && i < 500; i++) d = addDaysIso(d, every);
    nextInterest = { date: d, amount: periodInterest(now.owed, terms.rate, every, terms.rateType) };
  }

  const schedule = paymentSchedule(goal, today);
  // A scheduled date is met when a payment landed on it (give or take three
  // days, because nobody pays on the exact day every month). Anything else that
  // has gone by is a payment that did not happen.
  const missed =
    status === 'completed'
      ? 0
      : schedule.filter(
          (d) => !payments.some((p) => Math.abs(daysBetween(d, p.date) ?? 999) <= 3),
        ).length;
  const lastPaid = payments.length ? payments.reduce((a, b) => (a.date > b.date ? a : b)).date : goal.created;
  // The schedule is anchored to the last payment (or the debt's start), so a
  // debt paid on the 1st keeps asking for the 1st however long it is left.
  let next = nextPaymentDate(lastPaid, terms.frequency);
  for (let i = 0; next <= today && i < 500; i++) next = nextPaymentDate(next, terms.frequency);
  const nextPayment =
    status === 'completed' || terms.payment <= 0 ? undefined : { date: next, amount: terms.payment };

  return {
    original: goal.target,
    owed,
    interest: now.interest,
    paid,
    progress: paid + owed > 0 ? Math.min(1, paid / (paid + owed)) : 1,
    status,
    nextInterest,
    nextPayment,
    missed,
    points: curve(goal, terms, payments, today),
  };
}

/** The balance month by month: observed up to today, then projected with the
    planned payments to the due date (and a little past it, so a plan that misses
    its date is visible rather than ending at the edge of the chart). */
function curve(goal: Goal, terms: DebtTerms, payments: DebtPayment[], today: string): DebtPoint[] {
  const start = goal.created;
  const end = goal.due > today ? goal.due : today;
  const span = Math.max(1, daysBetween(start, end) ?? 1);
  const step = Math.max(1, Math.ceil(span / 24));
  const points: DebtPoint[] = [];
  for (let d = start; d <= end; d = addDaysIso(d, step)) {
    const future = d > today;
    const value = future
      ? projected(goal, terms, payments, today, d)
      : walk(goal, terms, payments, d).owed;
    points.push({ date: d, value: Math.max(0, value), future });
  }
  const last = points[points.length - 1];
  if (!last || last.date !== end) {
    points.push({ date: end, value: Math.max(0, owedAt(goal, terms, payments, today, end)), future: end > today });
  }
  return points;
}

function owedAt(goal: Goal, terms: DebtTerms, payments: DebtPayment[], today: string, at: string): number {
  return at > today ? projected(goal, terms, payments, today, at) : walk(goal, terms, payments, at).owed;
}

/** What the balance would be on `at` if the user kept to the plan from today:
    the planned payment on every scheduled date, interest accruing on the
    remainder. A plan that cannot clear the debt by its date simply keeps
    falling past it, which is the honest picture. */
function projected(goal: Goal, terms: DebtTerms, payments: DebtPayment[], today: string, at: string): number {
  // A plan is drawn only when there is one *and* the user has followed it at
  // least once. Otherwise the line keeps climbing with the interest: a debt
  // nobody has touched, or one with no payment plan at all, must look like what
  // it is, not like a fall that has never once happened.
  if (terms.payment <= 0 || payments.length === 0) return walk(goal, terms, [], at).owed;
  const plan = [...payments];
  const lastPaid = payments.length ? payments.reduce((a, b) => (a.date > b.date ? a : b)).date : goal.created;
  let d = nextPaymentDate(lastPaid, terms.frequency);
  for (let i = 0; d <= today && i < 500; i++) d = nextPaymentDate(d, terms.frequency);
  for (let i = 0; d <= at && i < 500; i++) {
    plan.push({ date: d, amount: terms.payment });
    d = nextPaymentDate(d, terms.frequency);
  }
  return walk(goal, terms, plan, at).owed;
}

/** The payments recorded against one debt, from the ledger. Positive amounts:
    the transactions themselves are negative (money leaving the account). */
export function debtPayments(transactions: readonly Transaction[], debtId: string): DebtPayment[] {
  return transactions
    .filter((t) => t.debtId === debtId)
    .map((t) => ({ date: t.date, amount: Math.abs(t.amount) }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** A debt's payments as the ledger rows they are: the transactions carrying its
    id, newest first. `debtPayments` is the arithmetic's view (date and amount);
    this is the screen's, so a row can open the record it came from. */
export function debtPaymentRows(transactions: readonly Transaction[], debtId: string): Transaction[] {
  return transactions
    .filter((t) => t.debtId === debtId)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Every debt in the data, in the order the goals were recorded. */
export function debtsOf(goals: readonly Goal[]): Goal[] {
  return goals.filter((g) => !!g.debt);
}

/** A debt's figures read straight from the ledger, for a screen or a notice. */
export function debtOf(goal: Goal, transactions: readonly Transaction[], today: string): DebtFigures {
  return debtFigures(goal, debtPayments(transactions, goal.id), today);
}
