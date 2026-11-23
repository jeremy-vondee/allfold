/* Allfold — what happens when a fixed term matures.

   A fixed deposit or a treasury bill ends. The money goes back to the account it
   was bought from, and the question is what counts as what: the principal was
   always the user's cash moved into a term, so its return is not income. Only
   the interest is new money, and it is income — booking the whole face value as
   income would claim a gain equal to the deposit itself.

   That is the rule this file exists to hold, and it is easy to get wrong in a
   direction that looks right: a £10,000 deposit at £10,450 returning £10,450 of
   "income" makes a report that says the user earned £10,450 in a year.

   Two things the user can do with a matured term, and they are not the same:

   - **Redeem** — take the cash back. Principal and interest both land in the
     account, split so the interest can be reported as income.
   - **Roll over** — start a new term with the proceeds. The user chooses whether
     the interest is compounded into the new principal (all of it rolls) or paid
     out to the account while only the principal rolls. Rolling the interest in
     is a choice, not a default, because a term's advertised rate is on the
     principal and some products pay the interest out.

   Pure and clock-free: every function takes the dates it needs. The mutation
   layer applies the result; the screen shows it. */

import type { Term } from '../types.ts';
import { daysBetween } from './term.ts';

/** Which money a rollover carries into the new term. */
export type RolloverBasis = 'principal' | 'principal+interest';

/** How a matured term's cash splits when it is redeemed.

    `principal` returns to the account as the user's own money — it was never
    income. `interest` is the gain, and it is booked as income. `total` is what
    actually lands in the account. */
export interface RedemptionSplit {
  principal: number;
  interest: number;
  total: number;
}

/** Split a term's face value into the part that is the user's own money and the
    part that is income.

    The principal is exactly what went in, so it is the honest figure to return
    even when the face value is below it (a loss): `interest` goes negative and
    the split still sums to the face value, because a term that lost money lost
    real money and hiding that would overstate the account. */
export function redeemSplit(term: Term, paid = 0): RedemptionSplit {
  const principal = term.principal;
  // Interest already credited to cash by the automatic poster is not owed a
  // second time. It is `paid`, and it has left the term: the term's own value is
  // already net of it, so crediting the whole face value would pay it twice.
  const total = term.faceValue - paid;
  return { principal, interest: total - principal, total };
}

/** True when a term has matured on `asOf` and has not already been closed.

    A redeemed or rolled-over term is finished: it must not mature again, and it
    must not be redeemed twice — the second redemption would move the same cash
    twice. Both are stored as dates on the term. */
export function termIsDue(term: Term, asOf: string): boolean {
  if (term.redeemed || term.rolledInto) return false;
  const span = daysBetween(term.start, asOf);
  const total = daysBetween(term.start, term.maturity);
  return span !== undefined && total !== undefined && span >= total;
}

/** True when a term is still running — not yet matured, and not closed. The
    complement of `termIsDue` for a term that has not ended, so a screen can
    group Active and Matured without deciding either case itself. */
export function termIsActive(term: Term, asOf: string): boolean {
  if (term.redeemed || term.rolledInto) return false;
  const span = daysBetween(term.start, asOf);
  const total = daysBetween(term.start, term.maturity);
  if (span === undefined || total === undefined) return false;
  return span < total;
}

/** True when the term is closed — redeemed or rolled over — whatever its dates
    say. A closed term is history and is never counted as a live position.

    Takes an optional term because every caller that has a `Holding` may be
    holding something that is not a fixed term at all, and "not a term" is not
    "closed": it answers false, so a share is unaffected. */
export function hasMatured(term: Term | undefined): boolean {
  return Boolean(term?.redeemed || term?.rolledInto);
}

/** Add whole calendar years to an ISO date, keeping the month and day.

    Not `+365 days`: a term that matures on 1 March 2027 rolls to 1 March 2028,
    and 2028 is a leap year, so the span is 366 days. Adding days would drift the
    anniversary by one day a year and eventually off the month. The day is
    clamped to the target month's length, so 29 February rolls to 28 February in
    a common year rather than spilling into March. */
export function addYears(iso: string, years: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const targetYear = y + years;
  const lastDay = new Date(Date.UTC(targetYear, m, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return `${String(targetYear).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The term a rollover creates: same length, starting the day after the old one
    matures, with the proceeds as its principal.

    The new term's rate is the old one's, because the user is renewing the same
    product — the app does not know a new rate and inventing one would be a
    figure the bank never offered. `autoPost` is not carried: the new term has
    not posted anything, so the schedule is rebuilt by the poster from its own
    start date. */
export interface RolloverResult {
  /** What goes into the new term. */
  principal: number;
  /** What is paid out to the account instead — the interest, when the basis is
      `principal` only. Zero when everything rolls. */
  payout: number;
  /** The new term's start (the day after the old maturity) and its maturity. */
  start: string;
  maturity: string;
  /** Interest that rolls in, for the record. */
  interest: number;
}

/** Work out the term a rollover produces, without applying it.

    `basis` is the user's choice: `principal` rolls only what was put in and pays
    the interest out; `principal+interest` compounds it all into the new term.
    A term that lost money has negative interest, so "principal only" would pay
    out a negative amount — the payout is floored at zero and the principal is
    the face value, because a rollover cannot conjure the loss back.

    `on` is the day the user records the rollover, and the new term starts there
    rather than on the old term's maturity date. The two are the same day when
    the user acts at maturity, which is the ordinary case. When they act weeks
    later the app cannot know whether the bank auto-renewed the deposit or the
    cash sat idle, and starting the term at the old maturity would credit
    interest for a span it has no evidence of — the app's rule is that a figure
    it cannot know is not invented. Starting at `on` also makes the invariant
    exact: at the moment of a rollover the new term is worth its principal. */
export function rolloverTerm(term: Term, basis: RolloverBasis, on: string, paid = 0): RolloverResult {
  const split = redeemSplit(term, paid);
  const interest = basis === 'principal+interest' ? split.interest : 0;
  const payout = basis === 'principal+interest' ? 0 : Math.max(0, split.interest);
  // The new term carries what is left of the face value once anything already
  // paid to cash is set aside, less whatever is paid out now. That keeps the
  // invariant `payout + principal = faceValue - paid`, which is what stops a
  // rollover from moving net worth.
  const principal = split.total - payout;
  // The new term runs the same span as the old one — a 1-year deposit rolls into
  // another 1-year deposit — measured on the calendar from the rollover day.
  const years = Math.max(1, Math.round((daysBetween(term.start, term.maturity) ?? 365) / 365));
  const start = on;
  const maturity = addYears(start, years);
  return { principal, payout, start, maturity, interest };
}
