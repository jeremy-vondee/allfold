/* Allfold — savings goals, the arithmetic.

   A goal is an amount to reach by a date, topped up in whatever amounts the
   user likes. Everything here is pure and clock-free: the caller passes the
   moment, so a screen and its tests agree on what "today" means and a figure
   never moves on its own.

   The saved total is **derived**, never stored. It is the sum of the goal's
   contributions, so the number on the bar and the entries beneath it cannot
   disagree — the failure a stored `saved` invites is a total that drifts from
   the top-ups that built it. "Did the user add anything this month" is read from
   the same records, not from a flag beside them.

   The figure the feature exists to produce is `minPerMonth`: the smallest
   amount to set aside each month to still land on the target by the due date.
   It is what turns "I want £3,000 by June" into "put away £375 a month". */

import type { Goal, GoalContribution } from '../types.ts';
import { daysUntil, parseYmd, ymd } from './finance.ts';
import { prettyDay } from './budgetPause.ts';

/** A goal with its derived figures, as a screen reads it. */
export interface GoalProgress {
  goal: Goal;
  /** Everything put in so far, the sum of the contributions. */
  saved: number;
  /** Still to save: the target less what is in. Never negative — a goal that
      has been over-saved is complete, not at minus. */
  remaining: number;
  /** Saved as a share of the target, 0…1, for the progress bar. Clamped, so an
      over-saved goal fills the bar rather than overrunning it. */
  fraction: number;
  /** True once the target is reached. */
  reached: boolean;
  /** Whole days until the due date. Negative once it has passed. */
  daysLeft: number;
  /** Whole months left, rounded up, so any part of a month still to come counts
      as one — a goal due in six weeks has two months to save in, not one. Zero
      once the date is here or gone. */
  monthsLeft: number;
  /** The least to add each month to reach the target on time, in the goal's
      currency. Zero when nothing remains (or the date has passed): there is no
      monthly figure to ask for once the money is in. */
  minPerMonth: number;
  /** What has been added so far *this calendar month*. Drives the "you have not
      added anything this month" reminder. */
  addedThisMonth: number;
  /** True when the due date is today or already past. */
  due: boolean;
  /** True when the date has gone by and the target was not reached. */
  overdue: boolean;
  /** True while the user has stepped away from it. A paused goal keeps every
      figure it had; what it stops doing is asking for a monthly amount.

      On a shared goal this is *your* side, not the goal: pausing your side must
      not stop the other person being asked, so the flag is read from the person
      and the goal's own `pausedAt` is left alone. */
  paused: boolean;
}

