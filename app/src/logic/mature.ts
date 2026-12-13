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
import { daysBetween, termAccruedInterest } from './term.ts';
import { typeTitleCase } from './instrumentFields.ts';

/** Which money a rollover carries into the new term.

    - `principal+interest` — everything compounds into the new term.
    - `principal` — the user's own money rolls on and the interest is paid out.
    - `interest` — only the gain rolls on and the principal is paid out. This is
      the case a saver often wants: take the earned money now, keep the deposit
      working. */
export type RolloverBasis = 'principal' | 'principal+interest' | 'interest';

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

/** How the charge for breaking a term is stated.

    Banks say it three different ways and the app has to take all three: a share
    of the money deposited (a Ghanaian fixed deposit — the fee can exceed the
    interest), a share of the interest earned (a US certificate of deposit, whose
    penalty is days of interest and is capped at the interest), or a plain sum of
    money (a fee quoted as a figure, the way a 1099-INT reports it). The number is
    the same shape in every case; what changes is what it is a share of. */
export type PenaltyBase = 'deposit' | 'interest' | 'amount';

export interface Penalty {
  base: PenaltyBase;
  /** A percentage for `deposit` and `interest`, money for `amount`. */
  value: number;
}

/** A bare number means the deposit — the app's first rule, and the shape every
    stored term and every existing caller already carries. */
function chargeOf(penalty: number | Penalty): Penalty {
  return typeof penalty === 'number' ? { base: 'deposit', value: penalty } : penalty;
}

/** What breaking a term early pays back.

    A term stops earning on the day the money leaves, so only the interest
    accrued to that day exists — the rest of the face value was never earned.

    **The charge is a share of the deposit, not of the interest.** A bank that
    breaks a fixed rate charges a fee on the money it was holding, and the fee
    does not shrink because the term was closed early in its life: three weeks in,
    a 3% fee is larger than everything the term has earned. So the penalty is
    `principal × pct / 100` and it *can* eat into the capital — what comes back is
    then less than what went in, which is the truth the screen has to show. It is
    capped at 100% of the deposit, because a fee cannot take more than was there.

    `held` is the interest the term still has in it, and all of it is paid: the
    interest is what the money earned, the fee is what leaving cost, and the two
    are separate entries. Interest the automatic poster has already credited to
    cash has left the term, so it cannot be paid twice. */
export interface WithdrawalSplit {
  /** The deposit, before the charge — the figure that went in. */
  principal: number;
  /** Interest accrued to the withdrawal day and still inside the term. */
  held: number;
  /** What the charge keeps back, taken off the deposit. */
  penalty: number;
  /** The interest actually paid out — the income. Equal to `held`. */
  interest: number;
  /** Interest already credited that the term had not earned by the closing day,
      and which therefore goes back. Zero unless interest was paid ahead of the
      accrual — the upfront (discounted) deposit a Ghanaian bank sells. */
  clawback: number;
  /** What lands in the account: the deposit, plus the interest still held, less
      the charge and less any interest taken back. */
  total: number;
}

export function withdrawSplit(term: Term, asOf: string, chargeIn: number | Penalty = 0, paid = 0): WithdrawalSplit {
  // Every figure here is money that moves, so each is settled to the penny before
  // it is used: a fraction left on the interest would travel into a balance, and
  // a penalty of 100% would otherwise leave a ha'penny of "interest" to book as
  // an income entry of nothing.
  const penny = (v: number) => Math.round(v * 100) / 100;
  const accrued = penny(termAccruedInterest(term, asOf));
  const held = penny(Math.max(0, accrued - paid));
  // Interest paid ahead of the accrual — an upfront (discounted) deposit — is
  // recovered to the day the money leaves: the bank paid for a term that is not
  // going to run, so the unearned part comes back with the deposit. Without this
  // a discounted deposit closed a week in kept a year's interest as income.
  const clawback = penny(Math.max(0, paid - accrued));
  const charge = chargeOf(chargeIn);
  const amount =
    charge.base === 'amount'
      ? Math.max(0, charge.value)
      : (Math.min(100, Math.max(0, charge.value)) / 100) *
        (charge.base === 'interest' ? held : term.principal);
  // A charge cannot take more than the money there is to give back.
  const penalty = penny(Math.min(Math.max(0, amount), term.principal + held - clawback));
  return {
    principal: term.principal,
    held,
    penalty,
    interest: held,
    clawback,
    total: penny(term.principal + held - penalty - clawback),
  };
}

