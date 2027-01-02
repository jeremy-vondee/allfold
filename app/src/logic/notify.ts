/* Allfold — what to notify about, and when.

   The *decision* is pure and lives here, away from the browser: given the data,
   the user's settings and the moment, it returns the notices that are due. The
   delivery — the Web Notification API, and remembering what has already been
   announced — is the caller's job, in `ui/notify.ts`. Splitting it this way lets
   the rules be tested without a browser, the same split the import logic uses.

   Three types of notice:

     - a budget that has turned **amber** (near its limit) or **red** (past it),
     - an **upcoming planned payment**, once it falls inside the user's lead time,
     - an **upcoming dividend**, once it falls inside the lead time the user set
       for *that event* — a dividend reminder is per event, not the one global
       lead time the planned payments share,
     - a **savings goal**: a month gone by without a top-up, and the due date
       arriving.

   Each notice carries a stable `key`, and the key is derived from the *state*,
   not from the clock: "the Shopping budget is over" stays true until the budget
   changes, so it is announced once rather than on every tick. When the state
   changes — amber becomes red, a payment's date arrives — the key changes and
   the notice is announced again. That is what makes "once when it turns amber,
   again when it turns red" fall out of the data rather than out of a timer. */

import type { CurrencyCode, DividendReminder, Goal, GoalContribution, Planned } from '../types.ts';
import type { FinanceData } from './finance.ts';
import { categoryName, daysUntil, MONTHS, parseYmd, ymd } from './finance.ts';
import { fmt } from './money.ts';
import { missedMonth, savedFor } from './goals.ts';
import type { Dividend } from './dividends.ts';
import { termIsDue } from './mature.ts';
import { noticeRoute } from './noticeRoute.ts';
import { tAmbient } from './i18n.ts';
import { termInterest } from './term.ts';
import { debtOf, paymentSchedule } from './debt.ts';
import { amountAt, plannedNextDue, plannedOpen } from './planned.ts';
import { currentStreak, entryDays } from './badges.ts';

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
  // 'test' is the one a person raises by hand (Settings › Notifications), so the
  // queue can be counted. `noticesFor` never produces it.
  type: 'budget' | 'planned' | 'dividend' | 'goal' | 'maturity' | 'debt' | 'comeback' | 'streak' | 'test';
  title: string;
  body: string;
  /** Where tapping it should land, as `type:id` — see `noticeRoute.ts`. Carried
      on the notice rather than derived from the title, which names a category
      two budgets can share. */
  route: string;
  /** The calendar day (YYYY-MM-DD) the reminder belongs to. The open-app path
      uses it to tell a reminder for a past day from one due today: after days
      closed, the past ones are remembered without posting a backlog burst.
      State-based notices (a budget turning red) carry no day. */
  day?: string;
}

/** Split due notices into the ones worth posting now and the ones whose day has
    already passed. A past-day notice is not shown on a later launch — the OS
    reminder for that day was the channel, and the app's own pages still show the
    overdue fact. The caller marks the stale keys told so they are never raised. */
export function splitStale(notices: readonly Notice[], today: string): { live: Notice[]; stale: Notice[] } {
  const live: Notice[] = [];
  const stale: Notice[] = [];
  for (const n of notices) {
    if (n.day && n.day < today) stale.push(n);
    else live.push(n);
  }
  return { live, stale };
}

/** The user's notification choices, as the rules need them. A subset of
    `Settings`, so the rules do not depend on the whole shape. */
export interface NotifySettings {
  budgetAlerts: boolean;
  plannedAlerts: boolean;
  /** Reminders about savings goals — a month gone by unfunded, and a goal's due
      date arriving. One switch covers both, because they are the same subject. */
  goalAlerts: boolean;
  leadTime: LeadTime;
}

const t = tAmbient;

/** How a payment's date reads relative to now, for the notice's title. */
function describeDue(next: string, now: Date): string {
  const days = daysUntil(next, now);
  if (days <= 0) return t('n.dueToday');
  if (days === 1) return t('n.dueTomorrow');
  return t('n.dueInDays', { n: days });
}

/** The same relation for an ex-dividend date. A sibling of `describeDue` rather
    than a reuse: "is due today" reads oddly after "goes ex-dividend", and the
    wording of a notice belongs here, not retyped in a screen. */
