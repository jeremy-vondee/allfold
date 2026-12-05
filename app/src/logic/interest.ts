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

import type { AutoPostFrequency, Holding, HoldingType, RateChange, RateType, Trade } from '../types.ts';
import { addDays, parseYmd, ymd } from './finance.ts';

/** The types that earn a yield rather than only moving with a quote: a fund and a
    money-market line. A stock is bought for growth and has no rate to record, so
    the rate fields are offered for these types and not for the rest. */
export const INCOME_TYPES: readonly HoldingType[] = ['Fund', 'Money market'];

/** True when a type is bought to earn income, so the editor offers a rate. */
export function isIncomeType(type: HoldingType): boolean {
  return INCOME_TYPES.includes(type);
}

/** What the interest arithmetic needs, from either a fixed-term holding (a
    `Term`) or an open-ended income holding (a fund or money-market line): an
    amount earning a rate from a date, on a posting schedule. A `Term` fits as it
    stands; an income holding is measured from its invested cost.

    `trades` is what makes a fund's interest follow the money rather than a single
    figure: money added later earns only from the day it lands, so the amount
    earning interest is a step function of the date, not one constant. Absent (or
    empty) means the position never changed — a fixed term, or a fund entered by
    hand with no history — and the principal is `qty × avg` for the whole span, as
    before. */
export interface InterestPlan {
  principal: number;
  rate?: number;
  rateType?: RateType;
  /** The rate history: the rate in force before the current one, each with the
      day it took effect, oldest first. Interest for a period is worked out at the
      rate in force at the period's start, so a rate change moves only the periods
      from its own day on and leaves the earlier ones exactly as they were
      computed. Absent means the rate has never changed. */
  rateChanges?: RateChange[];
  start: string;
  /** True when the interest is left invested, so it earns interest in turn.
      Set for an income holding (a fund, a money-market line), whose yield is
      reinvested by definition; never for a fixed term, which pays out a stated
      amount on a stated day and would be inventing money if it compounded. */
  compound?: boolean;
  /** The date accrual stops. Absent means open-ended — a fund with no maturity —
      so postings run up to the as-of date instead. */
  maturity?: string;
  autoPost?: AutoPostFrequency;
  /** The holding's trade history, so a later deposit is not backdated. Sorted by
      date ascending when present. */
  trades?: Trade[];
}

/** How many postings there are in a year at each frequency. */
export const POSTINGS_PER_YEAR: Record<AutoPostFrequency, number> = {
  daily: 365,
  weekly: 52,
  monthly: 12,
  yearly: 1,
};

/** The cost basis the recorded trades build by `date`, by average cost: a buy adds
    what it paid, a sell removes the running average for the units it takes out. */
function tradedBasisAt(trades: Trade[], date: string): number {
  let qty = 0;
  let basis = 0;
  for (const t of trades) {
    if (t.date > date) break;
    if (t.side === 'Buy') {
      qty += t.qty;
      basis += t.qty * t.price;
    } else if (qty > 0) {
      const sold = Math.min(t.qty, qty);
      basis -= (basis / qty) * sold;
      qty -= sold;
    }
  }
  return basis > 0 ? basis : 0;
}

/** The money at work on a date: the cost of the units held then.

    A fund that was topped up earns on the smaller sum until the deposit lands and
    the larger one after, so the amount is stepped by the trade history rather than
    fixed at today's `qty × avg`. A buy adds what it paid, a sell removes the
    average cost of the units sold — the same average-cost basis the holding's own
    `avg` is built on, so the two never disagree.

    A holding entered by hand has no opening trade, so the part of the position the
    history does not account for is taken to have been bought at the plan's start:
    without it, a hand-added fund topped up later would earn nothing before the
    top-up. With no history at all (a fixed term, a fund with none) the basis is
    the plan's principal for every date, which is the old constant behaviour. */
