/* Allfold — streaks and badges.

   Pure and clock-free: the caller passes `data` (which carries `today`) and gets
   back the figures every badge is measured from. A test can then pin a streak
   without waiting for one.

   A streak counts days **in a row with an entry**, and it is alive until a day is
   missed — an entry yesterday and none yet today still reads 1. Nothing here
   counts money *spent* as an achievement: a badge for spending a lot would be a
   badge for the wrong thing, so the money badges are about what was put away,
   kept or paid down. */

import type { CurrencyCode } from '../types.ts';
import type { FinanceData } from './finance.ts';
import { ymd } from './finance.ts';
import { conv } from './money.ts';

export type BadgeGroup = 'Tracking' | 'Saving' | 'Spending' | 'Debt' | 'Order';

export interface Badge {
  id: string;
  name: string;
  sub: string;
  group: BadgeGroup;
  /** The numeral in the card's ring — the target. A `null` glyph is a tick. */
  target: string;
  have: number;
  need: number;
  /** What the foot says instead of `have/need` when the count is not a count —
      "Set a cap", "Log income", "Needs a month". */
  note?: string;
}

export const BADGE_GROUPS: readonly BadgeGroup[] = ['Tracking', 'Saving', 'Spending', 'Debt', 'Order'];

/** What each group is earned by — the line under its heading. */
export const BADGE_GROUP_SUB: Record<BadgeGroup, string> = {
  Tracking: 'Earned by showing up and logging it.',
  Saving: 'Earned by money that stayed put.',
  Spending: 'Earned by the months you held the line.',
  Debt: 'Earned by what you paid down.',
  Order: 'Earned by keeping the books tidy.',
};

/** One key per day that has an entry, newest first, deduplicated. */
export function entryDays(dates: readonly string[]): string[] {
  return [...new Set(dates.map((d) => d.slice(0, 10)))].sort().reverse();
}

/** ISO day arithmetic, so a streak survives a month end and a leap day. */
export function previousDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** Days in a row ending today, or ending yesterday while today is still empty. */
export function currentStreak(days: readonly string[], today: string): number {
  const set = new Set(days);
  let cursor = today;
  if (!set.has(cursor)) {
    cursor = previousDay(cursor);
    if (!set.has(cursor)) return 0;
  }
  let n = 0;
  while (set.has(cursor)) {
    n += 1;
    cursor = previousDay(cursor);
  }
  return n;
}

/** The longest run the ledger has ever had. */
export function longestStreak(days: readonly string[]): number {
  const sorted = [...new Set(days)].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const day of sorted) {
    run = prev !== null && previousDay(day) === prev ? run + 1 : 1;
    prev = day;
    if (run > best) best = run;
  }
  return best;
}

/** The last `n` days ending today, oldest first — the hero's ten dots. */
export function lastDays(today: string, n: number): string[] {
  const out: string[] = [];
  let cursor = today;
  for (let i = 0; i < n; i += 1) {
    out.unshift(cursor);
    cursor = previousDay(cursor);
  }
  return out;
}

const monthOf = (day: string) => day.slice(0, 7);

/** Months back from this one, newest first, e.g. ['2026-12','2026-11',…]. */
function monthsBack(today: string, n: number): string[] {
  const [y, m] = today.split('-').map(Number);
  const out: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
}

export interface BadgeStats {
  entries: number;
  days: number;
  streak: number;
  best: number;
  /** Days back from today with nothing spent. */
  noSpendRun: number;
  /** Months back with a top-up into a goal. */
  monthsSaving: number;
  goalSaved: number;
  goalsReached: number;
  goalsRunning: number;
  monthsInsideCaps: number;
  weekInsidePace: boolean;
  quietDays: number;
  keptHalf: boolean;
  debtPaidThisMonth: boolean;
  debtsOwed: number;
  debtsTotal: number;
  categoriesWithCap: number;
  allFiled: boolean;
  billsSettled: boolean;
  hasBills: boolean;
  hasCaps: boolean;
  hasIncome: boolean;
}

/** Every figure the catalogue reads, worked out once.

    Money is converted into the display currency so a pound goal and a naira goal
    can be compared at all — the badge is about what you put away, not about which
    ledger it sits in. */
