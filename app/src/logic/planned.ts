/* Allfold — a planned payment's occurrences.

   A plan is one record that stands for a repeating obligation, so "what is due"
   is worked out from it rather than stored: `next` is the **oldest open**
   occurrence, and every occurrence after it up to today is overdue. Settling the
   oldest advances `next` by one period, which is what makes three forgotten
   months show as three rows and a fourth as four.

   Two rules keep history honest, and both live here rather than in a screen:

   1. **An amount change applies forward only.** `amountAt` reads the figure in
      force on the occurrence's own date, so raising the rent today cannot
      restate a month that was already owed at the old figure.
   2. **A settled occurrence keeps its own amount.** `settled[].amount` records
      what it carried, and a postponed occurrence carries that figure to its new
      date, so moving a month forward never invents or loses money.

   Pure: no clock, no store, no I/O. Every function takes the day it should
   reason from. */

import { addDaysIso } from './mature.ts';
import type { Planned } from '../types';

/** The frequencies a plan may repeat at, in the order the picker offers them.

    `Once` is a bill that happens one time: it is due on its date, and settling it
    closes the plan (`settlePlan` sets `unused`) rather than stepping to another
    occurrence. There is no fortnightly option — a fortnight is a week plus a
    week, and a bill that falls every two weeks is rare enough that the user can
    set two weekly ones or one monthly one. */
export const PLANNED_FREQS = ['Once', 'Weekly', 'Monthly', 'Quarterly', 'Yearly'] as const;

/** A safety stop, not a rule: a weekly plan left open for decades would loop
    for ever, and no real ledger has 400 open occurrences of one bill. */
const MAX_OCCURRENCES = 400;

const pad = (n: number) => String(n).padStart(2, '0');

/** Add whole calendar months, keeping the day and clamping to the month's end.

    Calendar-correct on purpose: a rent due on the 31st is due on the 28th (29th
    in a leap year) in February and back on the 31st in March, which adding 30
    days would never do. Worked in UTC so a daylight-saving change cannot move
    the date by a day. */
function addMonthsIso(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const day = Math.min(d, last);
  return `${String(first.getUTCFullYear()).padStart(4, '0')}-${pad(first.getUTCMonth() + 1)}-${pad(day)}`;
}

/** The next occurrence after `day`. A one-off has no next occurrence, so it
    returns the day it was given; `plannedOpen`/`plannedNextDue` read that as
    "there is nothing after this one". An unknown frequency is treated the same
    way rather than guessing a period. */
export function stepPlannedDate(day: string, freq: string): string {
  switch (freq) {
    case 'Weekly':
      return addDaysIso(day, 7);
    case 'Monthly':
      return addMonthsIso(day, 1);
    case 'Quarterly':
      return addMonthsIso(day, 3);
    case 'Yearly':
      return addMonthsIso(day, 12);
    default:
      return day;
  }
}

/** The amount in force on `date`: the plan's amount, or the latest change dated
    on or before it. A change dated after the occurrence is not its business. */
export function amountAt(plan: Planned, date: string): number {
  let amount = plan.amount;
  let on = '';
  for (const c of plan.amountChanges ?? []) {
    if (c.on <= date && c.on >= on) {
      on = c.on;
      amount = c.amount;
    }
  }
  return amount;
}

/** One occurrence of a plan, with what it is worth as a whole. `count` is above
    one when a postponed occurrence was folded into this date. */
export interface PlannedOccurrence {
  date: string;
  amount: number;
  count: number;
}

/** Every occurrence still owed as of `today`, oldest first.

    `today` is the ISO day the app is showing. An occurrence dated today is not
    overdue — it is due — so the walk stops at `>= today` and `plannedNextDue`
    names that one. */
export function plannedOpen(plan: Planned, today: string): PlannedOccurrence[] {
  // A closed plan (a settled one-off, or a template) owes nothing.
  if (plan.unused) return [];
  const movedIn = (plan.settled ?? []).filter((s) => s.status === 'moved' && s.to);
  const out: PlannedOccurrence[] = [];
  let day = plan.next;
  for (let i = 0; i < MAX_OCCURRENCES && day < today; i++) {
    const parts = movedIn.filter((m) => m.to === day);
    out.push({
      date: day,
      amount: amountAt(plan, day) + parts.reduce((sum, m) => sum + m.amount, 0),
      count: 1 + parts.length,
    });
    // A one-off has exactly one occurrence, so the walk stops on it.
    if (plan.freq === 'Once') break;
    day = stepPlannedDate(day, plan.freq);
  }
  return out;
}

/** The first occurrence that is not yet overdue — the plan's "next due". */
export function plannedNextDue(plan: Planned, today: string): string {
  if (plan.freq === 'Once') return plan.next;
  let day = plan.next;
  for (let i = 0; i < MAX_OCCURRENCES && day < today; i++) day = stepPlannedDate(day, plan.freq);
  return day;
}

/** The plan that comes up first, and the day it is due.

    The streak card says whether the user has a plan at all, so this is the one
    place that answers "what is next" across every currency — the soonest date
    wins, and two plans on the same day are ordered by payee so the answer never
    flickers between renders. A closed plan (a settled one-off) owes nothing and
    is skipped. */
export function nextPlan(
  plans: readonly Planned[],
  today: string,
): { plan: Planned; due: string } | undefined {
  return plans
    .filter((p) => !p.unused)
    .map((p) => ({ plan: p, due: plannedNextDue(p, today) }))
    .sort((a, b) => a.due.localeCompare(b.due) || a.plan.payee.localeCompare(b.plan.payee))[0];
}

/** Where postponing the oldest open occurrence sends it: the next date the plan
    already falls on, so a postponed month joins the next one rather than
    landing between two. */
export function postponeTarget(plan: Planned): string {
  return stepPlannedDate(plan.next, plan.freq);
}

/** The bookkeeping entry every change list starts with: the figure the plan
    charged *before* anything changed, dated from the beginning so an occurrence
    older than the first change still reads at the right amount. It is not a
    change anyone made, so a screen must not draw it as one. */
export const BASELINE_DAY = '0000-01-01';

/** The changes a user actually made, oldest first. */
export function amountChangesSince(plan: Planned): { on: string; amount: number }[] {
  return (plan.amountChanges ?? []).filter((c) => c.on !== BASELINE_DAY);
}

/** What the plan charged before its most recent change — the figure the hero
    reads "raised from". Absent when nothing has been changed. */
export function previousAmount(plan: Planned): number | undefined {
  const all = plan.amountChanges ?? [];
  if (all.length < 2) return undefined;
  const last = all[all.length - 1];
  if (last.on === BASELINE_DAY) return undefined;
  return all[all.length - 2].amount;
}