export function costBasisAt(plan: InterestPlan, date: string): number {
  const trades = plan.trades;
  if (!trades || trades.length === 0) return plan.principal;
  // What the trades leave unexplained, held from the start: the position the
  // holding shows beyond what the recorded trades built. It can be negative — a
  // position edited down by hand is less than the trades that built it — and the
  // offset then subtracts the difference from every date, so the basis tracks the
  // position the user actually holds rather than the trades alone.
  const opening = plan.principal - tradedBasisAt(trades, '9999-12-31');
  const basis = tradedBasisAt(trades, date) + opening;
  return basis > 0 ? basis : 0;
}

/** The annual rate in force on `date`, in percent: the latest rate change on or
    before it, or the plan's own `rate` when no change has happened yet. This is
    what makes a rate change forward-only — a period is worked out at the rate that
    held on its own day, so changing the rate today leaves every earlier period
    computing to the figure it always did. */
export function rateAt(plan: InterestPlan, date: string): number | undefined {
  const changes = plan.rateChanges;
  if (changes && changes.length) {
    let rate: number | undefined;
    for (const c of changes) {
      if (c.from <= date) rate = c.rate;
      else break;
    }
    if (rate !== undefined) return rate;
  }
  return plan.rate;
}

/** Interest earned over a span, where the money at work and the rate may both
    change within it.

    The span is walked in stretches divided by the dates the basis or the rate
    changes, each stretch earning on the sum and at the rate in force across it.
    Reading the basis and the rate at the start of each stretch is what makes a
    deposit earn only from its own day and a rate change apply only from its own
    day — and it is the one convention every caller shares, so the accrued figure
    and the sum of the postings are equal by construction. With no history the
    basis is the plan's principal and the rate is the plan's own rate throughout,
    which is the old constant behaviour. */
function interestOverSpan(plan: InterestPlan, from: string, to: string): number {
  if (plan.rate === undefined && !(plan.rateChanges && plan.rateChanges.length)) return 0;
  if (to <= from) return 0;
  const trades = plan.trades ?? [];
  const changes = [
    ...trades.filter((t) => t.date > from && t.date < to).map((t) => t.date),
    ...(plan.rateChanges ?? []).filter((c) => c.from > from && c.from < to).map((c) => c.from),
  ].sort();
  let total = 0;
  let cursor = from;
  for (const date of [...changes, to]) {
    // A compounding plan earns on the balance as it has grown, not on the
    // original cost — otherwise each period restarts from the cost and the
    // periods do not add up to the whole-span figure. Simple plans earn on the
    // cost, which for them is the same number.
    const basis = plan.compound ? balanceAt(plan, cursor) : costBasisAt(plan, cursor);
    const rate = rateAt(plan, cursor);
    const span = daysBetween(cursor, date);
    if (basis > 0 && rate !== undefined && span !== undefined && span > 0) {
      total += plan.compound && plan.rateType !== 'Simple'
        ? compoundOver(basis, rate, span, plan.rateType)
        : basis * (rate / 100) * (span / 365);
    }
    cursor = date;
  }
  return total;
}

/** The interest on `basis` at `rate` percent over `days`, with the interest left
    to earn in turn.

    Growth is applied day by day, as `basis × ((1 + r)^(days/365) − 1)`: the daily
    rate compounded for the whole span, so a part-year earns the part-year's share
    of the yearly growth rather than a straight slice of it. That is the same
    arithmetic a savings account uses to compound daily and pay monthly, and it is
    why a year at 5% yields 5% exactly however the span is divided.

    Simple interest is what a fixed term pays — a stated amount on a stated day —
    so this is only reached when `plan.compound` is set (an income holding), and
    the two never mix within one plan. */
function compoundOver(basis: number, rate: number, days: number, type?: RateType): number {
  // A nominal rate (Gross, APR) is the yearly rate before compounding, so a year
  // of daily compounding yields more than the quoted figure. An effective one
  // (AER, APY, or no type given) already includes the compounding, so a year
  // yields exactly the quoted figure and the daily growth is its 365th root.
  // Mixing the two overstates one and understates the other.
  const nominal = type === 'Gross' || type === 'APR';
  const growth = nominal
    ? Math.pow(1 + rate / 100 / 365, days)
    : Math.pow(1 + rate / 100, days / 365);
  return basis * (growth - 1);
}