export function badgeStats(data: FinanceData): BadgeStats {
  const today = ymd(data.today);
  const days = entryDays(data.transactions.map((t) => t.date));
  const tx = data.transactions;

  const expenses = tx.filter((t) => t.amount < 0);
  const expenseDays = new Set(expenses.map((t) => t.date.slice(0, 10)));
  /* The run stops at the ledger's first entry: before that the app has no
     evidence either way, and counting back to 1970 made an empty ledger report a
     ten-year no-spend run. */
  const firstDay = days.length ? days[days.length - 1] : today;
  let noSpendRun = 0;
  {
    let cursor = today;
    while (!expenseDays.has(cursor) && cursor >= firstDay && tx.length > 0) {
      noSpendRun += 1;
      cursor = previousDay(cursor);
      if (noSpendRun > 3650) break;
    }
  }

  const contributions = data.goalContributions ?? [];
  const contribMonths = new Set(contributions.map((c) => monthOf(c.date)));
  let monthsSaving = 0;
  {
    let cursor = today;
    while (contribMonths.has(monthOf(cursor))) {
      monthsSaving += 1;
      const [y, m, d] = cursor.split('-').map(Number);
      cursor = new Date(Date.UTC(y, m - 2, d)).toISOString().slice(0, 10);
      if (monthsSaving > 120) break;
    }
  }

  const goalSaved = contributions.reduce(
    (sum, c) => sum + conv(c.amount, goalCurrencyOf(data, c.goalId), data.displayCurrency, data.rates.gbpPerUnit),
    0,
  );

  const goals = data.goals ?? [];
  const savings = goals.filter((g) => !g.debt);
  const goalsRunning = savings.filter((g) => !g.pausedAt).length;
  const savedByGoal = new Map<string, number>();
  for (const c of contributions) savedByGoal.set(c.goalId, (savedByGoal.get(c.goalId) ?? 0) + c.amount);
  const goalsReached = savings.filter((g) => (savedByGoal.get(g.id) ?? 0) >= g.target).length;

  const budgets = data.budgets.filter((b) => !b.pausedAt);
  const caps = budgets.reduce((sum, b) => sum + b.limit, 0);
  const months = monthsBack(today, 4); // this month, then the three before it
  const spendByMonth = new Map<string, number>();
  for (const t of expenses) {
    const m = monthOf(t.date);
    spendByMonth.set(m, (spendByMonth.get(m) ?? 0) + Math.abs(t.amount));
  }
  const inside = (m: string) => caps > 0 && (spendByMonth.get(m) ?? 0) <= caps;
  const monthsInsideCaps = months.slice(1).filter(inside).length;

  const weekStart = previousDay(today);
  const weekSpend = expenses
    .filter((t) => t.date.slice(0, 10) >= weekStart || t.date.slice(0, 10) === today)
    .reduce((sum, t) => sum + Math.abs(t.amount), 0);
  const weekInsidePace = caps > 0 && weekSpend <= caps / 4.33;

  const thisMonth = monthOf(today);
  const income = tx.filter((t) => t.amount > 0 && monthOf(t.date) === thisMonth).reduce((s, t) => s + t.amount, 0);
  const spendThisMonth = spendByMonth.get(thisMonth) ?? 0;
  const hasIncome = income > 0;

  const debts = goals.filter((g) => g.debt);
  const debtsOwed = debts.filter((g) => (savedByGoal.get(g.id) ?? 0) < g.target).length;
  const debtPaidThisMonth = debts.some((g) =>
    tx.some((t) => monthOf(t.date) === thisMonth && t.cat === g.id && t.amount < 0),
  );

  const catIds = new Set(data.categories.map((c) => c.id));
  const allFiled = tx.length > 0 && tx.every((t) => t.cat && catIds.has(t.cat));

  const bills = (data.invoices ?? []).filter((i) => monthOf(i.due) === thisMonth);
  const billsSettled = bills.length > 0 && bills.every((i) => Boolean(i.paid));

  return {
    entries: tx.length,
    days: days.length,
    streak: currentStreak(days, today),
    best: longestStreak(days),
    noSpendRun,
    monthsSaving,
    goalSaved,
    goalsReached,
    goalsRunning,
    monthsInsideCaps,
    weekInsidePace,
    quietDays: noSpendRun,
    keptHalf: hasIncome && spendThisMonth > 0 && income >= spendThisMonth * 2,
    debtPaidThisMonth,
    debtsOwed,
    debtsTotal: debts.length,
    categoriesWithCap: new Set(budgets.map((b) => b.cat)).size,
    allFiled,
    billsSettled,
    hasBills: bills.length > 0,
    hasCaps: caps > 0,
    hasIncome,
  };
}

function goalCurrencyOf(data: FinanceData, goalId: string): CurrencyCode {
  return (data.goals ?? []).find((g) => g.id === goalId)?.currency ?? data.displayCurrency;
}

const b = (
  id: string,
  name: string,
  sub: string,
  group: BadgeGroup,
  target: string,
  have: number,
  need: number,
  note?: string,
): Badge => ({ id, name, sub, group, target, have, need, note });

/** The 22 badges, in the order they are shown. A milestone names the figure it
    takes, so an unearned card says what is still needed. */