/** What a redeemed term actually paid back: the principal, the interest it had
    accrued by the day it closed, less the charge for leaving early. The figure
    the ledger shows (principal + interest − penalty), derived from the term
    alone, so a closed term's own page cannot report a face value the account
    never received. Zero for a term that is not closed — a running one has not
    paid anything back yet. */
export function termCashBack(term: Term): number {
  if (!term.redeemed) return 0;
  const penny = (v: number) => Math.round(v * 100) / 100;
  const accrued = penny(termAccruedInterest(term, term.redeemed));
  // Interest already credited has left the term: what it still holds is the
  // accrual less that, and anything paid beyond the accrual went back.
  const paid = term.paid ?? 0;
  const held = Math.max(0, penny(accrued - paid));
  const clawback = term.clawback ?? Math.max(0, penny(paid - accrued));
  return penny(term.principal + held - (term.penalty ?? 0) - clawback);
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

/** Add a whole number of days to an ISO date.

    The counterpart to `addYears`, and the one a rollover uses now that a term's
    length is measured in days: 91 days from 1 January is 2 April, whatever the
    calendar says in between. Worked in UTC so a daylight-saving change cannot
    shift the result by an hour and land the date on the day before. */
export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d || !Number.isFinite(days)) return iso;
  const at = new Date(Date.UTC(y, m - 1, d + Math.round(days)));
  return `${String(at.getUTCFullYear()).padStart(4, '0')}-${String(at.getUTCMonth() + 1).padStart(2, '0')}-${String(at.getUTCDate()).padStart(2, '0')}`;
}

/** How a fixed term is named by its length: "91 day fixed deposit", "182 day
    treasury bill". The name states the duration because that is the fact that
    changes between one term and the next — a rollover that renews for a
    different length is a different product, and a name copied from the old term
    ("Maturing Fixed Deposit") describes neither.

    "Day" stays singular however large the count: it is a compound modifier
    ("a 91 day fixed deposit"), the same shape as "a five year plan", and
    "91 days fixed deposit" reads as two facts rather than one name. The type is
    lower-cased inside the name and left alone when it is an acronym, so a
    treasury bill reads naturally and an abbreviation is not mangled. */
export function termDaysName(type: string, days: number): string {
  const n = Math.max(1, Math.round(days));
  return `${n} day ${typeTitleCase(type)}`;
}

/** The length of a term in days, or undefined when its dates cannot say. Used
    where a term's duration is read back — its name, and the default length of
    the term a rollover creates. */
export function termLengthDays(term: Term): number | undefined {
  const span = daysBetween(term.start, term.maturity);
  return span !== undefined && span > 0 ? span : undefined;
}

/** The lengths a rollover offers as one-tap chips, in days. A deposit is usually
    renewed for a quarter, a half or a full year; anything else is a custom
    window. The numbers are the lengths banks actually quote, not round months —
    a "3 month" deposit is 91 days, which is what the interest is worked out on. */
export const ROLLOVER_CHOICES = [91, 182, 365] as const;

/** How a length reads on a chip: a plain day count, always.

    Not "3 months" or "1 year". A term's interest is worked out on days, so the
    chip must say the number the money is actually calculated on, and "1 year"
    beside a 365-day term reads as a different product when it is the same one. */
