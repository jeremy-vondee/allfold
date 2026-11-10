/* Allfold — what to notify about, and when.

   The *decision* is pure and lives here, away from the browser: given the data,
   the user's settings and the moment, it returns the notices that are due. The
   delivery — the Web Notification API, and remembering what has already been
   announced — is the caller's job, in `ui/notify.ts`. Splitting it this way lets
   the rules be tested without a browser, the same split the import logic uses.

   Two kinds of notice, exactly as decided:

     - a budget that has turned **amber** (near its limit) or **red** (past it),
     - an **upcoming planned payment**, once it falls inside the user's lead time.

   Each notice carries a stable `key`, and the key is derived from the *state*,
   not from the clock: "the Shopping budget is over" stays true until the budget
   changes, so it is announced once rather than on every tick. When the state
   changes — amber becomes red, a payment's date arrives — the key changes and
   the notice is announced again. That is what makes "once when it turns amber,
   again when it turns red" fall out of the data rather than out of a timer. */

import type { CurrencyCode, Planned } from '../types.ts';
import type { FinanceData } from './finance.ts';
import { categoryName, daysUntil, parseYmd } from './finance.ts';
import { fmt } from './money.ts';

/** The share of a budget at which the bar turns amber, matching the Budgets
    screen (`Progress warnAt={0.85}`), so the notice and the bar never disagree
    about which state a budget is in. Past 100% is red. */
export const WARN_AT = 0.85;

export type BudgetState = 'ok' | 'amber' | 'red';

/** Which colour a budget is in, from what it has spent against its limit.

    A limit of zero or less has nothing to be near, so it is never amber or red —
    a budget with no limit cannot be over it. */
export function budgetState(spent: number, limit: number, warnAt: number = WARN_AT): BudgetState {
  if (limit <= 0) return 'ok';
  if (spent > limit) return 'red';
  if (spent >= limit * warnAt) return 'amber';
  return 'ok';
}

/** The lead times the user can pick for an upcoming-payment reminder. The first
    is "at the time"; the rest look further ahead. Kept short and fixed, the way
    the app keeps its other short choices. */
export const LEAD_TIMES = [
  'At the time',
  '30 minutes before',
  '1 hour before',
  '1 day before',
  '3 days before',
  '1 week before',
] as const;

export type LeadTime = (typeof LEAD_TIMES)[number];

const MINUTES: Record<LeadTime, number> = {
  'At the time': 0,
  '30 minutes before': 30,
  '1 hour before': 60,
  '1 day before': 24 * 60,
  '3 days before': 3 * 24 * 60,
  '1 week before': 7 * 24 * 60,
};

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

/** How far ahead of a payment its reminder becomes due, in milliseconds. */
export function leadMs(lead: LeadTime): number {
  return MINUTES[lead] * MS_PER_MINUTE;
}

/** A planned payment whose reminder is due now.

    A payment's `next` is a date with no time of day, so it is treated as due at
    the *start* of that day and stays due through the end of it: the reminder
    opens `leadMs` before the date and closes once the day is past, at which
    point the payment is no longer upcoming. A payment that is only a template
    (`unused`) is skipped — it has no date in the forecast to be reminded about. */
export function duePlanned(data: FinanceData, lead: LeadTime, now: Date): Planned[] {
  const nowMs = now.getTime();
  return data.planned.filter((p) => {
    if (p.unused) return false;
    const at = parseYmd(p.next).getTime();
    return nowMs >= at - leadMs(lead) && nowMs < at + MS_PER_DAY;
  });
}

/** A notice ready to be shown. `key` is what makes it announced once; the title
    and body are what the user reads. */
export interface Notice {
  key: string;
  kind: 'budget' | 'planned';
  title: string;
  body: string;
}

/** The user's notification choices, as the rules need them. A subset of
    `Settings`, so the rules do not depend on the whole shape. */
export interface NotifySettings {
  budgetAlerts: boolean;
  plannedAlerts: boolean;
  leadTime: LeadTime;
}

/** How a payment's date reads relative to now, for the notice's title. */
function describeDue(next: string, now: Date): string {
  const days = daysUntil(next, now);
  if (days <= 0) return 'is due today';
  if (days === 1) return 'is due tomorrow';
  return `is due in ${days} days`;
}

/** Every notice that is due at `now`, given the data and the user's settings.

    Pure: no clock of its own, no storage, no browser. The caller passes the
    moment, so a test can pin it and get the same answer twice. */
export function noticesFor(data: FinanceData, settings: NotifySettings, now: Date): Notice[] {
  const out: Notice[] = [];
  const cur: CurrencyCode = data.displayCurrency;

  if (settings.budgetAlerts) {
    for (const b of data.budgets) {
      const state = budgetState(b.spent, b.limit);
      if (state === 'ok') continue;
      const name = categoryName(data, b.cat);
      out.push({
        kind: 'budget',
        key: `budget:${b.id}:${state}`,
        title: state === 'red' ? `${name} is over budget` : `${name} is nearing its limit`,
        body:
          state === 'red'
            ? `${fmt(b.spent, cur)} spent of ${fmt(b.limit, cur)} — ${fmt(b.spent - b.limit, cur)} over.`
            : `${fmt(b.spent, cur)} spent of ${fmt(b.limit, cur)}.`,
      });
    }
  }

  if (settings.plannedAlerts) {
    for (const p of duePlanned(data, settings.leadTime, now)) {
      out.push({
        kind: 'planned',
        key: `planned:${p.id}:${p.next}`,
        title: `${p.payee} ${describeDue(p.next, now)}`,
        body: `${fmt(Math.abs(p.amount), p.currency)} · ${p.freq}`,
      });
    }
  }

  return out;
}