export function badgesFor(s: BadgeStats): Badge[] {
  return [
    // Tracking — earned by showing up and logging it.
    b('first', 'First Step', 'Log your first entry', 'Tracking', '1', Math.min(s.entries, 1), 1),
    b('week', '7-Day Tracker', 'Log seven days straight', 'Tracking', '7', Math.min(s.streak, 7), 7),
    b('month', 'Month of Rigour', 'Thirty days without a gap', 'Tracking', '30', Math.min(s.streak, 30), 30),
    b('hundredDays', 'Hundred Days', 'A hundred-day logging run', 'Tracking', '∞', Math.min(s.streak, 100), 100),
    b('century', 'Century Club', '100 entries logged in all', 'Tracking', 'C', Math.min(s.entries, 100), 100),

    // Saving — earned by money that stayed put.
    b('fund', 'Fund Starter', 'First £500 put away', 'Saving', '★', Math.min(Math.round(s.goalSaved), 500), 500),
    b('nest', 'Nest Builder', '£5,000 across your goals', 'Saving', 'N', Math.min(Math.round(s.goalSaved), 5000), 5000),
    b('crush', 'Goal Crusher', 'Finish a savings goal', 'Saving', 'G', Math.min(s.goalsReached, 1), 1),
    b('crown', 'Double Crown', 'Finish two savings goals', 'Saving', 'W', Math.min(s.goalsReached, 2), 2),
    b('habit', 'Saving Habit', 'Add to savings three months running', 'Saving', 'H', Math.min(s.monthsSaving, 3), 3),
    b('rainy', 'Rainy Day', 'Savings worth a month of spending', 'Saving', '↑', Math.min(s.monthsSaving, 1), 1, s.monthsSaving ? undefined : 'Needs a month'),

    // Spending — earned by the months you held the line.
    b('smart', 'Smart Spender', 'A week inside your weekly pace', 'Spending', 'S', s.weekInsidePace ? 1 : 0, 1, s.hasCaps ? undefined : 'Set a cap'),
    b('master', 'Budget Master', 'A full month inside every cap', 'Spending', 'B', s.monthsInsideCaps >= 1 ? 1 : 0, 1, s.hasCaps ? undefined : 'Set a cap'),
    b('three', 'Three in a Row', 'Three months inside your caps', 'Spending', '3', Math.min(s.monthsInsideCaps, 3), 3),
    b('quiet', 'Quiet Days', 'Three days without spending', 'Spending', 'Q', Math.min(s.quietDays, 3), 3),
    b('sevenStill', 'Seven Still', 'A whole week without spending', 'Spending', '7', Math.min(s.quietDays, 7), 7),
    b('half', 'Half Keeper', "Kept half of a month's income", 'Spending', '½', s.keptHalf ? 1 : 0, 1, s.hasIncome ? undefined : 'Log income'),

    // Debt — earned by what you paid down.
    b('chip', 'Chipping Away', 'Log a repayment this month', 'Debt', 'C', s.debtPaidThisMonth ? 1 : 0, 1),
    /* Earned only by someone who had a debt to clear: a ledger that has never
       held one has not destroyed anything, and a trophy for doing nothing reads
       as a bug. */
    b(
      'destroyer',
      'Debt Destroyer',
      'Owe nothing at all',
      'Debt',
      'D',
      s.debtsTotal > 0 && s.debtsOwed === 0 ? 1 : 0,
      1,
      s.debtsTotal === 0 ? 'Start tracking' : s.debtsOwed > 0 ? 'Still owed' : undefined,
    ),

    // Order — earned by keeping the books tidy.
    b('captain', 'Category Captain', 'Five categories with a cap', 'Order', 'K', Math.min(s.categoriesWithCap, 5), 5),
    b('balanced', 'Books Balanced', 'Every entry filed to a category', 'Order', 'A', s.allFiled ? 1 : 0, 1, s.entries ? undefined : 'Log something'),
    b('boss', 'Bill Boss', 'Every bill this month settled', 'Order', 'P', s.billsSettled ? 1 : 0, 1, s.hasBills ? undefined : 'No bills due'),
  ];
}

export const earned = (x: Badge) => x.have >= x.need;

/** How many of a group's badges are earned — the section head's "2/5". */
export function groupTally(badges: readonly Badge[], group: BadgeGroup): { have: number; total: number } {
  const rows = badges.filter((x) => x.group === group);
  return { have: rows.filter(earned).length, total: rows.length };
}

/** The nearest unearned badge — the "Next up" card. A badge with a plain count
    and nothing earned yet sorts after one that is already part-way. */
export function nextUp(badges: readonly Badge[]): Badge | undefined {
  return badges
    .filter((x) => !earned(x))
    .sort((a, z) => z.have / z.need - a.have / a.need)[0];
}