/** The contributions belonging to one goal, oldest first. */
export function contributionsFor(all: readonly GoalContribution[], goalId: string): GoalContribution[] {
  return all
    .filter((c) => c.goalId === goalId)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Everything put towards a goal, added up. The single source of a goal's saved
    total — nothing stores it, so nothing can disagree with the entries. */
export function savedFor(all: readonly GoalContribution[], goalId: string): number {
  return all.reduce((sum, c) => (c.goalId === goalId ? sum + c.amount : sum), 0);
}

/** What has been added to a goal in one calendar month of `today` (the month it
    falls in). A contribution is matched on the year and month of its date. */
export function addedInMonth(
  all: readonly GoalContribution[],
  goalId: string,
  today: Date,
): number {
  const y = today.getFullYear();
  const m = today.getMonth();
  return all.reduce((sum, c) => {
    if (c.goalId !== goalId) return sum;
    const d = parseYmd(c.date);
    return d.getFullYear() === y && d.getMonth() === m ? sum + c.amount : sum;
  }, 0);
}

/** Whole months from `today` to `due`, rounded up. A day of a month still to
    come is a month to save in, so this is a ceiling, not a truncation: due in
    six weeks is two months, not one. Never negative. */
export function monthsBetween(today: Date, due: Date): number {
  const wholeMonths =
    (due.getFullYear() - today.getFullYear()) * 12 + (due.getMonth() - today.getMonth());
  // The day of the month decides the partial month: still before the due day
  // means one more whole month to go.
  const extra = due.getDate() > today.getDate() ? 1 : 0;
  return Math.max(0, wholeMonths + extra);
}

/** The least to put aside each month to reach `target` by `due`, given what is
    already saved. Zero when there is nothing left to save, or the date has
    passed — the app never invents a monthly figure for a goal that is done or
    that is already late. */
export function minPerMonth(
  target: number,
  saved: number,
  monthsLeft: number,
): number {
  const remaining = target - saved;
  if (remaining <= 0) return 0;
  // A due date this month (or passed) leaves no month to spread the remainder
  // over; the whole remainder is what is needed now.
  if (monthsLeft <= 0) return remaining;
  return remaining / monthsLeft;
}

/** A goal and its derived figures, read at `today`. The one place a screen or a
    notice gets a goal's numbers, so the bar, the monthly figure and the reminder
    cannot disagree. */
export function goalProgress(
  goal: Goal,
  all: readonly GoalContribution[],
  today: Date,
): GoalProgress {
  const saved = savedFor(all, goal.id);
  const remaining = Math.max(0, goal.target - saved);
  const fraction = goal.target > 0 ? Math.min(1, Math.max(0, saved / goal.target)) : 0;
  const reached = goal.target > 0 && saved >= goal.target;
  const daysLeft = daysUntil(goal.due, today);
  const monthsLeft = monthsBetween(today, parseYmd(goal.due));
  return {
    goal,
    saved,
    remaining,
    fraction,
    reached,
    daysLeft,
    monthsLeft,
    minPerMonth: minPerMonth(goal.target, saved, monthsLeft),
    addedThisMonth: addedInMonth(all, goal.id, today),
    due: daysLeft <= 0,
    overdue: daysLeft < 0 && !reached,
    paused: goal.shared ? !!goal.shared.mePausedAt : !!goal.pausedAt,
  };
}

/** Every goal with its figures, in the order the goals are held. */
export function goalsWithProgress(
  goals: readonly Goal[],
  contributions: readonly GoalContribution[],
  today: Date,
): GoalProgress[] {
  return goals.map((g) => goalProgress(g, contributions, today));
}

/** How a goal's due date reads in words, for a row's subtitle.

    A paused goal says so instead: the date it is due has not changed, but it is
    not being chased, and "Due in 4 days" on a goal the user deliberately stepped
    away from reads as a nudge they already answered. */
export function describeGoalDue(p: GoalProgress): string {
  // A shared goal's pause is the person's, so the day comes from there — the
  // goal's own `pausedAt` is deliberately left empty once it is shared.
  if (p.paused) return `Paused since ${prettyDay(p.goal.shared?.mePausedAt ?? p.goal.pausedAt ?? '')}`;
  if (p.reached) return 'Goal reached';
  if (p.daysLeft < 0) return 'Due date passed';
  if (p.daysLeft === 0) return 'Due today';
  if (p.daysLeft === 1) return 'Due tomorrow';
  return `Due in ${p.daysLeft} days`;
}

/** The month key a goal's "missed" reminder is scoped to — `YYYY-MM`. The
    reminder is raised once per month, so its key changes when the month does and
    is raised again the next month if the goal is still unfunded. */
function monthKey(d: Date): string {
  return ymd(d).slice(0, 7);
}

/** The key of the previous calendar month, `YYYY-MM`. */
function prevMonthKey(today: Date): string {
  const d = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  return monthKey(d);
}

/** The last day of the previous calendar month, `YYYY-MM-DD`. */
function prevMonthEnd(today: Date): string {
  return ymd(new Date(today.getFullYear(), today.getMonth(), 0));
}

/** The month a goal missed, `YYYY-MM`, or null when it did not miss one.

    A month is only *missed* once it has fully passed — the current month is
    still in progress, and the row already shows what to add this month, so
    calling it missed would be telling the user off for a month they are still
    inside. So this looks at the month before `today`: if the goal already
    existed on its last day and nothing was added to it that month, that month
    was missed.

    The `created` date is what stops a goal made on the 30th being told it
    missed the month it was born in: a goal that did not exist on the previous
    month's last day had no chance to fund it. Returns null when the goal is
    already reached — there is nothing to nudge about. */
export function missedMonth(
  goal: Goal,
  all: readonly GoalContribution[],
  today: Date,
): string | null {
  if (savedFor(all, goal.id) >= goal.target) return null;
  const end = prevMonthEnd(today);
  if (goal.created > end) return null;
  const key = prevMonthKey(today);
  const added = all.some((c) => c.goalId === goal.id && c.date.slice(0, 7) === key);
  return added ? null : key;
}