function describeExDividend(exDate: string, now: Date): string {
  const days = daysUntil(exDate, now);
  if (days <= 0) return t('n.exToday');
  if (days === 1) return t('n.exTomorrow');
  return t('n.exInDays', { n: days });
}

/** One holding's dividend, as the dividend rules need it: the event, the
    user's reminder for it (if any), and the labels to name it. Assembled by the
    caller, so this file does not reach into the dataset for a symbol's feed. */
export interface DividendNotifyInput {
  holdingId: string;
  /** The instrument's name, for the notice's title. */
  name: string;
  /** The next dividend, when the feed gave one. */
  dividend?: Dividend;
  /** The user's reminder for the holding's next dividend, when set. */
  reminder?: DividendReminder;
  /** What this holding's shares actually earn, in the holding's currency. The
      per-share figure alone does not answer "what do I get"; the caller computes
      it with the same payout rule the holding card uses. */
  payout?: { amount: number; currency: CurrencyCode };
}

/** The dividend body: the feed's per-share amount, then the user's own payout
    when the caller knows the holding's quantity. */
function dividendBody(dividend: Dividend, payout?: { amount: number; currency: CurrencyCode }): string {
  const perShare = t('n.perShare', { amount: fmt(dividend.amount, dividend.currency) });
  if (!payout) return perShare;
  return `${perShare} · ${t('n.yourPayout', { amount: fmt(payout.amount, payout.currency) })}`;
}

/** A dividend reminder that is due now, or undefined.

    A reminder exists only when the user turned one on for a specific event, so
    there is nothing to announce without both a dividend and a reminder. The
    reminder names the event it was set for (`exDate`): if the holding's next
    dividend is a *different* event — the old one has gone ex, or a new one has
    been declared — the reminder no longer applies and is silent, rather than
    firing for a date the user never chose.

    The window mirrors `duePlanned`: it opens `leadMs` before the ex-date and
    closes once that day is past. The state is `'upcoming'` before the ex-date and
    `'today'` on or after it, and it is in the key, so the notice fires once when
    it opens and once more when the day itself arrives. */
export function dueDividend(input: DividendNotifyInput, now: Date): Notice | undefined {
  const { dividend, reminder } = input;
  if (!dividend || !reminder) return undefined;
  if (reminder.exDate !== dividend.exDate) return undefined;
  const at = parseYmd(dividend.exDate).getTime();
  const nowMs = now.getTime();
  if (nowMs < at - leadMs(reminder.lead) || nowMs >= at + MS_PER_DAY) return undefined;
  const state = nowMs < at ? 'upcoming' : 'today';
  return {
    type: 'dividend',
    key: `dividend:${input.holdingId}:${dividend.exDate}:${state}`,
    day: dividend.exDate,
    title: t('n.exDividendTitle', { name: input.name, when: describeExDividend(dividend.exDate, now) }),
    route: noticeRoute('holding', input.holdingId),
    body: dividendBody(dividend, input.payout),
  };
}

/** One goal's notices at `now`: a month it went unfunded, and its due date
    arriving. A goal raises at most one of each, and each carries a key derived
    from the *state*, so it is announced once.

    Two reminders, in the order they matter:

    - **A month gone by unfunded.** The key is the month (`goal:<id>:missed:2026-10`),
      so it fires once for October and once more for November if the goal is still
      untouched — the month changing is what re-arms it, not a timer.
    - **The due date reached.** The key is the goal and its due date
      (`goal:<id>:due:<date>`), so it fires once when the day arrives and never
      again for that date.

    A goal already reached raises neither: there is nothing to nudge about, and
    neither does a **paused** one — a target the user has stepped away from is
    not one they are failing to meet, the same rule a paused budget follows. */
/** A debt's notices: a scheduled payment that went by with nothing recorded, and
    the day the user picked arriving.

    They are the same three facts a debt screen shows — what is owed, what the
    interest has come to, and whether the plan is being kept — put in words the
    user can read with the app closed. A paused debt is not being tracked, so it
    raises nothing: the same rule a paused budget and a paused goal follow. */