/** The amount posted on one date: the money at work over the period, at the
    stated annual rate for the days in it. Simple interest over the period, so a
    weekly posting pays a fifty-second of the year and a monthly one a twelfth.
    Returns zero when the plan has no usable rate, principal or dates.

    A deposit landing inside the period earns from its own day within it, so the
    posting covering the deposit is the sum of the days before and after, not a
    whole period on the larger sum. */
export function interestForPeriod(plan: InterestPlan, periodStart: string, periodEnd: string): number {
  if (!plan.autoPost) return 0;
  return interestOverSpan(plan, periodStart, periodEnd);
}

/** The interest earned from the start up to `asOf`, capped at maturity — what the
    holding has earned on paper so far, whether or not it has been posted to the
    account. Simple interest over the whole span, so it agrees with the sum of the
    individual postings (see `interestForPeriod`) rather than compounding on top
    of them. Zero before the start date or when there is no rate or principal.

    Where the money at work changed — a fund that was topped up — the span is
    walked in steps, each day's slice earning on the sum in force then, so a later
    deposit does not backdate its interest over the earlier months. */
export function accruedInterest(plan: InterestPlan, asOf: string): number {
  if (plan.rate === undefined && !(plan.rateChanges && plan.rateChanges.length)) return 0;
  const end = plan.maturity && plan.maturity < asOf ? plan.maturity : asOf;
  if (end <= plan.start) return 0;
  return interestOverSpan(plan, plan.start, end);
}

/** The interest earned in one day: the money at work at the annual rate over a
    single day. This is the figure the "per day" line shows, and it is the same
    whether the posting schedule is daily, weekly or monthly — the schedule says
    when the money lands, not how fast it accrues. Zero when there is no rate or no
    money at work.

    `asOf` is the day to read the money at work on, so a fund topped up reads the
    larger sum once the deposit has landed. Omitted, it falls back to the plan's
    own principal, which is the figure for a position with no history. */
export function dailyInterest(plan: InterestPlan, asOf?: string): number {
  const date = asOf ?? plan.start;
  const rate = rateAt(plan, date);
  if (rate === undefined) return 0;
  const basis = costBasisAt(plan, date);
  if (basis <= 0) return 0;
  // A compounding plan earns on the balance as it has grown, not on the original
  // cost: the interest already left invested is money at work too. Without this
  // the "per day" line stayed flat for years while the accrued figure climbed,
  // so the two figures on the screen disagreed.
  const at = plan.compound && plan.rateType !== 'Simple' ? balanceAt(plan, date) : basis;
  if (at <= 0) return 0;
  return at * (rate / 100) / 365;
}

/** The money at work on `date` once the interest left invested is counted: the
    cost basis plus everything the plan has earned up to that day. For a simple
    plan this is the basis itself, so the two types of plan share one reader.

    Measured as cost × (1 + r)^(days/365) between each change of rate or basis, so
    it steps with a top-up and a rate change exactly as `interestOverSpan` does —
    the balance and the interest can never disagree about how much has accrued. */