export function rolloverChoiceLabel(days: number): string {
  const n = Math.max(1, Math.round(days));
  return `${n} ${n === 1 ? 'day' : 'days'}`;
}

/** The lengths a rollover offers: the three fixed ones, plus the term's own
    length when it is not one of them — in ascending order, so the row reads as
    a scale rather than as three chips with an odd one stuck on the front.

    The term's own length belongs in the row: renewing for the same span is the
    ordinary case, so it must be visible and selectable, not just a default the
    user has to leave alone. It is the *only* thing here that depends on the
    term being rolled over — the row never changes as the user taps, because
    tapping picks the new term's length, not this one's. A 91-day term therefore
    shows 91/182/365 with no extra chip (its own length already has one). */
export function rolloverChoices(oldLength: number): number[] {
  const own = Math.max(1, Math.round(oldLength));
  const fixed: number[] = [...ROLLOVER_CHOICES];
  return fixed.includes(own) ? fixed : [...fixed, own].sort((a, b) => a - b);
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
    exact: at the moment of a rollover the new term is worth its principal.

    `days` is the length the user chose for the new term (91, 182, 365, or a
    custom count). When it is omitted the new term runs the *same number of days*
    as the old one, so a 91-day deposit renews for 91 days. That default is the
    whole point of measuring in days: the old rule rounded the span to whole
    years and floored it at one, so every rollover became a 365-day term and a
    three-month deposit silently turned into a year. */
export function rolloverTerm(
  term: Term,
  basis: RolloverBasis,
  on: string,
  paid = 0,
  days?: number,
): RolloverResult {
  const split = redeemSplit(term, paid);
  // What each basis does with the two halves of the split:
  //
  // - `principal+interest` rolls it all on, so nothing is paid out.
  // - `principal` rolls the user's own money and pays the gain out.
  // - `interest` rolls the gain and pays the principal out — the deposit keeps
  //   working while the saver takes what it earned.
  //
  // A term that lost money has negative interest, and rolling a negative amount
  // is not a thing: `interest` therefore rolls nothing and pays the principal
  // out, and `principal` floors its payout at zero, because a rollover cannot
  // conjure the loss back.
  const rollsInterest = basis === 'principal+interest' || basis === 'interest';
  const interest = rollsInterest ? split.interest : 0;
  const payout = basis === 'principal+interest'
    ? 0
    : basis === 'interest'
      ? split.principal
      : Math.max(0, split.interest);
  // The new term carries what is left of the face value once anything already
  // paid to cash is set aside, less whatever is paid out now. That keeps the
  // invariant `payout + principal = faceValue - paid`, which is what stops a
  // rollover from moving net worth.
  const principal = split.total - payout;
  // Two different lengths, and they are deliberately not the same arithmetic:
  //
  // - **A length the user chose** (91, 182, 365, a custom count) is literal. The
  //   chip says "365 days", so the new term ends exactly 365 days later, even
  //   when that lands a day before the calendar anniversary.
  // - **No choice** means "the same as the old term", and that one keeps the
  //   calendar anniversary: a term maturing 1 March rolls to 1 March, not to 29
  //   February, because 2028 is a leap year and +365 days would drift the
  //   anniversary by a day a year. A sub-year term has no anniversary to keep, so
  //   it repeats its own span in days.
  const span = daysBetween(term.start, term.maturity);
  const start = on;
  let maturity: string;
  if (days !== undefined && Number.isFinite(days) && days > 0) {
    maturity = addDaysIso(start, Math.round(days));
  } else if (span !== undefined && span > 0 && span >= 365) {
    maturity = addYears(start, Math.max(1, Math.round(span / 365)));
  } else {
    maturity = addDaysIso(start, span && span > 0 ? span : 365);
  }
  return { principal, payout, start, maturity, interest };
}

/** One chain of terms: a deposit bought outright, then every term it rolled
    into, in the order they ran.

    A rollover creates a new holding, so a deposit renewed three times is four
    rows that share nothing but a pair of links (`rolledInto` forward,
    `rolledFrom` back). Listed flat, they read as four unrelated products and the
    history of the money is invisible. This groups them so the screen can show
    one card per chain: what is running now, and the records beneath it.

    The chain is walked from its **head** — the term with no `rolledFrom`, which
    is the one bought outright — through `rolledInto`, so the order is the order
    the money moved. A chain with a broken link (a rollover whose successor was
    deleted) stops there rather than looping; a term whose head cannot be found
    starts a chain of its own rather than vanishing from the list.

    `active` is the term the money is in now: the last one that is neither
    redeemed nor rolled over. It is undefined when the whole chain is closed, so
    the card can say the chain has ended rather than pretending one is running. */
/** A holding that carries a fixed term. The chain is made of these, not of bare
    `Term`s, because the screen needs the id to open one. */
export interface TermHolding {
  id: string;
  term: Term;
}

export interface TermChain {
  /** Every term in the chain, oldest first. */
  terms: TermHolding[];
  /** The term running now, if any. */
  active?: TermHolding;
  /** The terms that have finished, newest first — the records beneath ACTIVE. */
  matured: TermHolding[];
}

/** Group term holdings into chains. A holding without a `term` is ignored: this
    is about fixed terms, and a stock has no chain to walk.

    The ids are the holdings' — a term itself carries no id, because it is a
    field of the holding that holds it. */
export function termChains(holdings: readonly { id: string; term?: Term }[]): TermChain[] {
  const withTerm = holdings.filter((h): h is { id: string; term: Term } => Boolean(h.term));
  const byId = new Map<string, { id: string; term: Term }>();
  for (const h of withTerm) byId.set(h.id, h);

  const nextOf = (h: { id: string; term: Term }) => (h.term.rolledInto ? byId.get(h.term.rolledInto) : undefined);

  // A term is a head when it was not rolled from anything we still hold. A link
  // to a term that is gone leaves it a head, so a deleted successor cannot lose
  // the survivor.
  const heads = withTerm.filter((h) => !h.term.rolledFrom || !byId.has(h.term.rolledFrom));

  return heads.map((head) => {
    const chain: { id: string; term: Term }[] = [];
    const seen = new Set<string>();
    let cur: { id: string; term: Term } | undefined = head;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.push(cur);
      cur = nextOf(cur);
    }
    const open = chain.filter((h) => !h.term.redeemed && !h.term.rolledInto);
    const active = open.length ? open[open.length - 1] : undefined;
    const matured = chain.filter((h) => h !== active).reverse();
    return { terms: chain, active, matured };
  });
}

/** The rows a term list should show: one per chain, not one per term.

    A deposit renewed twice is three holdings, and listing all three says the
    user holds three deposits when they hold one that has been renewed. This
    collapses each chain to the term the money is in now — the active one — or,
    when the chain has ended, its most recent record, so a closed chain is still
    visible and can be opened to see what happened to it.

    Non-term holdings pass through untouched and in their original order, so a
    mixed list keeps its shape. The representative keeps the chain's *original*
    position, so collapsing does not reshuffle the list around it. */
export function termListRows<T extends { id: string; term?: Term }>(holdings: readonly T[]): T[] {
  const chains = termChains(holdings);
  const representative = new Map<string, string>();
  for (const c of chains) {
    const shown = c.active ?? c.matured[0];
    for (const h of c.terms) representative.set(h.id, shown.id);
  }
  const emitted = new Set<string>();
  const out: T[] = [];
  for (const h of holdings) {
    if (!h.term) {
      out.push(h);
      continue;
    }
    const shown = representative.get(h.id) ?? h.id;
    if (emitted.has(shown)) continue;
    emitted.add(shown);
    const row = holdings.find((x) => x.id === shown);
    if (row) out.push(row);
  }
  return out;
}