function debtNotices(goal: Goal, data: FinanceData, now: Date): Notice[] {
  const out: Notice[] = [];
  if (goal.pausedAt) return out;
  const today = ymd(now);
  const figures = debtOf(goal, data.transactions, today);
  if (figures.status === 'completed') return out;

  // A payment that did not happen is the notice a forgotten debt needs; it is
  // keyed by the date it was due, so each missed date is announced once.
  const payments = data.transactions.filter((t) => t.debtId === goal.id);
  const recent = paymentSchedule(goal, today).filter((d) => {
    const days = daysUntil(d, now);
    return days <= 0 && days > -14;
  });
  for (const d of recent) {
    const met = payments.some((t) => Math.abs(daysUntil(t.date, now) - daysUntil(d, now)) <= 3);
    if (met) continue;
    out.push({
      type: 'debt',
      key: `debt:${goal.id}:missed:${d}`,
      day: d,
      title: `${goal.name} — payment missed`,
      route: noticeRoute('debt', goal.id),
      body: `${fmt(goal.debt?.payment ?? 0, goal.currency)} was due on ${shortDate(d)}. You owe ${fmt(figures.owed, goal.currency)}.`,
    });
  }

  // The day the user picked, on that day only. It is handed to the OS ahead of
  // time, so opening the app after the day has passed stays quiet rather than
  // announcing it late; the key carries the date, so it is raised once.
  if (goal.due === today) {
    out.push({
      type: 'debt',
      key: `debt:${goal.id}:due:${goal.due}`,
      day: goal.due,
      title: `${goal.name} — your date`,
      route: noticeRoute('debt', goal.id),
      body: `${fmt(figures.interest, goal.currency)} of interest since you started. ${fmt(figures.owed, goal.currency)} still owed.`,
    });
  }
  return out;
}

export function goalNotices(goal: Goal, contributions: readonly GoalContribution[], now: Date): Notice[] {
  const out: Notice[] = [];
  if (goal.pausedAt) return out;
  if (savedFor(contributions, goal.id) >= goal.target) return out;

  const missed = missedMonth(goal, contributions, now);
  if (missed) {
    out.push({
      type: 'goal',
      key: `goal:${goal.id}:missed:${missed}`,
      // The missed month is a whole past month; its first day is the day stamp
      // the open-app backlog rule compares against.
      day: `${missed}-01`,
      title: t('n.goalNotFunded', { name: goal.name }),
      route: noticeRoute('goal', goal.id),
      body: t('n.goalTargetBody', { target: fmt(goal.target, goal.currency) }),
    });
  }

  // The due date reached: on the day itself and not after it. The day is handed
  // to the OS when the app last had the data (`scheduledFor`), so a launch two
  // days later must not announce an appointment that has already gone by.
  if (daysUntil(goal.due, now) === 0) {
    const left = goal.target - savedFor(contributions, goal.id);
    out.push({
      type: 'goal',
      key: `goal:${goal.id}:due:${goal.due}`,
      day: goal.due,
      title: t('n.goalDue', { name: goal.name }),
      route: noticeRoute('goal', goal.id),
      body: t('n.goalLeft', { left: fmt(left, goal.currency), target: fmt(goal.target, goal.currency) }),
    });
  }
  return out;
}

/** A notice with the moment it should be raised, for a phone that can schedule
    one while the app is closed. */
export interface ScheduledNotice extends Notice {
  /** When to raise it, in milliseconds since the epoch. */
  at: number;
}

/** The hour every dated reminder arrives on its day: 09:00, not midnight. A
    reminder that wakes the phone at 00:00 is a reminder at the wrong end of the
    day — 09:00 is when a bill or a savings date is worth reading. Every notice
    the OS is handed goes through `dueAt`, so a lead time subtracts from 09:00
    rather than from midnight. */
const DUE_HOUR = 9;

/** The moment a `yyyy-mm-dd` date's reminder is due: 09:00 that day, local. */
export function dueAt(date: string): number {
  return parseYmd(date).getTime() + DUE_HOUR * 3_600_000;
}

