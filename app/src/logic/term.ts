/* Allfold — fixed-term investment arithmetic.

   A fixed deposit and a treasury bill are not market instruments: nothing quotes
   them, their price does not move, and their whole point is a promise — so much
   in, so much out, on a date. That makes them arithmetic rather than a feed, and
   the arithmetic lives here rather than in the form so it can be tested on its
   own and so the holding screen and the editor cannot disagree about it.

   Two figures matter and are easy to confuse:

   - **accrued value** — what the position is worth *today*. A £1,000 deposit at
     10% for a year is worth £1,000 on the day it starts and £1,100 on the day it
     matures, and something in between on the days between. This is what the
     portfolio counts, because it is what the money is actually worth.
   - **interest** — the total the term pays, face value minus principal. The gain
     if it is held to the end.

   Accrual is simple (linear), not compounding: a fixed deposit's rate is quoted
   as an annual rate on the principal, and a treasury bill's yield is a discount
   rate. Compounding daily would invent a difference the product does not have. */

import type { HoldingKind, Term } from '../types.ts';

/** The kinds whose value accrues from terms rather than a quote. One list, so
    storage, the mutation layer and the editor cannot disagree about which kinds
    carry a `term`. */
export const TERM_KINDS: readonly HoldingKind[] = ['Fixed deposit', 'Treasury bill'];

/** True when a kind is a fixed-term investment rather than a quoted instrument. */
export function isTermKind(kind: HoldingKind): boolean {
  return TERM_KINDS.includes(kind);
}

const DAY_MS = 86_400_000;

function parseDate(iso: string): number | undefined {
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(t) ? t : undefined;
}

/** Whole days from `from` to `to`, inclusive of neither end's clock but exact on
    the calendar. Undefined when either date is unreadable. */
export function daysBetween(from: string, to: string): number | undefined {
  const a = parseDate(from);
  const b = parseDate(to);
  if (a === undefined || b === undefined) return undefined;
  return Math.round((b - a) / DAY_MS);
}

/** Whole days from the rollover day to a maturity the user picked by date, or
    `undefined` when that date does not make a new term.

    A new term always runs forward, so a maturity on or before the day it
    happened is not a length at all. It is refused rather than clamped: the
    caller used to floor the span at 1 day, which silently recorded a maturity
    one day after a rollover that had itself been dated in the past — a term
    ending before it began, with nothing on screen saying so. */
export function customTermDays(on: string, maturity: string): number | undefined {
  const span = daysBetween(on, maturity);
  return span !== undefined && span >= 1 ? span : undefined;
}

/** The total interest the term pays: face value minus principal. Negative if the
    face value is below the principal, which is a loss and is not hidden. */
export function termInterest(term: Term): number {
  return term.faceValue - term.principal;
}

/** The annual rate in percent implied by the term. Uses the stated rate when the
    user gave one; otherwise derives it from the money and the days, so a bill
    bought at a discount still reports a yield. Simple interest, so the figures
    match what the product advertises.

    Undefined when it cannot be derived — no rate and no usable dates, or a
    principal of zero — rather than a confident zero. */
export function termRate(term: Term): number | undefined {
  if (term.rate !== undefined && Number.isFinite(term.rate)) return term.rate;
  const days = daysBetween(term.start, term.maturity);
  if (days === undefined || days <= 0 || term.principal <= 0) return undefined;
  const years = days / 365;
  return ((term.faceValue - term.principal) / term.principal / years) * 100;
}

/** The interest accrued from `start` to `asOf`, capped at the full term and
    floored at zero before it begins. Linear across the term, so half-way through
    a year at 10% shows half the interest, not all of it. */
export function termAccruedInterest(term: Term, asOf: string): number {
  const total = termInterest(term);
  const span = daysBetween(term.start, term.maturity);
  const elapsed = daysBetween(term.start, asOf);
  if (span === undefined || elapsed === undefined || span <= 0) return 0;
  const fraction = Math.min(1, Math.max(0, elapsed / span));
  return total * fraction;
}

/** What the term is worth as of `asOf`: principal plus the interest accrued so
    far. On the start date that is the principal; on or after maturity it is the
    face value; between, it moves in a straight line. */
export function termAccruedValue(term: Term, asOf: string): number {
  return term.principal + termAccruedInterest(term, asOf);
}

/** True once the maturity date has been reached, so a screen can say the term
    has ended rather than showing it still running. */
export function termMatured(term: Term, asOf: string): boolean {
  const span = daysBetween(term.start, asOf);
  const total = daysBetween(term.start, term.maturity);
  return span !== undefined && total !== undefined && span >= total;
}

/** The money put in as a fraction of what comes out, as a percent. A treasury
    bill quoted as a discount is bought below face, so this is the "price" in the
    bill's terms: 98% means £98 buys £100 of face value. */
export function termPricePct(term: Term): number | undefined {
  if (term.faceValue <= 0) return undefined;
  return (term.principal / term.faceValue) * 100;
}

/** What a principal grows to over the term at an annual rate, simple interest:
    `principal × (1 + rate/100 × years)`. Lets the form take a rate — how a fixed
    deposit is sold — and work out the face value, rather than making the user
    compute the maturity amount themselves. Falls back to the principal when the
    dates or rate are unusable, so a half-filled form never produces a wild
    figure. */
export function faceValueFromRate(principal: number, ratePct: number, start: string, maturity: string): number {
  const days = daysBetween(start, maturity);
  if (days === undefined || days <= 0 || !Number.isFinite(principal) || !Number.isFinite(ratePct)) {
    return principal;
  }
  const years = days / 365;
  return principal * (1 + (ratePct / 100) * years);
}

/** The annual rate implied by a face value, simple interest — the inverse of
    `faceValueFromRate`. Lets a fixed deposit be entered by its maturity amount
    and have the rate worked out, the same way entering a rate works out the face
    value. Undefined when the inputs cannot imply a rate. */
export function rateFromFaceValue(principal: number, faceValue: number, start: string, maturity: string): number | undefined {
  const days = daysBetween(start, maturity);
  if (days === undefined || days <= 0 || !Number.isFinite(principal) || principal <= 0 || !Number.isFinite(faceValue)) {
    return undefined;
  }
  const years = days / 365;
  return ((faceValue - principal) / principal / years) * 100;
}

/** The discount price in percent implied by a face value — the inverse of
    `termPricePct` over a face value rather than a stored term. A treasury bill
    is bought below face, so 98 means £98 buys £100 of face value. Undefined when
    the face value cannot price the principal. */
export function pricePctFromFaceValue(principal: number, faceValue: number): number | undefined {
  if (!Number.isFinite(principal) || !Number.isFinite(faceValue) || faceValue <= 0) return undefined;
  return (principal / faceValue) * 100;
}

