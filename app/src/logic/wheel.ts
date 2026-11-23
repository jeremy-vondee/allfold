/* Allfold — the arithmetic behind a scroll-wheel date picker.

   A wheel shows three columns — day, month, year — and the chosen date is
   whatever sits under the centre line. Two things have to be worked out that a
   plain list of numbers cannot do on its own, and both are easy to get wrong in
   a way that only shows up on the last day of a month:

   - **the days a month actually has.** Clamping to 28 hides 29 February in a
     leap year; offering 31 in April lets the user pick a day that does not
     exist. `wheelDays` reads the real length, so the column always offers
     exactly the days the month holds.
   - **what happens when the month shortens under the chosen day.** A date set to
     31 January, then the month wheel turned to February, must land on a real
     day. `clampWheelDay` pulls it back to the month's last day rather than
     leaving the wheel on a day that is not there, which would otherwise commit
     an invalid ISO date.

   Kept out of the component so it can be tested without a renderer. */

import { daysInMonth } from './finance.ts';

/** Every day number the month holds, 1..n — the day column's contents. */
export function wheelDays(year: number, monthIndex: number): number[] {
  const n = daysInMonth(year, monthIndex);
  return Array.from({ length: n }, (_, i) => i + 1);
}

/** `day` pulled back to the last day `year`/`monthIndex` actually has. Used when
    the month or year wheel moves under a day the new month is too short for. */
export function clampWheelDay(year: number, monthIndex: number, day: number): number {
  const n = daysInMonth(year, monthIndex);
  if (!Number.isFinite(day) || day < 1) return 1;
  return day > n ? n : Math.floor(day);
}

/** The years the year column offers, newest first from `max` down to `min`.
    Newest-first is what the old drill-down did and what a saver expects when
    picking a past date; a maturity is reached by scrolling up. */
export function wheelYears(min: number, max: number): number[] {
  const out: number[] = [];
  for (let y = max; y >= min; y--) out.push(y);
  return out;
}

/** The index of `value` in `list`, or 0 when it is absent — the row a wheel
    should rest on when it opens. Absent is a real case: a stored day of 31 and a
    month now showing 30, or a year outside the offered range. */
export function wheelIndex(list: readonly number[], value: number): number {
  const i = list.indexOf(value);
  return i < 0 ? 0 : i;
}

/** The row a wheel has actually settled on, or `null` when it has not moved far
    enough to be a deliberate turn.

    A scroll offset that lands *between* two rows is ambiguous: on the web
    `snapToInterval` is only partially honoured, so a light nudge can leave the
    wheel resting a few pixels off a boundary. Rounding that to the nearest row
    silently commits the neighbour — which is how a glance at the wheel, with
    nothing chosen in the field, ended up writing a date the user never picked.

    So a turn counts only when the offset is within a quarter row of a boundary.
    A real turn lands on one (native snaps, and a web drag past half a row
    rounds to it); a nudge snaps back and commits nothing. */
export function settledWheelIndex(y: number, row: number, count: number): number | null {
  if (!Number.isFinite(y) || !(row > 0) || !(count > 0)) return null;
  const exact = y / row;
  const nearest = Math.round(exact);
  if (Math.abs(exact - nearest) > 0.25) return null;
  return Math.min(count - 1, Math.max(0, nearest));
}