/** A date as the app writes it in a sentence: `12 Nov`. */
function shortDate(date: string): string {
  const d = parseYmd(date);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** The notices that are **not due yet** but have a day they will be, so a device
    can hand them to the OS now and have them arrive with the app shut.

    This is the difference between a reminder and a to-do list you have to open.
    The web copy cannot use it — a browser has no scheduler without a server — so
    there it is simply not called.

    Only the dated types are here: a planned payment, a term's maturity, a
    dividend's ex-date, and a goal's own date (a savings goal's or a debt's). A
    budget turning amber and a month going unfunded are facts the app *observes*,
    not dates, so there is nothing to schedule and they keep arriving while the
    app is open.

    Titles here carry the date rather than "in 12 days": the notice is written
    when it is scheduled and read days later, and a relative phrase would be read
    against the wrong day. */
/** The keys the OS has been told about, after a plan has been handed to it.

    Every key already told, plus the plan's — and **nothing is removed**. A
    scheduled reminder leaves the plan at the moment it fires (`scheduledFor`
    skips anything already due), so un-telling it there would let the immediate
    path post the very same reminder again: two banners, same words, a second
    apart. That is the duplicate this exists to stop. A reminder that is
    genuinely rescheduled carries a new key (a payment's key ends in its date),
    so it still announces itself. */
export function toldAfterScheduling(
  told: Iterable<string>,
  plan: readonly ScheduledNotice[],
): Set<string> {
  const out = new Set(told);
  for (const n of plan) out.add(n.key);
  return out;
}

/* How many evenings ahead the "not opened" nudge is handed over in one go. Two
   weeks is well inside every OS queue limit and long enough that a silence which
   outlasts it has stopped being forgetfulness. */
export const IDLE_DAYS = 14;

export function scheduledFor(
  data: FinanceData,
  settings: NotifySettings,
  now: Date,
  dividends: DividendNotifyInput[] = [],
): ScheduledNotice[] {
  const out: ScheduledNotice[] = [];
  const nowMs = now.getTime();

  if (settings.plannedAlerts) {
    for (const p of data.planned) {
      if (p.unused) continue;
      // The date to hand the OS is the next one that is not already overdue. A
      // plan whose `next` is months back would otherwise be skipped for ever,
      // because a reminder for a past date is not worth scheduling.
      const due = plannedNextDue(p, ymd(now));
      const at = dueAt(due) - leadMs(settings.leadTime);
      if (at <= nowMs) continue;
      out.push({
        type: 'planned',
        key: `planned:${p.id}:${due}`,
        at,
        title: t('n.plannedDueTitle', { payee: p.payee, when: shortDate(due) }),
        route: noticeRoute('planned', p.id),
        body: `${fmt(Math.abs(amountAt(p, due)), p.currency)} · ${p.freq}`,
      });
    }
    for (const h of data.holdings) {
      const term = h.term;
      if (!term || term.redeemed || term.rolledInto) continue;
      const at = dueAt(term.maturity) - leadMs(settings.leadTime);
      if (at <= nowMs) continue;
      out.push({
        type: 'maturity',
        key: `maturity:${h.id}:${term.maturity}`,
        at,
        title: t('n.maturesOn', { name: h.name, when: shortDate(term.maturity) }),
        route: noticeRoute('holding', h.id),
        body: t('n.maturityBody', { amount: fmt(term.faceValue, h.currency) }),
      });
    }
  }

  // A debt's next interest and the date the user picked are dated facts, so they
  // are handed to the OS now and arrive with the app shut. The interest notice
  // carries the amount it will add, because "interest is added" without a figure
  // is a warning with nothing to act on.
  if (settings.goalAlerts) {
    const contributions = data.goalContributions ?? [];
    const today = ymd(now);
    for (const g of data.goals ?? []) {
      if (g.pausedAt) continue;
      if (!g.debt) {
        // A savings goal's date is as much a day as a debt's: handed to the OS
        // while the app still has the data, so it is raised on the day itself
        // even closed — and never announced two days late on the next open.
        if (g.due <= today || savedFor(contributions, g.id) >= g.target) continue;
        out.push({
          type: 'goal',
          key: `goal:${g.id}:due:${g.due}`,
          at: dueAt(g.due),
          title: t('n.goalDue', { name: g.name }),
          route: noticeRoute('goal', g.id),
          body: t('n.goalLeft', {
            left: fmt(g.target - savedFor(contributions, g.id), g.currency),
            target: fmt(g.target, g.currency),
          }),
        });
        continue;
      }
      const figures = debtOf(g, data.transactions, today);
      if (figures.status === 'completed') continue;
      if (figures.nextInterest) {
        const at = dueAt(figures.nextInterest.date);
        if (at > nowMs) {
          out.push({
            type: 'debt',
            key: `debt:${g.id}:interest:${figures.nextInterest.date}`,
            at,
            title: `${g.name} — interest added`,
            route: noticeRoute('debt', g.id),
            body: `${fmt(figures.nextInterest.amount, g.currency)} is added. You will owe ${fmt(figures.owed + figures.nextInterest.amount, g.currency)}.`,
          });
        }
      }
      if (g.due > today) {
        const at = dueAt(g.due);
        if (at > nowMs) {
          out.push({
            type: 'debt',
            key: `debt:${g.id}:due:${g.due}`,
            at,
            title: `${g.name} — your date`,
            route: noticeRoute('debt', g.id),
            body: `${fmt(figures.interest, g.currency)} of interest so far. You owe ${fmt(figures.owed, g.currency)}.`,
          });
        }
      }
    }
  }

  /* Two nudges for an app that has gone quiet, both handed to the OS so they
     arrive with it shut — neither can be observed while it is closed.

     The evening one fires at 18:00 on a day with nothing recorded. The other
     fires three days out, and it is replaced on every launch (the queue is
     replaced, not added to), so by the time it arrives the app really has not
     been opened — the reminder is not guessing at a fact it cannot see.

     Both are gated on the one Notifications switch: the three alert flags are
     set together by it, so "any of them on" is "the user asked for notices". */
  if (settings.budgetAlerts || settings.plannedAlerts || settings.goalAlerts) {
    const today = ymd(now);
    const evening = new Date(now);
    evening.setHours(18, 0, 0, 0);
    const loggedToday = data.transactions.some((tx) => tx.date.slice(0, 10) === today);
    if (!loggedToday && evening.getTime() > nowMs) {
      /* A streak that is still alive changes what the evening nudge is about:
         "nothing logged today" is a habit nudge, but a run about to break is a
         fact with a number on it, and that is the one worth interrupting for.
         The key carries both the day and the length, so it is raised once per
         evening and again only if the run has grown since it was scheduled. */
      const streak = currentStreak(entryDays(data.transactions.map((tx) => tx.date)), today);
      out.push(
        streak > 0
          ? {
              type: 'streak',
              key: `streak:${today}:${streak}`,
              at: evening.getTime(),
              title:
                streak === 1
                  ? 'Your streak ends tonight'
                  : `Your ${streak}-day streak ends tonight`,
              route: '',
              body: 'Log anything today to keep it going.',
            }
          : {
              type: 'comeback',
              key: `comeback:today:${today}`,
              at: evening.getTime(),
              title: 'Nothing logged today',
              route: '',
              body: 'A minute now keeps the month honest. Add what you spent today.',
            },
      );
    }
    /* One evening nudge for each day the app stays shut. A single "three days"
       notice answered a question nobody asked: the app cannot see that it was
       opened, so it hands the OS every evening in the run at once, and the next
       launch rebuilds the queue without the day it arrived on. */
    for (let day = 1; day <= IDLE_DAYS; day += 1) {
      const idle = new Date(now);
      idle.setDate(idle.getDate() + day);
      idle.setHours(18, 0, 0, 0);
      out.push({
        type: 'comeback',
        key: `comeback:idle:${ymd(idle)}`,
        at: idle.getTime(),
        title: 'Allfold is still here',
        route: '',
        body:
          day === 1
            ? 'A quiet day. Your money is where you left it.'
            : `${day} days without a look. Your money is where you left it.`,
      });
    }
  }

  // A dividend reminder carries its own lead time, so the presence of one is the
  // opt-in — the same rule `dueDividend` follows.
  for (const input of dividends) {
    const { dividend, reminder } = input;
    if (!dividend || !reminder || reminder.exDate !== dividend.exDate) continue;
    const at = dueAt(dividend.exDate) - leadMs(reminder.lead);
    if (at <= nowMs) continue;
    out.push({
      type: 'dividend',
      key: `dividend:${input.holdingId}:${dividend.exDate}:upcoming`,
      at,
      title: t('n.exDividendTitle', { name: input.name, when: shortDate(dividend.exDate) }),
      route: noticeRoute('holding', input.holdingId),
      body: dividendBody(dividend, input.payout),
    });
  }

  return out.sort((a, b) => a.at - b.at);
}

/** Every notice that is due at `now`, given the data and the user's settings.

    Pure: no clock of its own, no storage, no browser. The caller passes the
    moment, so a test can pin it and get the same answer twice.

    `dividends` is optional so every existing three-argument caller keeps working:
    a caller with no dividend feed simply announces no dividends. */
export function noticesFor(
  data: FinanceData,
  settings: NotifySettings,
  now: Date,
  dividends: DividendNotifyInput[] = [],
): Notice[] {
  const out: Notice[] = [];
  const cur: CurrencyCode = data.displayCurrency;

  if (settings.budgetAlerts) {
    for (const b of data.budgets) {
      // A paused budget is not being tracked, so it cannot be "over" — a cap the
      // user stepped away from is not one they are failing to meet.
      if (b.pausedAt) continue;
      const state = budgetState(b.spent, b.limit);
      if (state === 'ok') continue;
      const name = categoryName(data, b.cat);
      const pct = Math.round((b.spent / b.limit) * 100);
      // The body has to answer "how bad is it" without the app open: what was
      // spent, against what, the money left or over, and the share used. The
      // amount alone was a figure with no scale beside it.
      out.push({
        type: 'budget',
        key: `budget:${b.id}:${state}`,
        title: state === 'red' ? t('n.overBudget', { name }) : t('n.nearingLimit', { name }),
        route: noticeRoute('budget', b.id),
        body:
          state === 'red'
            ? t('n.budgetRed', { spent: fmt(b.spent, cur), limit: fmt(b.limit, cur), over: fmt(b.spent - b.limit, cur), pct })
            : t('n.budgetAmber', { spent: fmt(b.spent, cur), limit: fmt(b.limit, cur), left: fmt(b.limit - b.spent, cur), pct }),
      });
    }
  }

  if (settings.plannedAlerts) {
    for (const p of duePlanned(data, settings.leadTime, now)) {
      out.push({
        type: 'planned',
        key: `planned:${p.id}:${p.next}`,
        day: p.next,
        title: t('n.plannedDue', { payee: p.payee, when: describeDue(p.next, now) }),
        route: noticeRoute('planned', p.id),
        body: `${fmt(Math.abs(amountAt(p, p.next)), p.currency)} · ${p.freq}`,
      });
    }
    // An occurrence that has gone past its day is a fact the user has to deal
    // with, not a reminder that expired. One notice per plan, keyed by the
    // oldest date still owed, so it is raised once and raised again only when
    // another month passes — the same rule the budget notices follow.
    for (const p of data.planned) {
      if (p.unused) continue;
      const open = plannedOpen(p, ymd(now));
      if (!open.length) continue;
      const total = open.reduce((sum, o) => sum + o.amount, 0);
      out.push({
        type: 'planned',
        key: `planned:${p.id}:overdue:${open[0].date}`,
        day: open[0].date,
        title: t('n.plannedOverdue', { payee: p.payee }),
        body: t('n.plannedOverdueBody', { amount: fmt(total, p.currency), n: open.length }),
        route: noticeRoute('planned', p.id),
      });
    }
  }

  // A term that has matured is money the user can act on, so it rides the same
  // switch as a planned payment coming due: both are "something is waiting for
  // you today". The key carries the maturity date, so a term is announced once
  // and is not repeated every day it stays unredeemed.
  if (settings.plannedAlerts) {
    for (const h of data.holdings) {
      if (!h.term || !termIsDue(h.term, ymd(now))) continue;
      const gain = termInterest(h.term);
      out.push({
        type: 'maturity',
        key: `maturity:${h.id}:${h.term.maturity}`,
        day: h.term.maturity,
        title: t('n.matured', { name: h.name }),
        route: noticeRoute('holding', h.id),
        body: t('n.maturedBody', { amount: fmt(h.term.faceValue, h.currency), interest: `${gain >= 0 ? '+' : ''}${fmt(gain, h.currency)}` }),
      });
    }
  }

  if (settings.goalAlerts) {
    const contributions = data.goalContributions ?? [];
    for (const g of data.goals ?? []) {
      if (g.debt) out.push(...debtNotices(g, data, now));
      else out.push(...goalNotices(g, contributions, now));
    }
  }

  // A dividend reminder carries its own lead time, so there is no global switch
  // to consult: the presence of a reminder *is* the user having opted in, for
  // that one event.
  for (const input of dividends) {
    const notice = dueDividend(input, now);
    if (notice) out.push(notice);
  }

  return out;
}