function balanceAt(plan: InterestPlan, date: string): number {
  if (!plan.compound || plan.rateType === 'Simple') return costBasisAt(plan, date);
  if (date <= plan.start) return costBasisAt(plan, date);
  const trades = plan.trades ?? [];
  const changes = [
    ...trades.filter((t) => t.date > plan.start && t.date < date).map((t) => t.date),
    ...(plan.rateChanges ?? []).filter((c) => c.from > plan.start && c.from < date).map((c) => c.from),
  ].sort();
  let cursor = plan.start;
  let grown = costBasisAt(plan, cursor);
  for (const next of [...changes, date]) {
    const rate = rateAt(plan, cursor);
    const span = daysBetween(cursor, next);
    if (grown > 0 && rate !== undefined && span !== undefined && span > 0) {
      grown += compoundOver(grown, rate, span, plan.rateType);
    }
    // A deposit landing here is money added to the grown balance, not a reset of
    // it: what was earned stays earned.
    const step = costBasisAt(plan, next) - costBasisAt(plan, cursor);
    grown += step;
    cursor = next;
  }
  return grown > 0 ? grown : 0;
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

/** The interest plan a holding earns, or undefined when it earns nothing posted:
    a fixed-term holding uses its terms, an income holding (a fund, a money-market
    line) is measured from its invested cost — `qty × avg` — from the date income
    began, or the fallback when the user gave none. */
export function planForHolding(h: Holding, fallbackStart: string, trades: Trade[] = []): InterestPlan | undefined {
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
  if (isIncomeType(h.type) && h.autoPost) {
    return incomePlan(h, fallbackStart, trades);
  }
  return undefined;
}

/** The plan an income holding earns *on paper*, whether or not its interest is
    posted to the account. The holding screen reads this so a fund with a rate but
    posting turned off still shows what it has earned — the editor promises it
    "still earns on paper", and a promise with no figure behind it is the
    calculation that "isn't showing". Undefined for a type that is not an income
    holding, or one with no rate to accrue.

    `trades` is the holding's own history, so the money at work follows what was
    actually paid in and a later deposit earns only from its own date. Sorted
    oldest-first here, because the store keeps trades newest-first. */
export function incomePlan(h: Holding, fallbackStart: string, trades: Trade[] = []): InterestPlan | undefined {
  if (!isIncomeType(h.type) || h.rate === undefined) return undefined;
  const own = trades.filter((t) => t.holdingId === h.id);
  return {
    principal: h.qty * h.avg,
    rate: h.rate,
    rateType: h.rateType,
    ...(h.rateChanges && h.rateChanges.length ? { rateChanges: [...h.rateChanges].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0)) } : {}),
    start: h.rateStart ?? fallbackStart,
    autoPost: h.autoPost,
    compound: true,
    ...(own.length ? { trades: [...own].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) } : {}),
  };
}

/** Fold a new rate into an income holding, dated.

    A rate holds for a span, so changing it must not restate the periods already
    posted. The rate in force up to `asOf` is written into the schedule with the
    day it took effect, and the new rate takes over from `asOf`. Interest for a
    past period is then worked out at the rate that held then, so the entries
    already posted recompute to the same figure and are left alone. A change on a
    day that already has one replaces it, so correcting a rate twice in a day
    leaves one entry rather than two.

    With no `asOf` there is no day to date the change to, so the rate is simply
    replaced and the whole span recomputes — the old behaviour, kept for a caller
    with no day to hand. The app always passes the current day. */
export function recordRateChange(h: Holding, rate: number, asOf?: string, fallbackStart?: string): Holding {
  if (h.rate === rate) return h;
  // Replacing the rate outright drops any schedule: there is no earlier span the
  // schedule was protecting, so leaving it behind would date a rate that no
  // longer applies.
  const replaced = (): Holding => {
    const next = { ...h, rate };
    delete next.rateChanges;
    return next;
  };
  // The day accrual began: the holding's own start, or the fallback the app uses
  // when the user gave none (the start of the current year).
  const begin = h.rateStart ?? fallbackStart;
  // No day to date the change to, or the holding has not begun earning yet, so
  // there is no earlier span to protect: the rate is simply replaced.
  if (asOf === undefined || h.rate === undefined || begin === undefined || asOf <= begin) {
    return replaced();
  }
  const schedule: RateChange[] = h.rateChanges
    ? h.rateChanges.map((c) => ({ ...c }))
    : [{ from: begin, rate: h.rate }];
  const at = schedule.findIndex((c) => c.from === asOf);
  if (at >= 0) schedule[at] = { from: asOf, rate };
  else schedule.push({ from: asOf, rate });
  schedule.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  // Drop a rate that changes nothing — the opening entry's figure repeated, or a
  // change corrected back to the one in force — so the schedule stays the shortest
  // description of what the rate actually was.
  const compact: RateChange[] = [];
  for (const c of schedule) {
    if (compact.length && compact[compact.length - 1].rate === c.rate) continue;
    compact.push(c);
  }
  if (compact.length <= 1) return replaced();
  return { ...h, rate, rateChanges: compact };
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
